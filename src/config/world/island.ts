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
  /**
   * Explicit coastline (closed polygon, world XZ). When present the island
   * shape comes from signed distance to this outline (plus noise) instead of
   * the radial mask — precise, art-directable geography.
   */
  outline?: ReadonlyArray<readonly [number, number]>;
  /** Width (m) over which the coast rises from the waterline: small = cliffs. */
  cliffWidth?: number;
  /** Upper plateau holding the facility. */
  plateau?: { outline: ReadonlyArray<readonly [number, number]>; height: number; blend: number };
  /** Rocky beaches / coves: gentle shore ramp instead of cliffs. */
  beaches?: ReadonlyArray<{ x: number; z: number; radius: number; slope: number }>;
  /** Overall forest density multiplier (sparse on a rocky Arctic island). */
  forestDensity?: number;
  /** Dense forest areas: tree-density multiplier, fading out to the radius. */
  forests?: ReadonlyArray<{ x: number; z: number; radius: number; density: number }>;
  /**
   * Concave gullies cut from a beach up to the plateau edge (floor height
   * fromH → toH, eased so it is gentle near the sea and steep near the top).
   * They open a sight line from the shore to the facility above.
   */
  gullies?: Array<{
    from: [number, number]; to: [number, number]; fromH: number; toH: number; width: number; ease: number;
    /** Stepped benches: riser height (m) and how strongly the floor is terraced (0..1). */
    terraceStep?: number; terrace?: number;
    /** Lateral wander of the gully axis (m) so the climb winds instead of running straight. */
    meander?: number;
  }>;
  /**
   * Authored rock outcrops: knolls of exposed, fractured rock pushed up through
   * the snow (added after gullies and beaches so they stand proud of both).
   */
  outcrops?: ReadonlyArray<{ x: number; z: number; radius: number; height: number; stretch?: number; angle?: number }>;
  /** Medium-scale undulation (m, frequency) off the plateau: uneven ground, not a flat snowfield. */
  undulation?: { height: number; scale: number };
  /** Centre used for sea-ice placement and the ocean ring. */
  centre?: { x: number; z: number; radius: number };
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

/**
 * Blacksite island (build 0.5): a small (~650 m), sheer-sided rock in the
 * Arctic Ocean. The walled base sits on a high plateau ringed by sea cliffs
 * (the "high castle"). West of it rises a higher wooded ridge whose east edge
 * overlooks the compound. The only way up is from a tiny shingle cove at the
 * foot of the south-west cliffs: a narrow gorge, a ledge path along the cliff
 * face, then a second gorge out into the forest.
 */
export const ISLAND_CONFIG: IslandConfig = {
  seed: 7351,
  halfSize: 1024,
  coastRadius: 340,
  coastNoise: 0.1,
  seaLevel: 0,
  seaFloor: -38,
  landBaseHeight: 26,
  hillHeight: 5,
  hillScale: 0.007,
  detailHeight: 0.6,
  valleys: { depth: 0, width: 0.1, scale: 0.0017 },
  coast: { cliffiness: 0.95, cliffSharpness: 0.07, rockiness: 7 },
  seaStacks: { height: 22, threshold: 0.8 },
  outline: [
    // North shore below the research block.
    [-150, 110], [-90, 66], [0, 46], [100, 38], [200, 48], [296, 76], [362, 140],
    // East cliffs.
    [398, 222], [410, 312], [414, 400], [398, 470], [372, 540],
    // South cliffs below the base.
    [318, 598], [240, 628], [160, 636], [80, 644], [16, 664], [-34, 690],
    // The landing cove: a narrow notch in the south-west cliffs.
    [-64, 712], [-86, 730], [-112, 732], [-130, 712],
    // South-west and west: sheer cliffs under the wooded ridge.
    [-172, 690], [-214, 650], [-246, 590], [-262, 520], [-262, 440], [-246, 360], [-220, 270], [-190, 180],
  ],
  cliffWidth: 12,
  plateau: {
    outline: [
      [-30, 132], [40, 84], [130, 72], [222, 86], [312, 112], [366, 200], [378, 300], [378, 400], [360, 462],
      [320, 530], [206, 570], [90, 572], [18, 548], [-18, 505], [-30, 420], [-32, 300], [-34, 210],
    ],
    height: 34,
    blend: 38,
  },
  beaches: [{ x: -98, z: 716, radius: 30, slope: 0.16 }],
  forestDensity: 0.25,
  // Dense spruce forest on the ridge (outside the wall).
  forests: [
    { x: -140, z: 470, radius: 120, density: 5 },
    { x: -150, z: 330, radius: 90, density: 3.6 },
    { x: -170, z: 580, radius: 70, density: 3.4 },
  ],
  gullies: [
    // Gorge A: from the shingle up to a ledge partway up the cliff.
    { from: [-100, 716], to: [-150, 648], fromH: 0.6, toH: 27, width: 26, ease: 1.25, terraceStep: 2.6, terrace: 0.45, meander: 4 },
    // Gorge B: from the end of the ledge path up into the forest.
    { from: [-214, 590], to: [-170, 528], fromH: 33, toH: 58, width: 24, ease: 1.3, terraceStep: 2.8, terrace: 0.5, meander: 4 },
  ],
  outcrops: [
    // Overlook: a rock shelf at the ridge's east edge (the sniper position).
    { x: -64, z: 438, radius: 14, height: 3.5, stretch: 1.6, angle: 20 },
    { x: -96, z: 520, radius: 16, height: 6, stretch: 1.5, angle: 40 },
    { x: -150, z: 420, radius: 14, height: 5, stretch: 1.4, angle: -30 },
    { x: -200, z: 470, radius: 18, height: 7, stretch: 1.3, angle: 60 },
    { x: -120, z: 600, radius: 12, height: 5, stretch: 1.5, angle: 10 },
    { x: -130, z: 360, radius: 12, height: 4 },
    { x: -60, z: 600, radius: 16, height: 8, stretch: 1.4, angle: -20 },
  ],
  undulation: { height: 2.2, scale: 0.02 },
  centre: { x: 80, z: 390, radius: 340 },
  mountains: [
    // The wooded ridge west of the base, highest toward the south-west cliffs.
    { id: 'forest-ridge', x: -140, z: 490, radius: 175, height: 56, stretchZ: 1.4 },
    // Sea-cliff massif above the cove.
    { id: 'cove-cliffs', x: -110, z: 650, radius: 90, height: 30, stretchX: 1.3 },
    { id: 'north-rise', x: -120, z: 180, radius: 100, height: 18 },
  ],
  terrain: {
    chunkSize: 128,
    lodSegments: [64, 16, 8],
    lodDistances: [260, 720],
    generationRadius: 1400,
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
  pinned: [{ zoneId: 'heliport', radius: 330 }],
} as const;
