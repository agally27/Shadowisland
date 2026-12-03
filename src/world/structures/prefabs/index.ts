import type { StructureType } from '../../../config/world/heliportLayout';
import type { PrefabBuilder } from '../PrefabKit';
import { buildBarracks, buildControlTower, buildGuardBooth, buildHangar, buildPenHall } from './buildings';
import { buildCommsMast, buildCrane, buildFence, buildGenerator, buildJerseyBarrier, buildLampPost, buildRadome, buildWatchtower } from './military';
import { buildBarrelGroup, buildContainer, buildCrateStack, buildFuelTank, buildHelipad } from './props';
import { buildHelicopter, buildSubmarine } from './vehicles';
import { buildAmmoCrates, buildCabin, buildLightTrailer, buildSandbags, buildSnowmobile, buildSupplyTent } from './equipment';
import { buildApc, buildFloodMast, buildHeadquarters, buildHelipadLarge, buildSatDish, buildSecurityGate, buildTruck, buildVehicleGarage } from './installation';
import { buildCctvPost, buildGatehouse, buildPatrolBoat, buildPerimeterWall, buildPier, buildPowerHouse, buildRaidingCraft, buildResearchBlock, buildStairs, buildWarehouse } from './facility';
import { buildBunkerTower, buildEquipmentStore, buildFuelBowser, buildFuelPoint, buildGenset, buildParkingBay, buildPedestrianGate, buildRockOutcrop } from './outpost';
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
  truck: { build: buildTruck, assetId: 'prop.truck' },
  securityGate: { build: buildSecurityGate },
  floodMast: { build: buildFloodMast },
  headquarters: { build: buildHeadquarters, assetId: 'structure.headquarters' },
  vehicleGarage: { build: buildVehicleGarage, assetId: 'structure.garage' },
  helipadLarge: { build: buildHelipadLarge },
  satDish: { build: buildSatDish },
  sandbags: { build: buildSandbags },
  snowmobile: { build: buildSnowmobile },
  lightTrailer: { build: buildLightTrailer },
  supplyTent: { build: buildSupplyTent },
  ammoCrates: { build: buildAmmoCrates },
  cabin: { build: buildCabin },
  apc: { build: buildApc, assetId: 'prop.apc' },
  perimeterWall: { build: buildPerimeterWall },
  gatehouse: { build: buildGatehouse },
  cctvPost: { build: buildCctvPost },
  researchBlock: { build: buildResearchBlock },
  warehouse: { build: buildWarehouse },
  powerHouse: { build: buildPowerHouse },
  stairs: { build: buildStairs },
  pier: { build: buildPier },
  patrolBoat: { build: buildPatrolBoat },
  raidingCraft: { build: buildRaidingCraft },
  rockOutcrop: { build: buildRockOutcrop },
  pedestrianGate: { build: buildPedestrianGate },
  bunkerTower: { build: buildBunkerTower },
  fuelPoint: { build: buildFuelPoint },
  fuelBowser: { build: buildFuelBowser },
  parkingBay: { build: buildParkingBay },
  genset: { build: buildGenset },
  equipmentStore: { build: buildEquipmentStore },
};
