/**
 * Authored layout for the playable Heliport zone. Coordinates are LOCAL to the
 * zone centre (see zones.ts) in metres; rotation is yaw in degrees.
 * Adding, moving or removing structures, guards or sensors is a data change.
 */
export type StructureType =
  | 'fence'
  | 'hangar'
  | 'controlTower'
  | 'barracks'
  | 'watchtower'
  | 'container'
  | 'fuelTank'
  | 'helipad'
  | 'helicopter'
  | 'lampPost'
  | 'jerseyBarrier'
  | 'crateStack'
  | 'barrelGroup'
  | 'guardBooth'
  | 'commsMast'
  | 'generator'
  | 'radome'
  | 'crane'
  | 'penHall'
  | 'submarine'
  | 'truck'
  | 'securityGate'
  | 'floodMast'
  | 'headquarters'
  | 'vehicleGarage'
  | 'helipadLarge'
  | 'satDish'
  | 'sandbags'
  | 'snowmobile'
  | 'lightTrailer'
  | 'supplyTent'
  | 'ammoCrates'
  | 'cabin'
  | 'apc'
  | 'perimeterWall'
  | 'gatehouse'
  | 'cctvPost'
  | 'researchBlock'
  | 'warehouse'
  | 'powerHouse'
  | 'stairs'
  | 'pier'
  | 'patrolBoat'
  | 'raidingCraft'
  | 'rockOutcrop'
  | 'pedestrianGate'
  | 'bunkerTower'
  | 'fuelPoint'
  | 'fuelBowser'
  | 'parkingBay'
  | 'genset'
  | 'equipmentStore';

export type StructureParams = Record<string, number | string | boolean>;

export interface StructurePlacement {
  id?: string;
  type: StructureType;
  x: number;
  z: number;
  /** Optional vertical offset above the terrain. */
  y?: number;
  rotation?: number;
  params?: StructureParams;
}

export interface PatrolWaypoint {
  x: number;
  z: number;
  /** Seconds to pause and scan at this point. */
  wait?: number;
}

/** Per-guard perception overrides (defaults in AI_CONFIG.vision). */
export interface GuardPerception {
  range?: number;
  fovDeg?: number;
  /** All-round awareness radius: inside it, a guard notices a visible player in any direction. */
  detectionRadius?: number;
}

export interface GuardPlacement {
  id: string;
  route: readonly PatrolWaypoint[];
  mode: 'loop' | 'pingpong' | 'stationary';
  /** Facing (deg) for stationary guards. */
  facing?: number;
  /** Patrol walking speed (m/s). */
  walkSpeed?: number;
  /** Chance (0..1) of an unscripted pause to look around at a waypoint without `wait`. */
  pauseChance?: number;
  perception?: GuardPerception;
}

export interface SearchlightPlacement {
  id: string;
  /** Id of the watchtower it is mounted on. */
  towerId: string;
  sweepCenterDeg: number;
  sweepRangeDeg: number;
  sweepSpeed: number;
  pitchDeg: number;
}

export interface CameraPlacement {
  id: string;
  x: number;
  z: number;
  height: number;
  sweepCenterDeg: number;
  sweepRangeDeg: number;
}

const fence = (ax: number, az: number, bx: number, bz: number): StructurePlacement => ({
  type: 'fence', x: ax, z: az, params: { toX: bx, toZ: bz, height: 3.2 },
});

