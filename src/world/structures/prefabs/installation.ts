import * as THREE from 'three';
import { PrefabKit, num, type PrefabBuilder } from '../PrefabKit';
import type { MaterialLibrary } from '../../../rendering/MaterialLibrary';
import { dressBuilding, industrialInterior } from './details';
import { lightConeGeometry } from '../../../rendering/geometry';

/* -------------------------------------------------------------------------- */
/* Vehicles                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * 6x6 military truck, nose toward local -Z. `variant`: 0 = canvas cargo,
 * 1 = fuel tanker. `paint`: 0 olive, 1 grey, 2 winter white.
 */
export const buildTruck: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const paint = m.get((['vehicleOlive', 'vehicleGrey', 'vehicleWhite'] as const)[num(p, 'paint', 0) % 3]!);
  const variant = num(p, 'variant', 0);
  const dark = m.get('metalDark');

  // Wheels: three axles, dual-look tyres with steel hubs.
  const tyre = new THREE.CylinderGeometry(0.56, 0.56, 0.42, 18);
  tyre.rotateZ(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(0.26, 0.26, 0.44, 10);
  hub.rotateZ(Math.PI / 2);
  for (const z of [-2.55, 1.35, 2.75]) {
    for (const s of [-1, 1]) {
      k.mesh(tyre, m.get('rubber'), s * 1.05, 0.56, z);
      k.mesh(hub, m.get('steel'), s * 1.06, 0.56, z, { cast: false });
    }
  }
  // Chassis rails and fuel/air tanks.
  k.box(1.0, 0.32, 7.2, 0, 0.62, 0.2, dark);
  for (const s of [-1, 1]) k.cylinder(0.24, 0.9, s * 0.92, 0.95, -0.9, m.get('steel'), { segments: 10, rx: Math.PI / 2 }).position.set(s * 0.92, 0.95, -0.9);
  // Fenders.
  k.rbox(2.5, 0.12, 1.4, 0, 1.2, -2.55, paint, { radius: 0.05 });
  k.rbox(2.5, 0.12, 2.8, 0, 1.2, 2.05, paint, { radius: 0.05 });
  // Cab with sloped windscreen, bonnet and grille.
  k.rbox(2.4, 1.55, 1.9, 0, 1.25, -2.05, paint, { radius: 0.12 });
  k.rbox(2.2, 0.85, 1.15, 0, 1.2, -3.5, paint, { radius: 0.1 });
  k.box(1.7, 0.6, 0.06, 0, 1.3, -4.1, dark, { cast: false });
  for (let i = 0; i < 6; i++) k.box(1.6, 0.03, 0.08, 0, 1.36 + i * 0.09, -4.13, m.get('steel'), { cast: false });
  const screen = k.box(2.1, 0.75, 0.06, 0, 2.05, -3.0, m.get('glass'), { cast: false });
  screen.rotation.x = -0.18;
  for (const s of [-1, 1]) {
    k.box(0.06, 0.6, 1.0, s * 1.21, 2.0, -2.05, m.get('glass'), { cast: false });
    k.box(0.06, 0.32, 0.22, s * 1.34, 2.15, -2.95, dark, { cast: false }); // mirror
    k.box(0.26, 0.2, 0.08, s * 0.82, 1.6, -4.12, m.get('glassLit'), { cast: false }); // headlight
  }
  k.box(2.5, 0.25, 0.25, 0, 0.95, -4.15, dark); // bumper
  k.box(1.2, 0.06, 0.9, 0, 2.82, -2.1, dark, { cast: false }); // roof hatch
  k.snow(2.2, 1.7, 0, 2.8, -2.05, 0.1);

  if (variant === 1) {
    const tank = new THREE.CapsuleGeometry(0.95, 3.4, 4, 18);
    tank.rotateX(Math.PI / 2);
    k.mesh(tank, m.get('vehicleWhite'), 0, 2.05, 1.6);
    k.box(0.5, 0.06, 4.4, 0, 3.0, 1.6, m.get('steel'), { cast: false }); // walkway
    for (const s of [-1, 1]) k.box(0.05, 0.4, 4.2, s * 0.25, 3.0, 1.6, m.get('steel'), { cast: false });
    k.box(2.0, 0.3, 0.06, 0, 2.0, 3.9, m.get('hazard'), { cast: false });
    k.box(2.2, 0.25, 4.8, 0, 1.0, 1.6, dark);
  } else {
    // Flatbed, drop sides and canvas tilt over hoops.
    k.box(2.45, 0.22, 4.7, 0, 1.25, 1.6, m.get('wood'));
    for (const s of [-1, 1]) k.box(0.06, 0.5, 4.7, s * 1.2, 1.47, 1.6, paint);
    k.box(2.45, 0.5, 0.06, 0, 1.47, 3.93, paint);
    const tilt = new THREE.CylinderGeometry(1.23, 1.23, 4.6, 20, 1, true, -Math.PI / 2, Math.PI);
    tilt.rotateX(-Math.PI / 2);
    tilt.scale(1, 0.75, 1);
    k.mesh(tilt, m.get('canvas'), 0, 1.95, 1.6);
    k.box(2.44, 1.3, 0.04, 0, 1.95, -0.7, m.get('canvas'));
    const back = new THREE.CircleGeometry(1.2, 20, 0, Math.PI);
    back.scale(1, 0.75, 1);
    k.mesh(back, m.get('canvas'), 0, 1.97, 3.88, { cast: false });
    k.box(2.44, 0.25, 0.04, 0, 1.72, 3.88, m.get('canvas'), { cast: false });
    // Snow drifted on the canvas roof.
    const drift = new THREE.CylinderGeometry(1.26, 1.26, 4.4, 20, 1, true, -0.8, 1.6);
    drift.rotateX(-Math.PI / 2);
    drift.scale(1, 0.77, 1);
    k.mesh(drift, m.get('snow'), 0, 1.95, 1.6, { cast: false });
  }
  k.collider('box', 1.25, 1.45, 3.95, 0, 1.45, 0.1);
  return k.result();
};

