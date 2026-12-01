import * as THREE from 'three';
import type { IslandConfig } from '../../config/world/island';
import type { TerrainHeightSampler } from './TerrainHeightSampler';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildChunkGeometry } from './TerrainChunk';

/** Chunks per side merged into one far-distance "super chunk" draw call. */
const BLOCK = 4;

interface Block {
  chunks: Chunk[];
  mesh: THREE.Mesh | null;
  shown: boolean;
}

interface Chunk {
  key: string;
  originX: number;
  originZ: number;
  centerX: number;
  centerZ: number;
  lods: Array<THREE.Mesh | null>;
  active: number;
  desired: number;
  /** True while represented by its block's merged far mesh. */
  merged: boolean;
}

/**
 * Chunked, multi-LOD terrain with time-sliced streaming.
 *
 * - The island is divided into square chunks (config.terrain.chunkSize).
 * - Each chunk has up to N LOD meshes, generated lazily on demand from the
 *   height sampler and cached; high-detail LODs far from the viewer are evicted.
 * - Generation is budgeted per frame so streaming never causes long stalls.
 * This is the foundation of world streaming: other systems (vegetation,
 * zone content) follow the same "desired state by distance" pattern.
 */
export class TerrainSystem {
  readonly group = new THREE.Group();
  private readonly chunks: Chunk[] = [];
  private lodDistances: number[];
  private readonly queue: Array<{ chunk: Chunk; lod: number }> = [];
  private readonly queued = new Set<string>();
  private readonly blocks = new Map<string, Block>();
  builtMeshes = 0;

  constructor(
    private readonly sampler: TerrainHeightSampler,
    private readonly config: IslandConfig,
    private readonly material: THREE.Material,
    lodScale: number,
  ) {
    this.group.name = 'terrain';
    this.lodDistances = config.terrain.lodDistances.map((d) => d * lodScale);
    const size = config.terrain.chunkSize;
    const half = config.halfSize;
    for (let oz = -half; oz < half; oz += size) {
      for (let ox = -half; ox < half; ox += size) {
        const cx = ox + size / 2;
        const cz = oz + size / 2;
        if (Math.hypot(cx, cz) > config.terrain.generationRadius) continue;
        if (!this.chunkHasLand(ox, oz, size)) continue;
        this.chunks.push({
          key: `${ox},${oz}`, originX: ox, originZ: oz, centerX: cx, centerZ: cz,
          lods: config.terrain.lodSegments.map(() => null), active: -1, desired: -1, merged: false,
        });
        const bkey = `${Math.floor((ox + half) / (size * BLOCK))},${Math.floor((oz + half) / (size * BLOCK))}`;
        let block = this.blocks.get(bkey);
        if (!block) {
          block = { chunks: [], mesh: null, shown: false };
          this.blocks.set(bkey, block);
        }
        block.chunks.push(this.chunks[this.chunks.length - 1]!);
      }
    }
  }

  get chunkCount(): number {
    return this.chunks.length;
  }

  setLodScale(scale: number): void {
    this.lodDistances = this.config.terrain.lodDistances.map((d) => d * scale);
  }

  private chunkHasLand(ox: number, oz: number, size: number): boolean {
    for (let j = 0; j <= 4; j++) {
      for (let i = 0; i <= 4; i++) {
        if (this.sampler.naturalHeight(ox + (i / 4) * size, oz + (j / 4) * size, false) > -14) return true;
      }
    }
    return false;
  }

  private lodFor(chunk: Chunk, x: number, z: number): number {
    // Distance to chunk bounds rather than centre gives seamless near detail.
    const half = this.config.terrain.chunkSize / 2;
    const dx = Math.max(Math.abs(x - chunk.centerX) - half, 0);
    const dz = Math.max(Math.abs(z - chunk.centerZ) - half, 0);
    const d = Math.hypot(dx, dz);
    for (let i = 0; i < this.lodDistances.length; i++) if (d < this.lodDistances[i]!) return i;
    return this.lodDistances.length;
  }

  private build(chunk: Chunk, lod: number): THREE.Mesh {
    const segs = this.config.terrain.lodSegments[lod]!;
    const geo = buildChunkGeometry(this.sampler, chunk.originX, chunk.originZ, this.config.terrain.chunkSize, segs);
    const m = new THREE.Mesh(geo, this.material);
    m.name = `terrain:${chunk.key}:lod${lod}`;
    m.receiveShadow = true;
    m.castShadow = lod === 0;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    chunk.lods[lod] = m;
    this.builtMeshes++;
    return m;
  }

