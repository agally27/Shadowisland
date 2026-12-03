/**
 * Road network connecting the zones. Control points are in world XZ; the
 * terrain system smooths them into Catmull-Rom splines, grades the profile
 * (cut & fill, max ~11% grade) and flattens/paints the ground across them.
 * `tunnel` is reserved for the underground network (planned).
 */
export interface RoadConfig {
  id: string;
  width: number;
  kind: 'paved' | 'track' | 'path' | 'tunnel';
  points: ReadonlyArray<readonly [number, number]>;
  /** Maximum longitudinal grade (default 0.11; footpaths may be steeper — stairs). */
  maxGrade?: number;
}

export const ROADS: readonly RoadConfig[] = [
  {
    // Supply road: dock → switchbacks up the east slope → main gate → plateau.
    id: 'service-road', width: 7, kind: 'paved',
    points: [[566, 436], [526, 452], [486, 474], [446, 470], [418, 446], [392, 418], [366, 404], [344, 402], [312, 398],
      [286, 372], [276, 318], [262, 270], [236, 236], [196, 218], [160, 214]],
  },
  {
    id: 'north-link', width: 8, kind: 'paved',
    points: [[110, 300], [110, 266], [116, 236], [124, 222]],
  },
  {
    id: 'south-link', width: 7, kind: 'paved',
    points: [[110, 452], [108, 486], [80, 506], [40, 512], [6, 500], [-14, 486]],
  },
  {
    // Narrow rocky footpath from the cove up the slope to the south-west gate.
    id: 'cove-path', width: 2.6, kind: 'path', maxGrade: 0.32,
    points: [[-188, 644], [-176, 624], [-166, 600], [-150, 590], [-134, 574], [-112, 560], [-96, 542], [-78, 528], [-60, 512], [-42, 500], [-28, 492],
      // Through the gate to meet the south link (so the path grades onto the plateau, no cut at its end).
      [-21, 489.4], [-14, 484]],
  },
];
