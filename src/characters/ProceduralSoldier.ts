import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MaterialLibrary } from '../rendering/MaterialLibrary';
import type { CharacterAnimator, CharacterVisual, LocomotionState } from './CharacterAnimator';
import { damp } from '../utils/math';

export type SoldierStyle = 'operative' | 'guard';

interface Rig {
  hips: THREE.Bone;
  spine: THREE.Bone;
  head: THREE.Bone;
  shoulderL: THREE.Bone;
  shoulderR: THREE.Bone;
  elbowL: THREE.Bone;
  elbowR: THREE.Bone;
  thighL: THREE.Bone;
  thighR: THREE.Bone;
  kneeL: THREE.Bone;
  kneeR: THREE.Bone;
}

interface StyleMaterials {
  camo: THREE.Material;
  gear: THREE.Material;
  helmet: THREE.Material;
  boots: THREE.Material;
  lens: THREE.Material;
  weapon: THREE.Material;
}

const styleCache = new WeakMap<MaterialLibrary, Partial<Record<SoldierStyle, StyleMaterials>>>();

function materialsFor(lib: MaterialLibrary, style: SoldierStyle): StyleMaterials {
  let entry = styleCache.get(lib);
  if (!entry) {
    entry = {};
    styleCache.set(lib, entry);
  }
  let mats = entry[style];
  if (!mats) {
    const t = lib.textures;
    const op = style === 'operative';
    mats = {
      camo: new THREE.MeshStandardMaterial({ map: op ? t.camoOperative : t.camoGuard, normalMap: t.fabricNormal, roughness: 0.92 }),
      gear: new THREE.MeshStandardMaterial({ color: op ? 0x23272b : 0x6d746d, normalMap: t.fabricNormal, roughness: 0.85 }),
      helmet: new THREE.MeshStandardMaterial({ color: op ? 0x2a2f33 : 0xd8dcdf, roughness: 0.6, metalness: 0.1 }),
      boots: new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.7 }),
      lens: new THREE.MeshStandardMaterial({
        color: 0x111111, emissive: op ? 0x3cff8a : 0xffa040, emissiveIntensity: op ? 1.6 : 0.6, roughness: 0.2,
      }),
      weapon: new THREE.MeshStandardMaterial({ color: 0x1c1e20, roughness: 0.45, metalness: 0.6 }),
    };
    entry[style] = mats;
  }
  return mats;
}

function part(geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function joint(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Bone {
  const b = new THREE.Bone();
  b.position.set(x, y, z);
  parent.add(b);
  return b;
}

/**
 * Collapse the part meshes hanging off each bone into one SkinnedMesh per
 * material (rigid 100% weights). A soldier becomes ~6 draw calls instead of
 * ~30, and the result is a genuine skeleton — the same structure an authored
 * rigged GLB provides.
 */
function skinRig(root: THREE.Group): void {
  root.updateMatrixWorld(true);
  const bones: THREE.Bone[] = [];
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones.push(o as THREE.Bone);
  });
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const parts: THREE.Mesh[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || o.userData['noSkin']) return;
    const boneIndex = bones.indexOf(o.parent as THREE.Bone);
    if (boneIndex < 0) return;
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
    const n = geo.attributes['position']!.count;
    const skinIndex = new Uint16Array(n * 4);
    const skinWeight = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      skinIndex[i * 4] = boneIndex;
      skinWeight[i * 4] = 1;
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
    const mat = mesh.material as THREE.Material;
    if (!buckets.has(mat)) buckets.set(mat, []);
    buckets.get(mat)!.push(geo);
    parts.push(mesh);
  });
  for (const p of parts) p.removeFromParent();
  const skeleton = new THREE.Skeleton(bones);
  for (const [mat, geos] of buckets) {
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const skinned = new THREE.SkinnedMesh(merged, mat);
    skinned.castShadow = true;
    skinned.receiveShadow = true;
    root.add(skinned);
    skinned.bind(skeleton, new THREE.Matrix4());
    // Generous fixed bounds: limbs move, so never cull a visible character.
    skinned.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.4);
  }
}

/**
 * Procedural articulated soldier (~1.8 m) used until rigged GLB characters
 * are authored. Faces local -Z. Shares geometry-building code between the
 * player operative and garrison guards via `style`.
 */