/* -------------------------------------------------------------------------- */
/* Gates, lighting                                                            */
/* -------------------------------------------------------------------------- */

/** Vehicle checkpoint gate spanning a fence gap along local X (passage along Z). */
export const buildSecurityGate: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const w = num(p, 'width', 14);
  const half = w / 2;
  for (const s of [-1, 1]) {
    const x = s * (half + 0.7);
    k.rbox(1.3, 4.2, 1.3, x, -0.3, 0, m.get('concretePanel'), { collide: true, radius: 0.08 });
    k.box(1.4, 0.25, 1.4, x, 3.9, 0, m.get('concreteDark'));
    // Floodlight on each pillar, aimed inward/down at the lane.
    const head = k.box(0.6, 0.35, 0.4, x - s * 0.2, 4.2, 0, m.get('metalDark'));
    head.rotation.z = s * 0.6;
    const lens = k.box(0.5, 0.04, 0.3, x - s * 0.36, 4.12, 0, m.get('floodLens'), { cast: false });
    lens.rotation.z = s * 0.6;
    const cone = new THREE.Mesh(lightConeGeometry(6.5, 3.2, 0.25), m.lightCone());
    cone.position.set(x - s * 0.4, 4.05, 0);
    cone.rotation.z = s * 0.5;
    k.root.add(cone);
    // Hazard stripes.
    for (let i = 0; i < 3; i++) k.box(1.34, 0.18, 1.34, x, 0.3 + i * 0.5, 0, m.get('hazard'), { cast: false });
  }
  // Overhead gantry with sign board.
  k.box(w + 2.6, 0.35, 0.35, 0, 5.4, 0, m.get('metalDark'));
  for (const s of [-1, 1]) k.box(0.3, 1.6, 0.3, s * (half + 0.7), 3.9, 0, m.get('metalDark'));
  k.box(5, 1.1, 0.12, 0, 4.15, 0.25, m.get('metalYellow'));
  k.box(4.6, 0.25, 0.14, 0, 4.55, 0.25, m.get('metalDark'), { cast: false });
  k.snow(w + 2.6, 0.4, 0, 5.75, 0, 0.1);
  // Sliding gate panel parked open behind the right pillar.
  const gx = half + 0.7 + w * 0.45;
  k.box(w * 0.9, 0.08, 0.08, gx, 2.6, -0.9, m.get('steel'));
  k.box(w * 0.9, 0.08, 0.08, gx, 0.2, -0.9, m.get('steel'));
  for (let i = 0; i <= 6; i++) k.box(0.08, 2.5, 0.08, gx - w * 0.45 + (i * w * 0.9) / 6, 0.2, -0.9, m.get('steel'));
  const mesh = new THREE.PlaneGeometry(w * 0.9, 2.4);
  const uv = mesh.attributes['uv'] as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w * 0.9) / 0.16, (uv.getY(i) * 2.4) / 0.16);
  k.mesh(mesh, m.get('chainLink'), gx, 1.45, -0.9, { receive: false });
  k.collider('box', w * 0.45, 1.4, 0.1, gx, 1.4, -0.9);
  // Speed bumps and a stop line.
  for (const z of [-5, 5]) k.box(w * 0.8, 0.08, 0.5, 0, 0, z, m.get('metalYellow'), { cast: false });
  return k.result();
};

