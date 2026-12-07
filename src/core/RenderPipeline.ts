import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import type { QualityPreset } from '../config/quality';

export type RendererBackend = 'webgl2' | 'webgpu';

/** Final display-space pass: vignette, cool grade and fine film grain. */
const CinematicGradeShader = {
  name: 'CinematicGradeShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uVignette: { value: 0.32 },
    uGrain: { value: 0.035 },
    uHighlight: { value: new THREE.Color(1, 1, 1) },
    uShadow: { value: new THREE.Color(0.93, 0.98, 1.06) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    uniform vec3 uHighlight;
    uniform vec3 uShadow;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      // Split-tone grade from the time-of-day preset (cold shadows).
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb *= mix(uShadow, uHighlight, smoothstep(0.05, 0.75, l));
      vec2 d = vUv - 0.5;
      c.rgb *= 1.0 - uVignette * smoothstep(0.25, 0.85, length(d * vec2(1.15, 1.0)) * 1.25);
      c.rgb += (hash(vUv * 1000.0 + uTime) - 0.5) * uGrain;
      gl_FragColor = c;
    }
  `,
};

/**
 * Guards the HDR frame before bloom / AO. On some GPUs an undefined shader
 * operation yields NaN or infinity in a handful of pixels; bloom's blur then
 * spreads them over the whole screen and the view goes blank. Zero any
 * non-finite pixel and cap extreme values (also keeps half-float in range).
 */
const SanitizeShader = {
  name: 'SanitizeShader',
  uniforms: { tDiffuse: { value: null as THREE.Texture | null } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      // NaN fails every comparison, so test with comparisons rather than isnan
      // (some drivers optimise isnan away).
      bool bad = !(c.r >= 0.0 || c.r < 0.0) || !(c.g >= 0.0 || c.g < 0.0) || !(c.b >= 0.0 || c.b < 0.0)
        || abs(c.r) > 1e4 || abs(c.g) > 1e4 || abs(c.b) > 1e4;
      c.rgb = bad ? vec3(0.0) : clamp(c.rgb, 0.0, 512.0);
      c.a = (c.a >= 0.0 || c.a < 0.0) ? c.a : 1.0;
      gl_FragColor = c;
    }
  `,
};

/**
 * Owns the WebGL renderer, output configuration and the post-processing
 * chain. Quality changes rebuild the composer in place.
 *
 * WebGPU: `backend` is reserved. Custom ShaderMaterials (sky, snow, beams)
 * must be ported to TSL node materials before WebGPURenderer can be enabled;
 * see DEVELOPMENT_ROADMAP.md.
 */
export class RenderPipeline {
  readonly renderer: THREE.WebGLRenderer;
  readonly backend: RendererBackend = 'webgl2';
  private composer: EffectComposer | null = null;
  private gradePass: ShaderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private quality!: QualityPreset;
  private width = 1;
  private height = 1;

