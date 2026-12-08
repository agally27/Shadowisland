import * as THREE from 'three';
import { PrefabKit, num, type PrefabBuilder } from '../PrefabKit';
import { lightConeGeometry } from '../../../rendering/geometry';
import { createCragGeometry } from '../../vegetation/TreeFactory';

/* -------------------------------------------------------------------------- */
/* Terrain dressing                                                           */
/* -------------------------------------------------------------------------- */

const cragGeos: THREE.BufferGeometry[] = [];
function cragGeo(i: number): THREE.BufferGeometry {
  if (!cragGeos[i]) cragGeos[i] = createCragGeometry(9100 + i * 37);
  return cragGeos[i]!;
}

/**
 * Cluster of large fractured rocks breaking through the snow (snow-capped by
 * vertex colour). Each rock above knee height gets a collider.
 * Params: size (largest rock, m), count.
 */
export const buildRockOutcrop: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const size = num(p, 'size', 4);
  const count = Math.round(num(p, 'count', 4));
  const rng = ctx.rng;
  for (let i = 0; i < count; i++) {
    const s = size * (i === 0 ? 1 : rng.range(0.35, 0.75));
    const a = rng.next() * Math.PI * 2;
    const r = i === 0 ? 0 : size * rng.range(0.7, 1.4);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = ctx.groundY(x, z);
    const sx = s * rng.range(1, 1.6);
    const sz = s * rng.range(0.8, 1.2);
    const mesh = k.mesh(cragGeo(rng.int(0, 3)), k.m.get('rock'), x, y - s * 0.3, z, {
      ry: rng.next() * Math.PI * 2, rx: rng.range(-0.12, 0.12), rz: rng.range(-0.12, 0.12),
    });
    mesh.scale.set(sx, s, sz);
    if (s > 0.6) k.collider('cylinder', Math.min(sx, sz) * 0.85, s * 0.5, 0, x, y + s * 0.15, z);
  }
  return k.result();
};

/* -------------------------------------------------------------------------- */
/* Perimeter security                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Pedestrian access point: a full-height steel turnstile in a caged lane with
 * a card-reader post, canopy and lamp. Locked: the cage and turnstile block
 * the passage (colliders), so it reads as a real control point, not a hole.
 */
