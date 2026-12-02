import * as THREE from 'three';
import { PrefabKit, bool, num, type PrefabBuilder } from '../PrefabKit';
import { dressBuilding, industrialInterior } from './details';
import { lightConeGeometry } from '../../../rendering/geometry';

/* -------------------------------------------------------------------------- */
/* Perimeter                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Reinforced concrete perimeter wall segment from (0,0) to (toX,toZ), following
 * the terrain: precast panels on a footing, pilasters, coping, razor-wire coil,
 * warning plates and wall lights. Panels extend down to the lowest ground so
 * the wall reads as a retaining wall where the plateau edge drops away.
 */
export const buildPerimeterWall: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const toX = num(p, 'toX', 10) - num(p, '__x', 0);
  const toZ = num(p, 'toZ', 0) - num(p, '__z', 0);
  const H = num(p, 'height', 3.6);
  const len = Math.hypot(toX, toZ);
  const spans = Math.max(1, Math.round(len / 6));
  const dx = toX / len;
  const dz = toZ / len;
  const yaw = Math.atan2(-dz, dx);
  const T = 0.45;
  const panel = m.get('concretePanel');
  for (let i = 0; i < spans; i++) {
    const t0 = (i / spans) * len;
    const t1 = ((i + 1) / spans) * len;
    const sl = t1 - t0;
    const cx = dx * (t0 + sl / 2);
    const cz = dz * (t0 + sl / 2);
    const g0 = ctx.groundY(dx * t0, dz * t0);
    const g1 = ctx.groundY(dx * t1, dz * t1);
    const gm = ctx.groundY(cx, cz);
    const low = Math.min(g0, g1, gm) - 0.8;
    const top = Math.max(g0, g1, gm) + H;
    const wall = k.box(sl + 0.02, top - low, T, cx, low, cz, panel, { tile: 3 });
    wall.rotation.y = yaw;
    // Footing, coping and a pilaster at each panel joint (inner side).
    const foot = k.box(sl + 0.02, 0.5, T + 0.5, cx, Math.min(g0, g1, gm) - 0.25, cz, m.get('concreteDark'), { cast: false });
    foot.rotation.y = yaw;
    const cope = k.box(sl + 0.04, 0.18, T + 0.2, cx, top, cz, m.get('concreteDark'));
    cope.rotation.y = yaw;
    const px = dx * t0;
    const pz = dz * t0;
    const pil = k.box(0.7, top - low, 0.5, px + Math.sin(yaw) * 0.42, low, pz + Math.cos(yaw) * 0.42, panel);
    pil.rotation.y = yaw;
    // Razor-wire coil on outriggers along the top.
    const coilY = top + 0.55;
    for (let r = 0; r < Math.floor(sl / 0.7); r++) {
      const tt = t0 + 0.35 + r * 0.7;
      const ring = new THREE.TorusGeometry(0.32, 0.012, 3, 8);
      const mesh = k.mesh(ring, m.get('steel'), dx * tt, coilY, dz * tt, { cast: false });
      mesh.rotation.set(0, yaw + Math.PI / 2, 0.45);
    }
    k.box(0.05, 0.6, 0.05, px, top, pz, m.get('steel'), { cast: false });
    // Warning plate and a wall light every few panels (outer face).
    const ox = -Math.sin(yaw) * (T / 2 + 0.03);
    const oz = -Math.cos(yaw) * (T / 2 + 0.03);
    if (i % 4 === 1) {
      const sign = k.box(0.9, 0.6, 0.03, cx + ox, gm + 1.6, cz + oz, m.get('signYellow'), { cast: false });
      sign.rotation.y = yaw;
    }
    if (i % 5 === 3) {
      const lamp = k.box(0.35, 0.2, 0.25, cx - ox * 3, top - 0.6, cz - oz * 3, m.get('metalDark'), { cast: false });
      lamp.rotation.y = yaw;
      const bulb = k.box(0.28, 0.04, 0.2, cx - ox * 3, top - 0.62, cz - oz * 3, m.get('lampBulb'), { cast: false });
      bulb.rotation.y = yaw;
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), m.lightPool());
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(cx - ox * 14, ctx.groundY(cx - ox * 14, cz - oz * 14) + 0.07, cz - oz * 14);
      k.root.add(pool);
    }
    const hh = (top - low) / 2;
    k.collider('box', sl / 2 + 0.05, hh + 0.4, T / 2 + 0.05, cx, low + hh + 0.4, cz, yaw);
  }
  return k.result();
};

