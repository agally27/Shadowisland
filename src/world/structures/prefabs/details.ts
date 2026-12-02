import * as THREE from 'three';
import type { PrefabKit } from '../PrefabKit';

export interface DressingOptions {
  /** Footprint (prefab-local, centred on the origin). */
  width: number;
  depth: number;
  /** Height of the roof surface above the prefab origin. */
  roofY: number;
  /** Ground floor level. */
  floorY?: number;
  /** Which local side holds the main entrance (kept clear of clutter). */
  front?: '+z' | '-z';
  /** Feature toggles (all on by default). */
  wallLights?: boolean;
  ducts?: boolean;
  pipes?: boolean;
  roofUnits?: boolean;
  ladder?: boolean;
}

/**
 * Exterior dressing shared by all procedural buildings: wall-pack lights with
 * light pools, ventilation louvres, a duct run to a rooftop air handler, vent
 * stacks, down-pipes and a bracketed pipe run, an electrical cabinet with
 * conduit and a roof access ladder. Deterministic per building (kit RNG).
 */
export function dressBuilding(k: PrefabKit, o: DressingOptions): void {
  const m = k.m;
  const rng = k.ctx.rng;
  const W = o.width;
  const D = o.depth;
  const floor = o.floorY ?? 0;
  const front = o.front === '-z' ? -1 : 1;
  const back = -front;
  const steel = m.get('steel');
  const dark = m.get('metalDark');

  if (o.wallLights !== false) {
    // Wall packs at the corners of the long sides (+ one on the back).
    for (const [x, z] of [[-W / 2 + 0.8, front * (D / 2 + 0.06)], [W / 2 - 0.8, front * (D / 2 + 0.06)], [0, back * (D / 2 + 0.06)]] as const) {
      k.box(0.32, 0.22, 0.14, x, floor + 2.9, z, dark, { cast: false });
      k.box(0.26, 0.04, 0.12, x, floor + 2.88, z + Math.sign(z) * 0.02, m.get('lampBulb'), { cast: false });
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), m.lightPool());
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(x, k.ctx.groundY(x, z + Math.sign(z) * 2.5) + 0.06, z + Math.sign(z) * 2.5);
      k.root.add(pool);
      k.anchor(`wallLight${x.toFixed(0)}${z.toFixed(0)}`, x, floor + 2.8, z);
    }
  }
  if (o.ducts !== false) {
    // Louvred intake on one gable and a duct climbing to the roof.
    const side = rng.chance(0.5) ? 1 : -1;
    const x = side * (W / 2 + 0.05);
    k.box(0.1, 0.8, 1.2, x, floor + 1.6, -D * 0.15, dark, { cast: false });
    for (let i = 0; i < 6; i++) k.box(0.14, 0.04, 1.15, x + side * 0.02, floor + 1.65 + i * 0.12, -D * 0.15, steel, { cast: false });
    k.box(0.5, o.roofY - floor - 1.2, 0.5, x + side * 0.3, floor + 1.2, D * 0.2, m.get('corrugatedGrey'));
    k.box(0.5, 0.5, 1.6, x + side * 0.3, o.roofY, D * 0.2 - 0.55, m.get('corrugatedGrey'));
  }
  if (o.pipes !== false) {
    // Down-pipes at the back corners and a bracketed pipe run along the back.
    for (const s of [-1, 1]) k.cylinder(0.06, o.roofY - floor + 0.2, s * (W / 2 - 0.15), 0, back * (D / 2 + 0.12), steel, { segments: 8 });
    const y = floor + 2.2;
    const run = new THREE.CylinderGeometry(0.085, 0.085, W * 0.8, 10);
    run.rotateZ(Math.PI / 2);
    k.mesh(run, m.get('metalYellow'), 0, y, back * (D / 2 + 0.22));
    for (let i = 0; i <= 4; i++) k.box(0.06, 0.18, 0.24, -W * 0.4 + (i * W * 0.8) / 4, y - 0.12, back * (D / 2 + 0.1), dark, { cast: false });
    // Electrical cabinet with conduit to the eaves.
    const ex = W / 2 - 1.6;
    k.box(0.7, 1.0, 0.28, ex, floor + 0.6, back * (D / 2 + 0.15), m.get('metalPainted'), { collide: true });
    k.box(0.08, o.roofY - floor - 1.6, 0.08, ex + 0.2, floor + 1.6, back * (D / 2 + 0.06), steel, { cast: false });
    k.box(0.12, 0.12, 0.02, ex - 0.15, floor + 1.25, back * (D / 2 + 0.3), m.get('redBeacon'), { cast: false });
  }
  if (o.roofUnits !== false) {
    // Rooftop air handler with fan housing, plus vent stacks.
    const ux = -W * 0.22;
    k.box(2.2, 1.1, 1.4, ux, o.roofY, -D * 0.1, m.get('metalPainted'));
    k.cylinder(0.45, 0.12, ux + 0.45, o.roofY + 1.1, -D * 0.1, dark, { segments: 16 });
    k.cylinder(0.42, 0.02, ux + 0.45, o.roofY + 1.22, -D * 0.1, steel, { segments: 16, cast: false });
    for (let i = 0; i < 2; i++) {
      const sx = W * (0.12 + i * 0.18);
      k.cylinder(0.12, 0.9, sx, o.roofY, D * 0.15, steel, { segments: 10 });
      k.cylinder(0.2, 0.08, sx, o.roofY + 0.9, D * 0.15, dark, { segments: 10, rTop: 0.05 });
    }
  }
  if (o.ladder !== false) {
    const lx = -W / 2 + 1.2;
    const lz = back * (D / 2 + 0.25);
    const h = o.roofY - floor + 0.9;
    for (const s of [-0.22, 0.22]) k.box(0.05, h, 0.05, lx + s, floor, lz, steel, { cast: false });
    for (let i = 0; i < Math.floor(h / 0.3); i++) k.box(0.44, 0.03, 0.03, lx, floor + 0.3 + i * 0.3, lz, steel, { cast: false });
  }
}