export const buildPedestrianGate: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const w = num(p, 'width', 3);
  const half = w / 2;
  const g = Math.min(ctx.groundY(-half, 0), ctx.groundY(half, 0), ctx.groundY(0, 0));
  k.box(w + 1.2, 0.2, 4.2, 0, g - 0.1, 0, m.get('concreteDark'), { cast: false, tile: 3 });
  // Concrete jambs tie into the wall either side.
  for (const s of [-1, 1]) k.rbox(0.6, 3.9, 0.9, s * (half + 0.3), g - 0.3, 0, m.get('concretePanel'), { collide: true, radius: 0.05 });
  // Cage: posts and mesh panels along the lane (local Z is through the wall).
  const link = m.get('chainLink');
  for (const s of [-1, 1]) {
    for (const z of [-1.9, 0, 1.9]) k.box(0.07, 2.6, 0.07, s * (half - 0.2), g, z, m.get('steel'), { cast: false });
    const panel = new THREE.PlaneGeometry(3.8, 2.5);
    const uv = panel.attributes['uv'] as THREE.BufferAttribute;
    for (let v = 0; v < uv.count; v++) uv.setXY(v, (uv.getX(v) * 3.8) / 0.16, (uv.getY(v) * 2.5) / 0.16);
    k.mesh(panel, link, s * (half - 0.2), g + 1.3, 0, { ry: Math.PI / 2, cast: false, receive: false });
  }
  // Full-height turnstile: central shaft with rotor arms and a fixed comb.
  k.cylinder(0.08, 2.3, 0.35, g, 0, m.get('steel'), { segments: 8 });
  for (let level = 0; level < 9; level++) {
    for (let a = 0; a < 3; a++) {
      const arm = k.box(0.9, 0.035, 0.035, 0.35, g + 0.2 + level * 0.24, 0, m.get('steel'), { cast: false });
      arm.rotation.y = (a / 3) * Math.PI * 2 + level * 0.02;
      arm.position.x += Math.cos(arm.rotation.y) * 0.45;
      arm.position.z -= Math.sin(arm.rotation.y) * 0.45;
    }
  }
  k.box(0.06, 2.3, 0.06, -half + 0.6, g, 0, m.get('metalDark'), { cast: false });
  k.collider('box', half, 1.5, 0.45, 0, g + 1.5, 0);
  k.collider('box', half, 1.5, 0.05, 0, g + 1.5, 1.9);
  // Roof canopy over the lane with a caged lamp.
  k.box(w + 0.6, 0.12, 4.4, 0, g + 2.6, 0, m.get('metalDark'));
  k.snow(w + 0.5, 4.3, 0, g + 2.72, 0, 0.12);
  k.box(0.5, 0.12, 0.3, 0, g + 2.48, 1.2, m.get('lampBulb'), { cast: false });
  // Card reader and intercom on a post outside.
  k.box(0.12, 1.25, 0.12, half - 0.45, g, -2.3, m.get('metalPainted'));
  k.box(0.22, 0.3, 0.1, half - 0.45, g + 1.15, -2.36, m.get('metalDark'), { cast: false });
  k.mesh(new THREE.SphereGeometry(0.035, 6, 4), m.get('redBeacon'), half - 0.4, g + 1.38, -2.42, { cast: false });
  // Signage.
  k.box(1.1, 0.5, 0.03, 0, g + 2.05, -2.15, m.get('signYellow'), { cast: false });
  k.box(1.12, 0.08, 0.035, 0, g + 2.45, -2.16, m.get('hazard'), { cast: false });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), m.lightPool());
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, g + 0.07, 0);
  k.root.add(pool);
  return k.result();
};

/**
 * Concrete guard tower (variation on the steel watchtower): cast shaft with an
 * entry door, steel cab with slit windows and an external searchlight mount.
 */
export const buildBunkerTower: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const H = 9;
  const g = Math.min(ctx.groundY(-1.6, -1.6), ctx.groundY(1.6, -1.6), ctx.groundY(1.6, 1.6), ctx.groundY(-1.6, 1.6));
  k.rbox(3.6, H - g + 0.8, 3.6, 0, g - 0.8, 0, m.get('concretePanel'), { collide: true, radius: 0.08, tile: 3 });
  // Plinth, door and vertical cast seams.
  k.box(4.2, 0.6, 4.2, 0, g - 0.3, 0, m.get('concreteDark'), { cast: false, tile: 3 });
  k.box(1, 2.1, 0.06, 0, g, 1.82, m.get('metalDark'), { cast: false });
  k.box(0.6, 0.4, 0.03, 0, g + 2.3, 1.84, m.get('signYellow'), { cast: false });
  for (const s of [-1, 1]) k.box(0.05, H - g, 0.05, s * 0.9, g, -1.82, m.get('concreteDark'), { cast: false });
  // Cab: overhanging steel box with a band of slit windows.
  k.box(4.6, 0.3, 4.6, 0, H, 0, m.get('concreteDark'));
  k.box(4.4, 1, 4.4, 0, H + 0.3, 0, m.get('metalPainted'));
  for (const [x, z, ry] of [[0, -2.21, 0], [0, 2.21, 0], [-2.21, 0, Math.PI / 2], [2.21, 0, Math.PI / 2]] as const) {
    k.box(3.6, 0.55, 0.04, x, H + 1.3, z, m.get('windowDark'), { ry, cast: false });
  }
  for (const [x, z] of [[-2.15, -2.15], [2.15, -2.15], [2.15, 2.15], [-2.15, 2.15]] as const) k.box(0.18, 0.6, 0.18, x, H + 1.3, z, m.get('metalDark'));
  k.box(4.4, 0.45, 4.4, 0, H + 1.85, 0, m.get('metalPainted'));
  k.box(4.9, 0.16, 4.9, 0, H + 2.3, 0, m.get('metalDark'));
  k.snow(4.8, 4.8, 0, H + 2.46, 0, 0.18);
  k.cylinder(0.04, 2.2, 1.6, H + 2.46, 1.6, m.get('steel'), { segments: 5 });
  k.mesh(new THREE.SphereGeometry(0.16, 8, 6), m.get('redBeacon'), -1.4, H + 2.6, -1.4, { cast: false });
  // External gallery for the searchlight on the outward face (-Z).
  k.box(3, 0.12, 0.9, 0, H + 0.2, -2.75, m.get('metalDark'), { cast: false });
  k.box(3, 0.05, 0.05, 0, H + 1.1, -3.15, m.get('steel'), { cast: false });
  k.anchor('searchlight', 0, H + 1.65, -2.7);
  return k.result();
};

