import type { IslandConfig } from '../../config/world/island';
import type { ZoneConfig } from '../../config/world/zones';
import type { RoadConfig } from '../../config/world/roads';
import { SimplexNoise2D } from '../../utils/noise';
import { closestOnSegment, smoothstep } from '../../utils/math';

export type SurfaceKind = 'snow' | 'road' | 'pad' | 'rock' | 'shore';

export interface SurfaceInfo {
  kind: SurfaceKind;
  roadWeight: number;
  padWeight: number;
}

interface PreparedRoad {
  config: RoadConfig;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  halfWidth: number;
  shoulder: number;
}

/**
 * Deterministic procedural height function for the entire island.
 *
 * This is the single source of truth for ground height: render meshes,
 * the physics heightfield, vegetation scattering, AI and structure placement
 * all sample it, so they always agree. Replacing it with an authored
 * heightmap only requires implementing `heightAt` from image data.
 */
export class TerrainHeightSampler {
  private readonly noise: SimplexNoise2D;
  private readonly warp: SimplexNoise2D;
  private readonly roads: PreparedRoad[];
  private readonly pads: readonly ZoneConfig[];

  constructor(
    readonly island: IslandConfig,
    zones: readonly ZoneConfig[],
    roads: readonly RoadConfig[],
  ) {
    this.noise = new SimplexNoise2D(island.seed);
    this.warp = new SimplexNoise2D(island.seed + 101);
    this.pads = zones.filter((z) => z.padRadius > 0);
    this.roads = roads.map((r) => {
      const halfWidth = r.width / 2;
      const shoulder = r.width * 0.9 + 4;
      const pad = halfWidth + shoulder;
      const xs = r.points.map((p) => p[0]);
      const zs = r.points.map((p) => p[1]);
      return {
        config: r,
        halfWidth,
        shoulder,
        minX: Math.min(...xs) - pad,
        maxX: Math.max(...xs) + pad,
        minZ: Math.min(...zs) - pad,
        maxZ: Math.max(...zs) + pad,
      };
    });
  }

  /** 0 at sea, 1 inland. Coastline is domain-warped for irregular bays and headlands. */
  landMask(x: number, z: number): number {
    const I = this.island;
    const wx = x + this.warp.fbm(x * 0.0016, z * 0.0016, 3) * 160;
    const wz = z + this.warp.fbm(x * 0.0016 + 40, z * 0.0016 - 17, 3) * 160;
    const r = Math.hypot(wx, wz) / I.coastRadius;
    const d = r + this.noise.fbm(x * 0.0021, z * 0.0021, 4) * I.coastNoise;
    return smoothstep(1.02, 0.8, d);
  }

  /** Natural terrain without zone pads or roads. `detail` adds small snow drifts. */
  naturalHeight(x: number, z: number, detail = true): number {
    const I = this.island;
    const land = this.landMask(x, z);
    if (land <= 0) return I.seaFloor;
    const n = this.noise;
    let h = I.landBaseHeight + n.fbm(x * 0.0011, z * 0.0011, 3) * 10;
    h += n.fbm(x * I.hillScale, z * I.hillScale, 5) * I.hillHeight;
    for (const m of I.mountains) {
      const dx = (x - m.x) / (m.stretchX ?? 1);
      const dz = (z - m.z) / (m.stretchZ ?? 1);
      const dist = Math.hypot(dx, dz) / m.radius;
      if (dist >= 1) continue;
      const t = 1 - dist;
      const mask = Math.pow(t * t * (3 - 2 * t), 1.3);
      const ridge = n.ridged(x * 0.0032 + m.x, z * 0.0032 + m.z, 6);
      h += mask * m.height * (0.45 + 0.75 * ridge);
    }
    if (detail) h += n.fbm(x * 0.045, z * 0.045, 3) * I.detailHeight;
    // Blend land into sea floor across the coastal shelf.
    return I.seaFloor + (h - I.seaFloor) * land;
  }

