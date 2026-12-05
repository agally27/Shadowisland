import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { MaterialLibrary } from '../rendering/MaterialLibrary';
import type { CharacterAnimator, CharacterVisual, LocomotionState } from './CharacterAnimator';
import { clamp, damp, dampAngle, smoothstep } from '../utils/math';
import { veteranFaceTexture, veteranHeadGeometry } from './VeteranHead';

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
  furniture: THREE.Material;
  /** Operative only: painted face, bare skin (ears, neck), knit cap, wool scarf. */
  skin: THREE.Material;
  skinPlain: THREE.Material;
  knit: THREE.Material;
  scarf: THREE.Material;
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
      // Operative: a worn, faded field smock over snow over-trousers; old, mismatched kit.
      parka: fabric(op ? t.camoOperative : t.camoGuard, op ? 0x8c8f7c : 0xffffff),
      trousers: fabric(op ? t.camoOperative : t.camoGuard, op ? 0xc9cdcc : 0x8a9097),
      gear: fabric(op ? t.camoOperative : null, op ? 0x7b7f6c : 0x7d7459, 0.85),
      webbing: fabric(null, op ? 0x5d5d50 : 0x5e5844, 0.8),
      helmet: new THREE.MeshStandardMaterial({ color: op ? 0xc4c8c9 : 0xc9ced2, normalMap: t.fabricNormal, roughness: 0.8 }),
      face: fabric(null, op ? 0x2b2e31 : 0x3a3d40, 0.95),
      gloves: new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.75 }),
      boots: new THREE.MeshStandardMaterial({ color: op ? 0x2a2420 : 0x1c1b1a, roughness: 0.65 }),
      lens: new THREE.MeshStandardMaterial({
        color: 0x0c0c0c, emissive: op ? 0x3cff8a : 0xffa040, emissiveIntensity: op ? 1.4 : 0.5, roughness: 0.15, metalness: 0.3,
      }),
      weapon: new THREE.MeshStandardMaterial({ color: 0x1b1d1f, roughness: 0.45, metalness: 0.6 }),
      // Operative's rifle furniture is painted for snow.
      furniture: new THREE.MeshStandardMaterial({ color: op ? 0x6e6a5c : 0x24272a, roughness: 0.7, metalness: 0.05 }),
      skin: new THREE.MeshStandardMaterial({ map: op ? veteranFaceTexture() : null, color: 0xffffff, roughness: 0.62 }),
      skinPlain: new THREE.MeshStandardMaterial({ color: 0xb08268, roughness: 0.62 }),
      knit: fabric(null, 0x3a3b36, 0.98),
      scarf: fabric(null, 0x55584a, 0.97),
    };
    entry[style] = mats;
  }
  return mats;
}

/* ------------------------------------------------------------ geometry ---- */

/** Organic limb: tapered capsule hanging down from its joint (y = 0 → -len). */
function limb(rTop: number, rBottom: number, len: number, radial = 9): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const cap = 3;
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
function lathe(profile: Array<[number, number]>, radial = 12): THREE.BufferGeometry {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), radial);
}

