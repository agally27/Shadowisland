import * as THREE from 'three';
import { PrefabKit, num, type PrefabBuilder } from '../PrefabKit';

/** Curved sandbag fighting position (opening toward local +Z). */
export const buildSandbags: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const radius = num(p, 'radius', 2.6);
  const rows = 3;
  const arc = Math.PI * 1.2;
  for (let row = 0; row < rows; row++) {
    const r = radius - row * 0.05;
    const count = Math.round((arc * r) / 0.55);
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 - arc / 2 + ((i + (row % 2) * 0.5) / count) * arc;
      const bag = k.rbox(0.56, 0.17, 0.32, Math.cos(a) * r, row * 0.165, Math.sin(a) * r, m.get('sandbag'), { radius: 0.07, cast: true });
      bag.rotation.y = -a + Math.PI / 2 + (ctx.rng.next() - 0.5) * 0.15;
    }
  }
  // Collision approximated by short wall segments around the arc.
  const segs = 6;
  for (let i = 0; i < segs; i++) {
    const a = -Math.PI / 2 - arc / 2 + ((i + 0.5) / segs) * arc;
    const len = (arc * radius) / segs / 2;
    k.collider('box', len, 0.27, 0.18, Math.cos(a) * radius, 0.27, Math.sin(a) * radius, -a + Math.PI / 2);
  }
  // Ammo box and tarp inside.
  k.rbox(0.45, 0.28, 0.25, 0.3, 0, -radius * 0.4, m.get('vehicleOlive'), { radius: 0.03 });
  return k.result();
};

/** Tracked snowmobile (front toward local -Z). */
export const buildSnowmobile: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const paint = m.get(num(p, 'paint', 0) === 0 ? 'vehicleOlive' : 'vehicleWhite');
  k.rbox(0.62, 0.32, 1.3, 0, 0.12, 0.45, m.get('rubber'), { radius: 0.12 }); // track tunnel
  k.rbox(0.82, 0.38, 1.25, 0, 0.32, -0.35, paint, { radius: 0.16 }); // hood / cowl
  k.rbox(0.48, 0.18, 1.0, 0, 0.5, 0.55, m.get('fabricDark'), { radius: 0.07 }); // seat
  const screen = k.box(0.6, 0.32, 0.04, 0, 0.74, -0.62, m.get('glass'), { cast: false });
  screen.rotation.x = -0.5;
  k.box(0.7, 0.04, 0.04, 0, 0.82, -0.35, m.get('metalDark'), { cast: false }); // handlebar
  for (const s of [-1, 1]) {
    k.box(0.06, 0.32, 0.06, s * 0.36, 0.05, -0.75, m.get('metalDark'), { cast: false }); // ski strut
    const ski = k.box(0.14, 0.04, 1.1, s * 0.38, 0.0, -0.85, m.get('metalDark'));
    ski.rotation.x = 0.05;
  }
  k.box(0.16, 0.08, 0.04, 0, 0.42, -1.0, m.get('glassLit'), { cast: false }); // headlight
  k.box(0.5, 0.06, 0.3, 0, 0.12, 1.15, m.get('metalDark'), { cast: false }); // rear flap
  k.collider('box', 0.45, 0.45, 1.15, 0, 0.45, 0);
  return k.result();
};

/** Mobile light tower trailer with generator and four lamp heads. */
export const buildLightTrailer: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  k.rbox(1.4, 1.1, 2.4, 0, 0.45, 0, m.get('metalYellow'), { radius: 0.08, collide: true });
  for (const s of [-1, 1]) {
    const tyre = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 14);
    tyre.rotateZ(Math.PI / 2);
    k.mesh(tyre, m.get('rubber'), s * 0.82, 0.33, 0.2);
  }
  k.box(0.08, 0.08, 1.4, 0, 0.45, -1.8, m.get('metalDark')); // draw bar
  k.box(0.9, 0.12, 0.5, 0, 1.55, 0.6, m.get('metalDark'), { cast: false }); // exhaust/louvre
  k.cylinder(0.08, 7.5, 0, 1.55, -0.6, m.get('steel'), { segments: 8, rTop: 0.06 });
  k.collider('cylinder', 0.12, 3.75, 0, 0, 1.55 + 3.75, -0.6);
  k.box(1.8, 0.1, 0.1, 0, 8.9, -0.6, m.get('metalDark'));
  for (const x of [-0.7, -0.23, 0.23, 0.7]) {
    const head = k.box(0.4, 0.34, 0.18, x, 8.95, -0.65, m.get('metalDark'));
    head.rotation.x = -0.6;
    const lens = k.box(0.34, 0.28, 0.03, x, 8.98, -0.76, m.get('floodLens'), { cast: false });
    lens.rotation.x = -0.6;
  }
  for (const s of [-1, 1]) k.box(0.06, 0.6, 0.06, s * 0.6, 0, -1.1, m.get('steel'), { cast: false }); // outriggers
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(22, 22), m.lightPool());
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, ctx.groundY(0, -8) + 0.07, -8);
  k.root.add(pool);
  k.anchor('lamp', 0, 8.9, -0.8);
  return k.result();
};

/** Arctic supply tent (arched canvas, door toward local +Z). */
export const buildSupplyTent: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const L = num(p, 'length', 6);
  const r = 2.1;
  const shell = new THREE.CylinderGeometry(r, r, L, 18, 1, true, -Math.PI / 2, Math.PI);
  shell.rotateX(-Math.PI / 2);
  shell.scale(1, 0.95, 1);
  const uv = shell.attributes['uv'] as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 3);
  k.mesh(shell, m.get('tentCanvas'), 0, 0, 0);
  // Ends: back closed, front with a dark door flap.
  const end = new THREE.CircleGeometry(r, 18, 0, Math.PI);
  end.scale(1, 0.95, 1);
  k.mesh(end, m.get('tentCanvas'), 0, 0, -L / 2, { ry: Math.PI });
  k.mesh(end.clone(), m.get('tentCanvas'), 0, 0, L / 2);
  k.box(1.1, 1.8, 0.03, 0, 0, L / 2 + 0.02, m.get('fabricDark'), { cast: false });
  // Frame ribs, stove pipe, guy stakes.
  for (let i = 0; i <= 3; i++) {
    const rib = new THREE.TorusGeometry(r + 0.02, 0.025, 4, 18, Math.PI);
    k.mesh(rib, m.get('metalDark'), 0, 0, -L / 2 + (i * L) / 3, { cast: false }).scale.set(1, 0.95, 1);
  }
  k.cylinder(0.07, 1.0, 0.8, 1.7, -L * 0.25, m.get('steel'), { segments: 8 });
  k.collider('box', r * 0.85, 0.95, L / 2, 0, 0.95, 0);
  return k.result();
};

/** Stack of olive ammunition / equipment crates. */
export const buildAmmoCrates: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const rng = ctx.rng;
  const olive = m.get('vehicleOlive');
  const spots: Array<[number, number, number]> = [[0, 0, 0], [0.75, 0, 0.05], [0.37, 0.42, 0.02], [-0.8, 0, 0.6], [1.5, 0, 0.7]];
  for (const [x, y, z] of spots) {
    if (y > 0 && rng.chance(0.3)) continue;
    const ry = rng.range(-0.15, 0.15);
    k.rbox(0.7, 0.42, 0.45, x, y, z, olive, { radius: 0.03, collide: y === 0, ry });
    k.box(0.72, 0.05, 0.06, x, y + 0.2, z, m.get('metalDark'), { cast: false, ry }); // strap
  }
  return k.result();
};
