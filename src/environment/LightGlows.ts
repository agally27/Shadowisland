import * as THREE from 'three';

export interface GlowSource {
  position: THREE.Vector3;
  color: THREE.Color;
  /** Halo radius (m) in clear air; fog spreads it. */
  size: number;
  /** Seconds offset of a blinking beacon; undefined = steady. */
  blink?: number;
  /** For searchlights: the beam direction (flares when looked into). */
  direction?: THREE.Vector3;
  /** Colour changes over time (re-uploaded every update). */
  dynamicColor?: boolean;
}

/**
 * Halos around artificial lights: one instanced, additive, camera-facing
 * quad per lamp, beacon or searchlight lens. Halos grow and soften with fog
 * density (light diffusing through snow and mist) and fade with distance;
 * searchlight lenses flare when the camera looks down the beam; red beacons
 * blink. Depth-tested, so walls and terrain hide lights behind them.
 */
export class LightGlows {
  readonly mesh: THREE.InstancedMesh;
  private readonly aPos: THREE.InstancedBufferAttribute;
  private readonly aColor: THREE.InstancedBufferAttribute;
  private readonly aDir: THREE.InstancedBufferAttribute;
  private readonly material: THREE.ShaderMaterial;
  private readonly sources: GlowSource[];

  constructor(sources: GlowSource[]) {
    this.sources = sources;
    const n = Math.max(1, sources.length);
    const geo = new THREE.PlaneGeometry(2, 2);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.aColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.aDir = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aColor.setUsage(THREE.DynamicDrawUsage);
    this.aDir.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPos', this.aPos);
    geo.setAttribute('aColor', this.aColor);
    geo.setAttribute('aDir', this.aDir);
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uFogDensity: { value: 0.003 },
        uLevel: { value: 1 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aPos;    // xyz, halo size
        attribute vec4 aColor;  // rgb, blink phase (<0 = steady)
        attribute vec4 aDir;    // beam direction, w = 1 for searchlights
        uniform float uTime;
        uniform float uFogDensity;
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vCore;
        void main() {
          vec3 toCam = cameraPosition - aPos.xyz;
          float dist = length(toCam);
          // Pull the quad toward the camera so the lamp housing does not clip it.
          vec3 centre = aPos.xyz + toCam / max(dist, 0.001) * min(0.6, dist * 0.5);
          float bright = 1.0;
          if (aColor.w >= 0.0) {
            float f = fract(uTime / 1.6 + aColor.w);
            bright = smoothstep(0.0, 0.06, f) * (1.0 - smoothstep(0.28, 0.42, f));
          }
          if (aDir.w > 0.5) {
            float facing = max(dot(normalize(aDir.xyz), toCam / max(dist, 0.001)), 0.0);
            bright *= 0.35 + 0.75 * pow(facing, 12.0);
          }
          // Fog spreads the halo and dims the core with distance.
          float spread = 1.0 + min(1.0, uFogDensity * dist * 1.6);
          float trans = exp(-uFogDensity * dist * 1.1);
          float nearFade = smoothstep(1.5, 6.0, dist);
          vColor = aColor.rgb * bright * nearFade;
          vCore = trans;
          vUv = position.xy;
          vec4 mv = viewMatrix * vec4(centre, 1.0);
          // Keep halos a sensible size on screen even through the magnified scope.
          float zoom = max(1.0, projectionMatrix[1][1] / 1.73);
          float s = aPos.w * spread * (aDir.w > 0.5 ? 0.7 + 0.4 * min(bright, 1.0) : 1.0) / sqrt(zoom);
          mv.xy += position.xy * s;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uLevel;
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vCore;
        void main() {
          float r2 = dot(vUv, vUv);
          if (r2 > 1.0) discard;
          float core = exp(-r2 * 22.0) * vCore;
          float halo = exp(-sqrt(r2) * 4.0) * 0.32 * (1.0 - r2);
          vec3 c = vColor * (core * 1.4 + halo) * uLevel;
          gl_FragColor = vec4(c, 1.0);
        }
      `,
    });
    this.mesh = new THREE.InstancedMesh(geo, this.material, n);
    this.mesh.count = sources.length;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
    this.mesh.name = 'light-glows';
    const col = this.aColor.array as Float32Array;
    sources.forEach((s, i) => {
      col[i * 4] = s.color.r;
      col[i * 4 + 1] = s.color.g;
      col[i * 4 + 2] = s.color.b;
      col[i * 4 + 3] = s.blink ?? -1;
    });
    this.aColor.needsUpdate = true;
    this.update(0, 0.003);
  }

  setLevel(level: number): void {
    this.material.uniforms['uLevel']!.value = level;
    this.mesh.visible = level > 0.01 && this.sources.length > 0;
  }

  update(time: number, fogDensity: number): void {
    this.material.uniforms['uTime']!.value = time;
    this.material.uniforms['uFogDensity']!.value = fogDensity;
    const pos = this.aPos.array as Float32Array;
    const dir = this.aDir.array as Float32Array;
    const col = this.aColor.array as Float32Array;
    let colors = false;
    this.sources.forEach((s, i) => {
      if (s.dynamicColor) {
        col[i * 4] = s.color.r;
        col[i * 4 + 1] = s.color.g;
        col[i * 4 + 2] = s.color.b;
        colors = true;
      }
      pos[i * 4] = s.position.x;
      pos[i * 4 + 1] = s.position.y;
      pos[i * 4 + 2] = s.position.z;
      pos[i * 4 + 3] = s.size;
      if (s.direction) {
        dir[i * 4] = s.direction.x;
        dir[i * 4 + 1] = s.direction.y;
        dir[i * 4 + 2] = s.direction.z;
        dir[i * 4 + 3] = 1;
      }
    });
    this.aPos.needsUpdate = true;
    this.aDir.needsUpdate = true;
    if (colors) this.aColor.needsUpdate = true;
  }
}