export function createSoldier(lib: MaterialLibrary, style: SoldierStyle): CharacterVisual {
  const mats = materialsFor(lib, style);
  const root = new THREE.Group();
  root.name = `soldier:${style}`;
  const hips = joint(root, 0, 0.98, 0);
  part(new THREE.BoxGeometry(0.34, 0.2, 0.22), mats.camo, hips, 0, 0, 0);
  part(new THREE.BoxGeometry(0.36, 0.06, 0.24), mats.gear, hips, 0, 0.08, 0); // belt

  const spine = joint(hips, 0, 0.1, 0);
  const torso = part(new THREE.CapsuleGeometry(0.16, 0.26, 4, 10), mats.camo, spine, 0, 0.27, 0);
  torso.scale.set(1.15, 1, 0.78);
  part(new THREE.BoxGeometry(0.36, 0.36, 0.25), mats.gear, spine, 0, 0.3, -0.01); // plate carrier
  for (const x of [-0.1, 0, 0.1]) part(new THREE.BoxGeometry(0.085, 0.12, 0.07), mats.gear, spine, x, 0.2, -0.155);
  if (style === 'operative') {
    part(new THREE.BoxGeometry(0.3, 0.42, 0.17), mats.gear, spine, 0, 0.32, 0.2); // pack
    part(new THREE.CylinderGeometry(0.012, 0.012, 0.4, 4), mats.weapon, spine, 0.1, 0.62, 0.22); // antenna
  } else {
    part(new THREE.BoxGeometry(0.22, 0.26, 0.12), mats.gear, spine, 0, 0.32, 0.17); // radio
  }

  const head = joint(spine, 0, 0.56, 0);
  part(new THREE.CylinderGeometry(0.055, 0.065, 0.08, 8), mats.gear, head, 0, 0.02, 0); // neck
  part(new THREE.SphereGeometry(0.11, 14, 10), mats.gear, head, 0, 0.13, 0); // balaclava
  const helmet = part(new THREE.SphereGeometry(0.128, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mats.helmet, head, 0, 0.15, 0.005);
  helmet.scale.set(1, 0.95, 1.08);
  if (style === 'operative') {
    const nvg = part(new THREE.BoxGeometry(0.1, 0.05, 0.07), mats.weapon, head, 0, 0.2, -0.13);
    nvg.rotation.x = -0.3;
    for (const x of [-0.03, 0.03]) part(new THREE.CylinderGeometry(0.014, 0.014, 0.04, 8), mats.lens, head, x, 0.21, -0.17).rotation.x = Math.PI / 2;
  } else {
    part(new THREE.BoxGeometry(0.17, 0.045, 0.04), mats.lens, head, 0, 0.14, -0.1); // goggles
  }

  const arm = (side: 1 | -1) => {
    const shoulder = joint(spine, side * 0.22, 0.46, 0);
    part(new THREE.SphereGeometry(0.07, 10, 8), mats.camo, shoulder, 0, 0, 0);
    part(new THREE.CapsuleGeometry(0.055, 0.2, 4, 8), mats.camo, shoulder, 0, -0.15, 0);
    const elbow = joint(shoulder, 0, -0.3, 0);
    part(new THREE.CapsuleGeometry(0.05, 0.18, 4, 8), mats.camo, elbow, 0, -0.13, 0);
    part(new THREE.SphereGeometry(0.048, 8, 6), mats.boots, elbow, 0, -0.28, 0); // glove
    return { shoulder, elbow };
  };
  const L = arm(-1);
  const R = arm(1);

  const leg = (side: 1 | -1) => {
    const thigh = joint(hips, side * 0.1, -0.06, 0);
    part(new THREE.CapsuleGeometry(0.08, 0.3, 4, 8), mats.camo, thigh, 0, -0.21, 0);
    part(new THREE.BoxGeometry(0.09, 0.11, 0.05), mats.gear, thigh, side * 0.07, -0.2, 0); // thigh pocket
    const knee = joint(thigh, 0, -0.44, 0);
    part(new THREE.CapsuleGeometry(0.068, 0.3, 4, 8), mats.camo, knee, 0, -0.2, 0);
    part(new THREE.BoxGeometry(0.12, 0.1, 0.27), mats.boots, knee, 0, -0.44, -0.04); // boot
    return { thigh, knee };
  };
  const LL = leg(-1);
  const RL = leg(1);

  // Weapon: guards carry a rifle at low-ready; the operative has a slung carbine.
  if (style === 'guard') {
    const rifle = new THREE.Group();
    part(new THREE.BoxGeometry(0.06, 0.1, 0.62), mats.weapon, rifle, 0, 0, 0);
    part(new THREE.BoxGeometry(0.04, 0.16, 0.06), mats.weapon, rifle, 0, -0.1, -0.05);
    part(new THREE.CylinderGeometry(0.014, 0.014, 0.3, 6), mats.weapon, rifle, 0, 0.02, -0.45).rotation.x = Math.PI / 2;
    rifle.position.set(0.06, 0.18, -0.2);
    rifle.rotation.set(0.35, 0.25, 0);
    spine.add(rifle);
  } else {
    const carbine = new THREE.Group();
    part(new THREE.BoxGeometry(0.05, 0.08, 0.55), mats.weapon, carbine, 0, 0, 0);
    carbine.position.set(-0.12, 0.35, 0.29);
    carbine.rotation.set(0, 0, 0.9);
    spine.add(carbine);
  }

  const rig: Rig = {
    hips, spine, head, shoulderL: L.shoulder, shoulderR: R.shoulder, elbowL: L.elbow, elbowR: R.elbow,
    thighL: LL.thigh, thighR: RL.thigh, kneeL: LL.knee, kneeR: RL.knee,
  };
  skinRig(root);
  return { root, animator: new ProceduralSoldierAnimator(rig, style), head };
}

/** Procedural gait / stance animation for the soldier rig. */
class ProceduralSoldierAnimator implements CharacterAnimator {
  private phase = 0;
  private crouch = 0;
  private stride = 0;
  private air = 0;
  private time = 0;
  private alert = 0;

  constructor(private readonly rig: Rig, private readonly style: SoldierStyle) {}

  update(dt: number, s: LocomotionState): void {
    this.time += dt;
    const r = this.rig;
    this.crouch = damp(this.crouch, s.stance === 'crouching' ? 1 : 0, 10, dt);
    this.air = damp(this.air, s.grounded ? 0 : 1, 12, dt);
    this.alert = damp(this.alert, s.alertness ?? 0, 4, dt);
    const speed = s.grounded ? s.speed : 0;
    const strideLen = 1.25 + Math.min(speed, 7) * 0.12 - this.crouch * 0.35;
    this.phase += (speed / strideLen) * Math.PI * dt;
    const runFactor = THREE.MathUtils.clamp((speed - 3) / 3, 0, 1);
    this.stride = damp(this.stride, Math.min(speed / 3, 1), 8, dt);
    const swing = this.stride * (0.55 + runFactor * 0.35) * (1 - this.crouch * 0.45);
    const p = this.phase;

    // Legs: thigh swing with knee bending during the recovery phase.
    const thighBase = this.crouch * 1.05;
    const kneeBase = -this.crouch * 1.75;
    const lThigh = Math.sin(p) * swing;
    const rThigh = Math.sin(p + Math.PI) * swing;
    r.thighL.rotation.x = thighBase + lThigh + this.air * 0.6;
    r.thighR.rotation.x = thighBase + rThigh + this.air * 0.2;
    r.kneeL.rotation.x = kneeBase - Math.max(0, Math.cos(p)) * swing * 1.5 - this.air * 0.9;
    r.kneeR.rotation.x = kneeBase - Math.max(0, Math.cos(p + Math.PI)) * swing * 1.5 - this.air * 0.4;

    // Hips drop when crouching and bob while moving.
    const bob = Math.abs(Math.cos(p)) * 0.035 * this.stride * (1 + runFactor);
    r.hips.position.y = 0.98 - this.crouch * 0.33 + bob - this.stride * 0.02;
    r.hips.rotation.y = Math.sin(p) * 0.08 * this.stride;

    // Torso lean: forward when running or crouched, breathing at idle.
    const breathe = Math.sin(this.time * 1.7) * 0.015 * (1 - this.stride);
    r.spine.rotation.x = -(runFactor * 0.22 + this.crouch * 0.38) + breathe;
    r.spine.rotation.y = -Math.sin(p) * 0.1 * this.stride;

    // Arms counter-swing; guards keep the rifle at low-ready.
    const armSwing = swing * (0.7 + runFactor * 0.5);
    if (this.style === 'guard') {
      r.shoulderR.rotation.set(0.75 + this.alert * 0.35, 0, 0.15);
      r.elbowR.rotation.x = 1.1;
      r.shoulderL.rotation.set(0.9 + this.alert * 0.3, 0, -0.45);
      r.elbowL.rotation.x = 1.0;
    } else {
      r.shoulderL.rotation.set(Math.sin(p + Math.PI) * armSwing * 0.9 + this.crouch * 0.4, 0, -0.08);
      r.shoulderR.rotation.set(Math.sin(p) * armSwing * 0.9 + this.crouch * 0.4, 0, 0.08);
      r.elbowL.rotation.x = 0.25 + runFactor * 1.1 + this.crouch * 0.4 + this.air * 0.5;
      r.elbowR.rotation.x = 0.25 + runFactor * 1.1 + this.crouch * 0.4 + this.air * 0.5;
    }
    r.head.rotation.x = this.crouch * 0.25 + runFactor * 0.15;
  }
}
