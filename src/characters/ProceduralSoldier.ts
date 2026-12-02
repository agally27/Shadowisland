import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { MaterialLibrary } from '../rendering/MaterialLibrary';
import type { CharacterAnimator, CharacterVisual, LocomotionState } from './CharacterAnimator';
import { clamp, damp, dampAngle, smoothstep } from '../utils/math';

export type SoldierStyle = 'operative' | 'guard';

interface Rig {
  hips: THREE.Bone;
  spine: THREE.Bone;
  chest: THREE.Bone;
  neck: THREE.Bone;
  head: THREE.Bone;
  shoulderL: THREE.Bone;
  shoulderR: THREE.Bone;
  elbowL: THREE.Bone;
  elbowR: THREE.Bone;
  thighL: THREE.Bone;
  thighR: THREE.Bone;
  kneeL: THREE.Bone;
  kneeR: THREE.Bone;
  footL: THREE.Bone;
  footR: THREE.Bone;
}

interface StyleMaterials {
  parka: THREE.Material;
  trousers: THREE.Material;
  gear: THREE.Material;
  webbing: THREE.Material;
  helmet: THREE.Material;
  face: THREE.Material;
  gloves: THREE.Material;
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
    const fabric = (map: THREE.Texture | null, color: number, rough = 0.93) =>
      new THREE.MeshStandardMaterial({ map, color, normalMap: t.fabricNormal, normalScale: new THREE.Vector2(0.7, 0.7), roughness: rough });
    mats = {
      parka: fabric(op ? t.camoOperative : t.camoGuard, 0xffffff),
      trousers: fabric(op ? t.camoOperative : t.camoGuard, op ? 0x7f857c : 0x8a9097),
      gear: fabric(null, op ? 0x3b4034 : 0x7d7459, 0.85),
      webbing: fabric(null, op ? 0x2a2d27 : 0x5e5844, 0.8),
      helmet: new THREE.MeshStandardMaterial({ color: op ? 0xc4c8c9 : 0xc9ced2, normalMap: t.fabricNormal, roughness: 0.8 }),
      face: fabric(null, op ? 0x2b2e31 : 0x3a3d40, 0.95),
      gloves: new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.75 }),
      boots: new THREE.MeshStandardMaterial({ color: op ? 0x2a2420 : 0x1c1b1a, roughness: 0.65 }),
      lens: new THREE.MeshStandardMaterial({
        color: 0x0c0c0c, emissive: op ? 0x3cff8a : 0xffa040, emissiveIntensity: op ? 1.4 : 0.5, roughness: 0.15, metalness: 0.3,
      }),
      weapon: new THREE.MeshStandardMaterial({ color: 0x1b1d1f, roughness: 0.45, metalness: 0.6 }),
    };
    entry[style] = mats;
  }
  return mats;
}

/* ------------------------------------------------------------ geometry ---- */

/** Organic limb: tapered capsule hanging down from its joint (y = 0 → -len). */
function limb(rTop: number, rBottom: number, len: number, radial = 12): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const cap = 5;
  for (let i = 0; i <= cap; i++) {
    const a = (i / cap) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.sin(a) * rBottom, -len + (1 - Math.cos(a)) * rBottom * 0.8));
  }
  for (let i = cap; i >= 0; i--) {
    const a = (i / cap) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.sin(a) * rTop, -(1 - Math.cos(a)) * rTop * 0.8));
  }
  return new THREE.LatheGeometry(pts, radial);
}

/** Lathe from (radius, y) pairs, bottom to top. */
function lathe(profile: Array<[number, number]>, radial = 14): THREE.BufferGeometry {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), radial);
}

function rbox(w: number, h: number, d: number, r = 0.015): THREE.BufferGeometry {
  return new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
}

