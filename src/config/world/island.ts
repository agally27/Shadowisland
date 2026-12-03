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
 * Blacksite island: a compact (~930 × 840 m), isolated rocky island in the
 * Arctic Ocean. Steep cliffs most of the way round, moderate hills on the
 * outer edges, a raised plateau (~34 m) holding the facility, a rocky cove on
 * the south-west (player insertion) and a small service dock on the east.
 */
export const ISLAND_CONFIG: IslandConfig = {
  seed: 7351,
  halfSize: 1024,
  coastRadius: 520,
  coastNoise: 0.1,
  seaLevel: 0,
  seaFloor: -38,
  landBaseHeight: 22,
  hillHeight: 7,
  hillScale: 0.006,
  detailHeight: 0.6,
  valleys: { depth: 0, width: 0.1, scale: 0.0017 },
  coast: { cliffiness: 0.9, cliffSharpness: 0.07, rockiness: 6 },
  seaStacks: { height: 16, threshold: 0.82 },
  outline: [
    // North shore: headlands either side of a shallow bay.
    [-40, -96], [40, -122], [110, -96], [168, -132], [246, -112], [330, -76], [398, -34], [452, 8],
    // East coast: crags, then the dock inlet (beach at its head).
    [520, 56], [566, 116], [604, 192], [610, 262], [592, 330], [624, 384], [652, 420], [606, 432], [596, 470], [560, 488],
    // South-east and south shore.
    [512, 536], [476, 590], [404, 640], [330, 660], [252, 702], [172, 708], [118, 742], [42, 714], [-24, 702], [-82, 690],
    // South-west cove: a sheltered inlet with the landing beach at its head.
    [-128, 700], [-160, 676], [-184, 652], [-212, 664], [-252, 694], [-300, 664], [-316, 612],
    // West coast back to the north.
    [-286, 548], [-322, 470], [-342, 382], [-330, 300], [-302, 220], [-258, 150], [-200, 82], [-140, 14], [-84, -48],
  ],
  cliffWidth: 16,
  plateau: {
    outline: [
      [-72, 128], [40, 96], [130, 80], [222, 92], [312, 118], [360, 200], [372, 300], [372, 400], [356, 452],
      [318, 522], [206, 566], [90, 570], [0, 540], [-48, 488], [-78, 400], [-88, 300], [-84, 210],
    ],
    height: 34,
    blend: 46,
  },
  beaches: [
    { x: -190, z: 640, radius: 95, slope: 0.2 },
    { x: 600, z: 446, radius: 55, slope: 0.15 },
  ],
  forestDensity: 0.35,
  gullies: [{ from: [-188, 652], to: [-44, 506], fromH: 0.5, toH: 33, width: 70, ease: 1.7, terraceStep: 3.4, terrace: 0.6, meander: 10 }],
  // Rock knolls flanking the climb from the landing cove to the plateau edge.
  outcrops: [
    { x: -222, z: 626, radius: 20, height: 6.5, stretch: 1.5, angle: 30 },
    { x: -146, z: 650, radius: 15, height: 4.5, stretch: 1.3, angle: -20 },
    { x: -124, z: 630, radius: 16, height: 5.5, stretch: 1.6, angle: 45 },
    { x: -168, z: 588, radius: 17, height: 6, stretch: 1.4, angle: 40 },
    { x: -134, z: 604, radius: 6, height: 1.6 },
    { x: -94, z: 600, radius: 18, height: 7, stretch: 1.5, angle: 50 },
    { x: -140, z: 556, radius: 19, height: 7.5, stretch: 1.3, angle: 35 },
    { x: -108, z: 566, radius: 7, height: 2 },
    { x: -66, z: 572, radius: 16, height: 6.5, stretch: 1.6, angle: 40 },
    { x: -110, z: 528, radius: 18, height: 8, stretch: 1.4, angle: 45 },
    { x: -88, z: 506, radius: 12, height: 4.5 },
    { x: -250, z: 580, radius: 26, height: 9, stretch: 1.6, angle: 70 },
    { x: -60, z: 640, radius: 24, height: 8, stretch: 1.5, angle: 20 },
  ],
  undulation: { height: 2.4, scale: 0.018 },
  centre: { x: 135, z: 300, radius: 520 },
  mountains: [
    // Moderate hills and rock masses around the outer edges (no giant peaks).
    { id: 'north-ridge', x: 190, z: -40, radius: 170, height: 52, stretchX: 1.9 },
    { id: 'east-crags', x: 520, z: 250, radius: 130, height: 58, stretchZ: 1.4 },
    { id: 'west-knoll', x: -240, z: 300, radius: 140, height: 46, stretchZ: 1.5 },
    { id: 'south-east-rise', x: 440, z: 580, radius: 115, height: 40 },
    { id: 'south-bluff', x: 160, z: 660, radius: 110, height: 30, stretchX: 1.6 },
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