/** 14 m floodlight mast with four lamp heads and a large faked light pool. */
export const buildFloodMast: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const H = num(p, 'height', 14);
  k.cylinder(0.7, 0.6, 0, -0.3, 0, m.get('concreteDark'), { segments: 10 });
  k.cylinder(0.24, H, 0, 0, 0, m.get('steel'), { rTop: 0.12, segments: 10 });
  k.collider('cylinder', 0.35, H / 2, 0, 0, H / 2, 0);
  k.box(0.5, 0.9, 0.35, 0, 0.6, 0.35, m.get('metalPainted')); // electrical cabinet
  k.box(3.4, 0.16, 0.16, 0, H - 0.4, 0, m.get('metalDark'));
  for (const x of [-1.35, -0.45, 0.45, 1.35]) {
    for (const s of [-1, 1]) {
      const head = k.box(0.7, 0.45, 0.3, x, H - 0.35, s * 0.28, m.get('metalDark'));
      head.rotation.x = s * -0.75;
      const lens = k.box(0.6, 0.36, 0.04, x, H - 0.3, s * 0.44, m.get('floodLens'), { cast: false });
      lens.rotation.x = s * -0.75;
    }
  }
  // Ladder hoops.
  for (let i = 0; i < Math.floor(H / 1.2); i++) {
    const ring = new THREE.TorusGeometry(0.4, 0.02, 3, 8, Math.PI);
    k.mesh(ring, m.get('steel'), 0, 2 + i * 1.2, 0.25, { rx: Math.PI / 2, cast: false });
  }
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), m.lightPool());
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, ctx.groundY(0, 0) + 0.07, 0);
  k.root.add(pool);
  // Light shafts under both lamp banks (visible in snow and haze).
  for (const s of [-1, 1]) {
    const cone = new THREE.Mesh(lightConeGeometry(H + 2, 9, 1.4), m.lightCone());
    cone.position.set(0, H - 0.45, s * 0.4);
    cone.rotation.x = s * 0.42;
    cone.renderOrder = 4;
    k.root.add(cone);
  }
  k.anchor('lamp', 0, H - 0.5, 0);
  return k.result();
};

/* -------------------------------------------------------------------------- */
/* Buildings                                                                  */
/* -------------------------------------------------------------------------- */

function windowBand(k: PrefabKit, m: MaterialLibrary, length: number, y: number, z: number, count: number, litChance: number, alongX = true, offset = 0): void {
  for (let i = 0; i < count; i++) {
    const c = offset - length / 2 + (i + 0.5) * (length / count);
    const lit = k.ctx.rng.chance(litChance);
    const [x, zz] = alongX ? [c, z] : [z, c];
    const [w, d] = alongX ? [1.5, 0.08] : [0.08, 1.5];
    k.box(w, 1.25, d, x, y, zz, m.get(lit ? 'windowLit' : 'windowDark'), { cast: false });
    // Frame: sill + head.
    const [fw, fd] = alongX ? [1.75, 0.22] : [0.22, 1.75];
    k.box(fw, 0.1, fd, x, y - 0.1, zz, m.get('concreteDark'), { cast: false });
    k.box(fw, 0.08, fd, x, y + 1.27, zz, m.get('metalDark'), { cast: false });
  }
}

