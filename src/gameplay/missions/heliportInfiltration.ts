import type { MissionDef } from '../MissionSystem';
import { getZone } from '../../config/world/zones';
import { OVERLOOK } from '../../config/world/facilityLayout';

const hz = getZone('heliport');

/**
 * The final mission: one man, ashore alone in a blizzard. Climb the cove
 * gorges to the wooded ridge, thin the garrison from the overlook with the
 * rifle, slip through the south-west postern and take the flight manifest.
 */
export const HELIPORT_MISSION: MissionDef = {
  id: 'sector-1',
  name: 'Final Mission — Shadow Island',
  briefing:
    'Last job. After this one there is nobody left to send and nobody left to answer to. ' +
    'You are ashore alone in the south-west cove; the boat will not come back. The blacksite sits on the plateau above the cliffs. ' +
    'Climb the gorges and the ledge path to the wooded ridge, then take the overlook: from there the rifle reaches the ' +
    'south-west postern and the barracks yard. Drop the postern sentry and the barracks patrol before anyone finds a body, go in through the postern, ' +
    'and take the flight manifest from the operations office. Then north, to the research complex. ' +
    'Towers, searchlights, cameras and patrols: if they see you, it is over.',
  objectives: [
    {
      id: 'overlook', kind: 'reach', text: 'Climb the cliffs and reach the overlook on Spruce Ridge',
      area: { shape: 'circle', x: OVERLOOK.x, z: OVERLOOK.z, radius: OVERLOOK.radius + 4 },
      completeMessage: 'Overlook. Scope with right mouse / Q, fire with left mouse / F, hold Shift to steady.',
    },
    {
      id: 'clear-gate', kind: 'eliminate', guardIds: ['g-sw-gate', 'g-barracks'],
      text: 'Eliminate the postern sentry and the barracks patrol',
      completeMessage: 'Postern clear. Move before the next rotation.',
    },
    {
      id: 'infiltrate', kind: 'reach', text: 'Infiltrate the compound through the south-west postern',
      area: { shape: 'box', minX: hz.x - 108, maxX: hz.x + 108, minZ: hz.z - 88, maxZ: hz.z + 88 },
      completeMessage: 'Inside the wire. Checkpoint reached.',
    },
    {
      id: 'manifest', kind: 'collect', itemId: 'flight-manifest',
      text: 'Retrieve the flight manifest from the operations office',
      completeMessage: 'Flight manifest secured.',
    },
    {
      id: 'exfil', kind: 'reach', text: 'Move north toward the research complex',
      area: { shape: 'circle', x: hz.x - 10, z: hz.z - 116, radius: 12 },
      completeMessage: 'Research complex approach reached.',
    },
  ],
  completeText:
    'The manifest lists night flights into the research complex, and a name you have not heard in twenty years. ' +
    'The rest of Shadow Island is still under construction.',
};
