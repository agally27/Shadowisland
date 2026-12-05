import * as THREE from 'three';
import type { StructurePlacement } from '../../config/world/layoutTypes';
import type { ZoneConfig } from '../../config/world/zones';
import type { TerrainHeightSampler } from '../terrain/TerrainHeightSampler';
import type { PhysicsWorld } from '../../core/PhysicsWorld';
import type { MaterialLibrary } from '../../rendering/MaterialLibrary';
import type { AssetManager } from '../../core/AssetManager';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PREFAB_REGISTRY } from './prefabs';
import { addSnowBanks } from './SnowBanks';
import type { ColliderSpec, DoorSpec } from './PrefabKit';
import { SeededRandom } from '../../utils/random';
import { rotateXZ } from '../../utils/math';

export interface BuiltDoor {
  id: string;
  spec: DoorSpec;
  /** World-space collider descriptor, so the door can be re-solidified when closed. */
  worldCollider: { size: THREE.Vector3; position: THREE.Vector3; rotation: THREE.Quaternion };
  collider: RAPIER.Collider | null;
}

export interface BuiltStructure {
  id: string;
  placement: StructurePlacement;
  root: THREE.Group;
  anchors: Record<string, THREE.Object3D>;
  doors: BuiltDoor[];
}

const DEG = Math.PI / 180;

/**
 * Instantiates structure placements for a zone: resolves terrain height,
 * builds the procedural prefab (or loads its authored GLB replacement),
 * registers physics colliders and exposes anchors / doors to gameplay.
 */
export class StructureBuilder {
  constructor(
    private readonly sampler: TerrainHeightSampler,
    private readonly physics: PhysicsWorld | null,
    private readonly materials: MaterialLibrary,
    private readonly assets: AssetManager,
    private readonly seed: number,
  ) {}

  async build(zone: ZoneConfig, placements: readonly StructurePlacement[], parent: THREE.Object3D): Promise<BuiltStructure[]> {
    const built: BuiltStructure[] = [];
    let index = 0;
    for (const placement of placements) {
      built.push(await this.buildOne(zone, placement, parent, index++));
    }
    return built;
  }

  private async buildOne(zone: ZoneConfig, pl: StructurePlacement, parent: THREE.Object3D, index: number): Promise<BuiltStructure> {
    const entry = PREFAB_REGISTRY[pl.type];
    const wx = zone.x + pl.x;
    const wz = zone.z + pl.z;
    const yaw = -(pl.rotation ?? 0) * DEG;
    const baseY = this.sampler.heightAt(wx, wz) + (pl.y ?? 0);
    const groundBase = this.sampler.heightAt(wx, wz);
    const ctx = {
      materials: this.materials,
      rng: new SeededRandom(this.seed + index * 7919),
      groundY: (lx: number, lz: number) => {
        const o = rotateXZ(lx, lz, yaw);
        return this.sampler.heightAt(wx + o.x, wz + o.z) - groundBase - (pl.y ?? 0);
      },
    };
    const params = pl.type === 'fence' || pl.type === 'perimeterWall' || pl.type === 'stairs' ? { ...pl.params, __x: pl.x, __z: pl.z } : (pl.params ?? {});
    const prefab = entry.build(ctx, params);
    const root = prefab.root;
    // Wind-blown snow banks around the footprint (computed in prefab-local space).
    const occluders = addSnowBanks(pl.type, root, this.materials, ctx.rng, ctx.groundY);
    root.name = pl.id ?? `${pl.type}-${index}`;
    root.position.set(wx, baseY, wz);
    root.rotation.y = yaw;

    // Authored model replacement (keeps procedural colliders/anchors as the gameplay contract).
    if (entry.assetId && this.assets.hasAuthoredAsset(entry.assetId)) {
      try {
        const model = await this.assets.instantiate(entry.assetId);
        for (const child of [...root.children]) {
          if (!(child as THREE.Mesh).isMesh || child.userData['dynamic']) continue;
          child.removeFromParent();
        }
        root.add(model);
      } catch (err) {
        console.warn(`[StructureBuilder] authored asset for ${pl.type} unavailable, using procedural`, err);
      }
    }

    parent.add(root);
    root.updateMatrixWorld(true);
    if (this.physics) {
      for (const c of prefab.colliders) this.addCollider(c, root);
      for (const o of occluders) {
        const position = o.position.clone().applyMatrix4(root.matrixWorld);
        this.physics.addOccluder('box', o.size, position, root.quaternion.clone());
      }
    }

    const doors: BuiltDoor[] = prefab.doors.map((spec) => {
      const position = spec.collider.position.clone().applyMatrix4(root.matrixWorld);
      const rotation = root.quaternion.clone();
      const door: BuiltDoor = {
        id: `${root.name}:${spec.id}`,
        spec,
        worldCollider: { size: spec.collider.size.clone(), position, rotation },
        collider: null,
      };
      if (this.physics) {
        door.collider = this.physics.addStaticShape({ shape: 'box', size: door.worldCollider.size, position, rotation });
      }
      return door;
    });

    return { id: root.name, placement: pl, root, anchors: prefab.anchors, doors };
  }

  private addCollider(c: ColliderSpec, root: THREE.Object3D): void {
    const position = c.position.clone().applyMatrix4(root.matrixWorld);
    const rotation = root.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.yaw ?? 0));
    this.physics!.addStaticShape({ shape: c.shape, size: c.size, position, rotation, barrier: c.barrier });
  }
}
