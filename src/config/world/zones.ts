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
    id: 'submarine-docks', name: 'Submarine Docks', status: 'landmark',
    x: -560, z: 690, padRadius: 95, padHeight: 4, padFalloff: 60, boundaryRadius: 220,
    description: 'Sheltered southern inlet with submarine pens, cranes and fuel depot.',
  },
  {
    id: 'heliport', name: 'Military Heliport', status: 'playable',
    x: 120, z: 380, padRadius: 168, padHeight: 17, padFalloff: 70, boundaryRadius: 240,
    description: 'Forward air base: helipads, maintenance hangar, control tower and barracks.',
  },
  {
    id: 'northern-perimeter', name: 'Northern Perimeter & Forest', status: 'planned',
    x: -40, z: -720, padRadius: 0, padHeight: 0, padFalloff: 0, boundaryRadius: 300,
    description: 'Dense boreal forest belt with perimeter fence, outposts and patrol tracks.',
  },
  {
    id: 'comms-radar', name: 'Communications & Radar Station', status: 'landmark',
    x: 540, z: -300, padRadius: 55, padHeight: 196, padFalloff: 60, boundaryRadius: 160,
    description: 'Radome and antenna farm on the Kestrel massif, reached by a switchback road.',
  },
  {
    id: 'main-hangar', name: 'Main Military Hangar', status: 'planned',
    x: -230, z: 60, padRadius: 160, padHeight: 30, padFalloff: 80, boundaryRadius: 240,
    description: 'Central aircraft and vehicle hangar complex and motor pool.',
  },
  {
    id: 'underground-facility', name: 'Underground Facility', status: 'planned',
    x: 250, z: -70, padRadius: 60, padHeight: 46, padFalloff: 60, boundaryRadius: 140,
    description: 'Blast-door portal into the mountain; connects to hangar and research tunnels.',
  },
  {
    id: 'prison', name: 'Prison Complex', status: 'planned',
    x: -720, z: -150, padRadius: 120, padHeight: 28, padFalloff: 70, boundaryRadius: 200,
    description: 'Isolated detention block with exercise yard and guard towers.',
  },
  {
    id: 'weapons-research', name: 'Weapons Research Facility', status: 'planned',
    x: 40, z: -900, padRadius: 140, padHeight: 16, padFalloff: 70, boundaryRadius: 220,
    description: 'Northern coastal laboratory complex with test range and secure vault.',
  },
];

export const getZone = (id: string): ZoneConfig => {
  const zone = ZONES.find((z) => z.id === id);
  if (!zone) throw new Error(`Unknown zone: ${id}`);
  return zone;
};
