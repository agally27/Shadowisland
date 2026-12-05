import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { COLLISION_GROUPS, PHYSICS_CONFIG } from '../config/gameConfig';

export { RAPIER };

/** Pack membership/filter bits into a Rapier InteractionGroups value. */
export const interactionGroups = (membership: number, filter: number): number =>
  ((membership & 0xffff) << 16) | (filter & 0xffff);

export const GROUPS = {
  static: interactionGroups(COLLISION_GROUPS.STATIC, 0xffff),
  player: interactionGroups(COLLISION_GROUPS.PLAYER, COLLISION_GROUPS.STATIC | COLLISION_GROUPS.GUARD | COLLISION_GROUPS.BARRIER),
  guard: interactionGroups(COLLISION_GROUPS.GUARD, COLLISION_GROUPS.STATIC | COLLISION_GROUPS.PLAYER | COLLISION_GROUPS.GUARD | COLLISION_GROUPS.BARRIER),
  /** Chain-link fences: block movement only. */
  barrier: interactionGroups(COLLISION_GROUPS.BARRIER, 0xffff),
  /** Ray filter that only hits static world geometry (camera, interactions). */
  staticQuery: interactionGroups(0xffff, COLLISION_GROUPS.STATIC),
  /** AI line-of-sight rays: static geometry plus vision occluders. */
  visionQuery: interactionGroups(0xffff, COLLISION_GROUPS.STATIC | COLLISION_GROUPS.OCCLUDER),
  /** Rifle rounds: static geometry and guards (not the player, not foliage sensors). */
  shotQuery: interactionGroups(0xffff, COLLISION_GROUPS.STATIC | COLLISION_GROUPS.GUARD),
  /** Occluder colliders: sensors (no physical response); the filter must accept rays. */
  occluder: interactionGroups(COLLISION_GROUPS.OCCLUDER, 0xffff),
} as const;

export interface RayHit {
  distance: number;
  point: THREE.Vector3;
  collider: RAPIER.Collider;
}

export interface StaticShapeSpec {
  shape: 'box' | 'cylinder' | 'capsule';
  /** Box half extents, or (radius, halfHeight, -) for cylinder/capsule. */
  size: THREE.Vector3;
  position: THREE.Vector3;
  rotation?: THREE.Quaternion;
  /** See-through barrier (fence mesh): blocks movement, not sight or rounds. */
  barrier?: boolean;
}

/**
 * Thin façade over the Rapier world. Owns initialisation, stepping, static
 * geometry registration and scene queries. Game systems never touch the raw
 * Rapier world directly except through the character controller helpers.
 */
export class PhysicsWorld {
  readonly world: RAPIER.World;
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private staticColliderCount = 0;

  private constructor() {
    this.world = new RAPIER.World({ x: 0, y: PHYSICS_CONFIG.gravity, z: 0 });
  }

  static async create(): Promise<PhysicsWorld> {
    await RAPIER.init();
    return new PhysicsWorld();
  }

  get colliderCount(): number {
    return this.world.colliders.len();
  }

  get staticCount(): number {
    return this.staticColliderCount;
  }

  step(dt: number): void {
    this.world.timestep = dt;
    this.world.step();
  }

  addStaticShape(spec: StaticShapeSpec): RAPIER.Collider {
    let desc: RAPIER.ColliderDesc;
    switch (spec.shape) {
      case 'box':
        desc = RAPIER.ColliderDesc.cuboid(spec.size.x, spec.size.y, spec.size.z);
        break;
      case 'cylinder':
        desc = RAPIER.ColliderDesc.cylinder(spec.size.y, spec.size.x);
        break;
      case 'capsule':
        desc = RAPIER.ColliderDesc.capsule(spec.size.y, spec.size.x);
        break;
    }
    desc.setTranslation(spec.position.x, spec.position.y, spec.position.z);
    if (spec.rotation) desc.setRotation(spec.rotation);
    desc.setCollisionGroups(spec.barrier ? GROUPS.barrier : GROUPS.static);
    this.staticColliderCount++;
    return this.world.createCollider(desc);
  }