/** Reinforced main gate: blast towers, sliding steel leaves, inspection canopy, guard booth. */
export const buildGatehouse: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const w = num(p, 'width', 12);
  const half = w / 2;
  // Blast towers either side of the lane (lane runs along local Z).
  for (const s of [-1, 1]) {
    const x = s * (half + 2);
    k.rbox(4, 6.5, 6, x, -0.5, 0, m.get('concretePanel'), { collide: true, radius: 0.1, tile: 3 });
    k.box(4.3, 0.4, 6.3, x, 6, 0, m.get('concreteDark'));
    for (let i = 0; i < 3; i++) k.box(4.05, 0.25, 6.05, x, 0.6 + i * 0.7, 0, m.get('hazard'), { cast: false });
    k.box(0.6, 0.35, 0.4, x - s * 1.6, 6.1, -3.1, m.get('metalDark'));
    const cone = new THREE.Mesh(lightConeGeometry(8, 4.5, 0.25), m.lightCone());
    cone.position.set(x - s * 1.6, 6.1, -3.3);
    cone.rotation.set(0.5, 0, s * 0.35);
    k.root.add(cone);
  }
  // Heavy sliding leaves: one parked open behind the tower, one half across.
  for (const [x, z] of [[half + 2 + w * 0.3, -3.6], [-half * 0.55, -3.6]] as const) {
    k.box(w * 0.55, 3.2, 0.25, x, 0.05, z, m.get('metalPainted'), { collide: true });
    for (let i = 0; i < 4; i++) k.box(w * 0.55, 0.12, 0.3, x, 0.5 + i * 0.85, z, m.get('metalDark'), { cast: false });
  }
  k.box(w + 8, 0.12, 0.2, 0, 0, -3.6, m.get('steel'), { cast: false }); // rail
  // Vehicle inspection canopy over the lane, on the inside.
  k.box(w + 6, 0.5, 14, 0, 6.2, 8, m.get('metalDark'));
  k.snow(w + 5.8, 13.8, 0, 6.7, 8, 0.16);
  for (const [x, z] of [[-half - 1, 2], [half + 1, 2], [-half - 1, 14], [half + 1, 14]] as const) {
    k.box(0.4, 6.2, 0.4, x, 0, z, m.get('steel'), { collide: true });
  }
  for (const x of [-half + 1.5, 0, half - 1.5]) k.box(1.2, 0.05, 0.3, x, 6.15, 8, m.get('fluoro'), { cast: false });
  // Guard booth with bullet-resistant glazing.
  const bx = half + 4.5;
  k.rbox(3.6, 2.8, 3.2, bx, 0, 9, m.get('concretePanel'), { collide: true, radius: 0.08 });
  k.box(3.62, 1.0, 3.22, bx, 1.3, 9, m.get('glassLit'), { cast: false });
  k.box(4, 0.25, 3.6, bx, 2.8, 9, m.get('concreteDark'));
  // Barrier arms and pop-up bollards.
  for (const z of [3, 15]) {
    k.box(0.4, 1.0, 0.4, -half + 0.4, 0, z, m.get('metalYellow'), { collide: true });
    k.box(w - 1.2, 0.12, 0.12, 0.3, 0.95, z, m.get('hazard'), { cast: false });
  }
  for (let i = 0; i < 5; i++) k.cylinder(0.14, 0.7, -half + 1.5 + i * ((w - 3) / 4), 0, -1.2, m.get('metalYellow'), { segments: 8 });
  return k.result();
};

/** Pole-mounted CCTV post (the camera head itself is a SecurityCamera entity). */
export const buildCctvPost: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  k.cylinder(0.35, 0.4, 0, -0.1, 0, m.get('concreteDark'), { segments: 8 });
  k.cylinder(0.08, 5.6, 0, 0, 0, m.get('steel'), { segments: 8, rTop: 0.06 });
  k.collider('cylinder', 0.15, 2.8, 0, 0, 2.8, 0);
  k.box(0.35, 0.45, 0.2, 0, 1.6, 0.12, m.get('metalPainted'));
  k.box(0.6, 0.06, 0.06, 0, 5.4, 0, m.get('steel'), { cast: false });
  return k.result();
};

/* -------------------------------------------------------------------------- */
/* Buildings                                                                  */
/* -------------------------------------------------------------------------- */

