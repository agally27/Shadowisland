import type {
  CameraPlacement, GuardPlacement, SearchlightPlacement, StructurePlacement,
} from './layoutTypes';
import { ROADS } from './roads';

/**
 * The fortress (build 0.6). One compact, dense battlefield: a walled garrison
 * on a raised mesa, an outer fence line, corner towers, and a sniper vantage on
 * the ridge across the valley to the west.
 *
 * Coordinates are LOCAL to the 'fortress' zone, which sits at the world origin,
 * so they are also world XZ. +X = east, -Z = north. Rotation = compass degrees.
 *
 *   north shore ─ ravine ─┐
 *            ┌───[breach]─┴──────────┐  ← inner wall (±60 × ±50) with corner towers
 *  vantage   │  HQ      COMMAND POST │     outer fence 10 m beyond it
 *  (ridge) ──┤postern   courtyard    │
 *            │  barracks    motor pool│
 *            └───────[main gate]──────┘  ← supply road up the mesa flank
 */

// --------------------------------------------------------------- geometry tools

const CENTRE: readonly [number, number] = [0, 0];

/** Offset a closed polygon outward (away from CENTRE) by d metres. */
function offsetPolygon(pts: ReadonlyArray<readonly [number, number]>, d: number): Array<[number, number]> {
  return pts.map((p, i) => {
    const a = pts[(i - 1 + pts.length) % pts.length]!;
    const b = pts[(i + 1) % pts.length]!;
    const n1 = [p[1] - a[1], -(p[0] - a[0])];
    const n2 = [b[1] - p[1], -(b[0] - p[0])];
    const l1 = Math.hypot(n1[0]!, n1[1]!);
    const l2 = Math.hypot(n2[0]!, n2[1]!);
    let nx = n1[0]! / l1 + n2[0]! / l2;
    let nz = n1[1]! / l1 + n2[1]! / l2;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    if (nx * (p[0] - CENTRE[0]) + nz * (p[1] - CENTRE[1]) < 0) {
      nx = -nx;
      nz = -nz;
    }
    // Keep the offset distance true at corners (miter).
    const cos = (n1[0]! * nx + n1[1]! * nz) / l1;
    const k = d / Math.max(0.5, Math.abs(cos));
    return [p[0] + nx * k, p[1] + nz * k];
  });
}

export interface Opening {
  id: string;
  x: number;
  z: number;
  width: number;
}

/** Split a closed polyline into straight segments, leaving gaps at openings. */
function segmentsWithGaps(
  pts: ReadonlyArray<readonly [number, number]>,
  gaps: ReadonlyArray<Opening>,
  reach: number,
): Array<[number, number, number, number]> {
  const out: Array<[number, number, number, number]> = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    let segs: Array<[number, number, number, number]> = [[a[0], a[1], b[0], b[1]]];
    for (const g of gaps) {
      const next: Array<[number, number, number, number]> = [];
      for (const [ax, az, bx, bz] of segs) {
        const len = Math.hypot(bx - ax, bz - az);
        const t = ((g.x - ax) * (bx - ax) + (g.z - az) * (bz - az)) / (len * len);
        const px = ax + (bx - ax) * t;
        const pz = az + (bz - az) * t;
        if (t > 0 && t < 1 && Math.hypot(px - g.x, pz - g.z) < reach) {
          const h = g.width / 2 / len;
          if (t - h > 0.01) next.push([ax, az, ax + (bx - ax) * (t - h), az + (bz - az) * (t - h)]);
          if (t + h < 0.99) next.push([ax + (bx - ax) * (t + h), az + (bz - az) * (t + h), bx, bz]);
        } else {
          next.push([ax, az, bx, bz]);
        }
      }
      segs = next;
    }
    out.push(...segs);
  }
  return out;
}

/** Compass heading pointing away from the fortress centre. */
function outward(x: number, z: number): number {
  return ((Math.atan2(x - CENTRE[0], -(z - CENTRE[1])) * 180) / Math.PI + 360) % 360;
}

// ---------------------------------------------------------------- the defences

