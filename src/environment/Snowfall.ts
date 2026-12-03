import * as THREE from 'three';

/**
 * GPU-animated snowfall. Flakes live in a box that wraps around the camera:
 * positions are computed entirely in the vertex shader from time, wind and a
 * per-flake seed, so the CPU cost is a single uniform update per frame.
 */
export class Snowfall {
  readonly points: THREE.Points;
  private readonly material: THREE.ShaderMaterial;
  private readonly boxSize: THREE.Vector3;
  private maxCount: number;

  /**
   * @param count flake count
   * @param box   size of the camera-wrapped volume (near layer small & dense,
   *              far layer large & sparse with bigger, fog-faded flakes)
   * @param sizeScale flake size multiplier
   */
  constructor(count: number, box = new THREE.Vector3(70, 36, 70), sizeScale = 1) {
    this.boxSize = box;
    this.maxCount = count;
    const geo = new THREE.BufferGeometry();
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      seeds[i * 4] = Math.random();
      seeds[i * 4 + 1] = Math.random();
      seeds[i * 4 + 2] = Math.random();
      seeds[i * 4 + 3] = Math.random();
    }
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uCamera: { value: new THREE.Vector3() },
        uBox: { value: this.boxSize },
        uWind: { value: new THREE.Vector2(1, 0.5) },
        uFall: { value: 1.2 },
        uIntensity: { value: 1 },
        uColor: { value: new THREE.Color(0xffffff) },
        uPixelRatio: { value: 1 },
        uFogColor: { value: new THREE.Color() },
        uFogDensity: { value: 0.002 },
        uSize: { value: sizeScale },
        uBoost: { value: 1 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime;
        uniform vec3 uCamera;
        uniform vec3 uBox;
        uniform vec2 uWind;
        uniform float uFall;
        uniform float uIntensity;
        uniform float uPixelRatio;
        uniform float uSize;
        uniform float uBoost;
        varying float vAlpha;
        varying float vDepth;
        void main() {
          // Each flake: random start, falls with individual speed and flutters.
          float speed = (0.6 + aSeed.w * 0.8) * uFall;
          vec3 p = aSeed.xyz * uBox;
          p.y -= uTime * speed;
          p.x += uTime * uWind.x * (0.7 + aSeed.y * 0.6) + sin(uTime * (0.8 + aSeed.z) + aSeed.x * 40.0) * 0.6;
          p.z += uTime * uWind.y * (0.7 + aSeed.x * 0.6) + cos(uTime * (0.7 + aSeed.w) + aSeed.y * 40.0) * 0.6;
          // Wrap into a box centred on the camera.
          vec3 origin = uCamera - uBox * 0.5;
          p = mod(p - origin, uBox) + origin;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float size = (0.045 + aSeed.z * 0.05) * uSize * uBoost * uPixelRatio * 600.0;
          gl_PointSize = clamp(size / -mv.z, 1.0, 22.0 * uPixelRatio);
          // Fade at the edges of the box and by the active intensity fraction.
          vec3 rel = abs(p - uCamera) / (uBox * 0.5);
          float edge = 1.0 - smoothstep(0.75, 1.0, max(rel.x, max(rel.y, rel.z)));
          vAlpha = edge * step(aSeed.w, uIntensity) * (0.55 + aSeed.x * 0.45);
          vDepth = -mv.z;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying float vAlpha;
        varying float vDepth;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          float a = smoothstep(0.5, 0.1, d) * vAlpha;
          if (a < 0.01) discard;
          float fog = 1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth * 40.0);
          // Distant flakes dissolve into the fog rather than popping.
          a *= 1.0 - fog * 0.7;
          gl_FragColor = vec4(mix(uColor, uFogColor, fog * 0.6), a);
          #include <colorspace_fragment>
        }
      `,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.name = 'snowfall';
    this.points.renderOrder = 10;
  }

  get capacity(): number {
    return this.maxCount;
  }

  /** intensity: fraction of flakes visible (can exceed 1 → all visible, faster fall). */
  configure(opts: { intensity: number; fall: number; windX: number; windZ: number; color: THREE.Color; pixelRatio: number }): void {
    const u = this.material.uniforms;
    u['uIntensity']!.value = THREE.MathUtils.clamp(opts.intensity, 0, 1);
    // Beyond full density, heavier weather means bigger, wetter, clumped flakes.
    u['uBoost']!.value = 1 + Math.max(0, opts.intensity - 1) * 0.3;
    this.points.visible = opts.intensity > 0.01;
    u['uFall']!.value = opts.fall;
    (u['uWind']!.value as THREE.Vector2).set(opts.windX, opts.windZ);
    (u['uColor']!.value as THREE.Color).copy(opts.color);
    u['uPixelRatio']!.value = opts.pixelRatio;
  }

  setFog(color: THREE.Color, density: number): void {
    (this.material.uniforms['uFogColor']!.value as THREE.Color).copy(color);
    this.material.uniforms['uFogDensity']!.value = density;
  }

  update(time: number, camera: THREE.Camera): void {
    this.material.uniforms['uTime']!.value = time;
    (this.material.uniforms['uCamera']!.value as THREE.Vector3).copy(camera.position);
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
