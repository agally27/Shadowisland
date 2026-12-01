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
  /** Carved river valleys running through the interior. */
  valleys: { depth: number; width: number; scale: number };
  /** Coastline character: 0 = all beaches, 1 = all cliffs. Cliff band sharpness. */
  coast: { cliffiness: number; cliffSharpness: number; rockiness: number };
  /** Rocky islets and sea stacks offshore. */
  seaStacks: { height: number; threshold: number };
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
  hillHeight: 26,
  hillScale: 0.0042,
  detailHeight: 0.55,
  valleys: { depth: 26, width: 0.11, scale: 0.0017 },
  coast: { cliffiness: 0.55, cliffSharpness: 0.07, rockiness: 5 },
  seaStacks: { height: 26, threshold: 0.62 },
  mountains: [
    { id: 'kestrel-massif', x: 430, z: -260, radius: 470, height: 330, stretchX: 1.1 },
    { id: 'west-ridge', x: -260, z: -430, radius: 360, height: 230, stretchZ: 0.8 },
    { id: 'east-spur', x: 760, z: 230, radius: 280, height: 190 },
    { id: 'south-knoll', x: -420, z: 420, radius: 200, height: 95 },
    { id: 'north-crags', x: -620, z: -560, radius: 240, height: 170 },
    // Low ridge south-east of the heliport: the insertion overlook.
    { id: 'heliport-ridge', x: 360, z: 590, radius: 190, height: 75, stretchX: 1.4 },
  ],
  terrain: {
    chunkSize: 128,
    lodSegments: [64, 16, 8],
    lodDistances: [260, 720],
    generationRadius: 1300,
  },
};

/**
 * Terrain collision streaming. Heightfield tiles are generated around the
 * player on the same 2 m grid as the LOD0 render mesh (so collision matches
 * visuals) and released when far away. Pinned areas (zones with AI) stay
 * loaded. The sea is the natural boundary: the player cannot enter deep water.
 */
export const COLLISION_STREAMING = {
  tileSize: 128,
  cellSize: 2,
  loadRadius: 230,
  unloadRadius: 400,
  /** Water deeper than this (below sea level) blocks the player. */
  maxWadeDepth: 1.1,
  pinned: [{ zoneId: 'heliport', radius: 260 }],
} as const;
