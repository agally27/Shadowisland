import * as THREE from 'three';
import { ISLAND_CONFIG, PLAYABLE_SECTION } from '../config/world/island';
import { ZONES, getZone, type ZoneConfig } from '../config/world/zones';
import { ROADS } from '../config/world/roads';
import { HELIPORT_STRUCTURES, LANDMARK_STRUCTURES, type StructurePlacement } from '../config/world/heliportLayout';
import type { QualityPreset } from '../config/quality';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/GameEvents';
import type { AssetManager } from '../core/AssetManager';
import type { MaterialLibrary } from '../rendering/MaterialLibrary';
import { batchStatic } from '../rendering/StaticBatcher';
import { TerrainHeightSampler, type SurfaceKind } from './terrain/TerrainHeightSampler';
import { TerrainSystem } from './terrain/TerrainSystem';
import { createTerrainMaterial } from './terrain/TerrainMaterial';
import { createSectionCollider } from './terrain/TerrainCollider';
import { Ocean } from './water/Ocean';
import { VegetationSystem } from './vegetation/VegetationSystem';
import { StructureBuilder, type BuiltStructure } from './structures/StructureBuilder';
import { ZoneManager, type ZoneContentProvider } from './ZoneManager';

export interface WorldDeps {
  scene: THREE.Scene;
  physics: PhysicsWorld;
  materials: MaterialLibrary;
  assets: AssetManager;
  events: EventBus<GameEvents>;
  quality: QualityPreset;
}

/** Content provider that builds a list of structure placements for a zone. */
class StructureZoneProvider implements ZoneContentProvider {
  loaded = false;
  built: BuiltStructure[] = [];
  drawCallsBefore = 0;
  drawCallsAfter = 0;

  constructor(
    readonly zoneId: string,
    private readonly zone: ZoneConfig,
    private readonly placements: readonly StructurePlacement[],
    private readonly builder: StructureBuilder,
    private readonly parent: THREE.Object3D,
  ) {}

  async load(): Promise<void> {
    const group = new THREE.Group();
    group.name = `zone:${this.zoneId}`;
    this.parent.add(group);
    this.built = await this.builder.build(this.zone, this.placements, group);
    const stats = batchStatic(group, this.zoneId);
    this.drawCallsBefore = stats.before;
    this.drawCallsAfter = stats.after;
    this.loaded = true;
  }
}

/**
 * The game world: island terrain, sea, vegetation and zone content, plus the
 * collision for the active playable section. All of it derives from config.
 */
export class World {
  readonly group = new THREE.Group();
  readonly sampler: TerrainHeightSampler;
  readonly terrain: TerrainSystem;
  readonly ocean: Ocean;
  readonly vegetation: VegetationSystem;
  readonly zones: ZoneManager;
  readonly structures = new Map<string, BuiltStructure>();
  readonly playableZone: ZoneConfig = getZone('heliport');
  private readonly providers: StructureZoneProvider[] = [];

  /** Points kept clear of trees (e.g. the player insertion point). */
  private readonly clearings: Array<{ x: number; z: number; r: number }> = [];

  constructor(private readonly deps: WorldDeps, clearings: Array<{ x: number; z: number; r: number }> = []) {
    this.clearings = clearings;
    this.group.name = 'world';
    deps.scene.add(this.group);
    this.sampler = new TerrainHeightSampler(ISLAND_CONFIG, ZONES, ROADS);
    this.terrain = new TerrainSystem(this.sampler, ISLAND_CONFIG, createTerrainMaterial(deps.materials.textures), deps.quality.terrainLodScale);
    this.group.add(this.terrain.group);
    this.ocean = new Ocean(this.sampler, ISLAND_CONFIG.seaLevel, ISLAND_CONFIG.seed);
    this.group.add(this.ocean.group);
    this.vegetation = new VegetationSystem(
      this.sampler, deps.materials, deps.physics, PLAYABLE_SECTION,
      (x, z) => this.clearings.some((c) => (x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r),
      ISLAND_CONFIG.halfSize, ISLAND_CONFIG.seed,
    );
    this.vegetation.setDistances(deps.quality.vegetationDistance, deps.quality.vegetationHighDetailDistance);
    this.group.add(this.vegetation.group);
    this.zones = new ZoneManager(ZONES, deps.events);

    const playableBuilder = new StructureBuilder(this.sampler, deps.physics, deps.materials, deps.assets, ISLAND_CONFIG.seed);
    const landmarkBuilder = new StructureBuilder(this.sampler, null, deps.materials, deps.assets, ISLAND_CONFIG.seed + 1);
    const add = (zoneId: string, placements: readonly StructurePlacement[], builder: StructureBuilder) => {
      const p = new StructureZoneProvider(zoneId, getZone(zoneId), placements, builder, this.group);
      this.providers.push(p);
      this.zones.register(p);
    };
    add('heliport', HELIPORT_STRUCTURES, playableBuilder);
    for (const [zoneId, placements] of Object.entries(LANDMARK_STRUCTURES)) add(zoneId, placements, landmarkBuilder);
  }

  /** Build everything needed before play, reporting progress 0..1. */
  async load(focus: THREE.Vector3, progress: (p: number, label: string) => Promise<void>): Promise<void> {
    await progress(0.05, 'Shaping island terrain');
    this.terrain.prepareAround(focus.x, focus.z);
    await progress(0.35, 'Building collision');
    createSectionCollider(this.deps.physics, this.sampler, PLAYABLE_SECTION);
    await progress(0.45, 'Growing forests');
    this.vegetation.prepareColliders();
    this.vegetation.prepareAround(focus.x, focus.z);
    await progress(0.65, 'Constructing installations');
    await this.zones.loadAll();
    for (const p of this.providers) for (const s of p.built) this.structures.set(s.id, s);
    await progress(0.8, 'World ready');
  }

  get batchingStats(): string {
    return this.providers.map((p) => `${p.zoneId}:${p.drawCallsBefore}->${p.drawCallsAfter}`).join(' ');
  }

  groundHeight = (x: number, z: number): number => this.sampler.heightAt(x, z);

  surfaceKind = (x: number, z: number): SurfaceKind => this.sampler.surfaceAt(x, z).kind;

  /** Distance from the playable-section edge (negative = outside). */
  boundaryDistance(p: THREE.Vector3): number {
    const b = PLAYABLE_SECTION;
    return Math.min(p.x - b.minX, b.maxX - p.x, p.z - b.minZ, b.maxZ - p.z);
  }

  applyQuality(q: QualityPreset): void {
    this.terrain.setLodScale(q.terrainLodScale);
    this.vegetation.setDistances(q.vegetationDistance, q.vegetationHighDetailDistance);
  }

  update(dt: number, time: number, view: THREE.Vector3, playerPos: THREE.Vector3): void {
    this.terrain.update(view.x, view.z);
    this.vegetation.update(time, view.x, view.z);
    this.ocean.update(dt);
    this.zones.update(playerPos);
  }
}
