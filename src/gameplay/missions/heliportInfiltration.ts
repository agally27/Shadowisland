import type { MissionDef } from '../MissionSystem';
import { getZone } from '../../config/world/zones';

const hz = getZone('heliport');

/** Sector 1 mission: infiltrate the heliport and recover the flight manifest. */
export const HELIPORT_MISSION: MissionDef = {
  id: 'sector-1',
  name: 'Sector 1 — Heliport',
  briefing:
    'Insertion complete. The garrison flies supply runs from the forward heliport. ' +
    'Slip through the damaged east fence, recover the flight manifest from the operations office ' +
    'and leave by the northern service road. Avoid detection: searchlights and cameras will raise the alarm.',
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
      id: 'exfil', kind: 'reach', text: 'Exfiltrate via the northern service road',
      area: { shape: 'circle', x: hz.x - 10, z: hz.z - 116, radius: 12 },
      completeMessage: 'Exfiltration point reached.',
    },
  ],
  completeText:
    'Sector 1 complete. The manifest lists night flights to the Communications Station and the Main Hangar. ' +
    'Further sectors of Shadow Island are under construction.',
};