function facadeFins(k: PrefabKit, length: number, y0: number, h: number, z: number, alongX: boolean, spacing = 2.4): void {
  const m = k.m;
  const n = Math.floor(length / spacing);
  for (let i = 0; i <= n; i++) {
    const c = -length / 2 + i * (length / n);
    if (alongX) k.box(0.28, h, 0.45, c, y0, z, m.get('concretePanel'), { cast: false });
    else k.box(0.45, h, 0.28, z, y0, c, m.get('concretePanel'), { cast: false });
  }
}

function windowBands(k: PrefabKit, length: number, floors: number, y0: number, floorH: number, z: number, alongX: boolean, lit: number): void {
  const m = k.m;
  for (let f = 0; f < floors; f++) {
    const y = y0 + f * floorH + floorH * 0.35;
    const segs = Math.max(1, Math.floor(length / 7));
    for (let i = 0; i < segs; i++) {
      const c = -length / 2 + (i + 0.5) * (length / segs);
      const mat = m.get(k.ctx.rng.chance(lit) ? 'windowLit' : 'windowDark');
      if (alongX) k.box(length / segs - 0.6, floorH * 0.38, 0.1, c, y, z, mat, { cast: false });
      else k.box(0.1, floorH * 0.38, length / segs - 0.6, z, y, c, mat, { cast: false });
    }
  }
}

/**
 * Directorate Research Block: the government AI research building. A
 * contemporary reinforced-concrete research facility — finned precast facade,
 * ribbon glazing, lower wings, a glazed security entrance, a loading dock and
 * rooftop plant. Large and imposing, not futuristic.
 */
export const buildResearchBlock: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const MW = 80;
  const MD = 44;
  const MH = 22;
  const WW = 26;
  const WD = 56;
  const WH = 13;
  const low = Math.min(ctx.groundY(-62, -32), ctx.groundY(62, -32), ctx.groundY(-62, 32), ctx.groundY(62, 32), 0);
  k.box(126, 1.2 - low, 68, 0, low - 0.2, 0, m.get('concreteDark'), { collide: true, tile: 4 });
  // Main block: finned facade, four floors of ribbon glazing, set-back top floor.
  k.box(MW, MH, MD, 0, 1, -4, m.get('concretePanel'), { collide: true, tile: 4 });
  for (const s of [-1, 1]) {
    windowBands(k, MW - 6, 4, 2, 4.6, -4 + s * (MD / 2 + 0.06), true, 0.35);
    facadeFins(k, MW - 2, 1, MH - 1.5, -4 + s * (MD / 2 + 0.25), true);
  }
  windowBands(k, MD - 6, 4, 2, 4.6, MW / 2 + 0.06, false, 0.3);
  k.box(MW - 12, 4, MD - 12, 0, MH + 1, -4, m.get('claddingGreen'), { collide: true, tile: 2.4 });
  k.box(MW + 0.6, 0.6, MD + 0.6, 0, MH + 0.7, -4, m.get('concreteDark'));
  k.snow(MW - 0.5, MD - 0.5, 0, MH + 1.3, -4, 0.2);
  k.snow(MW - 12.4, MD - 12.4, 0, MH + 5, -4, 0.2);
  // Wings.
  for (const s of [-1, 1]) {
    const x = s * (MW / 2 + WW / 2 - 2);
    k.box(WW, WH, WD, x, 1, 2, m.get('concretePanel'), { collide: true, tile: 4 });
    windowBands(k, WD - 8, 2, 2, 5, x + s * (WW / 2 + 0.06), false, 0.4);
    windowBands(k, WW - 6, 2, 2, 5, 2 + WD / 2 + 0.06, true, 0.4);
    k.box(WW + 0.5, 0.5, WD + 0.5, x, WH + 0.8, 2, m.get('concreteDark'));
    k.snow(WW - 0.4, WD - 0.4, x, WH + 1.3, 2, 0.2);
    // Rooftop plant: cooling units.
    for (let i = 0; i < 4; i++) {
      k.box(3.2, 1.6, 2.4, x, WH + 1.3, -18 + i * 5, m.get('metalPainted'));
      k.cylinder(0.9, 0.12, x, WH + 2.9, -18 + i * 5, m.get('metalDark'), { segments: 14 });
    }
  }
  // Glazed security entrance pavilion (south), canopy and bollards.
  k.box(26, 8, 8, 0, 1, MD / 2 + 0.5, m.get('glassLit'), { collide: true, cast: false });
  for (let i = 0; i <= 8; i++) k.box(0.22, 8, 0.3, -13 + i * 3.25, 1, MD / 2 + 4.55, m.get('metalDark'), { cast: false });
  k.box(34, 0.6, 14, 0, 9, MD / 2 + 4, m.get('concreteDark'));
  k.snow(33.8, 13.8, 0, 9.6, MD / 2 + 4, 0.18);
  for (let i = 0; i < 9; i++) k.cylinder(0.25, 1.0, -16 + i * 4, 1.0, MD / 2 + 12, m.get('concreteDark'), { segments: 10, collide: true });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.5), m.stencil('D-7', ['#c9a227', '#9c2b20', '#3f7a4e']));
  sign.position.set(-24, 15, MD / 2 - 3.7);
  k.root.add(sign);
  // Loading dock on the east wing: roller doors, levellers, canopy.
  const lx = MW / 2 + WW - 2.05;
  for (let i = 0; i < 3; i++) {
    const z = -12 + i * 8;
    k.box(0.15, 4.5, 5, lx + 0.1, 1, z, m.get('corrugatedGrey'));
    k.box(3, 1.1, 5.4, lx + 1.6, 0, z, m.get('concreteDark'), { collide: true });
    for (const dzz of [-2.8, 2.8]) k.box(0.4, 1.3, 0.4, lx + 3, 0, z + dzz, m.get('rubber'));
  }
  k.box(8, 0.4, 26, lx + 3.5, 6.3, -4, m.get('metalDark'));
  k.anchor('steam', -MW * 0.3, MH + 5.5, -10);
  // Antenna masts and a beacon on the top floor.
  for (const [x, z, h] of [[-20, -14, 10], [22, 4, 7]] as const) {
    k.cylinder(0.12, h, x, MH + 5, z, m.get('steel'), { segments: 6 });
    k.mesh(new THREE.SphereGeometry(0.2, 8, 6), m.get('redBeacon'), x, MH + 5 + h + 0.1, z, { cast: false });
  }
  // Exterior lights along the front.
  for (let i = 0; i < 6; i++) {
    const x = -MW / 2 + 6 + i * ((MW - 12) / 5);
    k.box(0.4, 0.25, 0.3, x, 7, MD / 2 - 3.6 + 0.2, m.get('lampBulb'), { cast: false });
  }
  return k.result();
};

