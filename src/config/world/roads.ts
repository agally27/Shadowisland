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
  /** Width (m) over which cut/fill blends back into the terrain (default: path 2.5, road width-based). */
  shoulder?: number;
}

export const ROADS: readonly RoadConfig[] = [
  {
    // Supply road: cliff-top turning area → main gate → across the plateau.
    id: 'service-road', width: 7, kind: 'paved',
    points: [[398, 420], [380, 410], [366, 404], [344, 402], [312, 398],
      [286, 372], [276, 318], [262, 270], [236, 236], [196, 218], [160, 214]],
  },
  {
    id: 'north-link', width: 8, kind: 'paved',
    points: [[110, 300], [110, 266], [116, 236], [124, 222]],
  },
  {
    id: 'south-link', width: 7, kind: 'paved',
    points: [[110, 452], [108, 486], [80, 506], [40, 512], [18, 507]],
  },
  {
    // The climb: shingle → gorge A → ledge along the cliff face → gorge B →
    // through the spruce forest → the overlook → down the escarpment to the SW gate.
    id: 'cove-path', width: 3.4, kind: 'path', maxGrade: 0.36, shoulder: 5,
    points: [[-98, 716], [-110, 700], [-122, 684], [-136, 664], [-150, 648],
      [-170, 632], [-190, 614], [-210, 596],
      [-204, 578], [-192, 560], [-178, 540], [-168, 526],
      [-150, 506], [-126, 482], [-102, 462], [-86, 452],
      [-74, 458], [-62, 472], [-42, 490], [-22, 504], [-6, 508], [8, 504], [18, 507]],
  },
];
