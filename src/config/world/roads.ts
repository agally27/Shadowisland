/**
 * Road network connecting the zones. Control points are in world XZ; the
 * terrain system smooths them into Catmull-Rom splines, grades the profile
 * (cut & fill, max ~11% grade) and flattens/paints the ground across them.
 * `tunnel` is reserved for the underground network (planned).
 */
export interface RoadConfig {
  id: string;
  width: number;
  kind: 'paved' | 'track' | 'tunnel';
  points: ReadonlyArray<readonly [number, number]>;
}

export const ROADS: readonly RoadConfig[] = [
  {
    id: 'docks-heliport', width: 9, kind: 'paved',
    points: [[-600, 670], [-540, 660], [-470, 640], [-400, 625], [-330, 590], [-250, 585], [-180, 545], [-110, 548], [-50, 510], [20, 515], [80, 495], [108, 470], [110, 452]],
  },
  {
    id: 'heliport-hangar', width: 9, kind: 'paved',
    points: [[110, 300], [108, 260], [80, 225], [30, 205], [-10, 170], [-70, 150], [-130, 110], [-200, 90]],
  },
  {
    id: 'hangar-prison', width: 7, kind: 'track',
    points: [[-380, 60], [-440, 50], [-500, 0], [-540, -50], [-610, -70], [-660, -120]],
  },
  {
    id: 'hangar-research', width: 7, kind: 'track',
    points: [[-230, -90], [-190, -170], [-230, -250], [-170, -330], [-140, -420], [-170, -510], [-120, -600], [-60, -700], [-20, -780], [10, -830]],
  },
  {
    id: 'hangar-underground', width: 8, kind: 'paved',
    points: [[-90, 40], [-20, 30], [40, -5], [120, -20], [170, -45], [200, -50]],
  },
  {
    // Switchbacks up the Kestrel massif to the radar station.
    id: 'radar-switchback', width: 6, kind: 'track',
    points: [[270, -60], [340, -50], [400, -90], [350, -140], [410, -170], [470, -150], [430, -210], [480, -250], [525, -290]],
  },
  {
    // Service track from the damaged east fence, over the ridge, down to the coast.
    id: 'heliport-east-track', width: 5, kind: 'track',
    points: [[230, 390], [280, 405], [320, 440], [340, 490], [390, 520], [440, 575], [500, 600], [560, 650]],
  },
  {
    id: 'coast-road', width: 6, kind: 'track',
    points: [[110, 452], [130, 520], [170, 600], [240, 680], [330, 720], [430, 730]],
  },
];
