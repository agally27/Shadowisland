import * as THREE from 'three';
import type { TerrainHeightSampler } from '../terrain/TerrainHeightSampler';
import type { PhysicsWorld } from '../../core/PhysicsWorld';
import type { MaterialLibrary } from '../../rendering/MaterialLibrary';
import {
  createCragGeometry, createPineGeometry, createRockGeometry, getBranchTexture, patchSpruceCards, SPRUCE_VARIANTS, type PineGeometry,
} from './TreeFactory';
import { SNOW_COVER_UNIFORMS } from '../../rendering/SnowCover';
import { hash2, SeededRandom } from '../../utils/random';
import { smoothstep } from '../../utils/math';

const CELL = 256;
const TREE_SPACING = 4.6;
/** Keeps per-area odds on open ground tied to the old 6.5 m grid while letting forests pack tighter. */
const SPACING_SCALE = (TREE_SPACING / 6.5) ** 2;
const VARIANTS = SPRUCE_VARIANTS;

interface Cell {
  ix: number;
  iz: number;
  cx: number;
  cz: number;
  built: boolean;
  group: THREE.Group | null;
  /** Far LOD, one InstancedMesh per variant (all trees of the cell). */
  low: THREE.InstancedMesh[];
  /** Per variant: original instance matrices and whether each is currently promoted to high LOD. */
  trees: Array<{ matrices: THREE.Matrix4[]; promoted: Uint8Array }>;
}

