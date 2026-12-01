/**
 * Road network connecting the zones. Roads are polylines in world XZ; the
 * terrain generator flattens the ground across each road and paints it.
 * `tunnel` segments are reserved for the underground network (planned).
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
    points: [[-540, 680], [-460, 630], [-360, 600], [-200, 560], [-60, 520], [60, 500], [100, 470], [110, 452]],
  },
  {
    id: 'heliport-hangar', width: 9, kind: 'paved',
    points: [[110, 300], [100, 250], [60, 200], [-20, 160], [-120, 120], [-200, 90]],
  },
  {
    id: 'hangar-prison', width: 7, kind: 'track',
    points: [[-380, 60], [-480, 20], [-580, -60], [-660, -120]],
  },
  {
    id: 'hangar-research', width: 7, kind: 'track',
    points: [[-230, -90], [-200, -240], [-140, -420], [-120, -600], [-60, -760], [10, -830]],
  },
  {
    id: 'hangar-underground', width: 8, kind: 'paved',
    points: [[-90, 40], [20, 10], [120, -20], [200, -50]],
  },
  {
    id: 'radar-switchback', width: 6, kind: 'track',
    points: [[300, -80], [380, -60], [450, -120], [420, -200], [490, -260], [525, -290]],
  },
  {
    id: 'heliport-east-track', width: 5, kind: 'track',
    points: [[230, 390], [300, 420], [370, 470], [420, 560]],
  },
];
