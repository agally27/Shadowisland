import type { MissionDef } from '../MissionSystem';
import { CAPTURE_POINT, WALL } from '../../config/world/fortressLayout';
import { BreakerBoard } from '../SectorSetup';

const xs = WALL.map((p) => p[0]);
const zs = WALL.map((p) => p[1]);

/**
 * Take the fortress. The operative starts on the vantage ridge with the rifle,
 * thins the garrison on the west wall, crosses the wooded valley, finds a way
 * in (main gate, west postern or the breach in the north wall), sabotages the
 * generator to black out the base, and seizes the command post by holding the
 * room.
 *
 * This is the single-player form of the planned two-sided mode: there, one
 * player attacks exactly like this, while a second player commands the
 * fortress and its AI garrison and must stop the capture.
 */
export const FORTRESS_MISSION: MissionDef = {
  id: 'fortress',
  name: 'Take the Fortress',
  briefing:
    'Last job. The garrison sits on the mesa across the valley: one wall, one fence, five towers and a command post at its heart. ' +
    'You start on the ridge with the rifle. From the rocks you can see the west wall, the postern and the strip outside it. ' +
    'Drop the postern sentry and the west wall patrol, then find a way in: the main gate is held, the postern is a door in the west wall, ' +
    'and the shore path below the north cliffs leads up a ravine to where the north wall came down and was never repaired. ' +
    'The woods run thick down both sides of the valley: stay under the trees and the towers will not see you cross. ' +
    'Once inside, black the place out: the generator under the comms mast feeds every searchlight and floodlight on the mesa. ' +
    'Then get into the command post and hold the room until the fortress is yours. Towers, searchlights, cameras and patrols: if they see you, it is over.',
  objectives: [
    {
      id: 'thin-the-wall', kind: 'eliminate', guardIds: ['g-postern', 'g-west-strip'],
      text: 'From the ridge, eliminate the postern sentry and the west wall patrol',
      completeMessage: 'West wall clear. Find a way in: the postern, the gate, or the breach on the north side.',
    },
    {
      id: 'get-inside', kind: 'reach', text: 'Get inside the fortress walls',
      area: { shape: 'box', minX: Math.min(...xs) + 1, maxX: Math.max(...xs) - 1, minZ: Math.min(...zs) + 1, maxZ: Math.max(...zs) - 1 },
      completeMessage: 'Inside the walls. Checkpoint reached. Now find the generator.',
    },
    {
      id: 'cut-power', kind: 'interact', targetId: BreakerBoard.ID,
      text: 'Kill the power: throw the breakers on the generator by the comms mast',
      completeMessage: 'Power down. The searchlights are dead and the yard is dark. The noise will draw the nearest guards.',
    },
    {
      id: 'capture', kind: 'capture', holdSeconds: CAPTURE_POINT.holdSeconds,
      area: { shape: 'box', ...CAPTURE_POINT.area },
      text: 'Seize the command post: hold the room',
      startMessage: 'Taking the command post. Stay in the room.',
      completeMessage: 'Command post taken.',
    },
  ],
  completeText:
    'The radio in the command post goes quiet, then a voice asks for a status report. You key the handset and say nothing. ' +
    'The fortress is yours.',
};
