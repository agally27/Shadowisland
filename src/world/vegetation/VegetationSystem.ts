import * as THREE from 'three';
import type { TerrainHeightSampler } from '../terrain/TerrainHeightSampler';
import type { PhysicsWorld } from '../../core/PhysicsWorld';
import type { MaterialLibrary } from '../../rendering/MaterialLibrary';
import { createPineGeometry, createRockGeometry } from './TreeFactory';
import { hash2, SeededRandom } from '../../utils/random';
import { smoothstep } from '../../utils/math';

const CELL = 256;
const TREE_SPACING = 6.5;
const VARIANTS = 2;

interface Cell {
  ix: number;
  iz: number;
  cx: number;
  cz: number;
  built: boolean;
  group: THREE.Group | null;
  high: THREE.InstancedMesh[];
  low: THREE.InstancedMesh[];
  showingHigh: boolean;
}

export interface VegetationBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Forest and boulder scattering in streamed spatial cells.
 * Each cell owns one InstancedMesh per tree variant and LOD (so frustum culling
 * works per cell), switches LOD by distance and is hidden beyond the quality's
 * vegetation distance. Trees inside the playable section get trunk colliders.
 */
export class VegetationSystem {
  readonly group = new THREE.Group();
  private readonly cells: Cell[] = [];
  private readonly treeGeo: { high: THREE.BufferGeometry[]; low: THREE.BufferGeometry[] };
  private readonly rockGeo: THREE.BufferGeometry;
  private readonly treeMaterial: THREE.MeshStandardMaterial;
  private readonly windUniforms = { uTime: { value: 0 }, uWind: { value: 0.5 } };
  private drawDistance = 900;
  private highDistance = 150;
  treeCount = 0;
  colliderCount = 0;
  /** Positions of trees near gameplay, used by AI/perception for cover queries later. */
  readonly trunkPositions: THREE.Vector3[] = [];

  constructor(
    private readonly sampler: TerrainHeightSampler,
    private readonly materials: MaterialLibrary,
    private readonly physics: PhysicsWorld,
    private readonly colliderBounds: VegetationBounds,
    private readonly exclusion: (x: number, z: number) => boolean,
    halfSize: number,
    private readonly seed: number,
  ) {
    this.group.name = 'vegetation';
    this.treeGeo = {
      high: Array.from({ length: VARIANTS }, (_, i) => createPineGeometry(seed + i * 17, 'high')),
      low: Array.from({ length: VARIANTS }, (_, i) => createPineGeometry(seed + i * 17, 'low')),
    };
    this.rockGeo = createRockGeometry(seed + 3);
    this.treeMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
    this.treeMaterial.name = 'pine';
    const uniforms = this.windUniforms;
    this.treeMaterial.onBeforeCompile = (shader) => {
      shader.uniforms['uTime'] = uniforms.uTime;
      shader.uniforms['uWind'] = uniforms.uWind;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWind;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            float phase = instanceMatrix[3].x * 0.07 + instanceMatrix[3].z * 0.05;
            float sway = (sin(uTime * 1.3 + phase) * 0.6 + sin(uTime * 2.9 + phase * 1.7) * 0.25) * uWind;
            transformed.x += sway * 0.018 * position.y * position.y;
            transformed.z += sway * 0.011 * position.y * position.y;
          #endif`,
        );
    };