/** Two-storey command building with stair tower, parapet roof and entrance canopy. */
export const buildHeadquarters: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const W = num(p, 'width', 26);
  const D = num(p, 'depth', 13);
  const H = 7.4;
  const low = Math.min(ctx.groundY(-W / 2, -D / 2), ctx.groundY(W / 2, -D / 2), ctx.groundY(-W / 2, D / 2), ctx.groundY(W / 2, D / 2), 0);
  k.box(W + 0.6, 0.5 - low, D + 0.6, 0, low - 0.2, 0, m.get('concreteDark'), { collide: true, tile: 3 });
  // Body with an enterable double-height-glazed lobby carved out of the front.
  const Lw = 7.2;
  const Ld = 5;
  const lobbyH = 3.3;
  const panel = m.get('concretePanel');
  k.box(W, H, D - Ld, 0, 0.3, -Ld / 2, panel, { collide: true, tile: 3.2 });
  for (const sx of [-1, 1]) {
    k.box((W - Lw) / 2, H, Ld, sx * (Lw / 2 + (W - Lw) / 4), 0.3, D / 2 - Ld / 2, panel, { collide: true, tile: 3.2 });
  }
  k.box(Lw, H - lobbyH, Ld, 0, 0.3 + lobbyH, D / 2 - Ld / 2, panel, { collide: true, tile: 3.2 });
  // Lobby interior.
  const iw = m.get('interiorWall');
  k.box(Lw - 0.1, 0.04, Ld - 0.1, 0, 0.3, D / 2 - Ld / 2, m.get('interiorFloor'), { cast: false });
  k.box(Lw - 0.1, lobbyH - 0.1, 0.05, 0, 0.3, D / 2 - Ld + 0.03, iw, { cast: false });
  for (const sx of [-1, 1]) k.box(0.05, lobbyH - 0.1, Ld - 0.1, sx * (Lw / 2 - 0.03), 0.3, D / 2 - Ld / 2, iw, { cast: false });
  k.box(Lw - 0.1, 0.05, Ld - 0.1, 0, 0.3 + lobbyH - 0.06, D / 2 - Ld / 2, iw, { cast: false });
  for (const x of [-2, 0, 2]) k.box(1.0, 0.03, 0.4, x, 0.3 + lobbyH - 0.1, D / 2 - Ld / 2, m.get('lampBulb'), { cast: false });
  // Reception desk, bench, notice board, interior door.
  k.box(2.6, 1.05, 0.7, -1.2, 0.3, D / 2 - Ld + 1.4, m.get('furniture'), { collide: true });
  k.box(2.7, 0.05, 0.8, -1.2, 1.35, D / 2 - Ld + 1.4, m.get('furnitureMetal'), { cast: false });
  k.box(0.45, 0.3, 0.04, -1.6, 1.4, D / 2 - Ld + 1.2, m.get('windowLit'), { cast: false });
  k.box(1.8, 0.45, 0.45, Lw / 2 - 0.4, 0.3, D / 2 - 2.2, m.get('furnitureMetal'), { collide: true, ry: Math.PI / 2 });
  k.box(1.6, 1.0, 0.04, 1.8, 1.5, D / 2 - Ld + 0.07, m.get('paper'), { cast: false });
  k.box(1.1, 2.2, 0.06, 1.8, 0.3, D / 2 - Ld + 0.06, m.get('metalDark'), { cast: false });
  industrialInterior(k, {
    x0: -Lw / 2 + 0.06, x1: Lw / 2 - 0.06, z0: D / 2 - Ld + 0.06, z1: D / 2 - 0.1, floorY: 0.3, height: lobbyH, serviceWall: '-z',
    signs: [{ text: 'HQ - LEVEL 1', bands: ['#c9a227', '#9c2b20', '#3f7a4e'], x: -1.6, y: 2.35, z: D / 2 - Ld + 0.1, ry: 0, w: 2.6 }],
  });
  k.anchor('lobby', 0, 0.3, D / 2 - Ld / 2);
  // Glazed front with a central doorway (open), mullions and door frame.
  const doorW = 1.8;
  const glassW = (Lw - doorW) / 2;
  for (const sx of [-1, 1]) {
    k.box(glassW, lobbyH, 0.06, sx * (doorW / 2 + glassW / 2), 0.3, D / 2 - 0.05, m.get('glass'), { collide: true, cast: false });
    k.box(0.1, lobbyH, 0.14, sx * doorW / 2, 0.3, D / 2 - 0.05, m.get('metalDark'));
    k.box(0.08, lobbyH, 0.12, sx * (doorW / 2 + glassW / 2), 0.3, D / 2 - 0.05, m.get('metalDark'), { cast: false });
  }
  k.box(Lw, 0.12, 0.16, 0, 0.3 + lobbyH - 0.12, D / 2 - 0.05, m.get('metalDark'), { cast: false });
  k.box(doorW, 0.5, 0.08, 0, 0.3 + 2.4, D / 2 - 0.05, m.get('glass'), { cast: false });
  // Floor slab expression line.
  k.box(W + 0.12, 0.25, D + 0.12, 0, 3.8, 0, m.get('concreteDark'), { cast: false });
  for (const s of [-1, 1]) {
    windowBand(k, m, W - 4, 4.9, s * (D / 2 + 0.02), 7, 0.45);
    if (s < 0) windowBand(k, m, W - 4, 1.4, s * (D / 2 + 0.02), 7, 0.55);
  }
  // Front ground floor: windows either side of the lobby only.
  for (const sx of [-1, 1]) windowBand(k, m, (W - Lw) / 2 - 1.5, 1.4, D / 2 + 0.02, 2, 0.6, true, sx * (Lw / 2 + (W - Lw) / 4));
  windowBand(k, m, D - 4, 4.9, W / 2 + 0.02, 3, 0.5, false);
  // Parapet and roof plant.
  const roofY = H + 0.3;
  for (const s of [-1, 1]) {
    k.box(W + 0.3, 0.7, 0.25, 0, roofY, s * (D / 2), m.get('concretePanel'));
    k.box(0.25, 0.7, D + 0.3, s * (W / 2), roofY, 0, m.get('concretePanel'));
  }
  k.snow(W - 0.3, D - 0.3, 0, roofY, 0, 0.22);
  k.box(3.2, 1.3, 2, -W * 0.25, roofY + 0.2, -1.5, m.get('metalPainted'));
  k.box(2.2, 1.0, 1.6, W * 0.1, roofY + 0.2, 2, m.get('metalPainted'));
  k.cylinder(0.35, 1.6, W * 0.32, roofY, -2.5, m.get('steel'), { segments: 10 });
  k.anchor('steam', W * 0.32, roofY + 1.7, -2.5);
  k.cylinder(0.06, 8, -W * 0.4, roofY, 3.5, m.get('steel'), { segments: 6 });
  k.mesh(new THREE.SphereGeometry(0.14, 8, 6), m.get('redBeacon'), -W * 0.4, roofY + 8.1, 3.5, { cast: false });
  const dish = new THREE.SphereGeometry(1.1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 3.4);
  k.mesh(dish, m.get('corrugatedWhite'), W * 0.05, roofY + 1.6, -3.2, { rx: -0.9 });
  k.cylinder(0.12, 1.4, W * 0.05, roofY, -3.2, m.get('metalDark'), { segments: 8 });
  // Stair tower: taller, clad in green metal, gives a distinct silhouette.
  k.box(4.2, H + 2.4, 4.6, -W / 2 - 1.8, 0.3, -D / 2 + 3, m.get('claddingGreen'), { collide: true, tile: 2.2 });
  k.box(4.6, 0.3, 5, -W / 2 - 1.8, H + 2.7, -D / 2 + 3, m.get('metalDark'));
  k.box(0.08, 3.5, 1.2, -W / 2 - 3.92, 2.2, -D / 2 + 3, m.get('windowLit'), { cast: false });
  // Entrance canopy with columns and steps.
  k.box(6, 0.35, 3.2, 0, 3.3, D / 2 + 1.6, m.get('concreteDark'));
  for (const s of [-1, 1]) k.cylinder(0.18, 3.0, s * 2.6, 0.3, D / 2 + 2.9, m.get('concretePanel'), { segments: 12, collide: true });
  for (let i = 0; i < 3; i++) k.box(5, 0.15, 0.4, 0, 0.15 * i, D / 2 + 3.4 - i * 0.4, m.get('concrete'), { cast: false });
  k.box(0.25, 0.15, 0.2, 0, 3.1, D / 2 + 2.5, m.get('lampBulb'), { cast: false });
  k.anchor('doorLamp', 0, 3.1, D / 2 + 2.5);
  dressBuilding(k, { width: W, depth: D, roofY: H + 0.3, floorY: 0.3, front: '+z', roofUnits: false, wallLights: true, ladder: false });
  return k.result();
};