/* -------------------------------------------------------------------------- */
/* Heliport & motor pool                                                      */
/* -------------------------------------------------------------------------- */

/** Vehicle refuelling point: bunded pump island under a canopy with lighting. */
export const buildFuelPoint: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  k.box(14, 0.12, 9, 0, -0.06, 0, m.get('concrete'), { cast: false, tile: 4 });
  k.box(8, 0.25, 1.6, 0, 0, 0, m.get('concreteDark'), { collide: true });
  for (const x of [-2.4, 2.4]) {
    k.rbox(0.9, 1.8, 0.6, x, 0.25, 0, m.get('metalPainted'), { collide: true, radius: 0.04 });
    k.box(0.5, 0.35, 0.03, x, 1.35, 0.31, m.get('windowLit'), { cast: false });
    k.box(0.92, 0.12, 0.62, x, 2.05, 0, m.get('metalYellow'), { cast: false });
    // Hose loops.
    for (const s of [-1, 1]) {
      const hose = new THREE.TorusGeometry(0.32, 0.03, 4, 10, Math.PI * 1.4);
      k.mesh(hose, m.get('rubber'), x + s * 0.5, 1.1, 0.1, { ry: Math.PI / 2, cast: false });
    }
  }
  // Crash bollards.
  for (const x of [-4.4, 4.4]) for (const z of [-0.6, 0.6]) {
    k.cylinder(0.14, 1.1, x, 0.25, z, m.get('metalYellow'), { collide: true, segments: 8 });
  }
  // Canopy on four columns.
  for (const [x, z] of [[-5.5, -3], [5.5, -3], [5.5, 3], [-5.5, 3]] as const) k.box(0.3, 5, 0.3, x, 0, z, m.get('steel'), { collide: true });
  k.box(13, 0.6, 8, 0, 5, 0, m.get('metalPainted'));
  k.box(13.1, 0.18, 8.1, 0, 5, 0, m.get('hazard'), { cast: false });
  k.snow(12.8, 7.8, 0, 5.6, 0, 0.2);
  for (const x of [-3.5, 0, 3.5]) k.box(1.4, 0.06, 0.5, x, 4.95, 0, m.get('lampBulb'), { cast: false });
  // Spill kit and extinguisher stand.
  k.box(0.8, 0.9, 0.6, 6.4, 0, 2.6, m.get('metalYellow'), { collide: true });
  k.cylinder(0.12, 0.6, 6.4, 0, 1.8, m.get('pipeRed'), { segments: 8 });
  k.box(1.2, 0.5, 0.03, 0, 4.2, 4.02, m.stencil('FUEL', ['#c9a227', '#9c2b20']), { cast: false });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(16, 12), m.lightPool());
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, 0.08, 0);
  k.root.add(pool);
  for (const x of [-3.5, 3.5]) {
    const cone = new THREE.Mesh(lightConeGeometry(4.8, 3.2, 0.5), m.lightCone());
    cone.position.set(x, 4.9, 0);
    cone.renderOrder = 4;
    k.root.add(cone);
  }
  return k.result();
};