export const HELIPORT_STRUCTURES: readonly StructurePlacement[] = [
  // Perimeter fence with a north gate, south gate and a damaged east section.
  fence(-110, -90, -17, -90), fence(-3, -90, 110, -90),
  fence(110, -90, 110, 6), fence(110, 13, 110, 90),
  fence(110, 90, -3, 90), fence(-17, 90, -110, 90),
  fence(-110, 90, -110, -90),

  { id: 'hangar-1', type: 'hangar', x: -66, z: -42, rotation: 90, params: { width: 30, length: 44, height: 13 } },
  { id: 'control-tower', type: 'controlTower', x: 62, z: -58, rotation: 0 },
  { id: 'ops-office', type: 'barracks', x: 75, z: 56, rotation: 0, params: { width: 18, depth: 10, enterable: true, label: 'OPS' } },
  { type: 'barracks', x: -78, z: 60, rotation: 0, params: { width: 24, depth: 9 } },
  { type: 'barracks', x: -46, z: 64, rotation: 0, params: { width: 20, depth: 9 } },

  { type: 'helipad', x: -40, z: 14, params: { radius: 11 } },
  { type: 'helipadLarge', x: 4, z: 14, params: { size: 30 } },
  { type: 'helipad', x: 48, z: 14, params: { radius: 11 } },
  { type: 'helicopter', x: -40, z: 14, rotation: 200, params: { livery: 0 } },
  { type: 'helicopter', x: 4, z: 15, rotation: 170, params: { livery: 1 } },

  // Security checkpoints on both fence gaps.
  { id: 'gate-south', type: 'securityGate', x: -10, z: 90, rotation: 0, params: { width: 14 } },
  { id: 'gate-north', type: 'securityGate', x: -10, z: -90, rotation: 180, params: { width: 14 } },

  { id: 'hq', type: 'headquarters', x: -82, z: 20, rotation: 0 },
  { id: 'garage', type: 'vehicleGarage', x: -32, z: -76, rotation: 0 },
  { type: 'satDish', x: -78, z: 2, rotation: 200, params: { radius: 3 } },

  // Motor pool.
  { type: 'truck', x: -32, z: -77, rotation: 180, params: { variant: 0, paint: 0 } },
  { type: 'truck', x: -30, z: -52, rotation: 90, params: { variant: 0, paint: 0 } },
  { type: 'truck', x: -26, z: -40, rotation: 95, params: { variant: 1, paint: 2 } },
  { type: 'truck', x: -50, z: 30, rotation: 90, params: { variant: 0, paint: 1 } },
  { type: 'truck', x: 52, z: 62, rotation: 200, params: { variant: 0, paint: 1 } },
  { type: 'truck', x: -25, z: 108, rotation: 50, params: { variant: 1, paint: 0 } },

  // Field equipment (build 0.3).
  { type: 'sandbags', x: 132, z: 62, rotation: 270 },
  { type: 'sandbags', x: 8, z: 108, rotation: 180, params: { radius: 2.2 } },
  { type: 'snowmobile', x: -101, z: -4, rotation: 95, params: { paint: 0 } },
  { type: 'snowmobile', x: -101, z: -1, rotation: 92, params: { paint: 1 } },
  { type: 'snowmobile', x: -100, z: 2.2, rotation: 98, params: { paint: 0 } },
  { type: 'lightTrailer', x: 66, z: -80, rotation: 160 },
  { type: 'supplyTent', x: 40, z: -80, rotation: 0 },
  { type: 'supplyTent', x: 50, z: -79, rotation: 0, params: { length: 5 } },
  { type: 'ammoCrates', x: -38, z: -28, rotation: 20 },
  { type: 'ammoCrates', x: 58, z: 72, rotation: -30 },

  // Armour in the motor pool.
  { type: 'apc', x: -60, z: 52, rotation: 90 },
  { type: 'apc', x: 36, z: -48, rotation: 0 },

  // Industrial floodlighting over the pads.
  { type: 'floodMast', x: -20, z: 30 },
  { type: 'floodMast', x: 30, z: 30 },
  { type: 'floodMast', x: 70, z: -16 },
  { type: 'floodMast', x: -30, z: -12 },

  { type: 'fuelTank', x: -92, z: -78, params: { radius: 4.2, height: 7 } },
  { type: 'fuelTank', x: -80, z: -78, params: { radius: 4.2, height: 7 } },
  { type: 'fuelTank', x: -68, z: -78, params: { radius: 4.2, height: 7 } },

  // Container yard — primary stealth cover.
  { type: 'container', x: 18, z: -40, rotation: 0, params: { color: 0 } },
  { type: 'container', x: 18, z: -37.4, rotation: 0, params: { color: 2 } },
  { type: 'container', x: 18, z: -38.7, y: 2.6, rotation: 0, params: { color: 1 } },
  { type: 'container', x: 32, z: -62, rotation: 90, params: { color: 3 } },
  { type: 'container', x: 35, z: -62, rotation: 90, params: { color: 0 } },
  { type: 'container', x: 38, z: -62, rotation: 92, params: { color: 2 } },
  { type: 'container', x: -18, z: 56, rotation: 4, params: { color: 1 } },
  { type: 'container', x: -18, z: 59, rotation: 0, params: { color: 3 } },
  { type: 'container', x: -18, z: 57.5, y: 2.6, rotation: 2, params: { color: 0 } },
  { type: 'container', x: 96, z: -18, rotation: 90, params: { color: 2 } },
  { type: 'container', x: 92, z: 24, rotation: 75, params: { color: 1 } },
  { type: 'container', x: 22, z: 74, rotation: 0, params: { color: 3, length: 6 } },
  { type: 'container', x: 26, z: 70, rotation: 30, params: { color: 0, length: 6 } },

  { id: 'tower-nw', type: 'watchtower', x: -100, z: -80, rotation: 135 },
  { id: 'tower-ne', type: 'watchtower', x: 100, z: -80, rotation: 225 },
  { id: 'tower-se', type: 'watchtower', x: 100, z: 80, rotation: 315 },
  { id: 'tower-sw', type: 'watchtower', x: -100, z: 80, rotation: 45 },

  { type: 'guardBooth', x: 4, z: 82, rotation: 0 },
  { type: 'guardBooth', x: 4, z: -82, rotation: 180 },
  { type: 'jerseyBarrier', x: -24, z: 96, rotation: 0 },
  { type: 'jerseyBarrier', x: 6, z: 97, rotation: 8 },
  { type: 'jerseyBarrier', x: -24, z: -97, rotation: 0 },
  { type: 'jerseyBarrier', x: 6, z: -96, rotation: -6 },
  { type: 'jerseyBarrier', x: 60, z: 30, rotation: 90 },
  { type: 'jerseyBarrier', x: 60, z: -6, rotation: 90 },

  { type: 'crateStack', x: -30, z: -20, rotation: 15 },
  { type: 'crateStack', x: 72, z: 30, rotation: -10 },
  { type: 'crateStack', x: -66, z: 6, rotation: 40 },
  { type: 'crateStack', x: 40, z: 50, rotation: 0 },
  { type: 'barrelGroup', x: -58, z: -74, rotation: 0 },
  { type: 'barrelGroup', x: 82, z: -40, rotation: 30 },
  { type: 'barrelGroup', x: 8, z: 66, rotation: 70 },

  // Refuelling point, bowser and marked vehicle bays (build 0.4.1).
  { id: 'fuel-point', type: 'fuelPoint', x: 62, z: -30, rotation: 0 },
  { type: 'fuelBowser', x: 64, z: -41, rotation: 0 },
  { id: 'parking-bays', type: 'parkingBay', x: 30, z: -22, rotation: 0, params: { count: 5 } },
  { type: 'truck', x: 21.6, z: -21.5, rotation: 180, params: { variant: 0, paint: 0 } },
  { type: 'truck', x: 30, z: -21.5, rotation: 180, params: { variant: 1, paint: 1 } },
  { type: 'apc', x: 38.4, z: -21.5, rotation: 180 },
  { id: 'genset', type: 'genset', x: 75, z: 12, rotation: 0 },
  { id: 'equipment-store', type: 'equipmentStore', x: 83, z: -80, rotation: 0 },
  { type: 'cctvPost', x: -22, z: 86, rotation: 180 },
  { type: 'cctvPost', x: -22, z: -86, rotation: 0 },

  { type: 'commsMast', x: 80, z: -70, params: { height: 26 } },
  { type: 'generator', x: 86, z: -50, rotation: 90 },
  { type: 'generator', x: -98, z: 40, rotation: 0 },

  // Lamp posts along the central road and pads.
  ...[-75, -45, -15, 45, 75].map((z): StructurePlacement => ({ type: 'lampPost', x: -18, z, rotation: 90 })),
  ...[-60, -16, 26, 70].map((x): StructurePlacement => ({ type: 'lampPost', x, z: -6, rotation: 0 })),
  { type: 'lampPost', x: 66, z: 44, rotation: 180 },
  { type: 'lampPost', x: -60, z: 46, rotation: 0 },
];