/** Three-bay vehicle maintenance garage (front = +Z). Bay 2 open. */
export const buildVehicleGarage: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const bays = 3;
  const bayW = num(p, 'bayWidth', 7);
  const W = bays * bayW;
  const D = num(p, 'depth', 12);
  const Hf = 6.2;
  const Hb = 4.8;
  const t = 0.3;
  k.box(W + 1, 0.3, D + 6, 0, -0.15, 2.5, m.get('concreteDark'), { cast: false, tile: 3 });
  // Back and side walls; mono-pitch roof rising toward the front.
  k.box(W, Hb, t, 0, 0, -D / 2 + t / 2, m.get('claddingSand'), { collide: true, tile: 2.2 });
  for (const s of [-1, 1]) {
    const side = new THREE.Shape();
    side.moveTo(-D / 2, 0);
    side.lineTo(D / 2, 0);
    side.lineTo(D / 2, Hf);
    side.lineTo(-D / 2, Hb);
    side.lineTo(-D / 2, 0);
    const geo = new THREE.ExtrudeGeometry(side, { depth: t, bevelEnabled: false });
    const uv = geo.attributes['uv'] as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2.2, uv.getY(i) / 2.2);
    geo.rotateY(-Math.PI / 2);
    k.mesh(geo, m.get('claddingSand'), s * (W / 2) + (s > 0 ? 0 : t), 0, 0);
    k.collider('box', t / 2, Hf / 2, D / 2, s * (W / 2 - t / 2), Hf / 2, 0);
  }
  const roofPitch = Math.atan2(Hf - Hb, D);
  const roof = k.box(W + 1.2, 0.22, D + 1.4, 0, 0, 0, m.get('metalDark'), { tile: 2 });
  roof.position.set(0, (Hf + Hb) / 2 + 0.15, 0);
  roof.rotation.x = roofPitch;
  const roofSnow = k.box(W + 1.1, 0.2, D + 1.2, 0, 0, 0, m.get('snow'), { cast: false, tile: 3 });
  roofSnow.position.set(0, (Hf + Hb) / 2 + 0.36, 0);
  roofSnow.rotation.x = roofPitch;
  k.collider('box', W / 2, 0.4, D / 2, 0, (Hf + Hb) / 2, 0);
  // Front: piers between bays, header, roller doors.
  for (let i = 0; i <= bays; i++) k.box(0.6, Hf - 0.6, 0.6, -W / 2 + i * bayW, 0, D / 2 - 0.3, m.get('concretePanel'), { collide: true });
  k.box(W + 0.2, 1.0, 0.5, 0, Hf - 1.1, D / 2 - 0.25, m.get('claddingGreen'));
  for (let i = 0; i < bays; i++) {
    const x = -W / 2 + (i + 0.5) * bayW;
    if (i === 1) {
      // Open bay: interior floor, dim back wall and a work lamp.
      k.box(bayW - 0.6, 0.05, D - 0.6, x, 0, 0, m.get('interiorFloor'), { cast: false });
      k.box(bayW - 0.6, Hb - 0.2, 0.05, x, 0, -D / 2 + t + 0.03, m.get('interiorWall'), { cast: false });
      industrialInterior(k, {
        x0: x - bayW / 2 + 0.35, x1: x + bayW / 2 - 0.35, z0: -D / 2 + t + 0.05, z1: D / 2 - 0.6, floorY: 0, height: Hb - 0.2,
        serviceWall: '-z', steamLeak: true,
        signs: [{ text: 'BAY 2', bands: ['#c9a227', '#9c2b20'], x, y: 2.6, z: -D / 2 + t + 0.08, ry: 0, w: 2.4 }],
      });
      k.box(bayW - 0.6, 0.6, 0.4, x, Hf - 1.7, D / 2 - 0.4, m.get('corrugatedGrey')); // rolled-up door
      continue;
    }
    const door = k.box(bayW - 0.6, Hf - 1.6, 0.12, x, 0, D / 2 - 0.35, m.get('corrugatedGrey'), { collide: true });
    door.rotation.z = 0;
    for (let s = 0; s < 6; s++) k.box(bayW - 0.62, 0.04, 0.16, x, 0.6 + s * 0.65, D / 2 - 0.3, m.get('steel'), { cast: false });
  }
  // Interior partitions between bays.
  for (let i = 1; i < bays; i++) k.collider('box', 0.12, Hb / 2, D / 2 - 0.6, -W / 2 + i * bayW, Hb / 2, 0);
  for (let i = 0; i < bays; i++) k.box(0.3, 0.2, 0.2, -W / 2 + (i + 0.5) * bayW, Hf - 0.45, D / 2 + 0.15, m.get('lampBulb'), { cast: false });
  k.anchor('openBay', -W / 2 + 1.5 * bayW, 0, 0);
  dressBuilding(k, { width: W, depth: D, roofY: Hb, front: '+z', roofUnits: false, ladder: true });
  return k.result();
};

