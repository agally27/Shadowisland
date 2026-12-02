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
    id: 'heliport', name: 'Heliport & Motor Pool', status: 'playable',
    x: 120, z: 380, padRadius: 150, padHeight: 34, padFalloff: 40, boundaryRadius: 135,
    description: 'Inner security compound: helipads, maintenance hangar, control tower, barracks, ops office.',
  },
  {
    id: 'research', name: 'Directorate Research Block', status: 'playable',
    x: 120, z: 178, padRadius: 95, padHeight: 34.5, padFalloff: 30, boundaryRadius: 105,
    description: 'The government AI research building: reinforced concrete, secure loading docks, rooftop plant.',
  },
  {
    id: 'island', name: 'Blacksite Island', status: 'playable',
    x: 0, z: 0, padRadius: 0, padHeight: 0, padFalloff: 0, boundaryRadius: 0,
    description: 'Island-wide content in world coordinates: perimeter, warehouses, comms, dock, cove.',
  },
  {
    id: 'landing-cove', name: 'Landing Cove', status: 'playable',
    x: -190, z: 640, padRadius: 0, padHeight: 0, padFalloff: 0, boundaryRadius: 95,
    description: 'Rocky south-west beach below the cliffs: the insertion point.',
  },
  {
    id: 'service-dock', name: 'Service Dock', status: 'playable',
    x: 572, z: 438, padRadius: 34, padHeight: 2.6, padFalloff: 26, boundaryRadius: 80,
    description: 'Supply pier and boathouse at the foot of the service road.',
  },
  {
    id: 'comms', name: 'Communications Array', status: 'playable',
    x: -10, z: 170, padRadius: 0, padHeight: 0, padFalloff: 0, boundaryRadius: 70,
    description: 'Radome, lattice masts and satellite uplinks on the north-west of the plateau.',
  },
];

export const getZone = (id: string): ZoneConfig => {
  const zone = ZONES.find((z) => z.id === id);
  if (!zone) throw new Error(`Unknown zone: ${id}`);
  return zone;
};
