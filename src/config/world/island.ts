/**
 * Island geography. World units are metres. Coordinate system:
 *   +X = east, -Z = north, +Y = up. Sea level is y = 0. Origin = island centre.
 * Changing these values reshapes the island without touching any system code.
 */
export interface MountainRange {
  id: string;
  x: number;
  z: number;
  radius: number;
  height: number;
  /** Stretch along X/Z to make elongated ranges. */
  stretchX?: number;
  stretchZ?: number;
}

export interface IslandConfig {
  seed: number;
  /** Half extent of the square world area (terrain chunks are generated within ±halfSize). */
  halfSize: number;
  coastRadius: number;
  coastNoise: number;
  seaLevel: number;
  seaFloor: number;
  landBaseHeight: number;
  hillHeight: number;
  hillScale: number;
  detailHeight: number;
  mountains: readonly MountainRange[];
  terrain: {
    chunkSize: number;
    /** Segments per chunk side for each LOD level (LOD0 = closest). */
    lodSegments: readonly number[];
    /** Distances (m) at which LOD0 / LOD1 end (scaled by quality). */
    lodDistances: readonly number[];
    /** Chunks are generated within this radius of the island centre. */
    generationRadius: number;
  };
}

export const ISLAND_CONFIG: IslandConfig = {
  seed: 7351,
  halfSize: 1408,
  coastRadius: 1020,
  coastNoise: 0.2,
  seaLevel: 0,
  seaFloor: -38,
  landBaseHeight: 14,
  hillHeight: 20,
  hillScale: 0.0042,
  detailHeight: 0.55,
  mountains: [
    { id: 'kestrel-massif', x: 430, z: -260, radius: 430, height: 270, stretchX: 1.1 },
    { id: 'west-ridge', x: -260, z: -430, radius: 330, height: 175, stretchZ: 0.8 },
    { id: 'east-spur', x: 760, z: 230, radius: 260, height: 150 },
    { id: 'south-knoll', x: -420, z: 420, radius: 180, height: 70 },
  ],
  terrain: {
    chunkSize: 128,
    lodSegments: [64, 16, 8],
    lodDistances: [260, 720],
    generationRadius: 1300,
  },
};

/**
 * The initial playable section: the region with collision, AI and full detail.
 * Everything outside renders at landscape detail only. Must align to the LOD0
 * grid (chunkSize / lodSegments[0] = 2 m) so collision matches visuals.
 */
export const PLAYABLE_SECTION = {
  id: 'sector-1-heliport',
  minX: -176,
  maxX: 432,
  minZ: 80,
  maxZ: 688,
  /** Collision heightfield cell size (m). */
  cellSize: 2,
} as const;