/* -------------------------------------------------------------------------- */
/* Pads & equipment                                                           */
/* -------------------------------------------------------------------------- */

const largePadTextures = new WeakMap<MaterialLibrary, THREE.MeshStandardMaterial>();

function largePadMaterial(m: MaterialLibrary): THREE.MeshStandardMaterial {
  let mat = largePadTextures.get(m);
  if (mat) return mat;
  const n = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#5d6166';
  c.fillRect(0, 0, n, n);
  // Concrete slab joints and speckle.
  for (let i = 0; i < 9000; i++) {
    const v = 70 + Math.random() * 50;
    c.fillStyle = `rgba(${v},${v + 2},${v + 5},0.35)`;
    c.fillRect(Math.random() * n, Math.random() * n, 2, 2);
  }
  c.strokeStyle = 'rgba(30,32,35,0.7)';
  c.lineWidth = 3;
  for (let i = 1; i < 6; i++) {
    c.beginPath(); c.moveTo((i * n) / 6, 0); c.lineTo((i * n) / 6, n); c.stroke();
    c.beginPath(); c.moveTo(0, (i * n) / 6); c.lineTo(n, (i * n) / 6); c.stroke();
  }
  // Perimeter border, aiming circle, H and touchdown bars.
  c.strokeStyle = 'rgba(232, 236, 238, 0.92)';
  c.lineWidth = n * 0.018;
  c.strokeRect(n * 0.03, n * 0.03, n * 0.94, n * 0.94);
  c.strokeStyle = 'rgba(226, 190, 64, 0.95)';
  c.lineWidth = n * 0.03;
  c.beginPath(); c.arc(n / 2, n / 2, n * 0.33, 0, Math.PI * 2); c.stroke();
  c.fillStyle = 'rgba(236, 238, 240, 0.95)';
  const w = n * 0.055;
  c.fillRect(n * 0.38, n * 0.33, w, n * 0.34);
  c.fillRect(n * 0.62 - w, n * 0.33, w, n * 0.34);
  c.fillRect(n * 0.38, n * 0.475, n * 0.24, w);
  c.fillStyle = 'rgba(226, 190, 64, 0.9)';
  for (let i = 0; i < 8; i++) c.fillRect(n * 0.09 + i * n * 0.1, n * 0.07, n * 0.05, n * 0.012);
  // Drifted snow streaks across the pad.
  for (let i = 0; i < 220; i++) {
    const x = Math.random() * n;
    const y = Math.random() * n;
    const g = c.createRadialGradient(x, y, 0, x, y, 20 + Math.random() * 70);
    g.addColorStop(0, 'rgba(230,236,244,0.75)');
    g.addColorStop(1, 'rgba(230,236,244,0)');
    c.fillStyle = g;
    c.beginPath(); c.ellipse(x, y, 90, 26, 0.6, 0, Math.PI * 2); c.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  mat = new THREE.MeshStandardMaterial({ map: tex, normalMap: m.textures.concreteNormal, roughness: 0.88 });
  largePadTextures.set(m, mat);
  return mat;
}

/** Large square heavy-lift helipad with edge lights and a windsock. */
export const buildHelipadLarge: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const S = num(p, 'size', 30);
  const slab = new THREE.PlaneGeometry(S, S);
  k.mesh(slab, largePadMaterial(m), 0, 0.06, 0, { rx: -Math.PI / 2, cast: false });
  k.box(S + 1.2, 0.18, S + 1.2, 0, -0.14, 0, m.get('concreteDark'), { cast: false, tile: 3 });
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j <= 6; j++) {
      const t = -S / 2 + (j / 6) * S;
      const [x, z] = i === 0 ? [t, -S / 2 - 0.3] : i === 1 ? [t, S / 2 + 0.3] : i === 2 ? [-S / 2 - 0.3, t] : [S / 2 + 0.3, t];
      k.box(0.22, 0.14, 0.22, x, 0.04, z, m.get('glassLit'), { cast: false });
    }
  }
  // Windsock.
  const wx = S / 2 + 4;
  k.cylinder(0.07, 6, wx, 0, -S / 2, m.get('steel'), { segments: 6 });
  const sock = new THREE.CylinderGeometry(0.35, 0.15, 1.8, 10, 1, true);
  sock.rotateZ(Math.PI / 2);
  k.mesh(sock, m.get('hazard'), wx + 0.9, 5.8, -S / 2);
  return k.result();
};

