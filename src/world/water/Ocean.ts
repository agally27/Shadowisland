import * as THREE from 'three';
import type { TerrainHeightSampler } from '../terrain/TerrainHeightSampler';
import { normalMapFromHeight, tileableNoise } from '../../rendering/ProceduralTextures';
import { SeededRandom } from '../../utils/random';

/**
 * Arctic sea: a large PBR plane with two scrolling normal layers (reflecting
 * the sky environment map) plus instanced drifting ice floes along the coast.
 */
export class Ocean {
  readonly group = new THREE.Group();
  private readonly normalA: THREE.Texture;
  private readonly normalB: THREE.Texture;
  private readonly material: THREE.MeshStandardMaterial;

  constructor(sampler: TerrainHeightSampler, seaLevel: number, seed: number) {
    this.group.name = 'ocean';
    const h = tileableNoise(256, 4, 5, seed + 5, 0.55);
    this.normalA = normalMapFromHeight(h, 256, 2.5);
    this.normalB = this.normalA.clone();
    this.normalA.repeat.set(220, 220);
    this.normalB.repeat.set(90, 90);

    this.material = new THREE.MeshStandardMaterial({
      color: 0x0c1a22,
      roughness: 0.18,
      metalness: 0.1,
      normalMap: this.normalA,
      normalScale: new THREE.Vector2(0.35, 0.35),
      envMapIntensity: 0.9,
    });
    // Blend in a second, slower normal layer for less obvious tiling.
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms['uNormalB'] = { value: this.normalB };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uNormalB;')
        .replace(
          '#include <normal_fragment_maps>',
          `vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
           vec3 mapN2 = texture2D( uNormalB, vNormalMapUv * 0.41 + vec2(0.13, 0.27) ).xyz * 2.0 - 1.0;
           mapN = normalize(vec3((mapN.xy + mapN2.xy) * normalScale, mapN.z * mapN2.z));
           normal = normalize( tbn * mapN );`,
        );
    };
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000, 1, 1), this.material);
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = seaLevel;
    plane.receiveShadow = true;
    plane.name = 'sea';
    this.group.add(plane);

    this.group.add(this.createIceFloes(sampler, seaLevel, seed));
  }

  private createIceFloes(sampler: TerrainHeightSampler, seaLevel: number, seed: number): THREE.InstancedMesh {
    const geo = new THREE.CylinderGeometry(1, 1.08, 0.5, 7, 1);
    const pos = geo.attributes['position'] as THREE.BufferAttribute;
    const rng = new SeededRandom(seed + 9);
    for (let i = 0; i < pos.count; i++) {
      // Irregular outline: jitter rim vertices radially.
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const k = 0.75 + rng.next() * 0.5;
      pos.setXYZ(i, x * k, pos.getY(i), z * k);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0xe4edf4, roughness: 0.55 });
    const count = 650;
    const ice = new THREE.InstancedMesh(geo, mat, count);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    let placed = 0;
    for (let attempt = 0; attempt < count * 20 && placed < count; attempt++) {
      // Floes drift in a ring around the island's centre of mass, starting a
      // little offshore so the near-shore water stays open and dark.
      const c = sampler.island.centre ?? { x: 0, z: 0, radius: 850 };
      const a = rng.next() * Math.PI * 2;
      const r = c.radius + 120 + rng.next() * 700;
      const x = c.x + Math.cos(a) * r;
      const z = c.z + Math.sin(a) * r;
      const ground = sampler.naturalHeight(x, z, false);
      if (ground > seaLevel - 2.5) continue;
      const size = 2 + Math.pow(rng.next(), 3) * 18;
      p.set(x, seaLevel - 0.15, z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.next() * Math.PI * 2);
      s.set(size, 1, size * (0.6 + rng.next() * 0.6));
      ice.setMatrixAt(placed++, m.compose(p, q, s));
    }
    ice.count = placed;
    ice.receiveShadow = true;
    ice.computeBoundingSphere();
    ice.name = 'ice-floes';
    return ice;
  }

  update(dt: number): void {
    this.normalA.offset.x += dt * 0.004;
    this.normalA.offset.y += dt * 0.0025;
    this.normalB.offset.x -= dt * 0.0015;
  }
}