export const HELIPORT_GUARDS: readonly GuardPlacement[] = [
  {
    id: 'g-east-fence', mode: 'pingpong', walkSpeed: 1.4, pauseChance: 0.5,
    route: [{ x: 96, z: -66, wait: 3 }, { x: 96, z: 0 }, { x: 96, z: 70, wait: 4 }],
  },
  {
    id: 'g-pads', mode: 'loop',
    route: [{ x: -60, z: -4 }, { x: 28, z: -4, wait: 2 }, { x: 66, z: 34 }, { x: 28, z: 36, wait: 2 }, { x: -60, z: 34 }],
  },
  { id: 'g-south-gate', mode: 'stationary', route: [{ x: -2, z: 80 }], facing: 180, perception: { range: 32, fovDeg: 95 } },
  {
    id: 'g-hangar', mode: 'loop',
    route: [{ x: -46, z: -76, wait: 2 }, { x: -100, z: -62 }, { x: -100, z: -18, wait: 3 }, { x: -46, z: -14 }],
  },
  {
    id: 'g-barracks', mode: 'pingpong',
    route: [{ x: -96, z: 44, wait: 2 }, { x: -30, z: 44 }, { x: -30, z: 80, wait: 3 }],
  },
  {
    id: 'g-ops', mode: 'loop',
    route: [{ x: 48, z: -36, wait: 2 }, { x: 48, z: 40 }, { x: 88, z: 42, wait: 3 }, { x: 86, z: -30 }],
  },
  {
    id: 'g-outer-track', mode: 'pingpong', walkSpeed: 1.3, pauseChance: 0.6,
    perception: { range: 26, detectionRadius: 6 },
    route: [{ x: 116, z: 12, wait: 4 }, { x: 176, z: 14 }, { x: 196, z: 60, wait: 5 }],
  },
  // Main gate sentry (inside the gatehouse, watching the service road).
  { id: 'g-main-gate', mode: 'stationary', route: [{ x: 214, z: 26 }], facing: 82, perception: { range: 30, fovDeg: 90 } },
  // South-west gate sentry: posted inside the postern, watching the ridge path.
  { id: 'g-sw-gate', mode: 'stationary', route: [{ x: -106, z: 114 }], facing: 250, perception: { range: 34, fovDeg: 100 } },
  // West wall patrol: walks the inside of the wall above the cove approach.
  {
    id: 'g-west-wall', mode: 'pingpong', walkSpeed: 1.3, pauseChance: 0.6,
    route: [{ x: -126, z: -40, wait: 4 }, { x: -128, z: 20 }, { x: -122, z: 92, wait: 5 }],
  },
];

export const HELIPORT_SEARCHLIGHTS: readonly SearchlightPlacement[] = [
  { id: 'sl-se', towerId: 'tower-se', sweepCenterDeg: 315, sweepRangeDeg: 70, sweepSpeed: 0.22, pitchDeg: -16 },
  { id: 'sl-nw', towerId: 'tower-nw', sweepCenterDeg: 135, sweepRangeDeg: 80, sweepSpeed: 0.18, pitchDeg: -15 },
];

export const HELIPORT_CAMERAS: readonly CameraPlacement[] = [
  { id: 'cam-ops', x: 84.5, z: 61.5, height: 3.4, sweepCenterDeg: 330, sweepRangeDeg: 90 },
  { id: 'cam-hangar', x: -48, z: -20, height: 6, sweepCenterDeg: 60, sweepRangeDeg: 80 },
];

/**
 * Player insertion point (heliport-zone-local) and initial facing (deg, 0 = north):
 * on the shingle of the landing cove beside the beached insertion craft, with
 * the walled facility on the plateau above to the north-east.
 */
export const HELIPORT_SPAWN = { x: -218, z: 334, facing: 323 } as const;