/** Ground satellite uplink dish on a concrete plinth. */
export const buildSatDish: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const r = num(p, 'radius', 3.2);
  k.box(r * 1.4, 0.6, r * 1.4, 0, -0.2, 0, m.get('concreteDark'), { collide: true });
  k.cylinder(0.35, r * 0.9, 0, 0.4, 0, m.get('steel'), { segments: 10, collide: true });
  const dish = new THREE.SphereGeometry(r, 28, 10, 0, Math.PI * 2, 0, Math.PI / 3.6);
  const mesh = k.mesh(dish, m.get('corrugatedWhite'), 0, r * 0.9 + 0.8, 0, { rx: -0.75 });
  mesh.material = m.get('steel');
  k.mesh(flip(dish), m.get('corrugatedWhite'), 0, r * 0.9 + 0.8, 0, { rx: -0.75 });
  k.cylinder(0.05, r * 0.9, 0, r * 0.9 + 0.8, -r * 0.35, m.get('metalDark'), { segments: 6, rx: -0.75 });
  return k.result();
};

function flip(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.clone();
  const idx = g.index!;
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i + 1);
    idx.setX(i + 1, idx.getX(i + 2));
    idx.setX(i + 2, a);
  }
  const n = g.attributes['normal'] as THREE.BufferAttribute;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return g;
}

