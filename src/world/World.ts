import * as THREE from 'three';
import { COLLISION_STREAMING, ISLAND_CONFIG } from '../config/world/island';
import { ZONES, getZone, type ZoneConfig } from '../config/world/zones';
import { ROADS } from '../config/world/roads';
import type { StructurePlacement } from '../config/world/layoutTypes';
import { FORTRESS_GUARDS, FORTRESS_STRUCTURES, OUTER_FENCE, SIGHTLINE_CLEARINGS } from '../config/world/fortressLayout';
import { sdPolygon } from '../utils/math';

/** True within the central band of a configured beach-to-plateau gully. */
function inGully(x: number, z: number, band = 0.6): boolean {
  for (const g of ISLAND_CONFIG.gullies ?? []) {
    const gx = g.to[0] - g.from[0];
    const gz = g.to[1] - g.from[1];
    const len = Math.hypot(gx, gz);
    const u = Math.max(0, Math.min(1, ((x - g.from[0]) * gx + (z - g.from[1]) * gz) / (len * len)));
    // Same winding axis as the terrain sampler.
    const wander = (g.meander ?? 0) * Math.sin(u * Math.PI) * Math.sin(u * Math.PI * 3 + 0.6);
    const ax = g.from[0] + gx * u + (-gz / len) * wander;
    const az = g.from[1] + gz * u + (gx / len) * wander;
    if (Math.hypot(x - ax, z - az) < g.width * band) return true;
  }
  return false;
}
import { scatterDebris } from './structures/Debris';
import type { QualityPreset } from '../config/quality';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/GameEvents';
import type { AssetManager } from '../core/AssetManager';
import type { MaterialLibrary } from '../rendering/MaterialLibrary';
import { batchStatic } from '../rendering/StaticBatcher';
import { TerrainHeightSampler, type SurfaceKind } from './terrain/TerrainHeightSampler';
import { TerrainSystem } from './terrain/TerrainSystem';
import { createTerrainMaterial, TERRAIN_UNIFORMS } from './terrain/TerrainMaterial';
import { TerrainColliderStreamer } from './terrain/TerrainCollider';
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
    private readonly beforeBatch: (group: THREE.Group) => void = () => {},
  ) {}

  async load(): Promise<void> {
    const group = new THREE.Group();
    group.name = `zone:${this.zoneId}`;
    this.parent.add(group);
    this.built = await this.builder.build(this.zone, this.placements, group);
    this.beforeBatch(group);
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
  readonly collision: TerrainColliderStreamer;
  readonly structures = new Map<string, BuiltStructure>();
  /** Lamp bulbs and red beacons found in the built structures (for glows and lit snow). */
  readonly lightEmitters: Array<{ position: THREE.Vector3; kind: 'lamp' | 'beacon'; radius: number }> = [];
  /** Building-sized structures (xz centre, radius) that make wind-blown snow eddy. */
  readonly windObstacles: Array<{ x: number; z: number; r: number }> = [];
  readonly playableZone: ZoneConfig = getZone('fortress');
  debrisCount = 0;
  private readonly providers: StructureZoneProvider[] = [];

  /** Points kept clear of trees (e.g. the player insertion point). */
  private readonly clearings: Array<{ x: number; z: number; r: number }> = [];

  constructor(private readonly deps: WorldDeps, clearings: Array<{ x: number; z: number; r: number }> = []) {
    this.clearings = [...clearings, ...SIGHTLINE_CLEARINGS];
    this.group.name = 'world';
    deps.scene.add(this.group);
    this.sampler = new TerrainHeightSampler(ISLAND_CONFIG, ZONES, ROADS);
    this.terrain = new TerrainSystem(this.sampler, ISLAND_CONFIG, createTerrainMaterial(deps.materials.textures), deps.quality.terrainLodScale);
    this.group.add(this.terrain.group);
    this.ocean = new Ocean(this.sampler, ISLAND_CONFIG.seaLevel, ISLAND_CONFIG.seed);
    this.group.add(this.ocean.group);
    this.collision = new TerrainColliderStreamer(deps.physics, this.sampler, COLLISION_STREAMING, ISLAND_CONFIG.halfSize);
    const everywhere = { minX: -Infinity, maxX: Infinity, minZ: -Infinity, maxZ: Infinity };
    this.vegetation = new VegetationSystem(
      this.sampler, deps.materials, deps.physics, everywhere,
      // No trees inside the outer fence (plus a cleared security strip).
      // Gullies stay bare so the beach keeps its view of the facility.
      (x, z) => sdPolygon(x, z, OUTER_FENCE) > -10 || inGully(x, z) || this.clearings.some((c) => (x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r),
      ISLAND_CONFIG.halfSize, ISLAND_CONFIG.seed,
      // Rocks and crags may line the gully sides; only its walking line stays clear.
      (x, z) => sdPolygon(x, z, OUTER_FENCE) > -10 || inGully(x, z, 0.12) || this.clearings.some((c) => (x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r),
    );
    this.vegetation.setDistances(deps.quality.vegetationDistance, deps.quality.vegetationHighDetailDistance);
    this.group.add(this.vegetation.group);
    this.zones = new ZoneManager(ZONES, deps.events);

    const playableBuilder = new StructureBuilder(this.sampler, deps.physics, deps.materials, deps.assets, ISLAND_CONFIG.seed);
    const add = (zoneId: string, placements: readonly StructurePlacement[], builder: StructureBuilder) => {
      const p = new StructureZoneProvider(zoneId, getZone(zoneId), placements, builder, this.group, (g) => this.collectEmitters(g));
      this.providers.push(p);
      this.zones.register(p);
    };
    // The fortress: walls, fence, towers, gates, buildings and the valley rocks.
    add('fortress', FORTRESS_STRUCTURES, playableBuilder);
  }

  /** Record emissive bulbs and beacons before static batching merges them away. */
  private collectEmitters(group: THREE.Group): void {
    const bulb = this.deps.materials.get('lampBulb');
    const beacon = this.deps.materials.get('redBeacon');
    group.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const size = new THREE.Vector3();
    for (const root of group.children) {
      box.setFromObject(root);
      if (box.isEmpty()) continue;
      box.getSize(size);
      const r = Math.max(size.x, size.z) / 2;
      // Buildings, towers, vehicles: not long walls/fences, not small clutter.
      if (r < 2 || r > 16 || size.y < 2.5) continue;
      const c = box.getCenter(new THREE.Vector3());
      this.windObstacles.push({ x: c.x, z: c.z, r });
    }
    const sphere = new THREE.Sphere();
    group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || (mesh.material !== bulb && mesh.material !== beacon)) return;
      mesh.geometry.computeBoundingSphere();
      sphere.copy(mesh.geometry.boundingSphere!).applyMatrix4(mesh.matrixWorld);
      // Tiny indicator LEDs (door panels) are not worth a halo.
      if (sphere.radius < 0.05) return;
      this.lightEmitters.push({ position: sphere.center.clone(), kind: mesh.material === bulb ? 'lamp' : 'beacon', radius: sphere.radius });
    });
  }

  /** Build everything needed before play, reporting progress 0..1. */
  async load(focus: THREE.Vector3, progress: (p: number, label: string) => Promise<void>): Promise<void> {
    await progress(0.05, 'Shaping island terrain');
    this.terrain.prepareAround(focus.x, focus.z);
    await progress(0.35, 'Building collision');
    for (const p of COLLISION_STREAMING.pinned) {
      const zone = getZone(p.zoneId);
      this.collision.pin(zone.x, zone.z, p.radius);
    }
    this.collision.ensureAround(focus.x, focus.z);
    await progress(0.45, 'Growing forests');
    this.vegetation.prepareAround(focus.x, focus.z);
    await progress(0.65, 'Constructing installations');
    await this.zones.loadAll();
    for (const p of this.providers) for (const s of p.built) this.structures.set(s.id, s);
    await progress(0.75, 'Weathering the installation');
    // Commit new structure colliders to the query pipeline before overlap tests.
    this.deps.physics.step(1 / 60);
    const debris = scatterDebris(
      this.playableZone, FORTRESS_STRUCTURES, FORTRESS_GUARDS, this.sampler, this.deps.physics, this.deps.materials, ISLAND_CONFIG.seed + 31,
      { inner: [57, 47], outer: [74, 64] },
    );
    this.group.add(debris.group);
    this.debrisCount = debris.placed;
    await progress(0.8, 'World ready');
  }

  get batchingStats(): string {
    return this.providers.map((p) => `${p.zoneId}:${p.drawCallsBefore}->${p.drawCallsAfter}`).join(' ');
  }

  groundHeight = (x: number, z: number): number => this.sampler.heightAt(x, z);

  surfaceKind = (x: number, z: number): SurfaceKind => this.sampler.surfaceAt(x, z).kind;

  /** Water depth below sea level at a point (0 on land). */
  waterDepth(x: number, z: number): number {
    return Math.max(0, ISLAND_CONFIG.seaLevel - this.sampler.heightAt(x, z));
  }

  /** True where the player may not go (deep, freezing water). */
  isImpassable = (x: number, z: number): boolean => this.waterDepth(x, z) > COLLISION_STREAMING.maxWadeDepth;

  /** Guarantee terrain collision exists around a point (teleports, restores). */
  ensureCollision(x: number, z: number): void {
    this.collision.ensureAround(x, z);
  }

  applyQuality(q: QualityPreset): void {
    this.terrain.setLodScale(q.terrainLodScale);
    this.vegetation.setDistances(q.vegetationDistance, q.vegetationHighDetailDistance);
  }

  update(dt: number, time: number, view: THREE.Vector3, playerPos: THREE.Vector3): void {
    TERRAIN_UNIFORMS.uTime.value = time;
    this.collision.update(playerPos.x, playerPos.z);
    this.terrain.update(view.x, view.z);
    this.vegetation.update(time, view.x, view.z);
    this.ocean.update(dt);
    this.zones.update(playerPos);
  }
}