export interface InteriorOptions {
  /** Room interior bounds (prefab-local). */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  floorY: number;
  height: number;
  /** Wall carrying the pipe run and cable tray. */
  serviceWall: '-z' | '+z';
  signs?: Array<{ text: string; bands?: string[]; x: number; y: number; z: number; ry: number; w?: number }>;
  /** Anchor a steam leak at the valve. */
  steamLeak?: boolean;
}

/**
 * Industrial interior dressing: green epoxy floor with a safety line, a red
 * flanged pipe run with a valve drop, a ladder cable tray with cables,
 * fluorescent tube fittings and stencilled signage.
 */
export function industrialInterior(k: PrefabKit, o: InteriorOptions): void {
  const m = k.m;
  const w = o.x1 - o.x0;
  const d = o.z1 - o.z0;
  const cx = (o.x0 + o.x1) / 2;
  const cz = (o.z0 + o.z1) / 2;
  const top = o.floorY + o.height;
  k.box(w - 0.06, 0.012, d - 0.06, cx, o.floorY + 0.045, cz, m.get('epoxyGreen'), { cast: false });
  k.box(w - 0.5, 0.014, 0.08, cx, o.floorY + 0.05, o.z0 + 0.45, m.get('signYellow'), { cast: false });
  const wallZ = o.serviceWall === '-z' ? o.z0 + 0.18 : o.z1 - 0.18;
  const s = o.serviceWall === '-z' ? 1 : -1;
  // Pipe run with flanges and brackets just under the ceiling.
  const pipe = new THREE.CylinderGeometry(0.07, 0.07, w - 0.3, 10);
  pipe.rotateZ(Math.PI / 2);
  k.mesh(pipe, m.get('pipeRed'), cx, top - 0.35, wallZ, { cast: false });
  for (let x = o.x0 + 0.5; x < o.x1 - 0.3; x += 1.4) {
    const f = new THREE.CylinderGeometry(0.1, 0.1, 0.05, 10);
    f.rotateZ(Math.PI / 2);
    k.mesh(f, m.get('pipeRed'), x, top - 0.35, wallZ, { cast: false });
    k.box(0.05, 0.3, 0.05, x + 0.3, top - 0.32, wallZ + s * 0.02, m.get('metalDark'), { cast: false });
  }
  // Valve drop with a hand wheel near one end.
  const vx = o.x0 + 0.7;
  k.cylinder(0.06, 1.35, vx, top - 1.7, wallZ, m.get('pipeRed'), { segments: 10, cast: false });
  k.mesh(new THREE.TorusGeometry(0.13, 0.018, 6, 14), m.get('pipeRed'), vx, top - 1.25, wallZ + s * 0.12, { cast: false });
  k.box(0.03, 0.03, 0.14, vx, top - 1.25, wallZ + s * 0.06, m.get('steel'), { cast: false });
  if (o.steamLeak) k.anchor('steam', vx + 0.12, top - 1.5, wallZ + s * 0.1);
  // Ladder cable tray with cables.
  const trayZ = wallZ + s * 0.45;
  for (const dz of [-0.16, 0.16]) k.box(w - 0.4, 0.05, 0.02, cx, top - 0.2, trayZ + dz, m.get('steel'), { cast: false });
  for (let x = o.x0 + 0.3; x < o.x1 - 0.3; x += 0.45) k.box(0.02, 0.015, 0.32, x, top - 0.21, trayZ, m.get('steel'), { cast: false });
  for (const dz of [-0.08, 0, 0.08]) {
    const cable = new THREE.CylinderGeometry(0.018, 0.018, w - 0.45, 6);
    cable.rotateZ(Math.PI / 2);
    k.mesh(cable, m.get('rubber'), cx, top - 0.18, trayZ + dz, { cast: false });
  }
  // Fluorescent tube fittings down the room.
  for (let x = o.x0 + 1.2; x < o.x1 - 0.8; x += 2.6) {
    k.box(1.25, 0.06, 0.16, x, top - 0.1, cz, m.get('metalDark'), { cast: false });
    k.box(1.15, 0.03, 0.06, x, top - 0.135, cz, m.get('fluoro'), { cast: false });
  }
  for (const sg of o.signs ?? []) {
    const sw = sg.w ?? 1.8;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(sw, sw / 2), m.stencil(sg.text, sg.bands ?? []));
    plane.position.set(sg.x, sg.y, sg.z);
    plane.rotation.y = sg.ry;
    k.root.add(plane);
  }
}