/** 8x8 armoured personnel carrier, nose toward local -Z. */
export const buildApc: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const armour = m.get('armour');
  // Side profile extruded across the width: sloped glacis, flat deck, angled rear.
  const prof = new THREE.Shape();
  prof.moveTo(-3.8, 0.55);
  prof.lineTo(-3.85, 1.0);
  prof.lineTo(-3.0, 1.75);
  prof.lineTo(-2.3, 2.05);
  prof.lineTo(3.5, 2.05);
  prof.lineTo(3.85, 1.6);
  prof.lineTo(3.75, 0.6);
  prof.lineTo(-3.8, 0.55);
  const hull = new THREE.ExtrudeGeometry(prof, { depth: 2.6, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1 });
  hull.translate(0, 0, -1.3);
  hull.rotateY(Math.PI / 2); // profile x → local z
  const uv = hull.attributes['uv'] as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2, uv.getY(i) / 2);
  k.mesh(hull, armour, 0, 0, 0);
  // Side skirts/sponsons and stowage bins.
  for (const s of [-1, 1]) {
    k.box(0.25, 0.55, 6.8, s * 1.42, 1.15, 0.1, armour);
    for (const z of [-0.6, 1.2, 2.8]) k.rbox(0.3, 0.45, 1.1, s * 1.65, 1.35, z, m.get('vehicleOlive'), { radius: 0.04 });
  }
  // Eight wheels.
  const tyre = new THREE.CylinderGeometry(0.62, 0.62, 0.48, 18);
  tyre.rotateZ(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(0.3, 0.3, 0.5, 8);
  hub.rotateZ(Math.PI / 2);
  for (const z of [-2.65, -1.4, 0.95, 2.2]) {
    for (const s of [-1, 1]) {
      k.mesh(tyre, m.get('rubber'), s * 1.38, 0.62, z);
      k.mesh(hub, armour, s * 1.4, 0.62, z, { cast: false });
    }
  }
  // Remote weapon station, hatches, periscopes, lights, antennas.
  k.rbox(0.9, 0.5, 1.0, 0.2, 2.05, -0.6, armour, { radius: 0.06 });
  k.cylinder(0.05, 1.2, 0.2, 2.35, -1.6, m.get('metalDark'), { segments: 8, rx: Math.PI / 2 });
  k.box(0.3, 0.25, 0.25, 0.55, 2.4, -0.7, m.get('glass'), { cast: false });
  for (const [x, z] of [[-0.6, -1.4], [-0.6, 1.5], [0.6, 1.5]] as const) k.cylinder(0.35, 0.08, x, 2.05, z, armour, { segments: 12 });
  for (const s of [-1, 1]) {
    k.box(0.24, 0.16, 0.08, s * 0.95, 1.55, -3.55, m.get('glassLit'), { cast: false, rx: -0.6 });
    k.cylinder(0.025, 2.6, s * 1.1, 2.05, 3.2, m.get('metalDark'), { segments: 4 });
  }
  k.snow(2.4, 5.4, 0, 2.08, 0.6, 0.12);
  k.collider('box', 1.55, 1.15, 3.9, 0, 1.15, 0);
  return k.result();
};
