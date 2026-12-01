import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { COLLISION_GROUPS, PHYSICS_CONFIG } from '../config/gameConfig';

export { RAPIER };

/** Pack membership/filter bits into a Rapier InteractionGroups value. */
export const interactionGroups = (membership: number, filter: number): number =>
  ((membership & 0xffff) << 16) | (filter & 0xffff);

export const GROUPS = {
  static: interactionGroups(COLLISION_GROUPS.STATIC, 0xffff),
  player: interactionGroups(COLLISION_GROUPS.PLAYER, COLLISION_GROUPS.STATIC | COLLISION_GROUPS.GUARD),
  guard: interactionGroups(COLLISION_GROUPS.GUARD, COLLISION_GROUPS.STATIC | COLLISION_GROUPS.PLAYER | COLLISION_GROUPS.GUARD),
  /** Ray filter that only hits static world geometry (camera, line of sight). */
  staticQuery: interactionGroups(0xffff, COLLISION_GROUPS.STATIC),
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
    desc.setCollisionGroups(GROUPS.static);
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

  /** True when the straight segment a→b is unobstructed by static geometry. */
  hasLineOfSight(a: THREE.Vector3, b: THREE.Vector3): boolean {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 1e-4) return true;
    dir.divideScalar(len);
    return this.castRay(a, dir, len - 0.05) === null;
  }

  dispose(): void {
    this.world.free();
  }
}
