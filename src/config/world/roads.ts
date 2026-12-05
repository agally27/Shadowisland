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
    // Supply road: from the south shore landing, up the mesa flank to the main gate.
    id: 'supply-road', width: 6, kind: 'paved', maxGrade: 0.14,
    points: [[-10, 205], [20, 178], [62, 150], [104, 118], [112, 92], [96, 76], [60, 72], [24, 66], [12, 54], [12, 40]],
  },
  {
    // Ridge trail: from the vantage down the ridge's south shoulder, across the valley and up the west ramp to the postern.
    id: 'ridge-trail', width: 3.4, kind: 'path', maxGrade: 0.42, shoulder: 8,
    points: [[-163, 9], [-157, 22], [-148, 34], [-136, 36], [-126, 24], [-120, 8], [-114, -6], [-104, -14], [-92, -14], [-82, -14], [-72, -14], [-64, -14]],
  },
  {
    // Shore path: valley → along the north shore → up the ravine to the breach.
    id: 'shore-path', width: 3.2, kind: 'path', maxGrade: 0.45, shoulder: 6,
    points: [[-120, -34], [-110, -70], [-90, -100], [-50, -108], [0, -110], [20, -110], [31, -107], [36, -100], [37, -92], [36, -82], [34, -70], [32, -60]],
  },
];
