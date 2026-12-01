import * as THREE from 'three';
import { SimplexNoise2D } from '../utils/noise';

/**
 * Far-horizon mountain silhouettes (neighbouring islands and the mainland
 * range) as two cheap rings of jagged strips. Not fogged by the scene fog;
 * instead an aerial-perspective haze blends them toward the horizon colour,
 * giving deep, layered distance without any terrain cost.
 */
export class DistantLandscape {
  readonly group = new THREE.Group();
  private readonly materials: THREE.ShaderMaterial[] = [];

  constructor(seed: number) {
    this.group.name = 'distant-landscape';
    const noise = new SimplexNoise2D(seed + 777);
    this.group.add(this.ring(noise, 3300, 260, 0.62, 1.3, 0.55));
    this.group.add(this.ring(noise, 5200, 720, 0.78, 0.7, 0.75));
  }

  private ring(noise: SimplexNoise2D, radius: number, peak: number, haze: number, freq: number, coverage: number): THREE.Mesh {
    const segments = 512;
    const positions: number[] = [];
    const heights: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const u = Math.cos(a) * freq * 3;
      const v = Math.sin(a) * freq * 3;
      // Ranges appear only over part of the horizon; ridged peaks within them.
      const presence = Math.max(0, noise.fbm(u * 0.5 + radius, v * 0.5, 2) * 0.5 + 0.5 - (1 - coverage)) / coverage;
      const ridge = noise.ridged(u * 2.2 + 13, v * 2.2 - 4, 5);
      const h = Math.pow(presence, 1.3) * peak * (0.35 + ridge) + 8;
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      positions.push(x, -60, z, x, h, z);
      heights.push(0, h);
      if (i < segments) {
        const b = i * 2;
        indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('aHeight', new THREE.Float32BufferAttribute(heights, 1));
    geo.setIndex(indices);
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      fog: false,
      uniforms: {
        uRock: { value: new THREE.Color(0x3d4552) },
        uSnow: { value: new THREE.Color(0xc4ccd8) },
        uHaze: { value: new THREE.Color(0x8090a0) },
        uHazeAmount: { value: haze },
        uPeak: { value: peak },
      },
      vertexShader: /* glsl */ `
        attribute float aHeight;
        varying float vH;
        varying float vY;
        void main() {
          vH = aHeight;
          vY = position.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uRock;
        uniform vec3 uSnow;
        uniform vec3 uHaze;
        uniform float uHazeAmount;
        uniform float uPeak;
        varying float vH;
        varying float vY;
        void main() {
          float rel = clamp(vY / max(uPeak, 1.0), 0.0, 1.0);
          // Snow-capped upper slopes, darker rock below.
          vec3 col = mix(uRock, uSnow, smoothstep(0.18, 0.55, rel));
          // Aerial perspective: thicker haze near the base (denser air).
          float haze = mix(uHazeAmount + 0.2, uHazeAmount, smoothstep(0.0, 0.6, rel));
          col = mix(col, uHaze, clamp(haze, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.materials.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -0.5;
    return mesh;
  }

  /** Match haze to the current fog / horizon and lighting. */
  setAtmosphere(horizon: THREE.Color, rockTint: THREE.Color, snowTint: THREE.Color): void {
    for (const m of this.materials) {
      (m.uniforms['uHaze']!.value as THREE.Color).copy(horizon);
      (m.uniforms['uRock']!.value as THREE.Color).copy(rockTint);
      (m.uniforms['uSnow']!.value as THREE.Color).copy(snowTint);
    }
  }
}
