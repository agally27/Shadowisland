import type { IslandConfig } from '../../config/world/island';
import type { ZoneConfig } from '../../config/world/zones';
import type { RoadConfig } from '../../config/world/roads';
import { SimplexNoise2D } from '../../utils/noise';
import { closestOnSegment, sdPolygon, smoothstep } from '../../utils/math';

export type SurfaceKind = 'snow' | 'road' | 'pad' | 'rock' | 'shore';

export interface SurfaceInfo {
  kind: SurfaceKind;
  roadWeight: number;
  padWeight: number;
}

/** A road after spline smoothing and vertical grading (cut & fill). */
export interface PreparedRoad {
  config: RoadConfig;
  halfWidth: number;
  shoulder: number;
  /** Dense centre-line points [x, z] and graded heights. */
  xs: Float32Array;
  zs: Float32Array;
  hs: Float32Array;
}

const ROAD_GRID = 64;
const ROAD_STEP = 6;
const MAX_ROAD_GRADE = 0.11;

/** Uniform Catmull-Rom subdivision of a polyline (winding, smooth roads). */
function splineSubdivide(points: ReadonlyArray<readonly [number, number]>, step: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const n = points.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(n - 1, i + 2)]!;
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(1, Math.ceil(len / step));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  const last = points[n - 1]!;
  out.push([last[0], last[1]]);
  return out;
}

/**
 * Deterministic procedural height function for the entire island.
 *
 * Single source of truth for ground height: render meshes, physics tiles,
 * vegetation, structures, AI and camera all sample it, so they always agree.
 * Layers: domain-warped coastline (with cliff and beach stretches, rocky
 * shore detail and offshore sea stacks) → base plateau + hills → ridged
 * mountain ranges → carved valleys → zone pads → graded roads → snow drifts.
 * Replacing it with an authored heightmap only requires implementing `sample`.
 */
export class TerrainHeightSampler {
  private readonly noise: SimplexNoise2D;
  private readonly warp: SimplexNoise2D;
  private readonly detail: SimplexNoise2D;
  readonly roads: PreparedRoad[];
  private readonly roadGrid = new Map<string, Array<{ road: number; seg: number }>>();
  private readonly pads: readonly ZoneConfig[];

  constructor(
    readonly island: IslandConfig,
    zones: readonly ZoneConfig[],
    roads: readonly RoadConfig[],
  ) {
    this.noise = new SimplexNoise2D(island.seed);
    this.warp = new SimplexNoise2D(island.seed + 101);
    this.detail = new SimplexNoise2D(island.seed + 202);
    this.pads = zones.filter((z) => z.padRadius > 0);
    this.roads = roads.map((r, ri) => this.prepareRoad(r, ri));
  }

