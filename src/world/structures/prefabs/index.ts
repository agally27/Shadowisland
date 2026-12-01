import type { StructureType } from '../../../config/world/heliportLayout';
import type { PrefabBuilder } from '../PrefabKit';
import { buildBarracks, buildControlTower, buildGuardBooth, buildHangar, buildPenHall } from './buildings';
import { buildCommsMast, buildCrane, buildFence, buildGenerator, buildJerseyBarrier, buildLampPost, buildRadome, buildWatchtower } from './military';
import { buildBarrelGroup, buildContainer, buildCrateStack, buildFuelTank, buildHelipad } from './props';
import { buildHelicopter, buildSubmarine } from './vehicles';
import type { AssetId } from '../../../assets/manifest';

/** Registry: structure type → procedural builder (+ optional authored asset id). */
export const PREFAB_REGISTRY: Record<StructureType, { build: PrefabBuilder; assetId?: AssetId }> = {
  fence: { build: buildFence },
  hangar: { build: buildHangar, assetId: 'structure.hangar' },
  controlTower: { build: buildControlTower, assetId: 'structure.controlTower' },
  barracks: { build: buildBarracks, assetId: 'structure.barracks' },
  watchtower: { build: buildWatchtower, assetId: 'structure.watchtower' },
  container: { build: buildContainer, assetId: 'prop.container' },
  fuelTank: { build: buildFuelTank, assetId: 'prop.fuelTank' },
  helipad: { build: buildHelipad },
  helicopter: { build: buildHelicopter, assetId: 'prop.helicopter' },
  lampPost: { build: buildLampPost },
  jerseyBarrier: { build: buildJerseyBarrier },
  crateStack: { build: buildCrateStack },
  barrelGroup: { build: buildBarrelGroup },
  guardBooth: { build: buildGuardBooth },
  commsMast: { build: buildCommsMast },
  generator: { build: buildGenerator },
  radome: { build: buildRadome },
  crane: { build: buildCrane },
  penHall: { build: buildPenHall },
  submarine: { build: buildSubmarine },
};
