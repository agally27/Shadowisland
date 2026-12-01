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
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uStars: { value: 0 },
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
        uniform vec3 uSunDir;
        uniform float uStars;
        varying vec3 vDir;
        float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.65, h), 0.7));
          col = mix(col, uGround, smoothstep(0.0, -0.12, h));
          float sun = max(dot(d, normalize(uSunDir)), 0.0);
          col += uSunGlow * (pow(sun, 6.0) * 0.35 + pow(sun, 64.0) * 0.6) * smoothstep(-0.1, 0.05, h);
          // Thin high cloud banding near the horizon.
          col *= 1.0 - 0.06 * sin(h * 60.0 + d.x * 4.0) * smoothstep(0.35, 0.05, h) * smoothstep(-0.02, 0.05, h);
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