/** Steel portal-frame warehouse with roller doors (front = +Z). */
export const buildWarehouse: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const W = num(p, 'width', 48);
  const D = num(p, 'depth', 24);
  const H = 10;
  const low = Math.min(ctx.groundY(-W / 2, -D / 2), ctx.groundY(W / 2, -D / 2), ctx.groundY(-W / 2, D / 2), ctx.groundY(W / 2, D / 2), 0);
  k.box(W + 1, 0.6 - low, D + 1, 0, low - 0.3, 0, m.get('concreteDark'), { collide: true, tile: 3 });
  k.box(W, H, D, 0, 0.3, 0, m.get('claddingGreen'), { collide: true, tile: 2.2 });
  // Low-pitch roof with ridge and heavy snow load.
  for (const s of [-1, 1]) {
    const roof = k.box(W + 1, 0.25, D / 2 + 1, 0, 0, 0, m.get('metalDark'));
    roof.position.set(0, H + 0.95, s * (D / 4 + 0.25));
    roof.rotation.x = s * 0.1;
    const sn = k.box(W + 0.8, 0.3, D / 2 + 0.8, 0, 0, 0, m.get('snow'), { cast: false });
    sn.position.set(0, H + 1.2, s * (D / 4 + 0.25));
    sn.rotation.x = s * 0.1;
  }
  // Roller doors and personnel doors on the front.
  for (const x of [-W * 0.25, W * 0.25]) {
    k.box(7, 6.5, 0.15, x, 0.3, D / 2 + 0.05, m.get('corrugatedGrey'));
    k.box(7.6, 0.6, 0.6, x, 6.9, D / 2 + 0.2, m.get('metalDark'));
    k.box(0.3, 0.2, 0.25, x, 7.5, D / 2 + 0.3, m.get('lampBulb'), { cast: false });
  }
  k.box(1.1, 2.2, 0.1, 0, 0.3, D / 2 + 0.06, m.get('metalDark'));
  // Translucent roof lights strip along the side walls.
  for (const s of [-1, 1]) k.box(W - 4, 0.8, 0.08, 0, H - 1.6, s * (D / 2 + 0.05), m.get('windowDark'), { cast: false });
  dressBuilding(k, { width: W, depth: D, roofY: H + 0.3, floorY: 0.3, front: '+z', roofUnits: false, ladder: true });
  return k.result();
};