  /**
   * Static heightfield. `heights` is laid out with Rapier's column-major
   * convention: index = zIndex + xIndex * (rows + 1), where rows run along Z.
   */
  addHeightfield(
    centre: THREE.Vector3,
    rows: number,
    cols: number,
    heights: Float32Array,
    sizeX: number,
    sizeZ: number,
  ): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.heightfield(
      rows,
      cols,
      heights,
      { x: sizeX, y: 1, z: sizeZ },
      RAPIER.HeightFieldFlags.FIX_INTERNAL_EDGES,
    );
    desc.setTranslation(centre.x, centre.y, centre.z);
    desc.setCollisionGroups(GROUPS.static);
    desc.setFriction(0.8);
    this.staticColliderCount++;
    return this.world.createCollider(desc);
  }

  removeCollider(collider: RAPIER.Collider): void {
    this.world.removeCollider(collider, false);
  }

  castRay(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
    groups: number = GROUPS.staticQuery,
    exclude?: RAPIER.Collider,
  ): RayHit | null {
    this.ray.origin = { x: origin.x, y: origin.y, z: origin.z };
    this.ray.dir = { x: direction.x, y: direction.y, z: direction.z };
    const hit = this.world.castRay(this.ray, maxDistance, true, undefined, groups, exclude);
    if (!hit) return null;
    const d = hit.timeOfImpact;
    return {
      distance: d,
      point: new THREE.Vector3(origin.x + direction.x * d, origin.y + direction.y * d, origin.z + direction.z * d),
      collider: hit.collider,
    };
  }

  /** True when the straight segment a→b is unobstructed (static geometry by default). */
  hasLineOfSight(a: THREE.Vector3, b: THREE.Vector3, groups: number = GROUPS.staticQuery): boolean {
    const dir = new THREE.Vector3().subVectors(b, a);
    let len = dir.length();
    if (len < 1e-4) return true;
    dir.divideScalar(len);
    const origin = a.clone();
    // A walk-through occluder (sensor) that contains the ray origin — e.g. a
    // guard brushing past a spruce — must not blind the viewer: step out of it
    // and keep testing. Solid geometry containing the origin still blocks.
    for (let i = 0; i < 4; i++) {
      const hit = this.castRay(origin, dir, len - 0.05, groups);
      if (!hit) return true;
      if (hit.distance > 1e-3 || !hit.collider.isSensor()) return false;
      this.ray.origin = { x: origin.x, y: origin.y, z: origin.z };
      this.ray.dir = { x: dir.x, y: dir.y, z: dir.z };
      const inside = hit.collider;
      const exit = this.world.castRay(this.ray, len, false, undefined, groups, undefined, undefined, (c) => c === inside);
      const step = (exit ? exit.timeOfImpact : len) + 0.02;
      origin.addScaledVector(dir, step);
      len -= step;
      if (len <= 0.05) return true;
    }
    return false;
  }

  /**
   * Vision-only occluder: a sensor collider that blocks AI line-of-sight rays
   * but nothing physical (characters walk through, the camera ignores it).
   */
  addOccluder(shape: 'cylinder' | 'box', size: THREE.Vector3, position: THREE.Vector3, rotation?: THREE.Quaternion): RAPIER.Collider {
    const desc = shape === 'box' ? RAPIER.ColliderDesc.cuboid(size.x, size.y, size.z) : RAPIER.ColliderDesc.cylinder(size.y, size.x);
    desc.setTranslation(position.x, position.y, position.z);
    if (rotation) desc.setRotation(rotation);
    desc.setSensor(true);
    desc.setCollisionGroups(GROUPS.occluder);
    return this.world.createCollider(desc);
  }

  dispose(): void {
    this.world.free();
  }
}