    const n = Math.ceil((halfSize * 2) / CELL);
    for (let iz = 0; iz < n; iz++) {
      for (let ix = 0; ix < n; ix++) {
        const cx = -halfSize + (ix + 0.5) * CELL;
        const cz = -halfSize + (iz + 0.5) * CELL;
        if (sampler.landMask(cx, cz) <= 0 && Math.hypot(cx, cz) > 900) continue;
        this.cells.push({ ix, iz, cx, cz, built: false, group: null, high: [], low: [], showingHigh: false });
      }
    }
  }

  setDistances(drawDistance: number, highDistance: number): void {
    this.drawDistance = drawDistance;
    this.highDistance = highDistance;
  }

  setWind(strength: number): void {
    this.windUniforms.uWind.value = strength;
  }

  private cellDistance(c: Cell, x: number, z: number): number {
    const dx = Math.max(Math.abs(x - c.cx) - CELL / 2, 0);
    const dz = Math.max(Math.abs(z - c.cz) - CELL / 2, 0);
    return Math.hypot(dx, dz);
  }

  private buildCell(c: Cell): void {
    c.built = true;
    const rng = new SeededRandom(Math.floor(hash2(c.ix, c.iz, this.seed) * 1e9));
    const perVariant: THREE.Matrix4[][] = Array.from({ length: VARIANTS }, () => []);
    const rocks: THREE.Matrix4[] = [];
    const ox = c.cx - CELL / 2;
    const oz = c.cz - CELL / 2;
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const b = this.colliderBounds;

    for (let gz = 0; gz < CELL; gz += TREE_SPACING) {
      for (let gx = 0; gx < CELL; gx += TREE_SPACING) {
        const x = ox + gx + rng.range(-0.45, 0.45) * TREE_SPACING;
        const z = oz + gz + rng.range(-0.45, 0.45) * TREE_SPACING;
        const forest = smoothstep(-0.32, 0.22, this.sampler.variation(x, z, 0.0055));
        const roll = rng.next();
        if (roll > forest * 0.8 + 0.03) continue;
        const s = this.sampler.sample(x, z);
        if (s.h < 2.5 || s.h > 215 || s.roadW > 0.02 || s.padW > 0.08) continue;
        if (this.exclusion(x, z)) continue;
        const nrm = this.sampler.normalAt(x, z, 1.5);
        if (nrm.y < 0.82) continue;
        const height = rng.range(7, 17) * (0.75 + forest * 0.35);
        const width = height * rng.range(0.85, 1.15);
        q.setFromAxisAngle(up, rng.next() * Math.PI * 2);
        const m = new THREE.Matrix4().compose(new THREE.Vector3(x, s.h - 0.3, z), q, new THREE.Vector3(width, height, width));
        perVariant[rng.int(0, VARIANTS - 1)]!.push(m);
        if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) {
          this.physics.addStaticShape({
            shape: 'cylinder',
            size: new THREE.Vector3(Math.max(0.28, width * 0.024), 2.5, 0),
            position: new THREE.Vector3(x, s.h + 2.2, z),
          });
          this.trunkPositions.push(new THREE.Vector3(x, s.h, z));
          this.colliderCount++;
        }
      }
    }
    for (let k = 0; k < 40; k++) {
      const x = ox + rng.next() * CELL;
      const z = oz + rng.next() * CELL;
      if (rng.next() > 0.55) continue;
      const s = this.sampler.sample(x, z);
      if (s.h < 1 || s.roadW > 0.02 || s.padW > 0.3 || this.exclusion(x, z)) continue;
      const size = 0.5 + Math.pow(rng.next(), 2.5) * 3.2;
      q.setFromEuler(new THREE.Euler(rng.range(-0.2, 0.2), rng.next() * Math.PI * 2, rng.range(-0.2, 0.2)));
      rocks.push(new THREE.Matrix4().compose(new THREE.Vector3(x, s.h - size * 0.2, z), q, new THREE.Vector3(size, size, size)));
      if (size > 1.1 && x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) {
        this.physics.addStaticShape({
          shape: 'cylinder',
          size: new THREE.Vector3(size * 1.05, size * 0.4, 0),
          position: new THREE.Vector3(x, s.h, z),
        });
        this.colliderCount++;
      }
    }

    const group = new THREE.Group();
    group.name = `veg:${c.ix},${c.iz}`;
    const tint = new THREE.Color();
    const makeInst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], shadow: boolean) => {
      const inst = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((m, i) => {
        inst.setMatrixAt(i, m);
        // Deterministic per-instance brightness/hue variation breaks up repetition.
        const v = hash2(Math.round(m.elements[12]!), Math.round(m.elements[14]!), 5);
        inst.setColorAt(i, tint.setRGB(0.82 + v * 0.3, 0.85 + v * 0.25, 0.85 + v * 0.22));
      });
      inst.computeBoundingSphere();
      inst.castShadow = shadow;
      inst.receiveShadow = true;
      inst.matrixAutoUpdate = false;
      group.add(inst);
      return inst;
    };
    for (let v = 0; v < VARIANTS; v++) {
      const list = perVariant[v]!;
      if (list.length === 0) continue;
      this.treeCount += list.length;
      c.high.push(makeInst(this.treeGeo.high[v]!, this.treeMaterial, list, true));
      const low = makeInst(this.treeGeo.low[v]!, this.treeMaterial, list, false);
      low.visible = false;
      c.low.push(low);
    }
    if (rocks.length) makeInst(this.rockGeo, this.materials.get('rock'), rocks, true);
    c.showingHigh = true;
    c.group = group;
  }

  private applyLod(c: Cell, high: boolean): void {
    if (c.showingHigh === high) return;
    c.showingHigh = high;
    for (const m of c.high) m.visible = high;
    for (const m of c.low) m.visible = !high;
  }

  /** Build all cells within the draw distance synchronously (loading). */
  prepareAround(x: number, z: number): void {
    for (const c of this.cells) {
      if (this.cellDistance(c, x, z) < this.drawDistance) this.ensureBuilt(c);
    }
    this.update(0, x, z, Infinity);
  }

  /** Build every cell overlapping the collider bounds so collision exists everywhere playable. */
  prepareColliders(): void {
    const b = this.colliderBounds;
    for (const c of this.cells) {
      if (c.cx + CELL / 2 > b.minX && c.cx - CELL / 2 < b.maxX && c.cz + CELL / 2 > b.minZ && c.cz - CELL / 2 < b.maxZ) {
        this.ensureBuilt(c);
      }
    }
  }

  private ensureBuilt(c: Cell): void {
    if (!c.built) this.buildCell(c);
  }

  update(time: number, x: number, z: number, budgetMs = 4): void {
    this.windUniforms.uTime.value = time;
    const start = performance.now();
    for (const c of this.cells) {
      const d = this.cellDistance(c, x, z);
      const visible = d < this.drawDistance;
      if (visible && !c.built && performance.now() - start < budgetMs) this.ensureBuilt(c);
      if (!c.group) continue;
      if (visible && !c.group.parent) this.group.add(c.group);
      else if (!visible && c.group.parent) this.group.remove(c.group);
      if (visible) {
        // Cells are large, so LOD on the distance to the cell's nearest edge
        // would keep almost everything high; use the centre with half-cell bias.
        const centreD = Math.hypot(x - c.cx, z - c.cz) - CELL * 0.35;
        this.applyLod(c, centreD < this.highDistance);
      }
    }
  }
}