/** Inner wall: reinforced concrete with razor wire, chamfered corners for the towers. */
export const WALL: ReadonlyArray<readonly [number, number]> = [
  [-52, -50], [52, -50], [60, -42], [60, 42], [52, 50], [-52, 50], [-60, 42], [-60, -42],
];
export const WALL_HEIGHT = 3.8;

/** Outer fence line, 10 m outside the wall (the security strip lies between). */
export const OUTER_FENCE_OFFSET = 10;
export const OUTER_FENCE = offsetPolygon(WALL, OUTER_FENCE_OFFSET);

/**
 * Ways in. Each is a gap in the wall (and a matching gap in the fence):
 *  - main-gate: the vehicle gate on the south wall, at the top of the supply road. Heavily held.
 *  - postern:   a small personnel gate in the west wall, facing the vantage. One sentry outside.
 *  - breach:    a section of the north wall brought down by frost heave and never repaired,
 *               reached by the shore path and the ravine. Patrolled, not posted.
 */
export const ENTRY_POINTS: ReadonlyArray<Opening & { fence: { x: number; z: number; width: number }; label: string }> = [
  { id: 'main-gate', label: 'Main gate', x: 12, z: 50, width: 10, fence: { x: 12, z: 60, width: 16 } },
  { id: 'postern', label: 'West postern', x: -60, z: -14, width: 4, fence: { x: -70, z: -14, width: 5 } },
  { id: 'breach', label: 'North wall breach', x: 32, z: -50, width: 5, fence: { x: 32, z: -60, width: 3 } },
];

/** Corner and wall towers (id, position on the wall line, kind). */
export const TOWERS: ReadonlyArray<{ id: string; x: number; z: number; kind: 'watchtower' | 'bunkerTower' }> = [
  { id: 'tower-nw', x: -56, z: -46, kind: 'bunkerTower' },
  { id: 'tower-ne', x: 56, z: -46, kind: 'watchtower' },
  { id: 'tower-se', x: 56, z: 46, kind: 'bunkerTower' },
  { id: 'tower-sw', x: -56, z: 46, kind: 'watchtower' },
  // Mid-wall tower over the valley, south of the postern.
  { id: 'tower-w', x: -60, z: 16, kind: 'watchtower' },
];

/**
 * Sniper vantage: the rock crown on the ridge across the valley, ~160 m from
 * the fortress centre and above the wall tops. The operative starts here.
 * Facing is compass degrees (90 = east, toward the fortress).
 */
export const VANTAGE = { x: -163, z: 6, facing: 90, radius: 8 } as const;

/** Tree-free ground between the vantage and the fortress, so the view stays open. */
export const SIGHTLINE_CLEARINGS: ReadonlyArray<{ x: number; z: number; r: number }> = [
  { x: -168, z: 6, r: 10 }, { x: -150, z: 4, r: 14 }, { x: -132, z: 2, r: 16 }, { x: -114, z: 0, r: 18 },
  { x: -140, z: -24, r: 12 }, { x: -140, z: 30, r: 12 },
];

/**
 * The objective: the command post. Whoever holds the room holds the fortress.
 * `area` is the interior floor; the attacker must stay inside for `holdSeconds`.
 */
export const COMMAND_POST = { id: 'command-post', x: 16, z: -30, width: 16, depth: 9 } as const;
export const CAPTURE_POINT = {
  id: 'command-post',
  area: { minX: COMMAND_POST.x - 7.6, maxX: COMMAND_POST.x + 7.6, minZ: COMMAND_POST.z - 4.2, maxZ: COMMAND_POST.z + 4.2 },
  holdSeconds: 20,
} as const;

/**
 * Spawns for the two sides (single-player uses the attacker spawn). The
 * defender spawn is inside the command post compound; the defender's AI
 * garrison is FORTRESS_GUARDS.
 */
export const SPAWNS = {
  attacker: { x: VANTAGE.x, z: VANTAGE.z, facing: VANTAGE.facing },
  defender: { x: 8, z: -18, facing: 180 },
} as const;

// ------------------------------------------------------------------ structures

const wallGaps = ENTRY_POINTS;
const fenceGaps = ENTRY_POINTS.map((e) => ({ id: e.id, ...e.fence }));