  // ------------------------------------------------------------------ roads
  private prepareRoad(r: RoadConfig, index: number): PreparedRoad {
    const pts = splineSubdivide(r.points, ROAD_STEP);
    const n = pts.length;
    const xs = new Float32Array(n);
    const zs = new Float32Array(n);
    let hs = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      xs[i] = pts[i]![0];
      zs[i] = pts[i]![1];
      hs[i] = Math.max(this.island.seaLevel + 1.2, this.padBlend(xs[i]!, zs[i]!, this.naturalHeight(xs[i]!, zs[i]!, false)).h);
    }
    // Smooth the longitudinal profile (cut through bumps, fill dips)...
    const start = hs[0]!;
    const end = hs[n - 1]!;
    for (let pass = 0; pass < 3; pass++) {
      const next = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let sum = 0;
        let cnt = 0;
        for (let k = -4; k <= 4; k++) {
          const j = Math.min(n - 1, Math.max(0, i + k));
          sum += hs[j]!;
          cnt++;
        }
        next[i] = sum / cnt;
      }
      hs = next;
    }
    // ...then keep endpoints on their pads and limit the grade both ways.
    hs[0] = start;
    hs[n - 1] = end;
    const grade = r.maxGrade ?? MAX_ROAD_GRADE;
    for (let i = 1; i < n; i++) {
      const d = Math.hypot(xs[i]! - xs[i - 1]!, zs[i]! - zs[i - 1]!) * grade;
      hs[i] = Math.min(Math.max(hs[i]!, hs[i - 1]! - d), hs[i - 1]! + d);
    }
    for (let i = n - 2; i >= 0; i--) {
      const d = Math.hypot(xs[i + 1]! - xs[i]!, zs[i + 1]! - zs[i]!) * grade;
      hs[i] = Math.min(Math.max(hs[i]!, hs[i + 1]! - d), hs[i + 1]! + d);
    }
    const halfWidth = r.width / 2;
    const shoulder = r.shoulder ?? (r.kind === 'path' ? 2.5 : r.width * 0.8 + 5);
    const reach = halfWidth + shoulder;
    // Spatial hash of segments for fast proximity queries.
    for (let i = 0; i < n - 1; i++) {
      const minX = Math.floor((Math.min(xs[i]!, xs[i + 1]!) - reach) / ROAD_GRID);
      const maxX = Math.floor((Math.max(xs[i]!, xs[i + 1]!) + reach) / ROAD_GRID);
      const minZ = Math.floor((Math.min(zs[i]!, zs[i + 1]!) - reach) / ROAD_GRID);
      const maxZ = Math.floor((Math.max(zs[i]!, zs[i + 1]!) + reach) / ROAD_GRID);
      for (let gx = minX; gx <= maxX; gx++) {
        for (let gz = minZ; gz <= maxZ; gz++) {
          const key = `${gx},${gz}`;
          let list = this.roadGrid.get(key);
          if (!list) {
            list = [];
            this.roadGrid.set(key, list);
          }
          list.push({ road: index, seg: i });
        }
      }
    }
    return { config: r, halfWidth, shoulder, xs, zs, hs };
  }

  // ------------------------------------------------------------- landforms
  /**
   * Outline mode: signed distance to the coastline (+ inside), with warped,
   * noisy edges so the shore reads as natural rock, not a polygon.
   */
  coastDistance(x: number, z: number): number {
    const I = this.island;
    if (!I.outline) return 0;
    const warp = this.warp.fbm(x * 0.006, z * 0.006, 3) * 26 + this.detail.fbm(x * 0.03, z * 0.03, 2) * 6;
    return sdPolygon(x, z, I.outline) + warp;
  }

  /** 0 at sea, 1 inland. Coastline is domain-warped for irregular bays and headlands. */
  landMask(x: number, z: number): number {
    const I = this.island;
    if (I.outline) return smoothstep(-4, 22, this.coastDistance(x, z));
    const wx = x + this.warp.fbm(x * 0.0016, z * 0.0016, 3) * 170;
    const wz = z + this.warp.fbm(x * 0.0016 + 40, z * 0.0016 - 17, 3) * 170;
    const r = Math.hypot(wx, wz) / I.coastRadius;
    const d = r + this.noise.fbm(x * 0.0021, z * 0.0021, 4) * I.coastNoise;
    return smoothstep(1.02, 0.8, d);
  }

  /** 0 = beach coast, 1 = cliff coast (varies along the shoreline). */
  private cliffFactor(x: number, z: number): number {
    const c = this.island.coast;
    const n = this.detail.fbm(x * 0.0035 + 11, z * 0.0035 - 7, 2);
    return smoothstep(0.5 - c.cliffiness, 0.75 - c.cliffiness, n * 0.5 + 0.5);
  }

  /** Beach blend (0..1) and the beach ramp slope at a point. */
  private beachAt(x: number, z: number): { w: number; slope: number } {
    let w = 0;
    let slope = 0.2;
    for (const b of this.island.beaches ?? []) {
      const d = Math.hypot(x - b.x, z - b.z);
      const bw = 1 - smoothstep(b.radius * 0.55, b.radius, d + this.warp.noise(x * 0.02, z * 0.02) * 14);
      if (bw > w) {
        w = bw;
        slope = b.slope;
      }
    }
    return { w, slope };
  }

  /**
   * Outline-mode natural height: inland base + rim hills + plateau, beaches
   * ramping gently from the waterline, cliffs elsewhere, shallows offshore.
   */
  private outlineHeight(x: number, z: number, detail: boolean): number {
    const I = this.island;
    const n = this.noise;
    const sd = this.coastDistance(x, z);
    if (sd < -420) return I.seaFloor;
    // Inland base and rolling ground.
    let H = I.landBaseHeight + n.fbm(x * I.hillScale, z * I.hillScale, 4) * I.hillHeight;
    for (const m of I.mountains) {
      const dx = (x - m.x) / (m.stretchX ?? 1);
      const dz = (z - m.z) / (m.stretchZ ?? 1);
      const dist = Math.hypot(dx, dz) / m.radius;
      if (dist >= 1) continue;
      const t = 1 - dist;
      const mask = Math.pow(t * t * (3 - 2 * t), 1.2);
      const ridge = n.ridged(x * 0.009 + m.x, z * 0.009 + m.z, 5);
      const crag = this.detail.ridged(x * 0.04 + m.z, z * 0.04 - m.x, 3);
      H += mask * m.height * (0.45 + 0.6 * ridge) + mask * 5 * crag;
    }
    // Plateau: the facility's broad, gently undulating upper ground.
    let plateauW = 0;
    if (I.plateau) {
      const p = sdPolygon(x, z, I.plateau.outline) + this.warp.noise(x * 0.01, z * 0.01) * 14;
      const w = smoothstep(-I.plateau.blend, 6, p);
      plateauW = w;
      if (w > 0) H += (I.plateau.height + n.fbm(x * 0.012, z * 0.012, 2) * 0.8 - H) * w;
    }
    // Crowns: raised rock tops that guarantee a height (the sniper vantage).
    for (const c of I.crowns ?? []) {
      const d = Math.hypot(x - c.x, z - c.z) + this.warp.noise(x * 0.05, z * 0.05) * 3;
      const t = 1 - smoothstep(c.radius, c.radius + c.blend, d);
      if (t <= 0) continue;
      // Convex shoulder: steep near the top, easing out into the ridge.
      const w = Math.sqrt(t);
      const top = c.height + n.fbm(x * 0.08, z * 0.08, 2) * 0.6;
      if (top > H) H += (top - H) * w;
      plateauW = Math.max(plateauW, t);
    }
    // Uneven ground off the plateau: hummocks, dips and wind-cut swales.
    if (I.undulation) {
      const u = this.detail.fbm(x * I.undulation.scale + 31, z * I.undulation.scale - 17, 3);
      H += u * I.undulation.height * (1 - plateauW * 0.85);
    }
    // Gullies: concave cuts from a beach up to the plateau edge.
    let gully = 0;
    for (const g of I.gullies ?? []) {
      const gx = g.to[0] - g.from[0];
      const gz = g.to[1] - g.from[1];
      const len2 = gx * gx + gz * gz;
      const u = Math.max(0, Math.min(1, ((x - g.from[0]) * gx + (z - g.from[1]) * gz) / len2));
      // Winding axis: offset sideways along the gully (zero at both ends).
      const len = Math.sqrt(len2);
      const wander = (g.meander ?? 0) * Math.sin(u * Math.PI) * Math.sin(u * Math.PI * 3 + 0.6);
      const ax = g.from[0] + gx * u + (-gz / len) * wander;
      const az = g.from[1] + gz * u + (gx / len) * wander;
      const d = Math.hypot(x - ax, z - az) + this.warp.noise(x * 0.02, z * 0.02) * 8;
      const w = 1 - smoothstep(g.width * 0.3, g.width, d);
      if (w <= 0) continue;
      gully = Math.max(gully, w);
      // Floor rises with distance from the axis so the sides read as slopes.
      let rise = g.fromH + (g.toH - g.fromH) * Math.pow(u, g.ease);
      // Stepped benches: short flats between steeper risers (a climb, not a ramp).
      if (g.terraceStep && g.terrace) {
        const q = rise / g.terraceStep;
        const stepped = (Math.floor(q) + smoothstep(0.5, 1, q - Math.floor(q))) * g.terraceStep;
        const fade = smoothstep(0.08, 0.2, u) * (1 - smoothstep(0.9, 1, u));
        rise += (stepped - rise) * g.terrace * fade;
      }
      const floor = rise + Math.max(0, d - g.width * 0.15) * 0.25;
      H += (Math.min(H, floor) - H) * w;
    }
    // Beaches: the ground ramps up gently from the waterline.
    const beach = this.beachAt(x, z);
    if (beach.w > 0) {
      const ramp = 0.8 + Math.max(0, sd) * beach.slope + this.detail.fbm(x * 0.05, z * 0.05, 2) * 1.2;
      H += (Math.min(H, ramp) - H) * beach.w;
    }
    // Rock outcrops stand proud of gullies and beaches.
    for (const o of I.outcrops ?? []) {
      const m = this.outcropMask(o, x, z);
      if (m <= 0) continue;
      const crag = this.detail.ridged(x * 0.09 + o.x, z * 0.09 + o.z, 3);
      H += m * o.height * (0.5 + 0.8 * crag);
    }
    if (detail) H += n.fbm(x * 0.045, z * 0.045, 3) * I.detailHeight;
    // Coast profile: cliffs (narrow band) or beach (wide band) down to the sea.
    const width = (I.cliffWidth ?? 16) + beach.w * 140;
    const t = smoothstep(0, width, sd);
    const shallows = Math.min(Math.max(I.seaFloor, -1.2 + sd * 0.32), Math.max(H, I.seaFloor));
    let h = shallows + (H - shallows) * t;
    // Broken, rocky cliff faces and shore.
    const band = smoothstep(-12, 0, sd) * (1 - smoothstep(width, width + 14, sd));
    h += this.detail.ridged(x * 0.05, z * 0.05, 3) * I.coast.rockiness * band * (1 - beach.w * 0.6) * (1 - gully * 0.85);
    // Sea stacks and skerries just offshore.
    if (sd < -14 && sd > -70) {
      const s = this.detail.noise(x * 0.02, z * 0.02) * 0.5 + 0.5;
      const th = I.seaStacks.threshold;
      if (s > th) h = Math.max(h, -1 + Math.pow((s - th) / (1 - th), 1.5) * I.seaStacks.height * (1 - smoothstep(-140, -40, sd) * 0) * smoothstep(-70, -20, sd));
    }
    return h;
  }

  /** Smooth 0..1 dome mask of an (optionally elongated, rotated) outcrop. */
  private outcropMask(o: NonNullable<IslandConfig['outcrops']>[number], x: number, z: number): number {
    const a = ((o.angle ?? 0) * Math.PI) / 180;
    const dx = x - o.x;
    const dz = z - o.z;
    const lx = (dx * Math.cos(a) - dz * Math.sin(a)) / (o.stretch ?? 1);
    const lz = dx * Math.sin(a) + dz * Math.cos(a);
    const d = Math.hypot(lx, lz) / o.radius + this.warp.noise(x * 0.06, z * 0.06) * 0.18;
    if (d >= 1) return 0;
    const t = 1 - d;
    return t * t * (3 - 2 * t);
  }

  /**
   * Exposed-rock weight (0..1) from authored outcrops, broken by noise so the
   * crowns read as fractured rock with snow lying in the hollows.
   */
  rockExposure(x: number, z: number): number {
    let r = 0;
    for (const o of this.island.outcrops ?? []) {
      const m = this.outcropMask(o, x, z);
      if (m <= 0) continue;
      const broken = this.detail.noise(x * 0.12, z * 0.12) * 0.3;
      r = Math.max(r, smoothstep(0.12, 0.4, m + broken));
    }
    return r;
  }

  /** Tree-density multiplier from the configured dense-forest areas (1 = default). */
  forestAt(x: number, z: number): number {
    let m = 1;
    for (const f of this.island.forests ?? []) {
      const d = Math.hypot(x - f.x, z - f.z) / f.radius;
      if (d >= 1) continue;
      m = Math.max(m, 1 + (f.density - 1) * smoothstep(1, 0.55, d));
    }
    return m;
  }

  /** Natural terrain without zone pads or roads. `detail` adds small snow drifts. */
  naturalHeight(x: number, z: number, detail = true): number {
    const I = this.island;
    if (I.outline) return this.outlineHeight(x, z, detail);
    const land = this.landMask(x, z);
    const n = this.noise;
    // Offshore sea stacks and skerries (only in shallow water near the coast).
    const offshore = land < 0.35 ? smoothstep(0, 0.12, land) * (1 - smoothstep(0.2, 0.35, land)) : 0;
    let stacks = 0;
    if (offshore > 0) {
      const s = this.detail.noise(x * 0.018, z * 0.018) * 0.5 + 0.5;
      const t = I.seaStacks.threshold;
      if (s > t) stacks = Math.pow((s - t) / (1 - t), 1.6) * I.seaStacks.height * offshore;
    }
    if (land <= 0) return I.seaFloor + stacks;

    let h = I.landBaseHeight + n.fbm(x * 0.0011, z * 0.0011, 3) * 12;
    h += n.fbm(x * I.hillScale, z * I.hillScale, 5) * I.hillHeight;
    // Ridged mountains with domain warping for natural, branching ridgelines.
    const mx = x + this.warp.noise(x * 0.004, z * 0.004) * 60;
    const mz = z + this.warp.noise(x * 0.004 + 9, z * 0.004 + 3) * 60;
    for (const m of I.mountains) {
      const dx = (x - m.x) / (m.stretchX ?? 1);
      const dz = (z - m.z) / (m.stretchZ ?? 1);
      const dist = Math.hypot(dx, dz) / m.radius;
      if (dist >= 1) continue;
      const t = 1 - dist;
      const mask = Math.pow(t * t * (3 - 2 * t), 1.25);
      const ridge = n.ridged(mx * 0.0034 + m.x, mz * 0.0034 + m.z, 6);
      // Crags: mid-frequency ridged detail, strongest high on the massif.
      const crag = this.detail.ridged(x * 0.021 + m.z, z * 0.021 - m.x, 3);
      h += mask * m.height * (0.3 + 0.9 * ridge) + mask * mask * Math.min(28, m.height * 0.09) * crag;
    }
    // Carved valleys: meandering lines where a low-frequency noise crosses zero.
    const V = I.valleys;
    const vn = this.warp.fbm(x * V.scale + 3.1, z * V.scale - 1.7, 2);
    const valley = 1 - smoothstep(0, V.width, Math.abs(vn));
    // Valleys never dip below a few metres inland (no stray sea-level ponds);
    // where they reach the coast they open into fjord-like inlets.
    const carved = h - valley * V.depth * smoothstep(0.55, 0.9, land);
    h = land > 0.9 ? Math.max(carved, Math.min(h, 3.5)) : carved;
    if (detail) h += n.fbm(x * 0.045, z * 0.045, 3) * I.detailHeight;

    // Coast: blend to the sea floor; cliff stretches use a much sharper band.
    const cliff = this.cliffFactor(x, z);
    const sharp = smoothstep(0.42, 0.42 + I.coast.cliffSharpness, land);
    const blend = land + (sharp - land) * cliff;
    // Rocky, broken shoreline detail.
    const shore = land * (1 - land) * 4;
    h += this.detail.ridged(x * 0.03, z * 0.03, 3) * I.coast.rockiness * shore * (0.4 + cliff);
    return I.seaFloor + (h - I.seaFloor) * blend + stacks;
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

  /** Road weight [0,1] and graded centre-line height at the nearest point. */
  roadInfluence(x: number, z: number): { w: number; centerH: number; dist: number; halfWidth: number } {
    const cell = this.roadGrid.get(`${Math.floor(x / ROAD_GRID)},${Math.floor(z / ROAD_GRID)}`);
    if (!cell) return { w: 0, centerH: 0, dist: Infinity, halfWidth: 0 };
    let best = 0;
    let centerH = 0;
    let bestDist = Infinity;
    let halfWidth = 0;
    for (const { road, seg } of cell) {
      const r = this.roads[road]!;
      const c = closestOnSegment(x, z, r.xs[seg]!, r.zs[seg]!, r.xs[seg + 1]!, r.zs[seg + 1]!);
      const d = Math.sqrt(c.dist2);
      const w = 1 - smoothstep(r.halfWidth, r.halfWidth + r.shoulder, d);
      if (w > best || (w === best && d < bestDist)) {
        best = w;
        bestDist = d;
        halfWidth = r.halfWidth;
        centerH = r.hs[seg]! + (r.hs[seg + 1]! - r.hs[seg]!) * c.t;
      }
    }
    return { w: best, centerH, dist: bestDist, halfWidth };
  }

  /** Final ground height at world (x, z). */
  heightAt(x: number, z: number): number {
    return this.sample(x, z).h;
  }

  /** Height plus the road / pad weights used to paint the surface. */
  sample(x: number, z: number): { h: number; roadW: number; padW: number; roadDist: number; roadHalfWidth: number } {
    const natural = this.naturalHeight(x, z, false);
    const pad = this.padBlend(x, z, natural);
    let h = pad.h;
    const road = this.roadInfluence(x, z);
    if (road.w > 0) h += (road.centerH - h) * road.w;
    const flat = Math.max(pad.w, road.w);
    const land = this.landMask(x, z);
    // Small drifts plus mid-scale wind-blown dunes off built surfaces.
    const drift = this.noise.fbm(x * 0.045, z * 0.045, 3) * this.island.detailHeight
      + this.detail.fbm(x * 0.013 + 7, z * 0.013 - 3, 2) * this.island.detailHeight * 1.4;
    h += drift * (1 - flat) * land;
    // Plough berms: snow pushed to both road edges.
    if (road.halfWidth > 0) {
      const t = (road.dist - road.halfWidth - 0.4) / 2.2;
      if (t > 0 && t < 1) h += Math.sin(t * Math.PI) * 0.4 * (1 - pad.w) * land;
    }
    return { h, roadW: road.w, padW: pad.w, roadDist: road.dist, roadHalfWidth: road.halfWidth };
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