/** Fuel bowser: tanker trailer on a twin-axle chassis with a hose reel. */
export const buildFuelBowser: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  k.box(6.4, 0.3, 1.2, 0, 0.75, 0, m.get('metalDark'));
  k.box(1.6, 0.12, 0.12, 4, 0.75, 0, m.get('metalDark'), { cast: false });
  const tank = k.cylinder(1.05, 5.8, 0, 2.15, 0, m.get('vehicleOlive'), { segments: 18, rz: Math.PI / 2 });
  tank.position.set(0, 2.1, 0);
  for (const x of [-2.9, 2.9]) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1.05, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.get('vehicleOlive'));
    cap.scale.set(1, 0.25, 1);
    cap.rotation.z = x > 0 ? -Math.PI / 2 : Math.PI / 2;
    cap.position.set(x, 2.1, 0);
    k.root.add(cap);
  }
  k.collider('box', 3.4, 1.4, 1.15, 0, 1.6, 0);
  k.box(5.4, 0.08, 0.5, 0, 3.12, 0, m.get('steel'), { cast: false });
  k.snow(5, 1.2, 0, 3.1, 0, 0.14);
  for (const x of [-1.6, -0.3]) {
    for (const s of [-1, 1]) {
      const wheel = k.cylinder(0.48, 0.38, x, 0.48, s * 0.95, m.get('rubber'), { segments: 14, rx: Math.PI / 2 });
      wheel.position.set(x, 0.48, s * 0.95);
    }
  }
  k.box(0.9, 0.8, 1.6, 2.7, 0.9, 0, m.get('metalDark'));
  const reel = new THREE.TorusGeometry(0.32, 0.1, 6, 14);
  k.mesh(reel, m.get('rubber'), 2.7, 1.55, 0.85, { cast: false });
  k.box(1.6, 0.35, 0.03, -0.8, 2.3, 1.06, m.get('hazard'), { cast: false });
  return k.result();
};

/**
 * Painted vehicle parking bays with wheel stops (count bays along local X).
 * Params: count, bayWidth, bayDepth.
 */
export const buildParkingBay: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const n = Math.round(num(p, 'count', 4));
  const bw = num(p, 'bayWidth', 4.2);
  const bd = num(p, 'bayDepth', 9);
  const W = n * bw;
  for (let i = 0; i <= n; i++) {
    const x = -W / 2 + i * bw;
    k.box(0.14, 0.015, bd, x, ctx.groundY(x, 0) + 0.02, 0, m.get('metalYellow'), { cast: false, receive: true });
  }
  k.box(W, 0.015, 0.14, 0, ctx.groundY(0, -bd / 2) + 0.02, -bd / 2, m.get('metalYellow'), { cast: false });
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + (i + 0.5) * bw;
    k.box(1.8, 0.15, 0.25, x, ctx.groundY(x, -bd / 2 + 0.8), -bd / 2 + 0.8, m.get('concreteDark'), { cast: false });
    // Stencilled bay number plates on the wheel stops (hazard paint stands in).
    k.box(0.5, 0.06, 0.26, x, ctx.groundY(x, -bd / 2 + 0.8) + 0.12, -bd / 2 + 0.8, m.get('hazard'), { cast: false });
  }
  return k.result();
};