/** Distance (m) from a point to the nearest road / path edge. */
function clearanceToRoads(x: number, z: number): number {
  let best = Infinity;
  for (const r of ROADS) {
    for (let i = 0; i < r.points.length - 1; i++) {
      const [ax, az] = r.points[i]!;
      const [bx, bz] = r.points[i + 1]!;
      const dx = bx - ax;
      const dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)) - r.width / 2);
    }
  }
  return best;
}

/** Rock clusters ([x, z, size, count]); a cluster spreads ~1.7× its size, so never onto a path. */
const rocks = (list: ReadonlyArray<readonly [number, number, number, number]>, nearPaths = false): StructurePlacement[] =>
  list
    .filter(([x, z, size]) => nearPaths || clearanceToRoads(x, z) > size * 1.9 + 1)
    .map(([x, z, size, count]) => ({ type: 'rockOutcrop', x, z, params: { size, count } }));

export const FORTRESS_STRUCTURES: readonly StructurePlacement[] = [
  // --- Wall, fence, towers and gates.
  ...segmentsWithGaps(WALL, wallGaps, 4).map(([ax, az, bx, bz]): StructurePlacement => ({
    type: 'perimeterWall', x: ax, z: az, params: { toX: bx, toZ: bz, height: WALL_HEIGHT },
  })),
  ...segmentsWithGaps(OUTER_FENCE, fenceGaps, 6).map(([ax, az, bx, bz]): StructurePlacement => ({
    type: 'fence', x: ax, z: az, params: { toX: bx, toZ: bz, height: 3.6 },
  })),
  ...TOWERS.map((t): StructurePlacement => ({ id: t.id, type: t.kind, x: t.x, z: t.z, rotation: outward(t.x, t.z) })),
  { id: 'main-gate', type: 'gatehouse', x: 12, z: 50, rotation: 0, params: { width: 10 } },
  { id: 'postern', type: 'securityGate', x: -60, z: -14, rotation: 90, params: { width: 4 } },
  // The breach: tumbled wall sections and frost-split rock either side of the gap.
  ...rocks([[27.6, -51.4, 1.1, 3], [36.6, -51.2, 1.2, 3], [28, -56.5, 0.6, 2]], true),

  // Gate approach: barrier chicane, sandbagged post, CCTV and a booth inside.
  { type: 'jerseyBarrier', x: 6, z: 70, rotation: 10 },
  { type: 'jerseyBarrier', x: 18, z: 76, rotation: 10 },
  { type: 'jerseyBarrier', x: 8, z: 82, rotation: 10 },
  { type: 'sandbags', x: 26, z: 64, rotation: 160, params: { radius: 2.2 } },
  { type: 'cctvPost', x: 22, z: 57, rotation: 180 },
  { id: 'gate-booth', type: 'guardBooth', x: 0, z: 42, rotation: 180 },
  { type: 'sandbags', x: 24, z: 40, rotation: 200, params: { radius: 2 } },
  // Postern: sandbags in the strip outside, CCTV over the door.
  { type: 'sandbags', x: -68, z: -6, rotation: 270, params: { radius: 1.8 } },
  { type: 'cctvPost', x: -57, z: -20, rotation: 270 },

  // --- North half: headquarters, command post, signals.
  { id: 'hq', type: 'headquarters', x: -28, z: -32, rotation: 0 },
  {
    id: COMMAND_POST.id, type: 'barracks', x: COMMAND_POST.x, z: COMMAND_POST.z, rotation: 0,
    params: { width: COMMAND_POST.width, depth: COMMAND_POST.depth, enterable: true, label: 'CMD' },
  },
  { id: 'comms-mast', type: 'commsMast', x: 48, z: -38, params: { height: 22 } },
  { type: 'satDish', x: 40, z: -42, rotation: 200, params: { radius: 2.2 } },
  { id: 'genset', type: 'genset', x: 34, z: -40, rotation: 90 },
  { type: 'generator', x: 50, z: -24, rotation: 90 },
  { type: 'fuelTank', x: -52, z: -40, params: { radius: 3, height: 5.5 } },
  { type: 'fuelTank', x: -52, z: -32, params: { radius: 3, height: 5.5 } },
  { type: 'barrelGroup', x: -46, z: -44, rotation: 20 },

  // --- Centre: helipad and the courtyard (container cover).
  { type: 'helipad', x: -20, z: 6, params: { radius: 9 } },
  { type: 'helicopter', x: -20, z: 6, rotation: 200, params: { livery: 0 } },
  { type: 'container', x: 10, z: -2, rotation: 0, params: { color: 0 } },
  { type: 'container', x: 10, z: 0.6, rotation: 0, params: { color: 2 } },
  { type: 'container', x: 10, z: -0.7, y: 2.6, rotation: 0, params: { color: 1 } },
  { type: 'container', x: 30, z: -10, rotation: 90, params: { color: 3 } },
  { type: 'container', x: 33, z: -10, rotation: 92, params: { color: 0 } },
  { type: 'container', x: -44, z: 2, rotation: 85, params: { color: 2, length: 6 } },
  { type: 'container', x: 46, z: 4, rotation: 0, params: { color: 1, length: 6 } },
  { type: 'crateStack', x: -6, z: -14, rotation: 15 },
  { type: 'crateStack', x: 22, z: 6, rotation: -10 },
  { type: 'ammoCrates', x: -4, z: 20, rotation: 30 },
  { type: 'barrelGroup', x: 38, z: -18, rotation: 0 },

  // --- South half: barracks and motor pool.
  { id: 'barracks-a', type: 'barracks', x: -32, z: 24, rotation: 0, params: { width: 20, depth: 8 } },
  { id: 'barracks-b', type: 'barracks', x: -32, z: 39, rotation: 0, params: { width: 20, depth: 8 } },
  { id: 'garage', type: 'vehicleGarage', x: 40, z: 36, rotation: 180 },
  { type: 'truck', x: 30, z: 18, rotation: 90, params: { variant: 0, paint: 0 } },
  { type: 'truck', x: 48, z: 18, rotation: 95, params: { variant: 1, paint: 1 } },
  { type: 'apc', x: 22, z: 28, rotation: 0 },
  { type: 'snowmobile', x: -10, z: 44, rotation: 95, params: { paint: 0 } },
  { type: 'snowmobile', x: -10, z: 41, rotation: 92, params: { paint: 1 } },
  { type: 'supplyTent', x: -48, z: 14, rotation: 90 },

  // --- Light: flood masts over the yard, lamps along the gate road.
  { type: 'floodMast', x: -14, z: -16 },
  { type: 'floodMast', x: 30, z: -20 },
  { type: 'floodMast', x: 2, z: 30 },
  { type: 'floodMast', x: -46, z: -8 },
  ...[30, 12, -8].map((z): StructurePlacement => ({ type: 'lampPost', x: 4, z, rotation: 90 })),
  { type: 'lampPost', x: 22, z: -22, rotation: 180 },

  // --- Outside: the strip, the mesa edge and the valley.
  { type: 'floodMast', x: -76, z: -46 },
  { type: 'floodMast', x: 72, z: 20 },
  { type: 'cctvPost', x: 64, z: -40, rotation: 90 },
  ...rocks([
    // Valley boulders on the approach to the west ramp.
    [-122, -20, 1.6, 3], [-104, 10, 1.3, 3], [-128, 22, 1.4, 2], [-100, -34, 1.5, 3],
    // Vantage: low boulders on the crown (cover for the sniper).
    [-162, 12, 1.0, 3], [-162, -2, 0.9, 2],
    // North shore and the ravine sides.
    [-70, -94, 1.6, 3], [16, -96, 1.4, 3], [48, -100, 1.2, 3], [26, -88, 1.1, 2],
  ]),
];