  private hide(chunk: Chunk): void {
    const prev = chunk.active >= 0 ? chunk.lods[chunk.active] : null;
    if (prev) this.group.remove(prev);
    chunk.active = -1;
  }

  /**
   * Far blocks whose chunks all want the lowest LOD render as one merged mesh.
   * Cuts ~100 distant draw calls (and their shadow-pass checks) to ~10.
   */
  private updateBlocks(): void {
    const lowest = this.config.terrain.lodSegments.length - 1;
    for (const block of this.blocks.values()) {
      const allFar = block.chunks.every((c) => c.desired >= lowest && c.lods[lowest]);
      if (allFar) {
        if (!block.mesh) {
          const merged = mergeGeometries(block.chunks.map((c) => c.lods[lowest]!.geometry), false);
          if (!merged) continue;
          merged.computeBoundingSphere();
          block.mesh = new THREE.Mesh(merged, this.material);
          block.mesh.name = 'terrain:block';
          block.mesh.receiveShadow = true;
          block.mesh.matrixAutoUpdate = false;
        }
        if (!block.shown) {
          this.group.add(block.mesh);
          block.shown = true;
        }
        for (const c of block.chunks) {
          if (!c.merged) this.hide(c);
          c.merged = true;
        }
      } else {
        if (block.shown && block.mesh) this.group.remove(block.mesh);
        block.shown = false;
        for (const c of block.chunks) c.merged = false;
      }
    }
  }

  private show(chunk: Chunk, lod: number): void {
    if (chunk.merged) return;
    if (chunk.active === lod) return;
    const prev = chunk.active >= 0 ? chunk.lods[chunk.active] : null;
    if (prev) this.group.remove(prev);
    const next = chunk.lods[lod];
    if (next) this.group.add(next);
    chunk.active = lod;
  }

  /** Synchronously prepare the terrain around a point (used during loading). */
  prepareAround(x: number, z: number, onProgress?: (fraction: number) => void): void {
    const lowest = this.config.terrain.lodSegments.length - 1;
    let done = 0;
    for (const c of this.chunks) {
      const lod = this.lodFor(c, x, z);
      if (!c.lods[lowest]) this.build(c, lowest);
      if (lod < lowest && !c.lods[lod]) this.build(c, lod);
      this.show(c, c.lods[lod] ? lod : lowest);
      c.desired = lod;
      onProgress?.(++done / this.chunks.length);
    }
    this.updateBlocks();
  }

  /** Per-frame streaming update. `budgetMs` caps time spent generating. */
  update(viewX: number, viewZ: number, budgetMs = 3): void {
    for (const c of this.chunks) c.desired = this.lodFor(c, viewX, viewZ);
    this.updateBlocks();
    for (const c of this.chunks) {
      const lod = c.desired;
      if (c.merged) {
        // Represented by the block mesh; nothing to show or queue.
      } else if (c.lods[lod]) {
        this.show(c, lod);
      } else {
        const key = `${c.key}:${lod}`;
        if (!this.queued.has(key)) {
          this.queued.add(key);
          this.queue.push({ chunk: c, lod });
        }
      }
      // Evict high-detail meshes far outside their range.
      for (let l = 0; l < c.lods.length - 1; l++) {
        const m = c.lods[l];
        if (m && l < lod - 1 && c.active !== l) {
          m.geometry.dispose();
          c.lods[l] = null;
        }
      }
    }
    if (this.queue.length === 0) return;
    // Nearest first.
    this.queue.sort(
      (a, b) =>
        Math.hypot(a.chunk.centerX - viewX, a.chunk.centerZ - viewZ) -
        Math.hypot(b.chunk.centerX - viewX, b.chunk.centerZ - viewZ),
    );
    const start = performance.now();
    while (this.queue.length > 0 && performance.now() - start < budgetMs) {
      const job = this.queue.shift()!;
      this.queued.delete(`${job.chunk.key}:${job.lod}`);
      if (job.chunk.desired !== job.lod || job.chunk.lods[job.lod]) continue;
      this.build(job.chunk, job.lod);
      this.show(job.chunk, job.lod);
    }
  }

  get pendingJobs(): number {
    return this.queue.length;
  }

  dispose(): void {
    for (const c of this.chunks) for (const m of c.lods) m?.geometry.dispose();
    for (const b of this.blocks.values()) b.mesh?.geometry.dispose();
  }
}
