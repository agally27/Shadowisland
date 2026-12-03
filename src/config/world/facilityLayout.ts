import type { StructurePlacement, CameraPlacement, SearchlightPlacement } from './heliportLayout';
import { ROADS } from './roads';

/** Distance (m) from a point to the nearest road / path centreline, minus half its width. */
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

/**
 * Blacksite facility layout outside the inner heliport compound.
 * Coordinates are WORLD (zone 'island' sits at the origin) unless the export
 * says otherwise. Perimeter segments are generated from the contour-following
 * polyline below, with gate gaps.
 */

/** Outer perimeter (concrete wall line), following the plateau edge. */
export const PERIMETER: ReadonlyArray<readonly [number, number]> = [
  [-14, 200], [0, 150], [40, 112], [120, 98], [210, 108], [292, 132], [332, 200], [346, 290], [350, 380],
  [342, 432], [300, 505], [200, 545], [90, 548], [20, 522], [-4, 486], [-12, 400], [-14, 300],
];

/** Gate openings on the perimeter: centre and clear width (m). */
export const PERIMETER_GATES = [
  { id: 'main-gate', x: 346.6, z: 402, width: 12 },
  { id: 'sw-gate', x: 8, z: 504, width: 6 },
  // Personnel turnstile beside the vehicle gate.
  { id: 'ped-gate', x: 344.46, z: 416, width: 3 },
] as const;

/**
 * The overlook: a rock shelf on the ridge's east edge with a clear line over
 * the wall into the compound (the sniper position). Facing is compass degrees.
 */
export const OVERLOOK = { x: -63, z: 439, facing: 96, radius: 8 } as const;

/** Treeless ground on the escarpment below the overlook, so the view into the base stays open. */
export const SIGHTLINE_CLEARINGS: ReadonlyArray<{ x: number; z: number; r: number }> = [
  { x: -68, z: 440, r: 16 }, { x: -50, z: 430, r: 24 }, { x: -40, z: 395, r: 30 }, { x: -40, z: 470, r: 28 },
  { x: -30, z: 350, r: 30 }, { x: -46, z: 505, r: 18 },
];

/** Outer fence line: perimeter offset outward (metres). */
export const OUTER_FENCE_OFFSET = 8;

/** Towers on perimeter corners (id → vertex). */
export const PERIMETER_TOWERS: ReadonlyArray<{ id: string; x: number; z: number; kind?: 'watchtower' | 'bunkerTower' }> = [
  { id: 'pt-north', x: 40, z: 112 },
  { id: 'pt-north-east', x: 292, z: 132, kind: 'bunkerTower' },
  { id: 'pt-east', x: 346, z: 290, kind: 'bunkerTower' },
  { id: 'pt-south-east', x: 300, z: 505 },
  { id: 'pt-south', x: 90, z: 548, kind: 'bunkerTower' },
  { id: 'pt-west', x: -12, z: 400 },
  // Overlooks the cove gully: the first thing the operative sees from the beach.
  { id: 'pt-south-west', x: -4, z: 486 },
  { id: 'pt-north-west', x: 0, z: 150 },
];

/** Polygon centroid (for facing towers / cameras outward). */
const CX = 140;
const CZ = 330;

function outwardHeading(x: number, z: number): number {
  return ((Math.atan2(x - CX, -(z - CZ)) * 180) / Math.PI + 360) % 360;
}

function offsetPolygon(pts: ReadonlyArray<readonly [number, number]>, d: number): Array<[number, number]> {
  return pts.map((p, i) => {
    const a = pts[(i - 1 + pts.length) % pts.length]!;
    const b = pts[(i + 1) % pts.length]!;
    // Average outward normal of the two adjacent edges (polygon is clockwise in screen space).
    const n1 = [p[1] - a[1], -(p[0] - a[0])];
    const n2 = [b[1] - p[1], -(b[0] - p[0])];
    const l1 = Math.hypot(n1[0]!, n1[1]!);
    const l2 = Math.hypot(n2[0]!, n2[1]!);
    let nx = n1[0]! / l1 + n2[0]! / l2;
    let nz = n1[1]! / l1 + n2[1]! / l2;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    // Ensure it points away from the centroid.
    if (nx * (p[0] - CX) + nz * (p[1] - CZ) < 0) {
      nx = -nx;
      nz = -nz;
    }
    return [p[0] + nx * d, p[1] + nz * d];
  });
}