/** Containerised generator set: louvred 20 ft box, exhaust stack, day tank and cable trays. */
export const buildGenset: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const L = 6.06;
  const W = 2.44;
  const H = 2.59;
  k.box(L + 1, 0.25, W + 1, 0, -0.1, 0, m.get('concreteDark'), { cast: false });
  k.box(L, H, W, 0, 0.15, 0, m.paint(1), { collide: true, tile: 2.4 });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) k.box(1.2, 1.2, 0.05, -1.8 + i * 1.8, 0.8, s * (W / 2 + 0.02), m.get('metalDark'), { cast: false });
  }
  k.box(0.9, 0.6, 0.9, 1.9, H + 0.15, 0, m.get('metalDark'));
  k.cylinder(0.18, 2.4, 1.9, H + 0.75, 0, m.get('steel'), { segments: 10 });
  k.anchor('steam', 1.9, H + 3.3, 0);
  k.snow(L - 0.2, W - 0.1, -0.6, H + 0.15, 0, 0.14);
  // Bunded day tank and cable tray to a distribution board.
  k.box(1.6, 1.2, 1.2, -L / 2 - 1.2, 0, 0, m.get('metalPainted'), { collide: true });
  k.box(0.08, 0.08, 4, L / 2 - 0.4, 0.2, W / 2 + 2, m.get('rubber'), { cast: false });
  k.box(0.9, 1.6, 0.4, L / 2 - 0.4, 0, W / 2 + 4.1, m.get('metalPainted'), { collide: true });
  k.mesh(new THREE.SphereGeometry(0.06, 6, 4), m.get('redBeacon'), L / 2 - 0.4, 1.4, W / 2 + 4.32, { cast: false });
  k.box(1.2, 0.4, 0.03, 0, 2.05, W / 2 + 0.05, m.get('signYellow'), { cast: false });
  // The board's breakers (sabotage point) and where to stand to reach them.
  k.anchor('breaker', L / 2 - 0.4, 1.1, W / 2 + 4.4);
  k.anchor('breakerStand', L / 2 - 0.4, 0.2, W / 2 + 5.4);
  return k.result();
};

/**
 * Open-air equipment store: steel pallet racking with tarped loads, a gas
 * cylinder cage and drums on spill pallets.
 */
export const buildEquipmentStore: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const rng = ctx.rng;
  k.box(14, 0.12, 6, 0, -0.06, 0, m.get('concrete'), { cast: false, tile: 4 });
  // Racking: two bays, three levels.
  for (const x of [-6, -2.4, 1.2]) for (const z of [-2.4, -1]) k.box(0.1, 4.2, 0.1, x, 0, z, m.get('metalYellow'), { cast: false });
  k.collider('box', 3.6, 2.1, 0.75, -2.4, 2.1, -1.7);
  for (const y of [0.15, 1.55, 2.95]) {
    for (const z of [-2.4, -1]) k.box(7.2, 0.12, 0.08, -2.4, y, z, m.get('pipeRed'), { cast: false });
    for (const bx of [-4.2, -0.6]) {
      if (rng.next() < 0.15) continue;
      const tarp = rng.next() < 0.5 ? m.get('tarpYellow') : m.get('canvas');
      k.box(1.2, 0.15, 1.2, bx, y + 0.12, -1.7, m.get('wood'), { cast: false });
      k.rbox(1.1, rng.range(0.7, 1.1), 1.1, bx, y + 0.27, -1.7, tarp, { cast: false, radius: 0.08 });
    }
  }
  k.snow(7.4, 1.6, -2.4, 4.2, -1.7, 0.1);
  // Gas cylinder cage.
  k.box(2.4, 2, 1.4, 4.5, 0, -1.5, m.get('chainLink'), { cast: false });
  k.collider('box', 1.2, 1, 0.7, 4.5, 1, -1.5);
  for (let i = 0; i < 8; i++) {
    k.cylinder(0.12, 1.5, 3.6 + (i % 4) * 0.55, 0, -1.9 + Math.floor(i / 4) * 0.7, i % 3 ? m.get('metalPainted') : m.get('pipeRed'), { segments: 8 });
  }
  k.box(2.5, 0.08, 1.5, 4.5, 2, -1.5, m.get('metalDark'));
  // Drums on spill pallets.
  for (let i = 0; i < 4; i++) {
    const x = -4 + (i % 2) * 0.7;
    const z = 1.6 + Math.floor(i / 2) * 0.7;
    k.cylinder(0.29, 0.9, x, 0.14, z, i === 2 ? m.get('metalYellow') : m.get('vehicleOlive'), { segments: 10 });
  }
  k.box(1.5, 0.14, 1.5, -3.65, 0, 1.95, m.get('metalYellow'), { collide: true, cast: false });
  k.collider('box', 0.75, 0.6, 0.75, -3.65, 0.6, 1.95);
  return k.result();
};