/** Power house: plant hall with twin stacks and a fenced transformer yard. */
export const buildPowerHouse: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const W = 24;
  const D = 14;
  const H = 9;
  k.box(W + 1, 0.6, D + 1, 0, -0.3, 0, m.get('concreteDark'), { collide: true });
  k.box(W, H, D, 0, 0.3, 0, m.get('concretePanel'), { collide: true, tile: 3 });
  k.box(W + 0.4, 0.4, D + 0.4, 0, H + 0.3, 0, m.get('concreteDark'));
  k.snow(W, D, 0, H + 0.7, 0, 0.2);
  for (const [x, i] of [[-5, 0], [3, 1]] as const) {
    k.cylinder(0.9, 18, x, H + 0.7, -2, m.get('concreteDark'), { segments: 16, rTop: 0.7, collide: true });
    k.cylinder(0.75, 0.6, x, H + 18.7, -2, m.get('metalDark'), { segments: 16 });
    k.anchor(`steam${i}`, x, H + 19.6, -2);
  }
  for (let i = 0; i < 4; i++) k.box(1.4, 1.1, 0.08, -9 + i * 6, 5, D / 2 + 0.05, m.get(i % 2 ? 'windowLit' : 'windowDark'), { cast: false });
  k.box(4, 5, 0.15, 6, 0.3, D / 2 + 0.06, m.get('corrugatedGrey'));
  // Transformer yard.
  for (let i = 0; i < 3; i++) {
    k.box(2.2, 2.6, 1.8, -8 + i * 4, 0, D / 2 + 5, m.get('metalPainted'), { collide: true });
    for (let f = 0; f < 5; f++) k.box(0.06, 2.2, 1.9, -8.9 + i * 4 + f * 0.42, 0.2, D / 2 + 5, m.get('metalDark'), { cast: false });
  }
  dressBuilding(k, { width: W, depth: D, roofY: H + 0.3, floorY: 0.3, front: '+z', roofUnits: false, ladder: false, wallLights: true });
  return k.result();
};

/* -------------------------------------------------------------------------- */
/* Access & shoreline                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Concrete stair flight from (0,0) to (toX,toZ) following the ground, with side
 * kerbs and a handrail. Each tread is a collider low enough to auto-step.
 */
export const buildStairs: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const toX = num(p, 'toX', 10) - num(p, '__x', 0);
  const toZ = num(p, 'toZ', 0) - num(p, '__z', 0);
  const width = num(p, 'width', 2.4);
  const len = Math.hypot(toX, toZ);
  const dx = toX / len;
  const dz = toZ / len;
  const yaw = Math.atan2(-dz, dx);
  const y0 = ctx.groundY(0, 0);
  const y1 = ctx.groundY(toX, toZ);
  const rise = 0.17;
  const steps = Math.max(2, Math.round(Math.abs(y1 - y0) / rise));
  const run = len / steps;
  let prevTop = -Infinity;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) * run;
    const x = dx * t;
    const z = dz * t;
    // Follow the straight flight, but never sink below a convex slope.
    const treadTop = Math.max(y0 + ((y1 - y0) * (i + 1)) / steps, ctx.groundY(x, z) + 0.12, prevTop);
    prevTop = treadTop;
    const ground = ctx.groundY(x, z);
    const bottom = Math.min(ground, treadTop - rise) - 0.4;
    const step = k.box(run + 0.02, treadTop - bottom, width, x, bottom, z, m.get('concrete'), { tile: 1.5 });
    step.rotation.y = yaw;
    k.collider('box', run / 2, (treadTop - bottom) / 2, width / 2, x, bottom + (treadTop - bottom) / 2, z, yaw);
    // Kerbs and handrail posts.
    for (const s of [-1, 1]) {
      const kx = x + Math.sin(yaw) * s * (width / 2 + 0.12);
      const kz = z + Math.cos(yaw) * s * (width / 2 + 0.12);
      const kerb = k.box(run + 0.02, 0.35 + (treadTop - bottom), 0.22, kx, bottom, kz, m.get('concreteDark'), { cast: false });
      kerb.rotation.y = yaw;
      if (i % 3 === 0) k.box(0.05, 1.0, 0.05, kx, treadTop + 0.3, kz, m.get('metalYellow'), { cast: false });
    }
  }
  // Handrails as straight runs from bottom to top.
  for (const s of [-1, 1]) {
    const ox = Math.sin(yaw) * s * (width / 2 + 0.12);
    const oz = Math.cos(yaw) * s * (width / 2 + 0.12);
    const rail = new THREE.CylinderGeometry(0.03, 0.03, Math.hypot(len, y1 - y0), 6);
    rail.rotateZ(Math.PI / 2 - Math.atan2(y1 - y0, len));
    const mesh = k.mesh(rail, m.get('metalYellow'), toX / 2 + ox, (y0 + y1) / 2 + 1.3, toZ / 2 + oz, { cast: false });
    mesh.rotation.y = yaw;
  }
  return k.result();
};