/** Max simultaneously promoted (full-detail) trees per variant. */
const HIGH_CAPACITY = 4000;
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** Deterministic per-tree brightness variation (same for both LODs). */
function treeTint(x: number, z: number, out: THREE.Color): THREE.Color {
  const v = hash2(Math.round(x), Math.round(z), 5);
  return out.setRGB(0.82 + v * 0.3, 0.85 + v * 0.25, 0.85 + v * 0.22);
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
  private readonly treeGeo: { high: PineGeometry[]; low: PineGeometry[] };
  private readonly cardMaterial: THREE.MeshStandardMaterial;
  private readonly cardDepth: THREE.MeshDepthMaterial;
  private readonly rockGeo: THREE.BufferGeometry;
  private readonly cragGeo: THREE.BufferGeometry;
  private readonly treeMaterial: THREE.MeshStandardMaterial;
  private readonly windUniforms = { uTime: { value: 0 }, uWind: { value: 0.5 } };
  private drawDistance = 900;
  private highDistance = 150;
  /** Full-detail trees near the viewer, shared across cells (core + cards per variant). */
  private readonly near: Array<{ core: THREE.InstancedMesh; cards: THREE.InstancedMesh }> = [];
  private readonly lastNearOrigin = new THREE.Vector2(Infinity, Infinity);
  private readonly promotedCells = new Set<Cell>();
  nearTreeCount = 0;
  private readonly tint = new THREE.Color();
  treeCount = 0;
  /** Island-wide forest density multiplier (IslandConfig.forestDensity). */
  private readonly density: number;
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
    /** Exclusion for rocks and crags (defaults to the tree exclusion). */
    private readonly rockExclusion: (x: number, z: number) => boolean = exclusion,
  ) {
    this.group.name = 'vegetation';
    this.density = sampler.island.forestDensity ?? 1;
    this.treeGeo = {
      high: Array.from({ length: VARIANTS }, (_, i) => createPineGeometry(seed + i * 17, 'high', i)),
      low: Array.from({ length: VARIANTS }, (_, i) => createPineGeometry(seed + i * 17, 'low', i)),
    };
    this.rockGeo = createRockGeometry(seed + 3);
    this.cragGeo = createCragGeometry(seed + 4);
    this.treeMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
    this.treeMaterial.name = 'pine';
    const branch = getBranchTexture();
    this.cardMaterial = new THREE.MeshStandardMaterial({
      map: branch, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.9, metalness: 0,
    });
    this.cardMaterial.name = 'pine-branches';
    // Alpha-tested shadow casting so branch cards cast branch-shaped shadows.
    this.cardDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: branch, alphaTest: 0.42 });
    const uniforms = this.windUniforms;
    const sway = (shader: THREE.WebGLProgramParametersWithUniforms) => {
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
    this.treeMaterial.onBeforeCompile = sway;
    this.cardMaterial.onBeforeCompile = (shader) => {
      sway(shader);
      patchSpruceCards(shader, SNOW_COVER_UNIFORMS.uSnowAmount);
    };

    for (let v = 0; v < VARIANTS; v++) {
      const core = new THREE.InstancedMesh(this.treeGeo.high[v]!.core, this.treeMaterial, HIGH_CAPACITY);
      const cards = new THREE.InstancedMesh(this.treeGeo.high[v]!.cards!, this.cardMaterial, HIGH_CAPACITY);
      cards.customDepthMaterial = this.cardDepth;
      for (const m of [core, cards]) {
        m.count = 0;
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false; // bounds change every rebuild; the set is small and always nearby
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.name = 'trees:near';
        this.group.add(m);
      }
      this.near.push({ core, cards });
    }

    const n = Math.ceil((halfSize * 2) / CELL);
    for (let iz = 0; iz < n; iz++) {
      for (let ix = 0; ix < n; ix++) {
        const cx = -halfSize + (ix + 0.5) * CELL;
        const cz = -halfSize + (iz + 0.5) * CELL;
        if (sampler.landMask(cx, cz) <= 0 && Math.hypot(cx, cz) > 900) continue;
        this.cells.push({ ix, iz, cx, cz, built: false, group: null, low: [], trees: [] });
      }
    }
  }

  setDistances(drawDistance: number, highDistance: number): void {
    this.drawDistance = drawDistance;
    this.highDistance = highDistance;
    this.lastNearOrigin.set(Infinity, Infinity);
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
    const b = this.colliderBounds;

    for (let gz = 0; gz < CELL; gz += TREE_SPACING) {
      for (let gx = 0; gx < CELL; gx += TREE_SPACING) {
        const x = ox + gx + rng.range(-0.45, 0.45) * TREE_SPACING;
        const z = oz + gz + rng.range(-0.45, 0.45) * TREE_SPACING;
        const forest = smoothstep(-0.32, 0.22, this.sampler.variation(x, z, 0.0055));
        const roll = rng.next();
        const boost = this.sampler.forestAt(x, z);
        // Dense stands: in configured forests the noise mask matters much less.
        const cover = boost > 1.05 ? Math.max(forest, 0.55) : forest;
        if (roll > (cover * 0.8 + 0.03) * this.density * boost * SPACING_SCALE) continue;
        const s = this.sampler.sample(x, z);
        if (s.h < 2.5 || s.h > 215 || s.roadW > 0.02 || s.padW > 0.08) continue;
        if (this.exclusion(x, z)) continue;
        const nrm = this.sampler.normalAt(x, z, 1.5);
        // Spruce cling to steeper ground inside the dense forests.
        if (nrm.y < (boost > 1.05 ? 0.76 : 0.82)) continue;
        const height = rng.range(7, 17) * (0.75 + forest * 0.35);
        const width = height * rng.range(0.88, 1.12);
        // Slight lean, as wind and soil creep leave real trees.
        q.setFromEuler(new THREE.Euler(rng.range(-0.04, 0.04), rng.next() * Math.PI * 2, rng.range(-0.04, 0.04)));
        const m = new THREE.Matrix4().compose(new THREE.Vector3(x, s.h - 0.3, z), q, new THREE.Vector3(width, height, width));
        perVariant[rng.int(0, VARIANTS - 1)]!.push(m);
        if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) {
          this.physics.addStaticShape({
            shape: 'cylinder',
            size: new THREE.Vector3(Math.max(0.28, width * 0.024), 2.5, 0),
            position: new THREE.Vector3(x, s.h + 2.2, z),
          });
          // Dense lower canopy hides an operative from AI sight (but is walk-through).
          const canopyTop = height * 0.68;
          const halfH = Math.max(0.5, (canopyTop - 0.9) / 2);
          this.physics.addOccluder('cylinder', new THREE.Vector3(width * 0.13, halfH, 0), new THREE.Vector3(x, s.h + 0.9 + halfH, z));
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
      if (s.h < 1 || s.roadW > 0.02 || s.padW > 0.3 || this.rockExclusion(x, z)) continue;
      const size = 0.5 + Math.pow(rng.next(), 2.5) * 3.2;
      // Keep boulders (and their colliders) off footpaths and roads.
      if (s.roadDist < s.roadHalfWidth + size * 1.2 + 0.6) continue;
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

    // Outcrops and crags on slopes, ridges and wind-scoured ground.
    const crags: THREE.Matrix4[] = [];
    for (let k = 0; k < 34; k++) {
      const x = ox + rng.next() * CELL;
      const z = oz + rng.next() * CELL;
      const s = this.sampler.sample(x, z);
      if (s.h < 1.5 || s.roadW > 0.02 || s.padW > 0.05 || this.rockExclusion(x, z)) continue;
      const nrm = this.sampler.normalAt(x, z, 3);
      const scoured = this.sampler.variation(x, z, 0.028);
      const want = (nrm.y < 0.95 && nrm.y > 0.6) || scoured > 0.35 || s.h > 110;
      if (!want || rng.next() > 0.6) continue;
      const cluster = rng.int(1, 3);
      for (let i = 0; i < cluster; i++) {
        const size = rng.range(1.6, 6.5) * (i === 0 ? 1 : 0.55) * (s.h > 110 ? 1.4 : 1);
        const px = x + rng.range(-1, 1) * size * i;
        const pz = z + rng.range(-1, 1) * size * i;
        const ps = this.sampler.sample(px, pz);
        // Every member of the cluster stays clear of paths, not just its centre.
        if (ps.roadW > 0.02 || ps.roadDist < ps.roadHalfWidth + size * 0.9 + 0.6) continue;
        const py = ps.h;
        q.setFromEuler(new THREE.Euler(rng.range(-0.15, 0.15), rng.next() * Math.PI * 2, rng.range(-0.15, 0.15)));
        crags.push(new THREE.Matrix4().compose(new THREE.Vector3(px, py - size * 0.35, pz), q, new THREE.Vector3(size * rng.range(0.9, 1.5), size, size * rng.range(0.8, 1.2))));
        if (size > 1.2) {
          this.physics.addStaticShape({
            shape: 'cylinder',
            size: new THREE.Vector3(size * 0.8, size * 0.55, 0),
            position: new THREE.Vector3(px, py + size * 0.1, pz),
          });
          this.colliderCount++;
        }
      }
    }

    const group = new THREE.Group();
    group.name = `veg:${c.ix},${c.iz}`;
    const tint = new THREE.Color();
    const makeInst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], shadow: boolean) => {
      const inst = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((m, i) => {
        inst.setMatrixAt(i, m);
        inst.setColorAt(i, treeTint(m.elements[12]!, m.elements[14]!, tint));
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
      this.treeCount += list.length;
      const low = makeInst(this.treeGeo.low[v]!.core, this.treeMaterial, list, false);
      low.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      c.low.push(low);
      c.trees.push({ matrices: list, promoted: new Uint8Array(list.length) });
    }
    if (rocks.length) makeInst(this.rockGeo, this.materials.get('rock'), rocks, true);
    if (crags.length) makeInst(this.cragGeo, this.materials.get('rock'), crags, true);
    c.group = group;
    this.lastNearOrigin.set(Infinity, Infinity); // new trees may need promoting
  }

  /**
   * Per-tree LOD: trees within `highDistance` are copied into the shared
   * full-detail instanced meshes and zero-scaled in their cell's far mesh.
   * Rebuilt only when the viewer has moved a few metres.
   */
  private updateNearTrees(x: number, z: number): void {
    if (Math.hypot(x - this.lastNearOrigin.x, z - this.lastNearOrigin.y) < 6) return;
    this.lastNearOrigin.set(x, z);
    const counts = new Array<number>(VARIANTS).fill(0);
    const r2 = this.highDistance * this.highDistance;
    const touched = new Set<Cell>();
    for (const c of this.cells) {
      if (!c.built || this.cellDistance(c, x, z) > this.highDistance) continue;
      touched.add(c);
    }
    for (const c of new Set([...touched, ...this.promotedCells])) {
      let any = false;
      c.trees.forEach((t, v) => {
        let dirty = false;
        const low = c.low[v]!;
        for (let i = 0; i < t.matrices.length; i++) {
          const e = t.matrices[i]!.elements;
          const dx = e[12]! - x;
          const dz = e[14]! - z;
          const near = touched.has(c) && dx * dx + dz * dz < r2 && counts[v]! < HIGH_CAPACITY;
          if (near) {
            const n = this.near[v]!;
            n.core.setMatrixAt(counts[v]!, t.matrices[i]!);
            n.cards.setMatrixAt(counts[v]!, t.matrices[i]!);
            treeTint(e[12]!, e[14]!, this.tint);
            n.core.setColorAt(counts[v]!, this.tint);
            n.cards.setColorAt(counts[v]!, this.tint);
            counts[v]!++;
            any = true;
            if (!t.promoted[i]) {
              t.promoted[i] = 1;
              low.setMatrixAt(i, ZERO);
              dirty = true;
            }
          } else if (t.promoted[i]) {
            t.promoted[i] = 0;
            low.setMatrixAt(i, t.matrices[i]!);
            dirty = true;
          }
        }
        if (dirty) low.instanceMatrix.needsUpdate = true;
      });
      if (any) this.promotedCells.add(c);
      else this.promotedCells.delete(c);
    }
    this.nearTreeCount = 0;
    this.near.forEach((n, v) => {
      n.core.count = counts[v]!;
      n.cards.count = counts[v]!;
      n.core.instanceMatrix.needsUpdate = true;
      n.cards.instanceMatrix.needsUpdate = true;
      if (n.core.instanceColor) n.core.instanceColor.needsUpdate = true;
      if (n.cards.instanceColor) n.cards.instanceColor.needsUpdate = true;
      this.nearTreeCount += counts[v]!;
    });
  }

  /** Build all cells within the draw distance synchronously (loading). */
  prepareAround(x: number, z: number): void {
    for (const c of this.cells) {
      if (this.cellDistance(c, x, z) < this.drawDistance) this.ensureBuilt(c);
    }
    this.update(0, x, z, Infinity);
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
    }
    this.updateNearTrees(x, z);
  }
}