  constructor(
    private readonly container: HTMLElement,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
  ) {
    const canvas = document.createElement('canvas');
    canvas.id = 'game-canvas';
    canvas.tabIndex = 0;
    const context = canvas.getContext('webgl2', {
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    if (!context) {
      throw new Error('WebGL 2 is not available. Please use an up-to-date desktop browser with hardware acceleration enabled.');
    }
    this.renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    // r187 removed PCFSoftShadowMap; PCF with a per-light radius gives soft edges.
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Reset manually once per frame so stats cover every post-processing pass.
    this.renderer.info.autoReset = false;
    container.appendChild(canvas);
    window.addEventListener('resize', this.onResize);
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  get maxAnisotropy(): number {
    return this.renderer.capabilities.getMaxAnisotropy();
  }

  applyQuality(quality: QualityPreset): void {
    this.quality = quality;
    const r = this.renderer;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.maxPixelRatio) * quality.renderScale);
    r.shadowMap.enabled = quality.shadows;
    r.shadowMap.needsUpdate = true;
    // Force shader recompilation for shadow-type changes.
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!m) return;
      (Array.isArray(m) ? m : [m]).forEach((mat) => (mat.needsUpdate = true));
    });
    this.buildComposer();
    this.onResize();
  }

  setExposure(exposure: number): void {
    this.renderer.toneMappingExposure = exposure;
  }

  private grade = { hi: new THREE.Color(1, 1, 1), sh: new THREE.Color(0.93, 0.98, 1.06) };

  /** Display-space split-tone grade (post-processing tiers only). */
  setGrade(highlight: THREE.Color, shadow: THREE.Color): void {
    this.grade.hi.copy(highlight);
    this.grade.sh.copy(shadow);
    this.applyGrade();
  }

  private applyGrade(): void {
    if (!this.gradePass) return;
    (this.gradePass.uniforms['uHighlight']!.value as THREE.Color).copy(this.grade.hi);
    (this.gradePass.uniforms['uShadow']!.value as THREE.Color).copy(this.grade.sh);
  }

  private buildComposer(): void {
    this.composer?.dispose();
    this.composer = null;
    this.bloomPass = null;
    this.gradePass = null;
    if (!this.quality.postProcessing) return;

    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
      type: THREE.HalfFloatType,
      samples: this.quality.msaaSamples,
    });
    const composer = new EffectComposer(this.renderer, target);
    composer.addPass(new RenderPass(this.scene, this.camera));
    composer.addPass(new ShaderPass(SanitizeShader));
    if (this.quality.ambientOcclusion) {
      const ao = new GTAOPass(this.scene, this.camera, size.x, size.y);
      ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1.2, scale: 1 });
      ao.blendIntensity = 0.8;
      composer.addPass(ao);
    }
    if (this.quality.bloom) {
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.42, 0.55, 0.88);
      composer.addPass(this.bloomPass);
    }
    composer.addPass(new OutputPass());
    this.gradePass = new ShaderPass(CinematicGradeShader);
    composer.addPass(this.gradePass);
    this.composer = composer;
    this.applyGrade();
  }

  render(time: number): void {
    this.renderer.info.reset();
    if (this.composer) {
      if (this.gradePass) this.gradePass.uniforms['uTime']!.value = time % 100;
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  /**
   * Diagnostics: render the scene into a float target and scan for values
   * that break post-processing (NaN, infinity, or beyond half-float range,
   * which bloom smears across the whole screen). Objects whose name starts
   * with one of `hide` are hidden for the probe (bisecting a culprit).
   */
  probeHdr(hide: readonly string[] = []): { nan: number; inf: number; huge: number; max: number; at: number[] | null } {
    const w = 320;
    const h = Math.max(1, Math.round((320 * this.height) / Math.max(1, this.width)));
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType });
    const hidden: THREE.Object3D[] = [];
    if (hide.length) {
      this.scene.traverse((o) => {
        if (o.visible && hide.some((p) => o.name.startsWith(p))) hidden.push(o);
      });
      for (const o of hidden) o.visible = false;
    }
    const prevTarget = this.renderer.getRenderTarget();
    const prevTone = this.renderer.toneMapping;
    this.renderer.setRenderTarget(rt);
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.render(this.scene, this.camera);
    const buf = new Float32Array(w * h * 4);
    this.renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
    this.renderer.setRenderTarget(prevTarget);
    this.renderer.toneMapping = prevTone;
    for (const o of hidden) o.visible = true;
    rt.dispose();
    let nan = 0;
    let inf = 0;
    let huge = 0;
    let max = 0;
    let at: number[] | null = null;
    for (let i = 0; i < w * h; i++) {
      for (let c = 0; c < 3; c++) {
        const v = buf[i * 4 + c]!;
        if (Number.isNaN(v)) nan++;
        else if (!Number.isFinite(v)) inf++;
        else {
          if (Math.abs(v) > 60000) huge++;
          if (Math.abs(v) > max) max = Math.abs(v);
          continue;
        }
        at ??= [i % w, h - 1 - Math.floor(i / w)];
      }
    }
    return { nan, inf, huge, max, at };
  }

  /** Compile all scene shaders up-front to avoid hitches on first view. */
  async precompile(): Promise<void> {
    try {
      await this.renderer.compileAsync(this.scene, this.camera);
    } catch (err) {
      console.warn('[RenderPipeline] shader precompile failed (non-fatal)', err);
    }
  }

  private readonly onResize = (): void => {
    this.width = this.container.clientWidth || window.innerWidth;
    this.height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(this.width, this.height);
    }
  };

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
