import * as THREE from 'three';
import type { StructureType } from '../../config/world/heliportLayout';
import type { MaterialLibrary } from '../../rendering/MaterialLibrary';
import type { SeededRandom } from '../../utils/random';
import type { ColliderSpec } from './PrefabKit';

type Side = '+x' | '-x' | '+z' | '-z';

/**
 * Which footprint sides of each structure type get wind-blown snow banks.
 * Entrances are left clear (barracks / HQ / garage fronts are +Z, hangar door
 * is -Z); gates, pads, lights and fences get none.
 */
const BANK_SIDES: Partial<Record<StructureType, { sides: Side[]; scale: number }>> = {
  barracks: { sides: ['-z', '+x', '-x'], scale: 1 },
  headquarters: { sides: ['-z', '+x', '-x'], scale: 1.1 },
  vehicleGarage: { sides: ['-z', '+x', '-x'], scale: 1 },
  hangar: { sides: ['+z', '+x', '-x'], scale: 1.3 },
  controlTower: { sides: ['+x', '-x', '-z'], scale: 1 },
  container: { sides: ['+x', '-x', '+z', '-z'], scale: 0.8 },
  fuelTank: { sides: ['+x', '-x', '+z', '-z'], scale: 0.8 },
  generator: { sides: ['+x', '-x', '-z'], scale: 0.6 },
  guardBooth: { sides: ['-x', '-z'], scale: 0.6 },
  crateStack: { sides: ['+x', '-z'], scale: 0.6 },
  commsMast: { sides: ['+x'], scale: 0.6 },
  cabin: { sides: ['-z', '+x', '-x'], scale: 1.2 },
};

let bankGeometry: THREE.BufferGeometry | null = null;

/** Squashed hemisphere with a lumpy crest, shared by all banks. */
function geometry(): THREE.BufferGeometry {
  if (bankGeometry) return bankGeometry;
  const g = new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2);
  const pos = g.attributes['position'] as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = pos.getY(i);
    pos.setY(i, y * (1 + 0.12 * Math.sin(x * 5.1 + z * 2.3)));
  }
  g.computeVertexNormals();
  bankGeometry = g;
  return g;
}

/**
 * Adds snow banks along a structure's footprint (prefab-local, before the root
 * is positioned). Returns occluder specs for banks tall enough to hide a
 * crouching operative from AI sight.
 */
export function addSnowBanks(
  type: StructureType,
  root: THREE.Group,
  materials: MaterialLibrary,
  rng: SeededRandom,
  groundY: (x: number, z: number) => number,
): ColliderSpec[] {
  const cfg = BANK_SIDES[type];
  if (!cfg) return [];
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) return [];
  const occluders: ColliderSpec[] = [];
  const mat = materials.get('snow');
  for (const side of cfg.sides) {
    const alongX = side === '+z' || side === '-z';
    const length = alongX ? box.max.x - box.min.x : box.max.z - box.min.z;
    const segments = Math.max(1, Math.round(length / 5));
    for (let s = 0; s < segments; s++) {
      if (rng.chance(0.2)) continue; // gaps between drifts
      const t = (s + 0.5) / segments - 0.5 + rng.range(-0.1, 0.1) / segments;
      const len = (length / segments) * rng.range(0.55, 0.95) * 0.5;
      const height = rng.range(0.3, 0.75) * cfg.scale;
      const depth = rng.range(0.7, 1.3) * cfg.scale;
      let x: number;
      let z: number;
      if (alongX) {
        x = (box.min.x + box.max.x) / 2 + t * length;
        z = side === '+z' ? box.max.z + depth * 0.25 : box.min.z - depth * 0.25;
      } else {
        z = (box.min.z + box.max.z) / 2 + t * length;
        x = side === '+x' ? box.max.x + depth * 0.25 : box.min.x - depth * 0.25;
      }
      const y = groundY(x, z) - 0.08;
      const m = new THREE.Mesh(geometry(), mat);
      m.scale.set(alongX ? len : depth, height, alongX ? depth : len);
      m.position.set(x, y, z);
      m.castShadow = false;
      m.receiveShadow = true;
      root.add(m);
      if (height > 0.55) {
        occluders.push({
          shape: 'box',
          size: new THREE.Vector3(alongX ? len * 0.8 : depth * 0.6, height * 0.45, alongX ? depth * 0.6 : len * 0.8),
          position: new THREE.Vector3(x, y + height * 0.45, z),
        });
      }
    }
  }
  return occluders;
}