function rbox(w: number, h: number, d: number, r = 0.015): THREE.BufferGeometry {
  return new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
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
/** Distance (m) around a joint over which skin blends between the two bones. */
const JOINT_RADIUS = 0.085;

function skinRig(root: THREE.Group): void {
  root.updateMatrixWorld(true);
  const bones: THREE.Bone[] = [];
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones.push(o as THREE.Bone);
  });
  // Joint table: for each bone, the joints it shares with its parent and children.
  const v = new THREE.Vector3();
  const jointsOf = bones.map((b) => {
    const list: Array<{ bone: number; at: THREE.Vector3; radius: number }> = [];
    const pi = bones.indexOf(b.parent as THREE.Bone);
    if (pi >= 0) list.push({ bone: pi, at: b.getWorldPosition(new THREE.Vector3()), radius: JOINT_RADIUS });
    for (const c of b.children) {
      const ci = bones.indexOf(c as THREE.Bone);
      if (ci >= 0) list.push({ bone: ci, at: (c as THREE.Bone).getWorldPosition(new THREE.Vector3()), radius: JOINT_RADIUS });
    }
    return list;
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
    // Soft joints: vertices near a joint (this bone's origin, or a child
    // bone's origin) share weight with the bone across that joint, so knees,
    // hips, shoulders and the waist bend like flesh instead of hinging.
    const joints = jointsOf[boneIndex]!;
    const pos = geo.attributes['position'] as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i);
      let other = -1;
      let w = 0;
      for (const j of joints) {
        const d = v.distanceTo(j.at);
        if (d >= j.radius) continue;
        const wj = 0.5 * (1 - smoothstep(0, j.radius, d));
        if (wj > w) {
          w = wj;
          other = j.bone;
        }
      }
      skinIndex[i * 4] = boneIndex;
      skinWeight[i * 4] = 1 - w;
      if (other >= 0) {
        skinIndex[i * 4 + 1] = other;
        skinWeight[i * 4 + 1] = w;
      }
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

/** Garrison guard: balaclava, covered helmet, amber goggles. */
function buildGuardHead(M: StyleMaterials, head: THREE.Bone): void {
  const skull = part(new THREE.SphereGeometry(0.1, 12, 9), M.face, head, 0, 0.09, -0.005);
  skull.scale.set(0.92, 1.08, 1);
  const helmet = part(new THREE.SphereGeometry(0.122, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.56), M.helmet, head, 0, 0.115, 0.005);
  helmet.scale.set(1, 0.94, 1.08);
  part(new THREE.TorusGeometry(0.118, 0.012, 4, 14), M.webbing, head, 0, 0.1, 0.004, Math.PI / 2); // helmet band
  const goggles = part(rbox(0.16, 0.045, 0.04, 0.015), M.lens, head, 0, 0.1, -0.098);
  goggles.rotation.x = -0.15;
}

/**
 * The operative: a bare, weathered face (see VeteranHead), ears, a black
 * watch cap rolled at the brim, old goggles pushed up on it and a wool scarf
 * knotted loosely at the throat.
 */
function buildVeteranHead(M: StyleMaterials, head: THREE.Bone, chest: THREE.Bone): void {
  part(veteranHeadGeometry(), M.skin, head, 0, 0.095, -0.004);
  for (const s of [-1, 1]) {
    const ear = part(new THREE.SphereGeometry(0.03, 10, 8), M.skinPlain, head, s * 0.084, 0.092, 0.012);
    ear.scale.set(0.38, 1.05, 0.72);
    ear.rotation.y = s * -0.3;
  }
  // Watch cap: knit dome sitting just above the ears, with a thick rolled cuff.
  const cap = part(new THREE.SphereGeometry(0.104, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), M.knit, head, 0, 0.128, 0.006);
  cap.scale.set(0.92, 0.88, 1.06);
  const cuff = part(new THREE.TorusGeometry(0.094, 0.017, 6, 22), M.knit, head, 0, 0.135, 0.006, Math.PI / 2 + 0.12);
  cuff.scale.set(0.98, 1.1, 1);
  // Wool scarf: loose wrap at the collar with a hanging tail.
  const wrap = part(new THREE.TorusGeometry(0.07, 0.04, 8, 16), M.scarf, chest, 0, 0.365, -0.004, Math.PI / 2 - 0.1);
  wrap.scale.set(1.08, 1, 0.95);
  part(rbox(0.07, 0.22, 0.025, 0.012), M.scarf, chest, 0.06, 0.2, -0.16, 0.12, 0, 0.18);
  part(rbox(0.06, 0.15, 0.022, 0.01), M.scarf, chest, 0.1, 0.24, -0.15, 0.08, 0, -0.1);
}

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
  const torso = part(lathe([[0.17, -0.14], [0.19, -0.02], [0.205, 0.12], [0.2, 0.22], [0.16, 0.3], [0.09, 0.34]], 14), M.parka, chest, 0, 0, 0);
  torso.scale.set(1, 1, 0.74);
  // Chest rig: plate bag, magazine pouches, radio pouch.
  if (op) {
    // Veteran: no plate carrier, just a worn belt kit and two ammo pouches on the smock.
    for (const x of [-0.08, 0.08]) part(rbox(0.07, 0.09, 0.04, 0.018), M.webbing, chest, x, -0.06, -0.15);
  } else {
    part(rbox(0.34, 0.27, 0.07, 0.025), M.gear, chest, 0, 0.09, -0.135);
    for (const x of [-0.105, -0.035, 0.035, 0.105]) part(rbox(0.06, 0.12, 0.05, 0.012), M.webbing, chest, x, 0.0, -0.175);
    part(rbox(0.08, 0.11, 0.05, 0.012), M.webbing, chest, 0.14, 0.17, -0.17);
  }
  // Collar / folded hood.
  const collar = part(new THREE.TorusGeometry(0.1, 0.045, 6, 12), M.parka, chest, 0, 0.31, 0.01, Math.PI / 2);
  collar.scale.set(1.05, 1, 0.9);

  // Backpack (operative: patrol pack with sleeping mat; guard: radio pack).
  if (op) {
    part(rbox(0.31, 0.42, 0.19, 0.05), M.gear, chest, 0, 0.1, 0.22);
    part(rbox(0.29, 0.1, 0.17, 0.04), M.webbing, chest, 0, 0.33, 0.21); // lid
    for (const s of [-1, 1]) part(rbox(0.06, 0.2, 0.13, 0.025), M.gear, chest, s * 0.18, 0.05, 0.22); // side pouches
    part(new THREE.CylinderGeometry(0.06, 0.06, 0.34, 12), M.face, chest, 0, -0.14, 0.24, 0, 0, Math.PI / 2); // mat roll under the pack
    for (const s of [-1, 1]) part(rbox(0.045, 0.34, 0.03, 0.01), M.webbing, chest, s * 0.1, 0.12, -0.155); // straps
    part(rbox(0.07, 0.12, 0.08, 0.015), M.gear, chest, -0.2, 0.02, -0.05); // side utility pouch
  } else {
    part(rbox(0.24, 0.28, 0.13, 0.03), M.gear, chest, 0, 0.12, 0.19);
    part(new THREE.CylinderGeometry(0.007, 0.007, 0.5, 4), M.weapon, chest, 0.08, 0.5, 0.21);
  }

  // Neck and head.
  const neck = bone(chest, 0, 0.33, 0);
  part(new THREE.CylinderGeometry(0.05, 0.058, 0.08, 10), op ? M.skinPlain : M.face, neck, 0, 0.03, 0);
  const head = bone(neck, 0, 0.08, 0);
  if (op) buildVeteranHead(M, head, chest);
  else buildGuardHead(M, head);

  // Arms: clavicle offset shoulder, puffy sleeve, forearm, glove with thumb.
  const arm = (side: 1 | -1) => {
    const shoulder = bone(chest, side * 0.2, 0.25, 0);
    part(new THREE.SphereGeometry(0.075, 9, 6), M.parka, shoulder, 0, 0, 0);
    part(limb(0.07, 0.058, 0.29), M.parka, shoulder, 0, 0, 0);
    const elbow = bone(shoulder, 0, -0.29, 0);
    part(new THREE.SphereGeometry(0.056, 9, 6), M.parka, elbow, 0, 0, 0);
    part(limb(0.058, 0.048, 0.25), M.parka, elbow, 0, 0, 0);
    part(new THREE.CylinderGeometry(0.05, 0.052, 0.05, 10), M.webbing, elbow, 0, -0.22, 0); // cuff
    part(rbox(0.07, 0.1, 0.05, 0.02), M.gloves, elbow, 0, -0.3, -0.005);
    part(rbox(0.025, 0.05, 0.025, 0.01), M.gloves, elbow, side * -0.035, -0.28, -0.03, 0.4);
    if (op) {
      // Fingerless gloves: bare knuckles and fingertips.
      part(rbox(0.066, 0.035, 0.046, 0.012), M.skinPlain, elbow, 0, -0.365, -0.008);
    }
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

  const rifle = new THREE.Group();
  const muzzle = new THREE.Object3D();
  if (op) {
    // Bolt-action precision rifle: long free-floated barrel and suppressor,
    // scope with turrets, bolt handle, cheek riser, stock wrapped in scrim.
    part(rbox(0.05, 0.07, 0.34, 0.012), M.weapon, rifle, 0, 0, -0.02); // action
    part(rbox(0.06, 0.09, 0.5, 0.02), M.furniture, rifle, 0, -0.025, -0.12); // stock fore-end
    part(rbox(0.05, 0.13, 0.25, 0.02), M.furniture, rifle, 0, -0.04, 0.3); // butt
    part(rbox(0.04, 0.04, 0.1, 0.012), M.furniture, rifle, 0, 0.04, 0.24); // cheek riser
    part(rbox(0.032, 0.085, 0.04, 0.01), M.furniture, rifle, 0, -0.1, 0.1, -0.35); // grip
    part(rbox(0.03, 0.07, 0.05, 0.008), M.weapon, rifle, 0, -0.08, -0.02); // box magazine
    part(new THREE.CylinderGeometry(0.011, 0.013, 0.42, 8), M.weapon, rifle, 0, 0.005, -0.57, Math.PI / 2); // barrel
    part(new THREE.CylinderGeometry(0.02, 0.02, 0.17, 10), M.weapon, rifle, 0, 0.005, -0.86, Math.PI / 2); // suppressor
    part(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 12), M.weapon, rifle, 0, 0.075, -0.04, Math.PI / 2); // scope tube
    part(new THREE.CylinderGeometry(0.028, 0.02, 0.07, 12), M.weapon, rifle, 0, 0.075, -0.21, Math.PI / 2); // objective bell
    part(new THREE.CylinderGeometry(0.023, 0.02, 0.05, 12), M.weapon, rifle, 0, 0.075, 0.12, Math.PI / 2); // eyepiece
    part(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 8), M.weapon, rifle, 0, 0.105, -0.05); // elevation turret
    part(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 8), M.weapon, rifle, 0.03, 0.075, -0.05, 0, 0, Math.PI / 2); // windage
    part(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 6), M.weapon, rifle, 0.035, 0.0, 0.07, 0, 0, Math.PI / 2 - 0.3); // bolt handle
    part(new THREE.SphereGeometry(0.011, 8, 6), M.weapon, rifle, 0.06, -0.008, 0.07); // bolt knob
    // Scrim wrap around the fore-end and scope.
    for (const z of [-0.3, -0.18, -0.06]) part(new THREE.TorusGeometry(0.038, 0.012, 5, 10), M.scarf, rifle, 0, -0.02, z);
    part(rbox(0.008, 0.01, 0.62, 0.003), M.webbing, rifle, -0.034, -0.03, 0.02); // sling
    muzzle.position.set(0, 0.005, -0.95);
    // Slung on the right shoulder, muzzle up behind it: hands free.
    rifle.position.set(0.2, -0.28, 0.1);
    rifle.rotation.set(Math.PI / 2 + 0.22, 0, -0.16);
    // Sling across the chest.
    part(rbox(0.035, 0.62, 0.012, 0.004), M.webbing, chest, 0.02, 0.12, -0.15, 0, 0, -0.62);
  } else {
    part(rbox(0.055, 0.085, 0.42, 0.012), M.weapon, rifle, 0, 0, -0.05); // receiver
    part(rbox(0.05, 0.075, 0.26, 0.015), M.furniture, rifle, 0, -0.005, -0.3); // handguard
    part(rbox(0.045, 0.12, 0.16, 0.018), M.furniture, rifle, 0, -0.025, 0.25); // stock
    part(rbox(0.035, 0.15, 0.055, 0.01), M.weapon, rifle, 0, -0.11, -0.08, 0.15); // magazine
    part(rbox(0.03, 0.08, 0.035, 0.008), M.furniture, rifle, 0, -0.07, 0.06, -0.3); // grip
    part(rbox(0.025, 0.07, 0.03, 0.008), M.weapon, rifle, 0, -0.075, -0.36); // foregrip
    part(rbox(0.04, 0.05, 0.13, 0.01), M.weapon, rifle, 0, 0.07, -0.08); // optic
    part(new THREE.CylinderGeometry(0.022, 0.022, op ? 0.2 : 0.12, 8), M.weapon, rifle, 0, 0.005, op ? -0.53 : -0.49, Math.PI / 2); // suppressor / barrel
    part(new THREE.CylinderGeometry(0.016, 0.016, 0.07, 8), M.weapon, rifle, 0.04, -0.01, -0.36, Math.PI / 2); // weapon light
    muzzle.position.set(0.04, -0.01, -0.4);
    rifle.position.set(0.05, 0.02, -0.25);
    rifle.rotation.set(0.42, 0.28, 0.05);
  }
  rifle.add(muzzle);
  chest.add(rifle);

  const rig: Rig = {
    hips, spine, chest, neck, head,
    shoulderL: L.shoulder, shoulderR: R.shoulder, elbowL: L.elbow, elbowR: R.elbow,
    thighL: LL.thigh, thighR: RL.thigh, kneeL: LL.knee, kneeR: RL.knee, footL: LL.foot, footR: RL.foot,
  };
  skinRig(root);
  return { root, animator: new SoldierAnimator(rig, op), head, chest, muzzle };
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
  /** Idle behaviour (veteran): glance target, weight-shift side, timers. */
  private glance = 0;
  private glanceTimer = 3 + Math.random() * 4;
  private shift = 0;
  private shiftTarget = 1;
  private shiftTimer = 5;
  private idle = 0;
  private pelvisDrop = 0;
  private sway = 0;
  private list = 0;

  /**
   * `veteran`: the operative. Weary, rounded posture; carries the rifle in the
   * right hand with the left arm swinging free; favours his right leg (an old
   * wound shortens that stride); when standing still he shifts his weight and
   * glances around.
   */
  constructor(private readonly r: Rig, private readonly veteran = false) {}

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
    const vet = this.veteran ? 1 : 0;
    // Idle life: weight shifts and glances once he has stood still a moment.
    this.idle = move < 0.05 && s.grounded ? this.idle + dt : 0;
    const settled = vet * smoothstep(0.8, 2, this.idle) * (1 - this.crouch);
    this.shiftTimer -= dt;
    if (this.shiftTimer <= 0) {
      this.shiftTarget = -this.shiftTarget;
      this.shiftTimer = 4 + Math.random() * 6;
    }
    this.shift = damp(this.shift, this.shiftTarget * settled, 1.6, dt);
    this.glanceTimer -= dt;
    if (this.glanceTimer <= 0) {
      this.glance = Math.random() < 0.35 ? 0 : (Math.random() - 0.5) * 1.6;
      this.glanceTimer = 2.5 + Math.random() * 5;
    }
    // Cycle length (two steps) grows with speed; crouch shortens the stride.
    const cycle = (1.35 + run * 1.0) * (1 - this.crouch * 0.3) + v * 0.08;
    this.phase = (this.phase + (v / cycle) * Math.PI * 2 * dt) % (Math.PI * 2);
    const p = this.phase;

    // Legs: a biomechanical gait per leg (t = 0 at heel strike).
    //  - stance (fraction S): the planted foot sweeps back at ground speed (hip
    //    angle linear), the knee takes a small loading flex, the heel lifts
    //    late and the foot rolls onto the toe;
    //  - swing: the knee folds (main flex peak), the foot clears and the leg
    //    reaches forward, toes up, for the next heel strike.
    const S = THREE.MathUtils.lerp(0.6, 0.38, run);
    const LEG = 0.88;
    const amp = Math.asin(Math.min(0.85, (S * cycle) / (2 * LEG))) * move * (1 - this.crouch * 0.35);
    const crouchHip = this.crouch * 1.15;
    const crouchKnee = this.crouch * 2.0;
    const legPose = (t: number, thigh: THREE.Bone, knee: THREE.Bone, foot: THREE.Bone, airTuck: number, stride = 1, rest = 0) => {
      const a = amp * stride;
      let hip: number;
      let flex: number;
      let footAbs: number;
      if (t < S) {
        const u = t / S;
        hip = a * (1 - 2 * u);
        flex = (0.22 + run * 0.4) * Math.exp(-(((u - 0.2) / 0.13) ** 2)) * move;
        // Heel strike toes-up → foot flat → heel rise and roll to the toe.
        footAbs = u < 0.14 ? 0.22 * (1 - u / 0.14) : u > 0.62 ? -0.6 * ((u - 0.62) / 0.38) ** 1.6 : 0;
        // Knee starts to fold before toe-off.
        flex += (0.35 + run * 0.3) * smoothstep(0.7, 1, u) * move;
      } else {
        const u = (t - S) / (1 - S);
        hip = -a + 2 * a * (u * u * (3 - 2 * u));
        flex = ((0.35 + run * 0.3) + ((1.05 + run * 0.9) - (0.35 + run * 0.3)) * Math.sin(Math.PI * Math.min(1, u * 1.35))) * (u < 0.74 ? 1 : (1 - u) / 0.26);
        flex *= move;
        footAbs = u < 0.35 ? -0.6 + 0.75 * smoothstep(0, 0.35, u) : 0.15 + 0.07 * smoothstep(0.7, 1, u);
        footAbs *= Math.max(0.3, move);
      }
      hip += 0.05 * move + run * 0.1 + rest + crouchHip + airTuck * 0.7;
      const kneeX = -(0.04 + flex + crouchKnee + airTuck * 1.1);
      thigh.rotation.set(hip, 0, 0);
      knee.rotation.x = kneeX;
      // Absolute foot pitch = thigh + knee + ankle (same axis): solve the ankle.
      foot.rotation.x = footAbs * move + (1 - move) * 0 - hip - kneeX;
      foot.rotation.y = 0;
      return { hip: hip - crouchHip, stance: t < S, vertical: 0.44 * Math.cos(hip) + 0.45 * Math.cos(hip + kneeX) };
    };
    // Gait parameter: the left heel strikes when its leg is furthest forward.
    const tL = (((p / (Math.PI * 2) - 0.25) % 1) + 1) % 1;
    const tR = (tL + 0.5) % 1;
    // Weight shift: the unweighted leg relaxes with a slightly bent knee.
    const relaxL = Math.max(0, this.shift) * 0.12;
    const relaxR = Math.max(0, -this.shift) * 0.12;
    const gl = legPose(tL, r.thighL, r.kneeL, r.footL, this.air, 1, -relaxL * 0.4);
    r.kneeL.rotation.x -= relaxL * 1.6;
    r.footL.rotation.x += relaxL * 1.6 + relaxL * 0.4;
    // Veteran: the right (old wound) stride is a little shorter.
    const gr = legPose(tR, r.thighR, r.kneeR, r.footR, this.air * 0.4, 1 - vet * 0.12, -relaxR * 0.4);
    r.kneeR.rotation.x -= relaxR * 1.6;
    r.footR.rotation.x += relaxR * 1.6 + relaxR * 0.4;
    // Toes turned out a little.
    r.footL.rotation.y = 0.1;
    r.footR.rotation.y = -0.1;

    // Pelvis rides on whichever leg(s) bear weight: highest over a straight
    // stance leg at mid-stance, lowest in double support (walking); a running
    // bounce adds a flight phase.
    const full = 0.89;
    const standing = Math.min(gl.stance ? gl.vertical : 9, gr.stance ? gr.vertical : 9);
    const support = standing < 9 ? standing : full - 0.03;
    this.pelvisDrop = damp(this.pelvisDrop, (full - support) * move * (1 - this.crouch), 25, dt);
    const flight = run * Math.max(0, Math.sin(p * 2)) * 0.035;
    const breathe = Math.sin(this.time * 1.6) * (1 - move);
    // Veteran: a small hitch as weight lands on the bad (right) leg.
    const hitch = vet * (gr.stance && tR < 0.2 ? Math.sin((tR / 0.2) * Math.PI) : 0) * 0.014 * move * (1 - run);
    // Lateral weight transfer over the stance leg (-X is his left).
    const lateral = (gr.stance ? 1 : 0) - (gl.stance ? 1 : 0);
    this.sway = damp(this.sway, lateral * 0.028 * move * (1 - run * 0.6), 6, dt);
    r.hips.position.set(
      this.sway + Math.sin(this.time * 0.37) * 0.012 * (1 - move) * (1 - vet) + this.shift * 0.035,
      0.96 - this.pelvisDrop * 0.4 + flight - this.crouch * 0.36 - run * 0.04 - hitch - Math.abs(this.shift) * 0.01,
      0,
    );
    // Pelvic twist with the forward leg, list (drop) toward the swing side.
    const twist = -(gl.hip - gr.hip) * 0.22;
    const list = ((gl.stance ? 0 : 1) - (gr.stance ? 0 : 1)) * 0.035 * move * (1 - run * 0.5);
    this.list = damp(this.list, list, 8, dt);
    r.hips.rotation.set(-run * 0.08, twist, this.list + this.lean * 0.4 - this.shift * 0.06);
    // Torso: forward lean for run/crouch, counter-twist, turn lean, breathing.
    const slump = vet * 0.07;
    // Slower, deeper breathing for the veteran; shoulders rise with it.
    const deep = vet * Math.sin(this.time * 1.05) * (1 - move * 0.6);
    // Shoulders counter-rotate against the pelvis; the spine takes up the list.
    r.spine.rotation.set(-(run * 0.12 + this.crouch * 0.28 + move * 0.03 + slump), -twist * 0.6, -this.lean * 0.6 + this.shift * 0.05 - this.list * 0.7);
    r.chest.rotation.set(-(run * 0.08 + this.crouch * 0.12) + breathe * 0.02 * (1 - vet) + deep * 0.025 - slump * 0.4, -twist * 0.9, -this.list * 0.3);
    r.chest.scale.set(1 + (breathe * (1 - vet) + deep) * 0.008, 1, 1 + (breathe * (1 - vet) + deep) * 0.012);

    // Arms.
    {
      const a = this.alert;
      r.shoulderR.rotation.set(0.7 + a * 0.35 + Math.sin(p) * 0.04 * move, 0.1, 0.18);
      r.elbowR.rotation.set(1.15 - a * 0.1, 0, 0);
      r.shoulderL.rotation.set(0.95 + a * 0.3 + Math.sin(p + 1) * 0.04 * move, -0.2, -0.5);
      r.elbowL.rotation.set(0.95, 0, 0);
      // Running: rifle swings slightly with the stride.
      r.shoulderR.rotation.x += Math.sin(p) * 0.08 * run + this.crouch * 0.12;
      r.shoulderL.rotation.x += Math.sin(p + Math.PI) * 0.06 * run + this.crouch * 0.12;
      if (vet) {
        // Rifle slung: left arm swings free, right hand rides the sling (both
        // swing more when running); crouched he keeps his hands low and ready.
        const free = 1 - this.crouch * 0.85;
        // Arms swing opposite their legs, in step with the hip angles.
        const swing = (amp > 0.01 ? (gl.hip - gr.hip) / (2 * amp) : 0) * (0.34 + run * 0.5) * move;
        const lx = 0.05 - swing + deep * 0.02;
        const rx = 0.22 + swing * (0.35 + run * 0.6) + deep * 0.02;
        r.shoulderL.rotation.set(
          THREE.MathUtils.lerp(r.shoulderL.rotation.x, lx, free),
          THREE.MathUtils.lerp(r.shoulderL.rotation.y, 0.05, free),
          THREE.MathUtils.lerp(r.shoulderL.rotation.z, -0.09 - Math.abs(this.shift) * 0.04, free),
        );
        r.elbowL.rotation.x = THREE.MathUtils.lerp(r.elbowL.rotation.x, 0.2 + Math.max(0, -swing) * 0.5 + run * 0.95, free);
        r.shoulderR.rotation.set(
          THREE.MathUtils.lerp(r.shoulderR.rotation.x, rx, free),
          THREE.MathUtils.lerp(r.shoulderR.rotation.y, -0.05, free),
          THREE.MathUtils.lerp(r.shoulderR.rotation.z, 0.2 - run * 0.08, free),
        );
        r.elbowR.rotation.x = THREE.MathUtils.lerp(r.elbowR.rotation.x, 1.05 * (1 - run) + run * 1.0 + Math.max(0, swing) * 0.3, free);
      }
    }

    // Head: stabilise against body motion and look toward the requested yaw.
    const lookLimit = 1.15 - move * 0.5;
    const glance = settled * this.glance;
    this.headYaw = dampAngle(this.headYaw, clamp((s.lookYaw ?? 0) + glance, -lookLimit, lookLimit), this.veteran ? 3.5 : 5, dt);
    // Head down a touch: tired, watching the ground ahead.
    r.neck.rotation.set(this.crouch * 0.25 + run * 0.14 + vet * (0.1 - move * 0.04), this.headYaw * 0.4 + twist * 1.3, this.list * 0.8);
    r.head.rotation.set(0, this.headYaw * 0.6, 0);
  }
}