  private padBlend(x: number, z: number, h: number): { h: number; w: number } {
    let wMax = 0;
    for (const p of this.pads) {
      const d = Math.hypot(x - p.x, z - p.z);
      const reach = p.padRadius + p.padFalloff;
      if (d > reach + 30) continue;
      const wobble = this.warp.noise(x * 0.012, z * 0.012) * 18;
      const w = 1 - smoothstep(p.padRadius, reach, d + wobble);
      if (w > 0) {
        h = h + (p.padHeight - h) * w;
        wMax = Math.max(wMax, w);
      }
    }
    return { h, w: wMax };
  }

  /** Returns road weight [0,1] and the road's centre-line height at the nearest point. */
  roadInfluence(x: number, z: number): { w: number; centerH: number } {
    let best = 0;
    let centerH = 0;
    for (const r of this.roads) {
      if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
      const pts = r.config.points;
      let bestD2 = Infinity;
      let cx = 0;
      let cz = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i]!;
        const b = pts[i + 1]!;
        const c = closestOnSegment(x, z, a[0], a[1], b[0], b[1]);
        if (c.dist2 < bestD2) {
          bestD2 = c.dist2;
          cx = c.x;
          cz = c.z;
        }
      }
      const d = Math.sqrt(bestD2);
      const w = 1 - smoothstep(r.halfWidth, r.halfWidth + r.shoulder, d);
      if (w > best) {
        best = w;
        centerH = this.padBlend(cx, cz, this.naturalHeight(cx, cz, false)).h;
      }
    }
    return { w: best, centerH };
  }

  /** Final ground height at world (x, z). */
  heightAt(x: number, z: number): number {
    return this.sample(x, z).h;
  }

  /** Height plus the road / pad weights used to paint the surface. */
  sample(x: number, z: number): { h: number; roadW: number; padW: number } {
    const natural = this.naturalHeight(x, z, false);
    const pad = this.padBlend(x, z, natural);
    let h = pad.h;
    const road = this.roadInfluence(x, z);
    if (road.w > 0) h += (road.centerH - h) * road.w;
    // Snow drift detail, suppressed on built surfaces.
    const flat = Math.max(pad.w, road.w);
    const land = this.landMask(x, z);
    h += this.noise.fbm(x * 0.045, z * 0.045, 3) * this.island.detailHeight * (1 - flat) * land;
    return { h, roadW: road.w, padW: pad.w };
  }

  /** Low-frequency noise exposed for surface variation (vegetation density, colour). */
  variation(x: number, z: number, scale = 0.01): number {
    return this.warp.fbm(x * scale, z * scale, 3);
  }

  /** Surface normal via central differences. */
  normalAt(x: number, z: number, eps = 1): { x: number; y: number; z: number } {
    const hl = this.heightAt(x - eps, z);
    const hr = this.heightAt(x + eps, z);
    const hd = this.heightAt(x, z - eps);
    const hu = this.heightAt(x, z + eps);
    const nx = hl - hr;
    const nz = hd - hu;
    const ny = 2 * eps;
    const len = Math.hypot(nx, ny, nz);
    return { x: nx / len, y: ny / len, z: nz / len };
  }

  surfaceAt(x: number, z: number, h?: number, normalY?: number): SurfaceInfo {
    const height = h ?? this.heightAt(x, z);
    const ny = normalY ?? this.normalAt(x, z).y;
    const road = this.roadInfluence(x, z).w;
    let pad = 0;
    for (const p of this.pads) {
      const d = Math.hypot(x - p.x, z - p.z);
      pad = Math.max(pad, 1 - smoothstep(p.padRadius * 0.85, p.padRadius, d));
    }
    let kind: SurfaceKind = 'snow';
    if (road > 0.5) kind = 'road';
    else if (pad > 0.5) kind = 'pad';
    else if (ny < 0.72) kind = 'rock';
    else if (height < 1.6) kind = 'shore';
    return { kind, roadWeight: road, padWeight: pad };
  }
}
