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
  /**
   * Crowns: small raised tops (circular, flat-ish, rock-dressed by outcrops)
   * that guarantee a height, e.g. a sniper vantage on a ridge.
   */
  crowns?: ReadonlyArray<{ x: number; z: number; radius: number; height: number; blend: number }>;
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
 * Fortress island (build 0.6): one small, detailed battlefield. The fortress
 * stands on a raised mesa (the "high plain", ~20 m above the lowland) near the
 * north-east shore. West of it, across a shallow valley, a wooded ridge rises
 * higher than the mesa: its rock crown is the sniper vantage where the
 * operative starts, looking down over the walls. Everything that matters is
 * within ~250 m of the fortress.
 */
export const ISLAND_CONFIG: IslandConfig = {
  seed: 7351,
  halfSize: 512,
  coastRadius: 240,
  coastNoise: 0.1,
  seaLevel: 0,
  seaFloor: -30,
  landBaseHeight: 12,
  hillHeight: 2.5,
  hillScale: 0.01,
  detailHeight: 0.5,
  valleys: { depth: 0, width: 0.1, scale: 0.0017 },
  coast: { cliffiness: 0.95, cliffSharpness: 0.07, rockiness: 6 },
  seaStacks: { height: 16, threshold: 0.8 },
  outline: [
    [-250, -112], [-130, -128], [0, -124], [96, -118], [146, -70], [156, 30], [140, 130],
    [70, 200], [-30, 222], [-140, 196], [-236, 132], [-282, 30],
  ],
  cliffWidth: 10,
  // The mesa: a steep-sided high plain carrying the fortress (wall ±60 × ±50,
  // outer fence 10 m beyond it, then a bare strip to the escarpment edge).
  plateau: {
    outline: [
      [-74, -86], [74, -86], [92, -68], [92, 72], [74, 90], [-74, 90], [-92, 72], [-92, -68],
    ],
    height: 32,
    blend: 12,
  },
  // The vantage crown: a rock top on the ridge, ~18 m above the mesa.
  crowns: [{ x: -170, z: 6, radius: 9, height: 50, blend: 22 }],
  beaches: [],
  forestDensity: 0.75,
  forests: [
    // Spruce on the ridge's back slopes and down into the valley.
    { x: -200, z: -30, radius: 80, density: 5 },
    { x: -190, z: 70, radius: 70, density: 4.5 },
    { x: -125, z: 120, radius: 65, density: 4 },
    { x: -120, z: -95, radius: 45, density: 3.5 },
    // The forest approach: timber along both flanks of the valley floor, so an
    // operative can work from the ridge to the escarpment under the canopy
    // (the sight-line clearings and the west ramp stay open).
    { x: -128, z: -50, radius: 34, density: 4 },
    { x: -126, z: 58, radius: 38, density: 4 },
    { x: -105, z: -78, radius: 26, density: 3 },
    { x: -104, z: 92, radius: 30, density: 3.5 },
    // Lowland woods south of the mesa and down to the south shore.
    { x: -40, z: 150, radius: 60, density: 4 },
    { x: 50, z: 140, radius: 55, density: 3.5 },
    { x: -175, z: 150, radius: 50, density: 3.5 },
    // Thin timber on the east and north-west shore flats.
    { x: 125, z: 60, radius: 35, density: 2.5 },
    { x: -70, z: -112, radius: 28, density: 2.5 },
  ],
  gullies: [
    // West ramp: a cut up the escarpment from the valley to the postern strip.
    { from: [-138, -14], to: [-84, -14], fromH: 13, toH: 32, width: 16, ease: 1, terraceStep: 2.2, terrace: 0.35, meander: 0 },
    // North ravine: a rocky cleft up the mesa's north face to the breach.
    { from: [37, -104], to: [35, -76], fromH: 10, toH: 32, width: 14, ease: 1.1, terraceStep: 2.6, terrace: 0.5, meander: 2 },
  ],
  outcrops: [
    // The vantage: a rock crown on the ridge, the sniper position.
    { x: -170, z: 6, radius: 10, height: 1.6, stretch: 1.5, angle: 0 },
    { x: -182, z: -34, radius: 14, height: 6, stretch: 1.4, angle: 30 },
    { x: -176, z: 52, radius: 13, height: 5, stretch: 1.3, angle: -20 },
    // Boulder knolls in the valley: cover on the approach.
    { x: -118, z: 40, radius: 8, height: 3 },
    { x: -112, z: -52, radius: 9, height: 3.5, stretch: 1.4, angle: 40 },
    { x: -128, z: -86, radius: 10, height: 4 },
    // Rock spurs on the north shore below the ravine.
    { x: 4, z: -94, radius: 10, height: 4, stretch: 1.5, angle: 10 },
    { x: 74, z: -104, radius: 11, height: 4 },
  ],
  undulation: { height: 1.6, scale: 0.025 },
  centre: { x: -40, z: 30, radius: 250 },
  mountains: [
    // The vantage ridge, west of the valley.
    { id: 'vantage-ridge', x: -196, z: 10, radius: 72, height: 34, stretchZ: 1.9 },
    // Low ground rising toward the south-west.
    { id: 'south-rise', x: -120, z: 170, radius: 70, height: 10 },
  ],
  terrain: {
    chunkSize: 128,
    lodSegments: [64, 16, 8],
    lodDistances: [260, 720],
    generationRadius: 700,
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
  pinned: [{ zoneId: 'fortress', radius: 260 }],
} as const;
