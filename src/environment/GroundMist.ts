import * as THREE from 'three';
import type { TerrainHeightSampler } from '../world/terrain/TerrainHeightSampler';

const COUNT = 110;
const RADIUS = 120;

function mistTexture(): THREE.Texture {
  const n = 128;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  // Soft, irregular puff built from overlapping radial blobs.
  for (let i = 0; i < 14; i++) {
    const x = n * (0.25 + Math.random() * 0.5);
    const y = n * (0.35 + Math.random() * 0.35);
    const r = n * (0.15 + Math.random() * 0.25);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.22)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, n, n);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Low-lying ground mist and spindrift: large soft billboards that hug the terrain around
 * the camera, drift with the wind and fade at the bottom edge (no hard ground
 * intersection), near the camera and into the fog. Density per time of day.
 */
export class GroundMist {
  readonly mesh: THREE.InstancedMesh;
  private readonly offsets: THREE.InstancedBufferAttribute;
  private readonly material: THREE.ShaderMaterial;
  private readonly positions: THREE.Vector3[] = [];
  private readonly sizes: number[] = [];

  constructor(private readonly sampler: TerrainHeightSampler) {
    const geo = new THREE.PlaneGeometry(1, 1);
    this.offsets = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4); // xyz, size
    geo.setAttribute('aMist', this.offsets);
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uMap: { value: mistTexture() },
        uColor: { value: new THREE.Color(0xbfcad6) },
        uDensity: { value: 0.5 },
        uGust: { value: 0 },
        uFogColor: { value: new THREE.Color() },
        uFogDensity: { value: 0.002 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aMist;
        varying vec2 vUv;
        varying float vDist;
        void main() {
          vUv = uv;
          // Cylindrical billboard: faces the camera horizontally, stays upright.
          vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
          vec3 centre = aMist.xyz;
          float size = aMist.w;
          vec3 world = centre + right * position.x * size + vec3(0.0, 1.0, 0.0) * (position.y + 0.5) * size * 0.32;
          vec4 mv = viewMatrix * vec4(world, 1.0);
          vDist = -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        uniform float uDensity;
        uniform float uGust;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying vec2 vUv;
        varying float vDist;
        void main() {
          float a = texture2D(uMap, vUv).a * 2.2;
          a *= smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.7, 1.0, vUv.y)); // soft base and top
          a *= smoothstep(4.0, 16.0, vDist);                                       // clear near the camera
          float fog = 1.0 - exp(-uFogDensity * uFogDensity * vDist * vDist);
          // Gusts lift loose snow: the low layer thickens while one passes.
          a *= uDensity * (1.0 + uGust * 0.8) * (1.0 - fog * 0.6);
          if (a < 0.004) discard;
          gl_FragColor = vec4(mix(uColor, uFogColor, fog), a);
          #include <colorspace_fragment>
        }
      `,
    });
    this.mesh = new THREE.InstancedMesh(geo, this.material, COUNT);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.name = 'ground-mist';
    for (let i = 0; i < COUNT; i++) {
      this.positions.push(new THREE.Vector3(1e6, 0, 1e6));
      this.sizes.push(14 + Math.random() * 22);
    }
  }

  configure(density: number, color: THREE.Color, fogColor: THREE.Color, fogDensity: number): void {
    this.material.uniforms['uDensity']!.value = density;
    (this.material.uniforms['uColor']!.value as THREE.Color).copy(color);
    (this.material.uniforms['uFogColor']!.value as THREE.Color).copy(fogColor);
    this.material.uniforms['uFogDensity']!.value = fogDensity;
    this.mesh.visible = density > 0.01;
  }

  private respawn(i: number, cx: number, cz: number, initial: boolean): void {
    const a = Math.random() * Math.PI * 2;
    const r = initial ? Math.sqrt(Math.random()) * RADIUS : RADIUS * (0.7 + Math.random() * 0.3);
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    const h = this.sampler.heightAt(x, z);
    // Mist pools in low ground and over the sea edge; skip deep water.
    this.positions[i]!.set(x, Math.max(h, 0) - 0.6 + Math.random() * 1.2, z);
  }

  update(dt: number, camera: THREE.Vector3, wind: THREE.Vector2, gust = 0): void {
    if (!this.mesh.visible) return;
    this.material.uniforms['uGust']!.value = gust;
    // Low blowing snow travels with the wind, much faster in a gust.
    const drift = 0.3 + gust * 0.5;
    const arr = this.offsets.array as Float32Array;
    for (let i = 0; i < COUNT; i++) {
      const p = this.positions[i]!;
      if (p.x > 1e5) this.respawn(i, camera.x, camera.z, true);
      p.x += wind.x * drift * dt;
      p.z += wind.y * drift * dt;
      if (Math.hypot(p.x - camera.x, p.z - camera.z) > RADIUS) this.respawn(i, camera.x, camera.z, false);
      arr[i * 4] = p.x;
      arr[i * 4 + 1] = p.y;
      arr[i * 4 + 2] = p.z;
      arr[i * 4 + 3] = this.sizes[i]!;
    }
    this.offsets.needsUpdate = true;
  }
}
