import * as THREE from 'three';
import type { TerrainHeightSampler } from '../world/terrain/TerrainHeightSampler';

const CAPACITY = 900;
const LIFETIME = 90;

function bootPrintTexture(): THREE.Texture {
  const W = 64;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, W, H);
  // Compressed-snow depression: soft-edged sole outline, darker lugs.
  const sole = (y: number, rx: number, ry: number) => {
    const grad = g.createRadialGradient(W / 2, y, 0, W / 2, y, Math.max(rx, ry));
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.75, 'rgba(255,255,255,0.8)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(W / 2, y, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
  };
  sole(H * 0.32, W * 0.34, H * 0.27); // forefoot
  sole(H * 0.76, W * 0.27, H * 0.17); // heel
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = 'rgba(0,0,0,0.45)';
  for (let row = 0; row < 9; row++) {
    const y = H * 0.1 + row * H * 0.085;
    if (row === 6) continue; // instep gap
    for (const x of [W * 0.36, W * 0.64]) g.fillRect(x - 5, y, 10, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Boot-print decals in the snow for the player and guards. One instanced
 * mesh with a ring buffer; prints align to the terrain slope and fade out in
 * the shader by age (no per-frame CPU work).
 */
export class FootprintSystem {
  readonly mesh: THREE.InstancedMesh;
  private readonly birth: THREE.InstancedBufferAttribute;
  private readonly uniforms = { uTime: { value: 0 } };
  private next = 0;
  private live = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly qYaw = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly n = new THREE.Vector3();

  constructor(private readonly sampler: TerrainHeightSampler) {
    const geo = new THREE.PlaneGeometry(0.15, 0.31);
    geo.rotateX(-Math.PI / 2);
    this.birth = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY).fill(-1e6), 1);
    geo.setAttribute('aBirth', this.birth);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x6f7f96,
      alphaMap: bootPrintTexture(),
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      roughness: 0.95,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const u = this.uniforms;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms['uTime'] = u.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aBirth;\nvarying float vAge;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAge = aBirth;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float uTime;\nvarying float vAge;`)
        .replace(
          '#include <alphamap_fragment>',
          `#include <alphamap_fragment>
          float age = uTime - vAge;
          diffuseColor.a *= 1.0 - smoothstep(${(LIFETIME * 0.6).toFixed(1)}, ${LIFETIME.toFixed(1)}, age);`,
        );
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, CAPACITY);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'footprints';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  get count(): number {
    return this.live;
  }

  /**
   * Stamp a print. `facing` is the walker's yaw; `side` offsets left/right foot.
   * Skipped when the foot is not on the terrain (floors, decks).
   */
  stamp(x: number, footY: number, z: number, facing: number, side: 1 | -1, time: number): void {
    const ox = Math.cos(facing) * 0.13 * side;
    const oz = -Math.sin(facing) * 0.13 * side;
    const px = x + ox;
    const pz = z + oz;
    const ground = this.sampler.heightAt(px, pz);
    if (Math.abs(footY - ground) > 0.3) return;
    const nrm = this.sampler.normalAt(px, pz, 0.6);
    this.n.set(nrm.x, nrm.y, nrm.z);
    this.q.setFromUnitVectors(this.up, this.n);
    this.qYaw.setFromAxisAngle(this.up, facing + (side * 0.06));
    this.q.multiply(this.qYaw);
    this.m.compose(new THREE.Vector3(px, ground + 0.025, pz), this.q, new THREE.Vector3(1, 1, 1));
    const i = this.next;
    this.mesh.setMatrixAt(i, this.m);
    this.birth.setX(i, time);
    this.birth.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.next = (this.next + 1) % CAPACITY;
    this.live = Math.min(CAPACITY, this.live + 1);
    this.mesh.count = this.live;
  }

  update(time: number): void {
    this.uniforms.uTime.value = time;
  }
}