/** Split a closed polyline into segments, leaving gaps at gates. */
function segmentsWithGaps(
  pts: ReadonlyArray<readonly [number, number]>,
  gates: ReadonlyArray<{ x: number; z: number; width: number }>,
  gateReach: number,
): Array<[number, number, number, number]> {
  const out: Array<[number, number, number, number]> = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    let segs: Array<[number, number, number, number]> = [[a[0], a[1], b[0], b[1]]];
    for (const g of gates) {
      const next: Array<[number, number, number, number]> = [];
      for (const [ax, az, bx, bz] of segs) {
        const len = Math.hypot(bx - ax, bz - az);
        const t = ((g.x - ax) * (bx - ax) + (g.z - az) * (bz - az)) / (len * len);
        const px = ax + (bx - ax) * t;
        const pz = az + (bz - az) * t;
        if (t > 0 && t < 1 && Math.hypot(px - g.x, pz - g.z) < gateReach) {
          // Clamp the opening to this segment: a gate near a corner must not
          // produce a reversed piece that spans the opening.
          const h = g.width / 2 / len;
          const t0 = t - h;
          const t1 = t + h;
          if (t0 > 0.02) next.push([ax, az, ax + (bx - ax) * t0, az + (bz - az) * t0]);
          if (t1 < 0.98) next.push([ax + (bx - ax) * t1, az + (bz - az) * t1, bx, bz]);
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

export const OUTER_FENCE: ReadonlyArray<readonly [number, number]> = offsetPolygon(PERIMETER, OUTER_FENCE_OFFSET);

/** Island-wide structures (zone 'island', world coordinates). */
export const ISLAND_STRUCTURES: readonly StructurePlacement[] = [
  // Layer 1: contour-following reinforced concrete wall with razor wire.
  ...segmentsWithGaps(PERIMETER, PERIMETER_GATES, 6).map(([ax, az, bx, bz]): StructurePlacement => ({
    type: 'perimeterWall', x: ax, z: az, params: { toX: bx, toZ: bz, height: 3.6 },
  })),
  // Layer 2: outer security fence with barbed wire (gaps at the gates).
  ...segmentsWithGaps(OUTER_FENCE, PERIMETER_GATES.map((g) => ({ ...g, width: g.width + 6 })), 14).map(
    ([ax, az, bx, bz]): StructurePlacement => ({ type: 'fence', x: ax, z: az, params: { toX: bx, toZ: bz, height: 3.8 } }),
  ),
  // Guard towers on the perimeter corners, facing outward.
  // Steel lattice towers and cast-concrete towers alternate for variety.
  ...PERIMETER_TOWERS.map((t): StructurePlacement => ({ id: t.id, type: t.kind ?? 'watchtower', x: t.x, z: t.z, rotation: outwardHeading(t.x, t.z) })),
  // Reinforced gates.
  { id: 'main-gate', type: 'gatehouse', x: 346.6, z: 402, rotation: 82, params: { width: 12 } },
  { id: 'ped-gate', type: 'pedestrianGate', x: 344.46, z: 416, rotation: 81.3, params: { width: 3 } },
  // Main-gate approach: barrier chicane, sandbagged sentry post and CCTV.
  { type: 'jerseyBarrier', x: 364, z: 397, rotation: 82 },
  { type: 'jerseyBarrier', x: 372, z: 407, rotation: 82 },
  { type: 'jerseyBarrier', x: 380, z: 398, rotation: 82 },
  { type: 'sandbags', x: 361, z: 424, rotation: 100, params: { radius: 2.4 } },
  { type: 'cctvPost', x: 352, z: 421, rotation: 82 },
  { type: 'cctvPost', x: 353, z: 386, rotation: 82 },
  // Rotation aligns the gate's local X with the wall line (structure yaw is applied as -deg).
  { id: 'sw-gate', type: 'securityGate', x: 8, z: 504, rotation: 236.3, params: { width: 6 } },
  // Logistics: warehouses and vehicle sheds along the service road.
  { id: 'warehouse-a', type: 'warehouse', x: 300, z: 250, rotation: 0, params: { width: 48, depth: 24 } },
  { id: 'warehouse-b', type: 'warehouse', x: 284, z: 182, rotation: 20, params: { width: 40, depth: 22 } },
  { id: 'vehicle-sheds', type: 'vehicleGarage', x: 302, z: 330, rotation: 270 },
  { type: 'truck', x: 262, z: 236, rotation: 120, params: { variant: 0, paint: 1 } },
  { type: 'truck', x: 318, z: 288, rotation: 0, params: { variant: 0, paint: 0 } },
  { type: 'apc', x: 318, z: 362, rotation: 180 },
  // Utilities: power house with stacks; fuel bowser.
  { id: 'power-house', type: 'powerHouse', x: 30, z: 258, rotation: 90 },
  { type: 'fuelTank', x: 6, z: 300, params: { radius: 4, height: 6 } },
  { type: 'fuelTank', x: 6, z: 314, params: { radius: 4, height: 6 } },
  // Broken rock on the walls of the two gorges and the cliff above the ledge path,
  // and low boulders on the overlook shelf (cover for the sniper position).
  ...([
    // Gorge A walls (9 m either side of the walking line) and the cliff above the ledge.
    [-108.8, 686.6, 2.6, 3], [-123.2, 697.4, 2.4, 3], [-121.6, 668.9, 2.6, 4], [-136.4, 679.1, 2.6, 3],
    [-136.3, 650.1, 2.4, 3], [-149.8, 661.9, 2.6, 3], [-174, 616.3, 2.6, 4], [-194, 598.3, 2.6, 3], [-182, 642, 2.2, 3],
    [-190, 579, 2.6, 3], [-212, 564, 3, 4], [-174, 557, 2.8, 3], [-197, 542, 3.2, 4], [-160, 532, 2.4, 3],
    [-64, 446, 1.1, 3], [-75, 433, 1.4, 2],
  ] as const)
    // A cluster spreads ~1.7× its size: never let one encroach on the walking line.
    .filter(([x, z, size]) => clearanceToRoads(x, z) > size * 1.9 + 1)
    .map(([x, z, size, count]): StructurePlacement => ({ type: 'rockOutcrop', x, z, params: { size, count } })),
  // Perimeter floodlights and CCTV posts.
  { type: 'floodMast', x: 330, z: 398 },
  { type: 'floodMast', x: 26, z: 494 },
  { type: 'floodMast', x: 200, z: 130 },
  ...[[166, 106], [339, 245], [246, 520], [-4, 350], [330, 466], [-6, 200]].map(([x, z]): StructurePlacement => ({
    type: 'cctvPost', x: x!, z: z!, rotation: outwardHeading(x!, z!),
  })),
];

/** Research complex (zone 'research', local to its centre). */
export const RESEARCH_STRUCTURES: readonly StructurePlacement[] = [
  { id: 'research-block', type: 'researchBlock', x: 0, z: 0, rotation: 0 },
  { type: 'floodMast', x: -66, z: 44 },
  { type: 'floodMast', x: 66, z: 44 },
  { type: 'jerseyBarrier', x: -8, z: 44, rotation: 0 },
  { type: 'jerseyBarrier', x: 16, z: 44, rotation: 0 },
  { type: 'truck', x: 72, z: 20, rotation: 0, params: { variant: 0, paint: 1 } },
];

/** Communications array (zone 'comms'). */
export const COMMS_STRUCTURES: readonly StructurePlacement[] = [
  { type: 'radome', x: -15, z: 5, params: { radius: 8 } },
  { type: 'commsMast', x: 15, z: -25, params: { height: 34 } },
  { type: 'commsMast', x: -30, z: 35, params: { height: 26 } },
  { type: 'satDish', x: 25, z: 18, rotation: 200, params: { radius: 3.4 } },
  { type: 'satDish', x: 40, z: 30, rotation: 170, params: { radius: 2.6 } },
  { type: 'generator', x: 10, z: 40, rotation: 0 },
];

/** Service dock (zone 'service-dock'). */
export const DOCK_STRUCTURES: readonly StructurePlacement[] = [
  { id: 'pier', type: 'pier', x: 16, z: 0, rotation: 90, params: { length: 44 } },
  { type: 'patrolBoat', x: 42, z: 9, y: -0.2, rotation: 90 },
  { type: 'container', x: -8, z: -14, rotation: 10, params: { color: 2 } },
  { type: 'container', x: -6, z: -10.5, rotation: 8, params: { color: 0 } },
  { type: 'crateStack', x: 4, z: 14, rotation: 30 },
  { type: 'lampPost', x: 14, z: -6, rotation: 90 },
];

/** Landing cove (zone 'landing-cove'): the insertion point. */
export const COVE_STRUCTURES: readonly StructurePlacement[] = [
  { id: 'insertion-craft', type: 'raidingCraft', x: -2, z: 12, rotation: 150 },
];

/** Extra searchlights on perimeter towers (mounted via tower ids). */
export const PERIMETER_SEARCHLIGHTS: readonly SearchlightPlacement[] = [
  { id: 'sl-pt-east', towerId: 'pt-east', sweepCenterDeg: 100, sweepRangeDeg: 90, sweepSpeed: 0.16, pitchDeg: -14 },
  { id: 'sl-pt-south', towerId: 'pt-south', sweepCenterDeg: 190, sweepRangeDeg: 100, sweepSpeed: 0.14, pitchDeg: -14 },
  { id: 'sl-pt-south-west', towerId: 'pt-south-west', sweepCenterDeg: 222, sweepRangeDeg: 60, sweepSpeed: 0.12, pitchDeg: -15 },
  { id: 'sl-pt-west', towerId: 'pt-west', sweepCenterDeg: 250, sweepRangeDeg: 100, sweepSpeed: 0.15, pitchDeg: -15 },
  { id: 'sl-pt-north', towerId: 'pt-north', sweepCenterDeg: 350, sweepRangeDeg: 90, sweepSpeed: 0.13, pitchDeg: -14 },
];

/** Perimeter CCTV (heliport-zone-local coordinates, as cameras expect). */
export const PERIMETER_CAMERAS: readonly CameraPlacement[] = [
  [166, 106], [339, 245], [246, 520], [-4, 350], [330, 466], [-6, 200],
].map(([x, z], i) => ({
  id: `cam-perimeter-${i}`,
  x: x! - 120,
  z: z! - 380,
  height: 5.6,
  sweepCenterDeg: outwardHeading(x!, z!),
  sweepRangeDeg: 70,
}));