// ---------------------------------------------------------------------- garrison

export const FORTRESS_GUARDS: readonly GuardPlacement[] = [
  // Postern sentry: in the strip outside the west door, watching the valley.
  { id: 'g-postern', mode: 'stationary', route: [{ x: -66, z: -11 }], facing: 270, perception: { range: 34, fovDeg: 100 } },
  // West strip patrol between the fence and the wall.
  {
    id: 'g-west-strip', mode: 'pingpong', walkSpeed: 1.3, pauseChance: 0.6,
    route: [{ x: -66, z: -44, wait: 4 }, { x: -66, z: -26 }, { x: -66, z: 4 }, { x: -66, z: 42, wait: 4 }],
  },
  // North strip patrol: passes the breach.
  {
    id: 'g-north-strip', mode: 'pingpong', walkSpeed: 1.3, pauseChance: 0.5,
    route: [{ x: -44, z: -56, wait: 3 }, { x: 0, z: -56 }, { x: 52, z: -56, wait: 4 }],
  },
  // East strip patrol.
  {
    id: 'g-east-strip', mode: 'pingpong', walkSpeed: 1.3, pauseChance: 0.5,
    route: [{ x: 66, z: -42, wait: 3 }, { x: 66, z: 0 }, { x: 66, z: 42, wait: 3 }],
  },
  // Main gate: one inside the gatehouse, one at the fence gap.
  { id: 'g-gate', mode: 'stationary', route: [{ x: 15, z: 44 }], facing: 180, perception: { range: 32, fovDeg: 95 } },
  { id: 'g-gate-outer', mode: 'stationary', route: [{ x: 20, z: 64 }], facing: 160, perception: { range: 30, fovDeg: 100 } },
  // Command post door.
  { id: 'g-cmd', mode: 'stationary', route: [{ x: 12, z: -23 }], facing: 180, perception: { range: 26, fovDeg: 110 } },
  // Courtyard loop.
  {
    id: 'g-courtyard', mode: 'loop',
    route: [{ x: -8, z: -10, wait: 2 }, { x: 24, z: -16 }, { x: 28, z: 10, wait: 2 }, { x: -6, z: 14 }],
  },
  // Barracks yard.
  {
    id: 'g-barracks', mode: 'pingpong',
    route: [{ x: -50, z: 31, wait: 2 }, { x: -14, z: 31 }, { x: -14, z: 46, wait: 3 }],
  },
  // Motor pool.
  {
    id: 'g-motorpool', mode: 'loop',
    route: [{ x: 22, z: 22, wait: 2 }, { x: 54, z: 24 }, { x: 54, z: -14, wait: 2 }, { x: 40, z: -24 }],
  },
  // HQ: round the back of the headquarters.
  {
    id: 'g-hq', mode: 'loop',
    route: [{ x: -46, z: -20, wait: 2 }, { x: -8, z: -20 }, { x: -8, z: -45, wait: 2 }, { x: -46, z: -46 }],
  },
];

