/**
 * Layout data types: structures, guards, sensors. Coordinates are LOCAL to the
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