function part(geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function bone(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Bone {
  const b = new THREE.Bone();
  b.position.set(x, y, z);
  parent.add(b);
  return b;
}

/**
 * Collapse the part meshes hanging off each bone into one SkinnedMesh per
 * material (rigid 100% weights): a soldier is ~9 draw calls, with a genuine
 * skeleton — the same structure an authored rigged GLB provides.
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
    if (!mesh.isMesh) return;
    const boneIndex = bones.indexOf(o.parent as THREE.Bone);
    if (boneIndex < 0) return;
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
    if (!geo.attributes['uv']) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes['position']!.count * 2), 2));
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
    // mergeGeometries needs a consistent index state.
    const indexed = geos.every((g) => g.index);
    const merged = mergeGeometries(indexed ? geos : geos.map((g) => (g.index ? g.toNonIndexed() : g)), false);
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

/* --------------------------------------------------------------- model ---- */

/**
 * Procedural winter soldier (~1.8 m), faces local -Z. Shared by the player
 * operative and garrison guards (`style`). Built from tapered organic limbs and
 * layered kit, then collapsed into a skinned mesh driven by the animator.
 * An authored rigged GLB can replace it behind the CharacterAnimator contract.
 */
export function createSoldier(lib: MaterialLibrary, style: SoldierStyle): CharacterVisual {
  const M = materialsFor(lib, style);
  const op = style === 'operative';
  const root = new THREE.Group();
  root.name = `soldier:${style}`;

  // Pelvis / hips.
  const hips = bone(root, 0, 0.96, 0);
  part(rbox(0.34, 0.2, 0.23, 0.06), M.trousers, hips, 0, -0.02, 0);
  part(rbox(0.37, 0.06, 0.25, 0.02), M.webbing, hips, 0, 0.07, 0); // belt
  for (const [x, z] of [[-0.13, -0.11], [0.13, -0.11], [-0.17, 0.02], [0.17, 0.02]] as const) {
    part(rbox(0.07, 0.09, 0.06), M.gear, hips, x, 0.01, z); // belt pouches
  }
  part(rbox(0.12, 0.08, 0.06), M.gear, hips, 0, 0.02, 0.13); // dump pouch

  // Lower spine + parka skirt; chest with puffed parka body and chest rig.
  const spine = bone(hips, 0, 0.09, 0);
  const skirt = part(lathe([[0.2, -0.16], [0.19, -0.05], [0.175, 0.05]]), M.parka, spine, 0, 0, 0);
  skirt.scale.set(1, 1, 0.78);
  const chest = bone(spine, 0, 0.17, 0);
  const torso = part(lathe([[0.17, -0.14], [0.19, -0.02], [0.205, 0.12], [0.2, 0.22], [0.16, 0.3], [0.09, 0.34]], 16), M.parka, chest, 0, 0, 0);
  torso.scale.set(1, 1, 0.74);
  // Chest rig: plate bag, magazine pouches, radio pouch.
  part(rbox(0.34, 0.27, 0.07, 0.025), M.gear, chest, 0, 0.09, -0.135);
  for (const x of [-0.105, -0.035, 0.035, 0.105]) part(rbox(0.06, 0.12, 0.05, 0.012), M.webbing, chest, x, 0.0, -0.175);
  part(rbox(0.08, 0.11, 0.05, 0.012), M.webbing, chest, 0.14, 0.17, -0.17);
  // Collar / folded hood.
  const collar = part(new THREE.TorusGeometry(0.1, 0.045, 8, 16), M.parka, chest, 0, 0.31, 0.01, Math.PI / 2);
  collar.scale.set(1.05, 1, 0.9);

  // Backpack (operative: patrol pack with sleeping mat; guard: radio pack).
  if (op) {
    part(rbox(0.31, 0.42, 0.19, 0.05), M.gear, chest, 0, 0.1, 0.22);
    part(rbox(0.29, 0.1, 0.17, 0.04), M.webbing, chest, 0, 0.33, 0.21); // lid
    for (const s of [-1, 1]) part(rbox(0.06, 0.2, 0.13, 0.025), M.gear, chest, s * 0.18, 0.05, 0.22); // side pouches
    part(new THREE.CylinderGeometry(0.065, 0.065, 0.36, 12), M.face, chest, 0, 0.42, 0.21, 0, 0, Math.PI / 2); // mat roll
    for (const s of [-1, 1]) part(rbox(0.045, 0.34, 0.03, 0.01), M.webbing, chest, s * 0.1, 0.12, -0.155); // straps
    part(new THREE.CylinderGeometry(0.008, 0.008, 0.45, 4), M.weapon, chest, 0.12, 0.55, 0.26); // antenna
    // Slung carbine across the back.
    const carbine = new THREE.Group();
    part(rbox(0.05, 0.07, 0.5, 0.01), M.weapon, carbine, 0, 0, 0);
    part(rbox(0.04, 0.12, 0.05, 0.008), M.weapon, carbine, 0, -0.07, -0.02);
    part(new THREE.CylinderGeometry(0.016, 0.016, 0.22, 6), M.weapon, carbine, 0, 0.01, -0.35, Math.PI / 2);
    carbine.position.set(-0.05, 0.12, 0.33);
    carbine.rotation.set(0.1, 0, 1.05);
    chest.add(carbine);
  } else {
    part(rbox(0.24, 0.28, 0.13, 0.03), M.gear, chest, 0, 0.12, 0.19);
    part(new THREE.CylinderGeometry(0.007, 0.007, 0.5, 4), M.weapon, chest, 0.08, 0.5, 0.21);
  }

  // Neck and head: balaclava, covered helmet, goggles.
  const neck = bone(chest, 0, 0.33, 0);
  part(new THREE.CylinderGeometry(0.05, 0.058, 0.08, 10), M.face, neck, 0, 0.03, 0);
  const head = bone(neck, 0, 0.08, 0);
  const skull = part(new THREE.SphereGeometry(0.1, 16, 12), M.face, head, 0, 0.09, -0.005);
  skull.scale.set(0.92, 1.08, 1);
  const helmet = part(new THREE.SphereGeometry(0.122, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), M.helmet, head, 0, 0.115, 0.005);
  helmet.scale.set(1, 0.94, 1.08);
  part(new THREE.TorusGeometry(0.118, 0.012, 6, 20), M.webbing, head, 0, 0.1, 0.004, Math.PI / 2); // helmet band
  const goggles = part(rbox(0.16, 0.045, 0.04, 0.015), M.lens, head, 0, 0.1, -0.098);
  goggles.rotation.x = -0.15;
  if (op) {
    part(rbox(0.06, 0.04, 0.05, 0.01), M.weapon, head, 0, 0.19, -0.11, -0.4); // NVG mount
  }

  // Arms: clavicle offset shoulder, puffy sleeve, forearm, glove with thumb.
  const arm = (side: 1 | -1) => {
    const shoulder = bone(chest, side * 0.2, 0.25, 0);
    part(new THREE.SphereGeometry(0.075, 12, 10), M.parka, shoulder, 0, 0, 0);
    part(limb(0.07, 0.058, 0.29), M.parka, shoulder, 0, 0, 0);
    const elbow = bone(shoulder, 0, -0.29, 0);
    part(limb(0.058, 0.048, 0.25), M.parka, elbow, 0, 0, 0);
    part(new THREE.CylinderGeometry(0.05, 0.052, 0.05, 10), M.webbing, elbow, 0, -0.22, 0); // cuff
    part(rbox(0.07, 0.1, 0.05, 0.02), M.gloves, elbow, 0, -0.3, -0.005);
    part(rbox(0.025, 0.05, 0.025, 0.01), M.gloves, elbow, side * -0.035, -0.28, -0.03, 0.4);
    return { shoulder, elbow };
  };
  const L = arm(-1);
  const R = arm(1);

  // Legs: trousers, knee pads, shaped boots on foot bones (toes forward, -Z).
  const leg = (side: 1 | -1) => {
    const thigh = bone(hips, side * 0.1, -0.06, 0);
    part(limb(0.088, 0.066, 0.44), M.trousers, thigh, 0, 0, 0);
    part(rbox(0.08, 0.13, 0.05, 0.015), M.gear, thigh, side * 0.075, -0.2, 0); // cargo pocket
    if (op && side === 1) part(rbox(0.06, 0.16, 0.09, 0.015), M.webbing, thigh, 0.085, -0.12, 0); // thigh holster
    const knee = bone(thigh, 0, -0.44, 0);
    part(rbox(0.09, 0.1, 0.05, 0.02), M.gear, knee, 0, -0.03, -0.06); // knee pad
    part(limb(0.064, 0.052, 0.4), M.trousers, knee, 0, 0, 0);
    const foot = bone(knee, 0, -0.43, 0);
    part(rbox(0.11, 0.13, 0.17, 0.035), M.boots, foot, 0, -0.005, 0); // boot upper
    part(rbox(0.11, 0.07, 0.16, 0.03), M.boots, foot, 0, -0.045, -0.1); // toe box
    part(rbox(0.12, 0.025, 0.29, 0.01), M.webbing, foot, 0, -0.08, -0.045); // sole
    return { thigh, knee, foot };
  };
  const LL = leg(-1);
  const RL = leg(1);

  // Guard rifle, held at low-ready on the chest.
  if (!op) {
    const rifle = new THREE.Group();
    part(rbox(0.055, 0.09, 0.6, 0.012), M.weapon, rifle, 0, 0, 0);
    part(rbox(0.04, 0.16, 0.05, 0.01), M.weapon, rifle, 0, -0.1, -0.04);
    part(rbox(0.045, 0.12, 0.15, 0.015), M.weapon, rifle, 0, -0.03, 0.31);
    part(new THREE.CylinderGeometry(0.014, 0.014, 0.3, 6), M.weapon, rifle, 0, 0.02, -0.44, Math.PI / 2);
    part(rbox(0.04, 0.05, 0.14, 0.01), M.weapon, rifle, 0, 0.07, -0.05); // optic
    rifle.position.set(0.05, 0.02, -0.25);
    rifle.rotation.set(0.42, 0.28, 0.05);
    chest.add(rifle);
  }

  const rig: Rig = {
    hips, spine, chest, neck, head,
    shoulderL: L.shoulder, shoulderR: R.shoulder, elbowL: L.elbow, elbowR: R.elbow,
    thighL: LL.thigh, thighR: RL.thigh, kneeL: LL.knee, kneeR: RL.knee, footL: LL.foot, footR: RL.foot,
  };
  skinRig(root);
  return { root, animator: new SoldierAnimator(rig, style), head };
}

/* ----------------------------------------------------------- animation ---- */

/**
 * Procedural locomotion: walk / run / crouch gait cycles driven by distance
 * travelled (no foot sliding), with swing-phase knee flex, ankle roll and
 * toe-off, pelvis bob/sway/twist, counter-rotating shoulders, lean into turns,
 * idle breathing and weight shift, and head-look toward a target yaw.
 */
class SoldierAnimator implements CharacterAnimator {
  private phase = 0;
  private time = Math.random() * 10;
  private speed = 0;
  private crouch = 0;
  private air = 0;
  private alert = 0;
  private lean = 0;
  private headYaw = 0;

  constructor(private readonly r: Rig, private readonly style: SoldierStyle) {}

  update(dt: number, s: LocomotionState): void {
    const r = this.r;
    this.time += dt;
    this.speed = damp(this.speed, s.grounded ? s.speed : this.speed * 0.5, 10, dt);
    this.crouch = damp(this.crouch, s.stance === 'crouching' ? 1 : 0, 9, dt);
    this.air = damp(this.air, s.grounded ? 0 : 1, 10, dt);
    this.alert = damp(this.alert, s.alertness ?? 0, 4, dt);
    this.lean = damp(this.lean, clamp((s.turnRate ?? 0) * Math.min(this.speed, 6) * 0.035, -0.3, 0.3), 6, dt);

    const v = this.speed;
    const run = smoothstep(3.3, 5.6, v) * (1 - this.crouch);
    const move = smoothstep(0.05, 1.0, v);
    // Cycle length (two steps) grows with speed; crouch shortens the stride.
    const cycle = (1.35 + run * 1.0) * (1 - this.crouch * 0.3) + v * 0.08;
    this.phase = (this.phase + (v / cycle) * Math.PI * 2 * dt) % (Math.PI * 2);
    const p = this.phase;

    // Legs.
    const hipAmp = (0.42 + run * 0.4) * move * (1 - this.crouch * 0.35);
    const kneeAmp = (1.0 + run * 0.65) * move;
    const crouchHip = this.crouch * 1.15;
    const crouchKnee = this.crouch * 2.0;
    const legPose = (ph: number, thigh: THREE.Bone, knee: THREE.Bone, foot: THREE.Bone, airTuck: number) => {
      const hip = Math.sin(ph) * hipAmp + run * 0.12;
      const swing = Math.max(0, Math.cos(ph - 0.35));
      const kneeFlex = 0.08 * move + Math.pow(swing, 1.4) * kneeAmp;
      const toeOff = Math.max(0, -Math.sin(ph)) * Math.max(0, -Math.cos(ph)) * 0.9 * move;
      thigh.rotation.set(hip + crouchHip + airTuck * 0.7, 0, 0);
      knee.rotation.x = -(kneeFlex + crouchKnee + airTuck * 1.1);
      // Keep the sole roughly level, then roll onto the toe at push-off.
      foot.rotation.x = -(thigh.rotation.x + knee.rotation.x) * 0.85 + toeOff;
    };
    legPose(p, r.thighL, r.kneeL, r.footL, this.air);
    legPose(p + Math.PI, r.thighR, r.kneeR, r.footR, this.air * 0.4);

    // Pelvis: two bobs per cycle, lateral sway, twist; crouch drops the hips.
    const bob = (run > 0.5 ? Math.abs(Math.sin(p)) * 0.06 : -Math.cos(p * 2) * 0.022) * move;
    const breathe = Math.sin(this.time * 1.6) * (1 - move);
    r.hips.position.set(Math.sin(p) * 0.022 * move * (1 - run) + Math.sin(this.time * 0.37) * 0.012 * (1 - move), 0.96 + bob - this.crouch * 0.36 - run * 0.03, 0);
    r.hips.rotation.set(0, Math.sin(p) * 0.13 * move, Math.cos(p) * 0.045 * move + this.lean * 0.4);

    // Torso: forward lean for run/crouch, counter-twist, turn lean, breathing.
    r.spine.rotation.set(-(run * 0.16 + this.crouch * 0.28 + move * 0.04), -Math.sin(p) * 0.08 * move, -this.lean * 0.6);
    r.chest.rotation.set(-(run * 0.08 + this.crouch * 0.12) + breathe * 0.02, -Math.sin(p) * 0.1 * move, 0);
    r.chest.scale.set(1 + breathe * 0.008, 1, 1 + breathe * 0.012);

    // Arms.
    if (this.style === 'guard') {
      const a = this.alert;
      r.shoulderR.rotation.set(0.7 + a * 0.35 + Math.sin(p) * 0.04 * move, 0.1, 0.18);
      r.elbowR.rotation.set(1.15 - a * 0.1, 0, 0);
      r.shoulderL.rotation.set(0.95 + a * 0.3 + Math.sin(p + 1) * 0.04 * move, -0.2, -0.5);
      r.elbowL.rotation.set(0.95, 0, 0);
    } else {
      const armAmp = (0.42 + run * 0.5) * move * (1 - this.crouch * 0.5);
      const elbowBase = 0.25 + run * 1.15 + this.crouch * 0.5;
      r.shoulderL.rotation.set(-Math.sin(p) * armAmp + this.crouch * 0.45 + this.air * 0.6, 0, -0.1 - run * 0.08 - this.air * 0.3);
      r.shoulderR.rotation.set(Math.sin(p) * armAmp + this.crouch * 0.45 + this.air * 0.6, 0, 0.1 + run * 0.08 + this.air * 0.3);
      r.elbowL.rotation.set(elbowBase + Math.max(0, -Math.sin(p)) * 0.4 * move, 0, 0);
      r.elbowR.rotation.set(elbowBase + Math.max(0, Math.sin(p)) * 0.4 * move, 0, 0);
    }

    // Head: stabilise against body motion and look toward the requested yaw.
    const lookLimit = 1.15 - move * 0.5;
    this.headYaw = dampAngle(this.headYaw, clamp(s.lookYaw ?? 0, -lookLimit, lookLimit), 5, dt);
    r.neck.rotation.set(this.crouch * 0.25 + run * 0.18, this.headYaw * 0.4 + Math.sin(p) * 0.08 * move, 0);
    r.head.rotation.set(0, this.headYaw * 0.6, 0);
  }
}
