/**
 * The eight principal zones of the island. `status` makes the distinction
 * between implemented, placeholder and planned content explicit:
 *   playable — full detail, collision, AI (built in this version)
 *   landmark — low-detail silhouette visible from the playable area
 *   planned  — terrain pad and road access only, content not yet built
 */
export type ZoneStatus = 'playable' | 'landmark' | 'planned';

export interface ZoneConfig {
  id: string;
  name: string;
  status: ZoneStatus;
  x: number;
  z: number;
  /** Radius of the flattened building pad (0 = no pad). */
  padRadius: number;
  padHeight: number;
  /** Blend distance from pad edge back to natural terrain. */
  padFalloff: number;
  /** Rough gameplay boundary radius for zone membership / streaming. */
  boundaryRadius: number;
  description: string;
}

export const ZONES: readonly ZoneConfig[] = [
  {
    id: 'fortress', name: 'The Fortress', status: 'playable',
    x: 0, z: 0, padRadius: 66, padHeight: 32, padFalloff: 14, boundaryRadius: 95,
    description: 'Walled garrison on the mesa: corner towers, inner wall, outer fence, command post.',
  },
  {
    id: 'vantage', name: 'Vantage Ridge', status: 'playable',
    x: -168, z: 6, padRadius: 0, padHeight: 0, padFalloff: 0, boundaryRadius: 60,
    description: 'Rock crown on the wooded ridge west of the valley: the sniper position and insertion point.',
  },
];

export const getZone = (id: string): ZoneConfig => {
  const zone = ZONES.find((z) => z.id === id);
  if (!zone) throw new Error(`Unknown zone: ${id}`);
  return zone;
};
