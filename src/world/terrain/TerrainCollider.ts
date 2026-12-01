import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../../core/PhysicsWorld';
import type { TerrainHeightSampler } from './TerrainHeightSampler';

export interface ColliderStreamingConfig {
  tileSize: number;
  cellSize: number;
  loadRadius: number;
  unloadRadius: number;
}

interface Tile {
  ix: number;
  iz: number;
  cx: number;
  cz: number;
  collider: RAPIER.Collider | null;
  pinned: boolean;
}

/**
 * Streams Rapier heightfield tiles around the player across the whole island.
 * Tiles share edge samples so neighbouring tiles join seamlessly; each tile
 * samples the terrain function on the LOD0 grid so collision equals visuals.
 * Building is budgeted per frame; `ensureAround` builds synchronously (load,
 * teleport, checkpoint restore).
 */
export class TerrainColliderStreamer {
  private readonly tiles = new Map<string, Tile>();
  private readonly n: number;
  loadedCount = 0;

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly sampler: TerrainHeightSampler,
    private readonly cfg: ColliderStreamingConfig,
    private readonly halfSize: number,
  ) {
    this.n = Math.round(cfg.tileSize / cfg.cellSize);
  }

  private tile(ix: number, iz: number): Tile {
    const key = `${ix},${iz}`;
    let t = this.tiles.get(key);
    if (!t) {
      const s = this.cfg.tileSize;
      t = { ix, iz, cx: -this.halfSize + (ix + 0.5) * s, cz: -this.halfSize + (iz + 0.5) * s, collider: null, pinned: false };
      this.tiles.set(key, t);
    }
    return t;
  }

  private tilesWithin(x: number, z: number, r: number): Tile[] {
    const s = this.cfg.tileSize;
    const out: Tile[] = [];
    const maxIndex = Math.ceil((this.halfSize * 2) / s) - 1;
    const i0 = Math.max(0, Math.floor((x - r + this.halfSize) / s));
    const i1 = Math.min(maxIndex, Math.floor((x + r + this.halfSize) / s));
    const j0 = Math.max(0, Math.floor((z - r + this.halfSize) / s));
    const j1 = Math.min(maxIndex, Math.floor((z + r + this.halfSize) / s));
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const t = this.tile(i, j);
        const dx = Math.max(Math.abs(x - t.cx) - s / 2, 0);
        const dz = Math.max(Math.abs(z - t.cz) - s / 2, 0);
        if (dx * dx + dz * dz <= r * r) out.push(t);
      }
    }
    return out;
  }

  private build(t: Tile): void {
    const { cellSize: c, tileSize: s } = this.cfg;
    const n = this.n;
    const ox = t.cx - s / 2;
    const oz = t.cz - s / 2;
    const heights = new Float32Array((n + 1) * (n + 1));
    for (let xi = 0; xi <= n; xi++) {
      for (let zi = 0; zi <= n; zi++) heights[zi + xi * (n + 1)] = this.sampler.heightAt(ox + xi * c, oz + zi * c);
    }
    t.collider = this.physics.addHeightfield(new THREE.Vector3(t.cx, 0, t.cz), n, n, heights, s, s);
    this.loadedCount++;
  }

  private release(t: Tile): void {
    if (!t.collider) return;
    this.physics.removeCollider(t.collider);
    t.collider = null;
    this.loadedCount--;
  }

  /** Keep tiles within `radius` of a point loaded permanently. */
  pin(x: number, z: number, radius: number): void {
    for (const t of this.tilesWithin(x, z, radius)) {
      t.pinned = true;
      if (!t.collider) this.build(t);
    }
  }

  /** Synchronously guarantee collision around a point. */
  ensureAround(x: number, z: number, radius = this.cfg.loadRadius): void {
    for (const t of this.tilesWithin(x, z, radius)) if (!t.collider) this.build(t);
  }

  update(x: number, z: number, budgetMs = 6): void {
    // Nearest missing tile first, always at least one per frame when needed.
    const wanted = this.tilesWithin(x, z, this.cfg.loadRadius)
      .filter((t) => !t.collider)
      .sort((a, b) => Math.hypot(a.cx - x, a.cz - z) - Math.hypot(b.cx - x, b.cz - z));
    const start = performance.now();
    for (const t of wanted) {
      this.build(t);
      if (performance.now() - start > budgetMs) break;
    }
    const s = this.cfg.tileSize;
    for (const t of this.tiles.values()) {
      if (!t.collider || t.pinned) continue;
      const dx = Math.max(Math.abs(x - t.cx) - s / 2, 0);
      const dz = Math.max(Math.abs(z - t.cz) - s / 2, 0);
      if (dx * dx + dz * dz > this.cfg.unloadRadius * this.cfg.unloadRadius) this.release(t);
    }
  }
}