export const FORTRESS_SEARCHLIGHTS: readonly SearchlightPlacement[] = [
  { id: 'sl-nw', towerId: 'tower-nw', sweepCenterDeg: 315, sweepRangeDeg: 90, sweepSpeed: 0.15, pitchDeg: -16 },
  { id: 'sl-ne', towerId: 'tower-ne', sweepCenterDeg: 20, sweepRangeDeg: 80, sweepSpeed: 0.13, pitchDeg: -18 },
  { id: 'sl-se', towerId: 'tower-se', sweepCenterDeg: 150, sweepRangeDeg: 90, sweepSpeed: 0.16, pitchDeg: -15 },
  { id: 'sl-sw', towerId: 'tower-sw', sweepCenterDeg: 225, sweepRangeDeg: 80, sweepSpeed: 0.14, pitchDeg: -15 },
  // Sweeps the valley and the west ramp below the vantage.
  { id: 'sl-w', towerId: 'tower-w', sweepCenterDeg: 270, sweepRangeDeg: 70, sweepSpeed: 0.12, pitchDeg: -12 },
];

/** Searchlights that get a real spot light (the rest are beam + ground pool). */
export const PRIMARY_SEARCHLIGHTS: readonly string[] = ['sl-w', 'sl-ne'];

export const FORTRESS_CAMERAS: readonly CameraPlacement[] = [
  { id: 'cam-gate', x: 22, z: 57, height: 5.6, sweepCenterDeg: 180, sweepRangeDeg: 80 },
  { id: 'cam-postern', x: -57, z: -20, height: 5.6, sweepCenterDeg: 270, sweepRangeDeg: 70 },
  { id: 'cam-east', x: 64, z: -40, height: 5.6, sweepCenterDeg: 90, sweepRangeDeg: 70 },
  { id: 'cam-cmd', x: 23.5, z: -25.2, height: 3.4, sweepCenterDeg: 180, sweepRangeDeg: 90 },
];