/** Timber-decked pier on concrete piles, extending along local +X. */
export const buildPier: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const L = num(p, 'length', 40);
  const W = 6;
  const deckY = 1.4;
  k.box(L, 0.35, W, L / 2, deckY, 0, m.get('wood'), { collide: true, tile: 1.5 });
  for (let x = 2; x < L; x += 5) {
    for (const s of [-1, 1]) {
      const g = ctx.groundY(x, s * (W / 2 - 0.4));
      k.cylinder(0.3, deckY - g + 0.1, x, g - 0.5, s * (W / 2 - 0.4), m.get('concreteDark'), { segments: 10 });
    }
    for (const s of [-1, 1]) k.cylinder(0.18, 0.5, x, deckY + 0.35, s * (W / 2 - 0.25), m.get('metalDark'), { segments: 8 });
  }
  k.box(L, 0.1, 0.1, L / 2, deckY + 1.1, -W / 2 + 0.1, m.get('metalYellow'), { cast: false });
  k.box(0.6, 3.2, 0.6, L - 1, deckY + 0.35, W / 2 - 0.5, m.get('metalDark'));
  return k.result();
};

/** Coastguard-style patrol boat (bow toward local -Z), floating at the waterline. */
export const buildPatrolBoat: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const hull = new THREE.CylinderGeometry(1.9, 1.5, 13, 12, 1, false, 0, Math.PI);
  hull.rotateX(Math.PI / 2);
  hull.rotateZ(Math.PI / 2);
  k.mesh(hull, m.get('vehicleGrey'), 0, 0.6, 0);
  k.box(3.6, 0.3, 12, 0, 0.6, 0, m.get('metalDark'));
  k.rbox(2.8, 2.2, 4, 0, 0.9, 0.5, m.get('vehicleWhite'), { radius: 0.15 });
  k.box(2.6, 0.7, 0.06, 0, 2.2, -1.5, m.get('glass'), { cast: false });
  k.cylinder(0.08, 3, 0, 3.1, 1.2, m.get('steel'), { segments: 6 });
  k.mesh(new THREE.SphereGeometry(0.12, 6, 4), m.get('redBeacon'), 0, 6.2, 1.2, { cast: false });
  k.collider('box', 1.9, 1.2, 6.5, 0, 1, 0);
  return k.result();
};

/** The operative's beached insertion craft (inflatable raiding boat). */
export const buildRaidingCraft: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  for (const s of [-1, 1]) {
    const tube = new THREE.CapsuleGeometry(0.28, 3.6, 4, 10);
    tube.rotateX(Math.PI / 2);
    k.mesh(tube, m.get('rubber'), s * 0.8, 0.3, 0);
  }
  const bow = new THREE.TorusGeometry(0.8, 0.28, 8, 12, Math.PI);
  k.mesh(bow, m.get('rubber'), 0, 0.3, -1.8, { rx: -Math.PI / 2 });
  k.box(1.4, 0.06, 3.8, 0, 0.12, 0.2, m.get('metalDark'));
  k.box(0.4, 0.5, 0.35, 0, 0.3, 2.3, m.get('metalDark')); // outboard motor
  k.box(0.6, 0.35, 0.4, 0.2, 0.15, 0.6, m.get('tarpYellow'), { cast: false }); // dry bag
  k.collider('box', 1.1, 0.4, 2.2, 0, 0.4, 0);
  return k.result();
};

/** Optional flag: buildings with `interior` get an industrial interior volume. */
export const facilityHasInterior = (p: Record<string, unknown>): boolean => bool(p as never, 'interior');
void industrialInterior;
