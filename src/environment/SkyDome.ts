import * as THREE from 'three';

/**
 * Gradient sky dome with sun glow and faint stars. Rendered without fog; the
 * horizon colour is driven to match the fog colour so geometry dissolves into
 * the sky seamlessly. Also used as the source scene for the PMREM env map.
 */
export class SkyDome {
  readonly mesh: THREE.Mesh;
  readonly uniforms = {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uGround: { value: new THREE.Color() },
    uSunGlow: { value: new THREE.Color() },
    /** Visibility of the sun's bright disc (0 in heavy snow: only a diffuse glow). */
    uSunDisc: { value: 1 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uStars: { value: 0 },
    uTime: { value: 0 },
    uCloudCover: { value: 0.6 },
    uCloudColor: { value: new THREE.Color(0.6, 0.62, 0.68) },
    uAurora: { value: 0 },
  };

  constructor() {
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uGround;
        uniform vec3 uSunGlow;
        uniform float uSunDisc;
        uniform vec3 uSunDir;
        uniform float uStars;
        uniform float uTime;
        uniform float uCloudCover;
        uniform vec3 uCloudColor;
        uniform float uAurora;
        varying vec3 vDir;
        float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
        }
        float fbm(vec2 p) {
          float s = 0.0; float a = 0.5;
          for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
          return s;
        }
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.65, h), 0.7));
          col = mix(col, uGround, 1.0 - smoothstep(-0.12, 0.0, h));
          float sun = max(dot(d, normalize(uSunDir)), 0.0);
          col += uSunGlow * (pow(sun, 6.0) * 0.35 + pow(sun, 64.0) * 0.6 * uSunDisc) * smoothstep(-0.1, 0.05, h);
          // Thin high cloud banding near the horizon.
          col *= 1.0 - 0.06 * sin(h * 60.0 + d.x * 4.0) * (1.0 - smoothstep(0.05, 0.35, h)) * smoothstep(-0.02, 0.05, h);
          // Stratus / cumulus deck projected onto a high cloud plane.
          if (h > 0.0) {
            vec2 cuv = d.xz / (h + 0.12) * 1.6 + vec2(uTime * 0.012, uTime * 0.004);
            float n = fbm(cuv);
            float cover = smoothstep(1.0 - uCloudCover, 1.15 - uCloudCover * 0.6, n);
            float lit = pow(max(dot(d, normalize(uSunDir)), 0.0), 4.0);
            vec3 cloud = mix(uCloudColor, uCloudColor + uSunGlow * 0.35, lit) * (0.85 + 0.15 * n);
            float fadeHorizon = smoothstep(0.0, 0.18, h);
            col = mix(col, cloud, cover * fadeHorizon * 0.9);
          }
          // Aurora borealis: folded curtains drifting across the northern sky.
          if (uAurora > 0.0 && h > 0.04) {
            float az = atan(d.x, -d.z);
            float fold = fbm(vec2(az * 2.2 + uTime * 0.02, uTime * 0.01)) * 2.0;
            float curtain = sin(az * 5.0 + fold * 3.0 + uTime * 0.05);
            float band = smoothstep(0.55, 1.0, curtain * 0.5 + 0.5);
            float rays = 0.6 + 0.4 * vnoise(vec2(az * 60.0, uTime * 0.3));
            float height = smoothstep(0.04, 0.16, h) * (1.0 - smoothstep(0.25, 0.55, h - fold * 0.05));
            float north = smoothstep(-0.3, 0.6, -d.z);
            vec3 green = vec3(0.15, 0.95, 0.45);
            vec3 violet = vec3(0.55, 0.2, 0.7);
            vec3 aur = mix(green, violet, smoothstep(0.18, 0.38, h));
            col += aur * band * rays * height * north * uAurora * 0.55;
          }
          if (uStars > 0.0 && h > 0.05) {
            vec3 cell = floor(d * 380.0);
            float s = step(0.9965, hash(cell)) * smoothstep(0.05, 0.3, h);
            col += vec3(s) * uStars * 0.8;
          }
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), material);
    this.mesh.name = 'sky';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
  }

  followCamera(camera: THREE.Camera): void {
    this.mesh.position.copy(camera.position);
  }
}
