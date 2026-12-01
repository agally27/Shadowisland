import * as THREE from 'three';
import { PrefabKit, num, type PrefabBuilder } from '../PrefabKit';

/** Medium transport helicopter (nose toward local -Z). */
export const buildHelicopter: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const paint = m.get(num(p, 'livery', 0) === 0 ? 'vehicleOlive' : 'vehicleGrey');
  const body = new THREE.Group();
  k.root.add(body);
  // Fuselage via lathe profile (radius along length).
  const profile: THREE.Vector2[] = [];
  const pts: Array<[number, number]> = [[0, -7], [0.7, -6.6], [1.15, -5.8], [1.35, -4.5], [1.4, -1], [1.35, 1.5], [1.1, 2.6], [0.6, 3.4], [0.35, 4]];
  for (const [r, z] of pts) profile.push(new THREE.Vector2(r, z));
  const fus = new THREE.LatheGeometry(profile, 20);
  fus.rotateX(Math.PI / 2);
  fus.scale(1, 1.05, 1);
  k.mesh(fus, paint, 0, 1.75, 0, { parent: body });
  // Cockpit glazing.
  const glass = new THREE.SphereGeometry(1.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2.2);
  k.mesh(glass, m.get('glass'), 0, 1.95, -5.2, { rx: -1.25, parent: body, cast: false }).scale.set(0.95, 1, 1.1);
  // Tail boom, fin, stabiliser, tail rotor.
  const boom = new THREE.CylinderGeometry(0.28, 0.6, 7.5, 10);
  boom.rotateX(Math.PI / 2);
  k.mesh(boom, paint, 0, 2.35, 7.2, { parent: body });
  k.box(0.18, 2.4, 1.6, 0, 2.2, 10.6, paint, { parent: body, rx: -0.35 });
  k.box(2.6, 0.12, 0.8, 0, 2.4, 10.1, paint, { parent: body });
  for (const a of [0, Math.PI / 2]) k.box(0.05, 1.8, 0.16, 0.2, 2.4, 11, m.get('metalDark'), { parent: body, rx: a });
  // Engine housing and main rotor.
  k.box(1.6, 0.8, 3.4, 0, 3.1, -0.4, paint, { parent: body });
  k.cylinder(0.12, 0.7, 0, 3.9, -0.4, m.get('metalDark'), { parent: body, segments: 8 });
  const rotor = k.dynamic(new THREE.Group());
  rotor.position.set(0, 4.6, -0.4);
  body.add(rotor);
  for (let i = 0; i < 4; i++) {
    const blade = k.box(7.6, 0.06, 0.45, 3.9, -0.03, 0, m.get('metalDark'), { parent: rotor });
    blade.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), (i * Math.PI) / 2 + 0.3);
    blade.rotation.y = (i * Math.PI) / 2 + 0.3;
  }
  k.anchor('rotor', 0, 4.6, -0.4);
  // Skids.
  for (const s of [-1, 1]) {
    const skid = new THREE.CylinderGeometry(0.07, 0.07, 6.2, 6);
    skid.rotateX(Math.PI / 2);
    k.mesh(skid, m.get('metalDark'), s * 1.25, 0.12, -1.2, { parent: body });
    for (const z of [-3, 0.4]) k.box(0.08, 0.7, 0.08, s * 1.15, 0.12, z, m.get('metalDark'), { parent: body, rz: s * 0.25 });
  }
  // Snow dusting on top.
  k.box(1.5, 0.08, 3.2, 0, 3.9, -0.4, m.get('snow'), { parent: body, cast: false });
  // Window strip.
  for (const s of [-1, 1]) k.box(0.04, 0.5, 3.2, s * 1.38, 2.1, -1.5, m.get('windowDark'), { parent: body, cast: false });
  k.collider('box', 1.4, 1.2, 5.6, 0, 1.75, -1.3);
  k.collider('box', 0.5, 0.6, 4, 0, 2.3, 7.5);
  return k.result();
};

/** Landmark: attack submarine moored at the pens (partially submerged). */
export const buildSubmarine: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const hull = new THREE.CapsuleGeometry(4.2, 60, 8, 20);
  hull.rotateX(Math.PI / 2);
  const mat = k.m.get('metalDark');
  k.mesh(hull, mat, 0, 0, 0).scale.set(1, 0.85, 1);
  k.box(3, 7, 9, 0, 2.5, -14, mat);
  k.box(9, 0.4, 2, 0, 7, -14, mat);
  k.box(3.2, 0.25, 9.2, 0, 9.5, -14, k.m.get('snow'), { cast: false });
  return k.result();
};
