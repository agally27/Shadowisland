import * as THREE from 'three';
import type { MaterialLibrary } from '../../rendering/MaterialLibrary';
import type { SeededRandom } from '../../utils/random';
import type { StructureParams } from '../../config/world/layoutTypes';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { tiledBox, tiledCylinder } from '../../rendering/geometry';

/** Collider in prefab-local space. Box: half extents. Cylinder: (radius, halfHeight). */
export interface ColliderSpec {
  shape: 'box' | 'cylinder';
  size: THREE.Vector3;
  position: THREE.Vector3;
  yaw?: number;
  /** See-through barrier: stops bodies, not sight or rounds. */
  barrier?: boolean;
}

export interface DoorSpec {
  id: string;
  pivot: THREE.Object3D;
  /** Rotation about +Y (radians) when fully open. */
  openAngle: number;
  collider: ColliderSpec;
}

export interface PrefabContext {
  materials: MaterialLibrary;
  rng: SeededRandom;
  /** Terrain height relative to the prefab root at a prefab-local XZ position. */
  groundY(localX: number, localZ: number): number;
}

export interface PrefabResult {
  root: THREE.Group;
  colliders: ColliderSpec[];
  anchors: Record<string, THREE.Object3D>;
  doors: DoorSpec[];
}

export type PrefabBuilder = (ctx: PrefabContext, params: StructureParams) => PrefabResult;

export const num = (p: StructureParams, key: string, fallback: number): number =>
  typeof p[key] === 'number' ? (p[key] as number) : fallback;
export const bool = (p: StructureParams, key: string, fallback = false): boolean =>
  typeof p[key] === 'boolean' ? (p[key] as boolean) : fallback;

interface PlaceOpts {
  ry?: number;
  rx?: number;
  rz?: number;
  parent?: THREE.Object3D;
  cast?: boolean;
  receive?: boolean;
}

interface SolidOpts extends PlaceOpts {
  tile?: number;
  collide?: boolean;
}

/**
 * Fluent helper used by every procedural prefab. Primitive placement uses a
 * "base" convention: the given y is the BOTTOM of the shape, which makes
 * stacking architecture straightforward. Static content stays in `root`;
 * anything flagged dynamic is skipped by the StaticBatcher.
 */
export class PrefabKit {
  readonly root = new THREE.Group();
  readonly colliders: ColliderSpec[] = [];
  readonly anchors: Record<string, THREE.Object3D> = {};
  readonly doors: DoorSpec[] = [];

  constructor(readonly ctx: PrefabContext) {}

  get m(): MaterialLibrary {
    return this.ctx.materials;
  }

  mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, o: PlaceOpts = {}): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    mesh.castShadow = o.cast ?? true;
    mesh.receiveShadow = o.receive ?? true;
    (o.parent ?? this.root).add(mesh);
    return mesh;
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, o: SolidOpts = {}): THREE.Mesh {
    const mesh = this.mesh(tiledBox(w, h, d, o.tile ?? 2), mat, x, y + h / 2, z, o);
    if (o.collide) this.collider('box', w / 2, h / 2, d / 2, x, y + h / 2, z, o.ry ?? 0);
    return mesh;
  }

  cylinder(r: number, h: number, x: number, y: number, z: number, mat: THREE.Material, o: SolidOpts & { segments?: number; rTop?: number; open?: boolean } = {}): THREE.Mesh {
    const geo = tiledCylinder(o.rTop ?? r, r, h, o.segments ?? 16, o.tile ?? 2, o.open ?? false);
    const mesh = this.mesh(geo, mat, x, y + h / 2, z, o);
    if (o.collide) this.collider('cylinder', Math.max(r, o.rTop ?? r), h / 2, 0, x, y + h / 2, z);
    return mesh;
  }

  /** Bevelled box (base convention). Rounded edges catch light like real panels. */
  rbox(w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, o: SolidOpts & { radius?: number } = {}): THREE.Mesh {
    const r = Math.min(o.radius ?? 0.06, w / 2.01, h / 2.01, d / 2.01);
    const geo = new RoundedBoxGeometry(w, h, d, 1, r);
    const tile = o.tile ?? 2;
    const uv = geo.attributes['uv'] as THREE.BufferAttribute;
    const scale = Math.max(w, h, d) / tile;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * scale, uv.getY(i) * scale);
    const mesh = this.mesh(geo, mat, x, y + h / 2, z, o);
    if (o.collide) this.collider('box', w / 2, h / 2, d / 2, x, y + h / 2, z, o.ry ?? 0);
    return mesh;
  }

  /** Snow accumulation slab on top of a surface at height y. */
  snow(w: number, d: number, x: number, y: number, z: number, thickness = 0.14, o: PlaceOpts = {}): THREE.Mesh {
    return this.box(w, thickness, d, x, y, z, this.m.get('snow'), { ...o, tile: 3, cast: false });
  }

  collider(shape: 'box' | 'cylinder', a: number, b: number, c: number, x: number, y: number, z: number, yaw = 0): ColliderSpec {
    const spec: ColliderSpec = { shape, size: new THREE.Vector3(a, b, c), position: new THREE.Vector3(x, y, z), yaw };
    this.colliders.push(spec);
    return spec;
  }

  anchor(name: string, x: number, y: number, z: number, parent?: THREE.Object3D): THREE.Object3D {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(x, y, z);
    (parent ?? this.root).add(o);
    this.anchors[name] = o;
    return o;
  }

  /** Mark an object (and its subtree) as dynamic: excluded from static batching. */
  dynamic<T extends THREE.Object3D>(obj: T): T {
    obj.userData['dynamic'] = true;
    return obj;
  }

  result(): PrefabResult {
    return { root: this.root, colliders: this.colliders, anchors: this.anchors, doors: this.doors };
  }
}
