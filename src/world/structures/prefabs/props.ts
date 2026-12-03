import * as THREE from 'three';
import { PrefabKit, num, type PrefabBuilder } from '../PrefabKit';

/** ISO shipping container (length along local X). */
export const buildContainer: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const L = num(p, 'length', 12.2);
  const W = 2.44;
  const H = 2.59;
  const paint = k.m.paint(num(p, 'color', 0));
  k.box(L, H, W, 0, 0, 0, paint, { collide: true, tile: 2.4 });
  // Corner castings and door end detail.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      k.box(0.18, H + 0.02, 0.18, sx * (L / 2 - 0.08), -0.01, sz * (W / 2 - 0.08), k.m.get('metalDark'), { cast: false });
    }
  }
  for (const dz of [-0.4, 0.4]) {
    k.box(0.05, H - 0.3, 0.06, L / 2 + 0.02, 0.15, dz, k.m.get('steel'), { cast: false });
  }
  k.snow(L - 0.05, W - 0.05, 0, H, 0, 0.12);
  return k.result();
};

export const buildFuelTank: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const r = num(p, 'radius', 4);
  const h = num(p, 'height', 7);
  const m = k.m;
  k.cylinder(r + 1.2, 0.5, 0, -0.3, 0, m.get('concreteDark'), { segments: 28, cast: false, tile: 3 });
  k.cylinder(r, h, 0, 0.2, 0, m.get('corrugatedWhite'), { segments: 28, collide: true, tile: 2.5 });
  const dome = new THREE.SphereGeometry(r, 28, 6, 0, Math.PI * 2, 0, Math.PI * 0.18);
  k.mesh(dome, m.get('snow'), 0, h + 0.2 - r * Math.cos(Math.PI * 0.18) + 0.05, 0, { cast: true });
  // Band stripes, ladder and pipework.
  k.cylinder(r + 0.02, 0.35, 0, h * 0.55, 0, m.get('hazard'), { segments: 28, cast: false, open: true });
  for (let i = 0; i < Math.floor(h / 0.35); i++) k.box(0.5, 0.04, 0.04, 0, 0.4 + i * 0.35, r + 0.2, m.get('steel'), { cast: false });
  k.box(0.04, h, 0.04, -0.25, 0.2, r + 0.2, m.get('steel'));
  k.box(0.04, h, 0.04, 0.25, 0.2, r + 0.2, m.get('steel'));
  k.cylinder(0.18, 0.18, 0, 0.6, 0, m.get('steel'), { segments: 8, ry: 0, rz: Math.PI / 2 }).position.set(r + 1, 0.6, 0);
  return k.result();
};

export const buildCrateStack: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const rng = ctx.rng;
  const wood = k.m.get('wood');
  const layout: Array<[number, number, number, number]> = [
    [0, 0, 0, 1.2], [1.3, 0, 0.1, 1.2], [0.6, 1.2, 0, 1.1], [-1.2, 0, 0.6, 0.9], [2.4, 0, 1.4, 0.8],
  ];
  for (const [x, y, z, s] of layout) {
    if (y > 0 && rng.chance(0.3)) continue;
    const ry = rng.range(-0.2, 0.2);
    k.box(s * 1.2, s, s, x, y, z, wood, { collide: true, ry, tile: 1 });
    k.snow(s * 1.15, s * 0.95, x, y + s, z, 0.08, { ry });
  }
  // Tarp-covered pallet.
  k.box(2.2, 1.0, 1.6, -0.6, 0, -1.9, k.m.get('fabricDark'), { collide: true, ry: 0.1 });
  k.snow(2.1, 1.5, -0.6, 1.0, -1.9, 0.1, { ry: 0.1 });
  return k.result();
};

export const buildBarrelGroup: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const rng = ctx.rng;
  const mats = [k.m.paint(1), k.m.paint(0), k.m.paint(2), k.m.get('metalPainted')];
  for (let i = 0; i < 7; i++) {
    const a = rng.next() * Math.PI * 2;
    const d = rng.range(0, 1.6);
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const mat = rng.pick(mats);
    if (i === 6) {
      const fallen = k.cylinder(0.3, 0.9, x + 1.8, 0, z, mat, { segments: 12, rz: Math.PI / 2 });
      fallen.position.y = 0.3;
      k.collider('box', 0.45, 0.3, 0.3, x + 1.8, 0.3, z);
      continue;
    }
    k.cylinder(0.3, 0.9, x, 0, z, mat, { segments: 12, collide: true });
    k.cylinder(0.29, 0.06, x, 0.9, z, k.m.get('snow'), { segments: 12, cast: false });
  }
  return k.result();
};

export const buildHelipad: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const r = num(p, 'radius', 10);
  const disc = new THREE.CircleGeometry(r, 48);
  k.mesh(disc, k.m.get('helipad'), 0, 0.04, 0, { rx: -Math.PI / 2, cast: false });
  const rim = new THREE.RingGeometry(r, r + 0.6, 48);
  k.mesh(rim, k.m.get('concreteDark'), 0, 0.035, 0, { rx: -Math.PI / 2, cast: false });
  // Perimeter lights: inset fittings with a lit lens (read from the air and the ground).
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const x = Math.cos(a) * (r + 0.3);
    const z = Math.sin(a) * (r + 0.3);
    k.cylinder(0.16, 0.12, x, 0, z, k.m.get('metalDark'), { segments: 8, cast: false });
    k.cylinder(0.11, 0.1, x, 0.1, z, k.m.get('glassLit'), { segments: 8, cast: false });
  }
  return k.result();
};
