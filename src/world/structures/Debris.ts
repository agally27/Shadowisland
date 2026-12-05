import * as THREE from 'three';
import type { ZoneConfig } from '../../config/world/zones';
import type { GuardPlacement, StructurePlacement } from '../../config/world/layoutTypes';
import type { TerrainHeightSampler } from '../terrain/TerrainHeightSampler';
import { RAPIER, type PhysicsWorld, GROUPS } from '../../core/PhysicsWorld';
import type { MaterialLibrary } from '../../rendering/MaterialLibrary';
import { SeededRandom } from '../../utils/random';
import { closestOnSegment } from '../../utils/math';
import { createRockGeometry } from '../vegetation/TreeFactory';

interface Kind {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  /** Matrices accumulated during scattering. */
  list: THREE.Matrix4[];
}

/**
 * Scatters installation clutter and natural detail around a zone so open
 * ground is never featureless: tyres, pallets, drums, cable reels, tarps,
 * small rocks and plowed snow piles inside the fence; snow-capped boulder
 * fields outside it. Every candidate is validated against existing static
 * colliders, guard patrol routes, pads and gate lanes. Rendered as one
 * InstancedMesh per kind.
 */
export function scatterDebris(
  zone: ZoneConfig,
  structures: readonly StructurePlacement[],
  guards: readonly GuardPlacement[],
  sampler: TerrainHeightSampler,
  physics: PhysicsWorld,
  materials: MaterialLibrary,
  seed: number,
  /** Half extents (m) of the scatter area inside the walls, and of the outer boulder ring. */
  bounds: { inner: [number, number]; outer: [number, number] } = { inner: [104, 84], outer: [112, 92] },
): { group: THREE.Group; placed: number } {
  const rng = new SeededRandom(seed);
  const group = new THREE.Group();
  group.name = `debris:${zone.id}`;

  const tyre = new THREE.TorusGeometry(0.36, 0.14, 8, 18);
  tyre.rotateX(Math.PI / 2);
  const drum = new THREE.CylinderGeometry(0.29, 0.29, 0.88, 14);
  drum.translate(0, 0.44, 0);
  const reel = new THREE.CylinderGeometry(0.6, 0.6, 0.55, 16);
  reel.rotateZ(Math.PI / 2);
  reel.translate(0, 0.6, 0);
  const pallet = new THREE.BoxGeometry(1.2, 0.14, 1.0);
  pallet.translate(0, 0.07, 0);
  const tarp = new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  const pile = new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2);
  const rock = createRockGeometry(seed + 5);

  const kinds: Record<string, Kind> = {
    tyre: { geo: tyre, mat: materials.get('rubber'), list: [] },
    drum: { geo: drum, mat: materials.paint(1), list: [] },
    drumRed: { geo: drum, mat: materials.paint(0), list: [] },
    reel: { geo: reel, mat: materials.get('wood'), list: [] },
    pallet: { geo: pallet, mat: materials.get('wood'), list: [] },
    tarp: { geo: tarp, mat: materials.get('canvas'), list: [] },
    tarpY: { geo: tarp, mat: materials.get('tarpYellow'), list: [] },
    pile: { geo: pile, mat: materials.get('snow'), list: [] },
    rock: { geo: rock, mat: materials.get('rock'), list: [] },
  };

  // Patrol route segments (world) to keep walkways clear.
  const routes: Array<[number, number, number, number]> = [];
  for (const g of guards) {
    const pts = g.route.map((w) => [zone.x + w.x, zone.z + w.z] as const);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[(i + 1) % pts.length]!;
      if (pts.length > 1) routes.push([a[0], a[1], b[0], b[1]]);
    }
  }
  const nearRoute = (x: number, z: number, r: number) =>
    routes.some(([ax, az, bx, bz]) => closestOnSegment(x, z, ax, az, bx, bz).dist2 < r * r);
  // Keep pads, gate lanes and structure footprints clear.
  const keepClear: Array<{ x: number; z: number; r: number }> = [];
  for (const s of structures) {
    const x = zone.x + s.x;
    const z = zone.z + s.z;
    if (s.type === 'helipad' || s.type === 'helipadLarge') keepClear.push({ x, z, r: s.type === 'helipadLarge' ? 18 : 12.5 });
    if (s.type === 'securityGate') keepClear.push({ x, z, r: 11 });
  }
  const shape = new RAPIER.Cuboid(0.6, 0.55, 0.6);
  const rot = { x: 0, y: 0, z: 0, w: 1 };
  const blocked = (x: number, z: number, y: number) =>
    physics.world.intersectionWithShape({ x, y: y + 0.75, z }, rot, shape, undefined, GROUPS.staticQuery) !== null;
  const free = (x: number, z: number, y: number, routeClearance: number) =>
    !keepClear.some((c) => (x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r) && !nearRoute(x, z, routeClearance) && !blocked(x, z, y);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const add = (kind: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0) => {
    q.setFromEuler(e.set(rx, ry, rz));
    kinds[kind]!.list.push(m.clone().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)));
  };

  let placed = 0;
  // Clutter inside the fence.
  for (let attempt = 0; attempt < 700 && placed < 150; attempt++) {
    const x = zone.x + rng.range(-bounds.inner[0], bounds.inner[0]);
    const z = zone.z + rng.range(-bounds.inner[1], bounds.inner[1]);
    const y = sampler.heightAt(x, z);
    if (!free(x, z, y, 2.4)) continue;
    const roll = rng.next();
    const yaw = rng.next() * Math.PI * 2;
    if (roll < 0.22) {
      // Tyre cluster: some flat, some stacked.
      const n = rng.int(1, 3);
      for (let i = 0; i < n; i++) add('tyre', x + rng.range(-0.5, 0.5), y + 0.14 + i * 0.27, z + rng.range(-0.5, 0.5), 1, 1, 1, 0, yaw, 0);
    } else if (roll < 0.4) {
      const n = rng.int(1, 4);
      for (let i = 0; i < n; i++) add(rng.chance(0.3) ? 'drumRed' : 'drum', x + i * 0.62, y, z + rng.range(-0.1, 0.1), 1, 1, 1, 0, yaw, 0);
    } else if (roll < 0.52) {
      const n = rng.int(1, 4);
      for (let i = 0; i < n; i++) add('pallet', x, y + i * 0.15, z, 1, 1, 1, 0, yaw + rng.range(-0.1, 0.1), 0);
    } else if (roll < 0.6) {
      add('reel', x, y, z, 1, 1, 1, 0, yaw, 0);
    } else if (roll < 0.68) {
      add(rng.chance(0.55) ? 'tarpY' : 'tarp', x, y - 0.05, z, rng.range(0.8, 1.4), rng.range(0.45, 0.8), rng.range(0.7, 1.2), 0, yaw, 0);
    } else if (roll < 0.8) {
      const s = rng.range(0.25, 0.6);
      add('rock', x, y - s * 0.25, z, s, s, s, rng.range(-0.3, 0.3), yaw, rng.range(-0.3, 0.3));
    } else {
      // Plowed snow pile: real cover (solid, and blocks sight).
      const len = rng.range(2.2, 4.5);
      const h = rng.range(0.8, 1.7);
      const d = rng.range(1.4, 2.4);
      add('pile', x, y - 0.1, z, len, h, d, 0, yaw, 0);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      physics.addStaticShape({ shape: 'box', size: new THREE.Vector3(len * 0.7, h * 0.4, d * 0.65), position: new THREE.Vector3(x, y + h * 0.35, z), rotation: q.clone() });
    }
    placed++;
  }
  // Boulder fields and snow-capped rocks around the outside of the fence.
  for (let attempt = 0; attempt < 600 && placed < 260; attempt++) {
    const a = rng.next() * Math.PI * 2;
    const r = rng.range(1.0, 1.45);
    const x = zone.x + Math.cos(a) * bounds.outer[0] * r;
    const z = zone.z + Math.sin(a) * bounds.outer[1] * r;
    if (Math.abs(x - zone.x) < bounds.outer[0] + 1 && Math.abs(z - zone.z) < bounds.outer[1] + 1) continue;
    const y = sampler.heightAt(x, z);
    if (sampler.roadInfluence(x, z).w > 0.05 || !free(x, z, y, 3)) continue;
    const n = rng.int(1, 4);
    for (let i = 0; i < n; i++) {
      const s = rng.range(0.4, 1.8) * (i === 0 ? 1.3 : 0.7);
      const px = x + rng.range(-2, 2) * i;
      const pz = z + rng.range(-2, 2) * i;
      const py = sampler.heightAt(px, pz);
      add('rock', px, py - s * 0.3, pz, s * rng.range(0.9, 1.4), s, s, rng.range(-0.2, 0.2), rng.next() * 6.28, rng.range(-0.2, 0.2));
      if (s > 0.9) {
        physics.addStaticShape({ shape: 'cylinder', size: new THREE.Vector3(s * 1.1, s * 0.4, 0), position: new THREE.Vector3(px, py + s * 0.1, pz) });
      }
    }
    placed++;
  }

  for (const [name, k] of Object.entries(kinds)) {
    if (k.list.length === 0) continue;
    const inst = new THREE.InstancedMesh(k.geo, k.mat, k.list.length);
    k.list.forEach((mm, i) => inst.setMatrixAt(i, mm));
    inst.computeBoundingSphere();
    inst.castShadow = name !== 'pile';
    inst.receiveShadow = true;
    inst.name = `debris:${name}`;
    group.add(inst);
  }
  return { group, placed };
}
