import type { MissionDef } from '../MissionSystem';
import { getZone } from '../../config/world/zones';

const hz = getZone('heliport');

/** Sector 1 mission: infiltrate the heliport and recover the flight manifest. */
export const HELIPORT_MISSION: MissionDef = {
  id: 'sector-1',
  name: 'Sector 1 — Heliport',
  briefing:
    'Insertion complete. You are ashore in the south-west cove. Climb the cliff path to the facility on the plateau, ' +
    'get past the perimeter wall, slip into the heliport compound through its damaged east fence and recover the ' +
    'flight manifest from the operations office. Then head north toward the research complex. ' +
    'Avoid detection: tower searchlights, cameras and patrols will raise the alarm.',
  objectives: [
    {
      id: 'infiltrate', kind: 'reach', text: 'Infiltrate the heliport compound',
      area: { shape: 'box', minX: hz.x - 108, maxX: hz.x + 108, minZ: hz.z - 88, maxZ: hz.z + 88 },
      completeMessage: 'Inside the perimeter. Checkpoint reached.',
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
    'Sector 1 complete. The manifest lists night flights into the research complex. ' +
    'Further sectors of Shadow Island are under construction.',
};
