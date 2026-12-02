import * as THREE from 'three';
import { PrefabKit, bool, num, type PrefabBuilder } from '../PrefabKit';
import { dressBuilding, industrialInterior } from './details';

/** Copy of a geometry facing the other way (for visible interior surfaces). */
function flipped(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.clone();
  const index = g.index;
  if (index) {
    const arr = index.array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1]!;
      arr[i + 1] = arr[i + 2]!;
      arr[i + 2] = tmp;
    }
    index.needsUpdate = true;
  }
  const n = g.attributes['normal'] as THREE.BufferAttribute;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return g;
}

/** Quonset-style maintenance hangar. Local -Z is the door end. */
export const buildHangar: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const w = num(p, 'width', 30);
  const L = num(p, 'length', 44);
  const h = num(p, 'height', 13);
  const r = w / 2;
  const m = k.m;

  // Concrete apron slab.
  k.box(w + 6, 0.3, L + 14, 0, -0.2, -5, m.get('concreteDark'), { tile: 4, cast: false });

  // Arched corrugated shell (half cylinder, scaled to height).
  const shell = new THREE.CylinderGeometry(r, r, L, 28, 1, true, -Math.PI / 2, Math.PI);
  const uv = shell.attributes['uv'] as THREE.BufferAttribute;
  // Corrugations follow the arch: the ridge wave runs along the hangar length.
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getY(i) * L) / 2.2, (uv.getX(i) * Math.PI * r) / 2.2);
  shell.rotateX(-Math.PI / 2);
  shell.scale(1, h / r, 1);
  k.mesh(shell, m.get('corrugatedOlive'), 0, 0, 0);
  // Inside faces (seen through the open door): reversed winding + flipped normals.
  k.mesh(flipped(shell), m.get('metalDark'), 0, 0, 0, { cast: false });

  // Snow load on the upper arc.
  const snowArc = new THREE.CylinderGeometry(r + 0.18, r + 0.18, L + 0.3, 28, 1, true, -Math.PI / 3.2, (Math.PI * 2) / 3.2);
  snowArc.rotateX(-Math.PI / 2);
  snowArc.scale(1, (h + 0.2) / (r + 0.18), 1);
  k.mesh(snowArc, m.get('snow'), 0, 0, 0, { cast: false });

  // End walls from a semi-ellipse shape.
  const endShape = new THREE.Shape();
  endShape.moveTo(-r, 0);
  for (let i = 0; i <= 24; i++) {
    const a = Math.PI - (i / 24) * Math.PI;
    endShape.lineTo(Math.cos(a) * r, Math.sin(a) * h);
  }
  endShape.lineTo(-r, 0);
  const back = new THREE.ShapeGeometry(endShape);
  k.mesh(back, m.get('corrugatedGrey'), 0, 0, L / 2, { ry: Math.PI });
  k.mesh(back.clone(), m.get('corrugatedGrey'), 0, 0, L / 2 - 0.05);

  // Front: wall with a large door opening and sliding doors (half open).
  const front = endShape.clone();
  const doorW = w * 0.62;
  const doorH = h * 0.62;
  const hole = new THREE.Path();
  hole.moveTo(-doorW / 2, 0.01);
  hole.lineTo(doorW / 2, 0.01);
  hole.lineTo(doorW / 2, doorH);
  hole.lineTo(-doorW / 2, doorH);
  hole.lineTo(-doorW / 2, 0.01);
  front.holes.push(hole);
  const frontGeo = new THREE.ShapeGeometry(front);
  k.mesh(frontGeo, m.get('corrugatedGrey'), 0, 0, -L / 2);
  k.mesh(frontGeo.clone(), m.get('corrugatedGrey'), 0, 0, -L / 2 + 0.05, { ry: Math.PI });
  k.box(doorW / 2, doorH, 0.25, -doorW * 0.55, 0, -L / 2 - 0.4, m.get('metalPainted'), { collide: true });
  k.box(doorW / 2, doorH, 0.25, doorW * 0.62, 0, -L / 2 - 0.7, m.get('metalPainted'), { collide: true });
  k.box(doorW + 4, 0.5, 0.6, 0, doorH, -L / 2 - 0.55, m.get('metalDark'));
  // Interior gloom + a work lamp so the open door reads as a real space.
  k.box(w * 0.9, 0.05, L * 0.95, 0, 0.0, 0, m.get('interiorFloor'), { cast: false });
  k.box(3, 2.2, 1.4, -r * 0.5, 0, 4, m.get('furnitureMetal'), { collide: true });
  k.box(1.2, 1.1, 2.5, r * 0.45, 0, -2, m.get('furniture'), { collide: true });
  const lamp = k.box(0.6, 0.15, 6, 0, h * 0.82, -L * 0.2, m.get('lampBulb'), { cast: false });
  lamp.castShadow = false;

  // Colliders: shell sides and back (open front keeps the door walk-in space).
  k.collider('box', 0.4, h * 0.45, L / 2, -r + 0.35, h * 0.45, 0);
  k.collider('box', 0.4, h * 0.45, L / 2, r - 0.35, h * 0.45, 0);
  k.collider('box', r, h / 2, 0.3, 0, h / 2, L / 2);
  k.collider('box', (w - doorW) / 4, h / 2, 0.3, -(doorW / 2 + (w - doorW) / 4), h / 2, -L / 2);
  k.collider('box', (w - doorW) / 4, h / 2, 0.3, doorW / 2 + (w - doorW) / 4, h / 2, -L / 2);
  k.collider('box', r * 0.8, 1.5, L / 2, 0, h - 1.5, 0); // roof cap
  // Lean-to workshop on one side.
  k.box(6, 4, 14, r + 2.6, 0, 6, m.get('corrugatedWhite'), { collide: true });
  k.box(7, 0.25, 15, r + 2.8, 4, 6, m.get('metalDark'), { ry: 0, rz: -0.05 });
  k.snow(7, 15, r + 2.8, 4.25, 6);
  k.box(1.4, 1.1, 0.1, r + 5.65, 1.6, 4, m.get('windowLit'), { cast: false });
  k.box(1.4, 1.1, 0.1, r + 5.65, 1.6, 9, m.get('windowLit'), { cast: false });
  return k.result();
};

/** Two-storey concrete base with glazed control cab and antenna. */
export const buildControlTower: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  k.box(11, 0.5, 11, 0, -0.3, 0, m.get('concreteDark'), { tile: 3, cast: false });
  k.box(9, 10, 9, 0, 0, 0, m.get('concrete'), { collide: true, tile: 3 });
  // Window bands.
  for (const side of [-1, 1]) {
    for (let level = 0; level < 2; level++) {
      const y = 1.6 + level * 4.2;
      const lit = (level + side) % 2 === 0;
      k.box(7, 1.3, 0.12, 0, y, side * 4.53, m.get(lit ? 'windowLit' : 'windowDark'), { cast: false });
      k.box(0.12, 1.3, 7, side * 4.53, y, 0, m.get(!lit ? 'windowLit' : 'windowDark'), { cast: false });
    }
  }
  // Door.
  k.box(1.6, 2.4, 0.15, -2, 0, 4.55, m.get('metalDark'));
  k.box(2.6, 0.2, 1.4, -2, 2.6, 5.1, m.get('concreteDark'));
  // Cab.
  k.box(10, 0.4, 10, 0, 10, 0, m.get('concreteDark'));
  k.box(8, 3.4, 8, 0, 10.4, 0, m.get('glassLit'), { collide: true, cast: false });
  for (const [x, z] of [[-4, -4], [4, -4], [4, 4], [-4, 4]] as const) k.box(0.25, 3.4, 0.25, x, 10.4, z, m.get('metalDark'));
  for (const s of [-1, 1]) {
    k.box(10, 1.0, 0.08, 0, 10.4, s * 5, m.get('steel'), { cast: false });
    k.box(0.08, 1.0, 10, s * 5, 10.4, 0, m.get('steel'), { cast: false });
  }
  k.box(9.2, 0.35, 9.2, 0, 13.8, 0, m.get('metalDark'));
  k.snow(9.4, 9.4, 0, 14.15, 0, 0.18);
  k.snow(10, 10, 0, 10.4, 0, 0.06);
  // Antenna mast + beacon + radar dish.
  k.cylinder(0.12, 6, 2.5, 14.15, 2.5, m.get('steel'), { segments: 6 });
  k.mesh(new THREE.SphereGeometry(0.22, 10, 8), m.get('redBeacon'), 2.5, 20.3, 2.5, { cast: false });
  k.mesh(new THREE.SphereGeometry(1.3, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3.2), m.get('steel'), -2.5, 15.6, -2, { rx: -1.1 });
  k.cylinder(0.18, 1.4, -2.5, 14.15, -2, m.get('metalDark'), { segments: 6 });
  return k.result();
};

/**
 * Prefabricated barracks / office. With `enterable`, the shell is built as wall
 * segments around a doorway with a furnished interior, a hinged door and an
 * `intel` anchor on the desk.
 */
export const buildBarracks: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const w = num(p, 'width', 20);
  const d = num(p, 'depth', 9);
  const enterable = bool(p, 'enterable');
  const wallH = 3.2;
  const floorY = 0.32;
  const t = 0.22;
  const wallMat = m.get('corrugatedWhite');

  // Foundation follows terrain: extend footing down to the lowest corner.
  const low = Math.min(ctx.groundY(-w / 2, -d / 2), ctx.groundY(w / 2, -d / 2), ctx.groundY(-w / 2, d / 2), ctx.groundY(w / 2, d / 2), 0);
  k.box(w + 0.4, floorY - low + 0.05, d + 0.4, 0, low - 0.05, 0, m.get('concreteDark'), { collide: true, tile: 3 });

  const doorW = 1.5;
  const doorH = 2.3;
  if (enterable) {
    // Back and sides.
    k.box(w, wallH, t, 0, floorY, -d / 2 + t / 2, wallMat, { collide: true, tile: 2.2 });
    k.box(t, wallH, d, -w / 2 + t / 2, floorY, 0, wallMat, { collide: true, tile: 2.2 });
    k.box(t, wallH, d, w / 2 - t / 2, floorY, 0, wallMat, { collide: true, tile: 2.2 });
    // Front with doorway.
    const sideW = (w - doorW) / 2;
    k.box(sideW, wallH, t, -(doorW / 2 + sideW / 2), floorY, d / 2 - t / 2, wallMat, { collide: true, tile: 2.2 });
    k.box(sideW, wallH, t, doorW / 2 + sideW / 2, floorY, d / 2 - t / 2, wallMat, { collide: true, tile: 2.2 });
    k.box(doorW, wallH - doorH, t, 0, floorY + doorH, d / 2 - t / 2, wallMat, { tile: 2.2 });
    // Interior finish.
    const im = m.get('interiorWall');
    k.box(w - 2 * t - 0.02, 0.04, d - 2 * t - 0.02, 0, floorY, 0, m.get('interiorFloor'), { cast: false });
    k.box(w - 2 * t, 0.06, d - 2 * t, 0, floorY + wallH - 0.06, 0, im, { cast: false });
    k.box(w - 2 * t - 0.1, wallH - 0.1, 0.04, 0, floorY, -d / 2 + t + 0.02, im, { cast: false, receive: true });
    // Partition wall splitting the office.
    k.box(0.15, wallH, d * 0.55, w * 0.12, floorY, -d * 0.225 + 0.05, im, { collide: true });
    // Furniture.
    const deskX = w * 0.3;
    const deskZ = -d / 2 + 1.4;
    k.box(2.2, 0.06, 1.0, deskX, floorY + 0.76, deskZ, m.get('furniture'), { collide: false });
    k.box(2.2, 0.76, 0.05, deskX, floorY, deskZ - 0.45, m.get('furnitureMetal'));
    k.collider('box', 1.1, 0.4, 0.5, deskX, floorY + 0.4, deskZ);
    k.box(0.5, 0.35, 0.04, deskX - 0.5, floorY + 0.82, deskZ - 0.25, m.get('windowLit'), { cast: false }); // monitor
    k.box(0.55, 1.0, 0.5, deskX - 1.6, floorY, deskZ + 0.6, m.get('furnitureMetal'), { collide: true }); // cabinet
    for (let i = 0; i < 3; i++) k.box(1.0, 1.9, 0.45, -w * 0.3 + i * 1.1, floorY, -d / 2 + t + 0.25, m.get('furnitureMetal'), { collide: true });
    k.box(1.6, 0.8, 0.9, -w * 0.15, floorY, d * 0.15, m.get('furniture'), { collide: true }); // map table
    k.box(1.4, 0.02, 0.8, -w * 0.15, floorY + 0.8, d * 0.15, m.get('paper'), { cast: false });
    // Ceiling light panels (emissive, bloom does the rest).
    k.box(1.2, 0.04, 0.5, -w * 0.2, floorY + wallH - 0.1, 0, m.get('lampBulb'), { cast: false });
    k.box(1.2, 0.04, 0.5, w * 0.28, floorY + wallH - 0.1, -0.5, m.get('lampBulb'), { cast: false });
    industrialInterior(k, {
      x0: -w / 2 + t, x1: w / 2 - t, z0: -d / 2 + t, z1: d / 2 - t, floorY, height: wallH, serviceWall: '-z',
      signs: [
        { text: 'OPS - 1', bands: ['#c9a227', '#9c2b20', '#3f7a4e'], x: -w * 0.05, y: floorY + 2.0, z: -d / 2 + t + 0.05, ry: 0, w: 2.2 },
        { text: 'FLIGHT CTRL', bands: ['#c9a227'], x: w / 2 - t - 0.04, y: floorY + 2.1, z: -d * 0.15, ry: -Math.PI / 2, w: 1.8 },
      ],
    });
    k.anchor('intel', deskX + 0.5, floorY + 0.82, deskZ + 0.05);
    k.anchor('interiorLight', 0, floorY + wallH - 0.4, 0);

    // Hinged door: pivot at the doorway edge, swings inward.
    const pivot = k.dynamic(new THREE.Group());
    pivot.position.set(-doorW / 2, floorY, d / 2 - t / 2);
    k.root.add(pivot);
    k.box(doorW - 0.04, doorH - 0.02, 0.07, doorW / 2, 0, 0, m.get('metalDark'), { parent: pivot });
    k.box(0.08, 0.04, 0.1, doorW - 0.25, 1.05, 0.06, m.get('steel'), { parent: pivot, cast: false });
    k.doors.push({
      id: 'door',
      pivot,
      openAngle: -Math.PI * 0.55,
      collider: { shape: 'box', size: new THREE.Vector3(doorW / 2, doorH / 2, 0.08), position: new THREE.Vector3(0, floorY + doorH / 2, d / 2 - t / 2) },
    });
    k.anchor('doorFront', 0, floorY, d / 2 + 0.8);
  } else {
    k.box(w, wallH, d, 0, floorY, 0, wallMat, { collide: true, tile: 2.2 });
    k.box(doorW, doorH, 0.08, 0, floorY, d / 2 + 0.01, m.get('metalDark'));
  }

  // Windows along both long sides.
  const count = Math.floor(w / 4);
  for (let i = 0; i < count; i++) {
    const x = -w / 2 + (i + 0.5) * (w / count);
    if (Math.abs(x) < doorW) continue;
    for (const s of [-1, 1]) {
      const lit = ctx.rng.chance(enterable ? 0.8 : 0.45);
      k.box(1.3, 0.9, 0.06, x, floorY + 1.3, s * (d / 2 + 0.01), m.get(lit ? 'windowLit' : 'windowDark'), { cast: false });
      k.box(1.5, 0.08, 0.2, x, floorY + 1.22, s * (d / 2 + 0.08), m.get('metalDark'), { cast: false });
    }
  }
  // Shallow pitched roof with snow.
  const roofY = floorY + wallH;
  for (const s of [-1, 1]) {
    const slab = k.box(w + 0.8, 0.18, d / 2 + 0.6, 0, 0, 0, m.get('metalDark'), { rx: s * 0.16 });
    slab.position.set(0, roofY + 0.45, s * (d / 4 + 0.15));
    const sn = k.snow(w + 0.7, d / 2 + 0.5, 0, 0, 0, 0.16, { rx: s * 0.16 });
    sn.position.set(0, roofY + 0.6, s * (d / 4 + 0.12));
  }
  k.box(w, 0.5, d, 0, roofY, 0, m.get('metalDark'), { collide: true });
  // Porch: step, canopy and door lamp.
  k.box(doorW + 1.6, 0.16, 1.2, 0, 0, d / 2 + 0.6, m.get('concreteDark'), { cast: false });
  k.box(doorW + 1.2, 0.1, 1.3, 0, floorY + doorH + 0.35, d / 2 + 0.6, m.get('metalDark'));
  k.snow(doorW + 1.1, 1.2, 0, floorY + doorH + 0.45, d / 2 + 0.6, 0.08);
  k.box(0.25, 0.15, 0.2, 0, floorY + doorH + 0.15, d / 2 + 0.12, m.get('lampBulb'), { cast: false });
  k.anchor('doorLamp', 0, floorY + doorH + 0.1, d / 2 + 0.5);
  // Side details: AC unit, pipes, stacked snow against the wall.
  k.box(1.1, 0.8, 0.6, w / 2 - 1.5, floorY + 0.2, -d / 2 - 0.35, m.get('metalPainted'), { collide: true });
  k.cylinder(0.08, wallH + 0.8, -w / 2 + 0.6, floorY, -d / 2 - 0.15, m.get('steel'), { segments: 6 });
  dressBuilding(k, { width: w, depth: d, roofY: roofY + 0.5, floorY, front: '+z', ladder: !enterable, roofUnits: true });
  return k.result();
};

export const buildGuardBooth: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  k.box(2.8, 0.25, 2.8, 0, -0.05, 0, m.get('concreteDark'), { cast: false });
  k.box(2.4, 1.1, 2.4, 0, 0.2, 0, m.get('corrugatedWhite'), { collide: true });
  k.box(2.4, 1.2, 2.4, 0, 1.3, 0, m.get('glassLit'), { collide: true, cast: false });
  for (const [x, z] of [[-1.2, -1.2], [1.2, -1.2], [1.2, 1.2], [-1.2, 1.2]] as const) k.box(0.12, 1.2, 0.12, x, 1.3, z, m.get('metalDark'));
  k.box(3.2, 0.2, 3.2, 0, 2.5, 0, m.get('metalDark'));
  k.snow(3.1, 3.1, 0, 2.7, 0, 0.16);
  k.box(0.25, 0.15, 0.2, 0, 2.3, 1.35, m.get('lampBulb'), { cast: false });
  // Barrier arm across the gate.
  k.box(0.35, 1.0, 0.35, -1.8, 0, 1.5, m.get('metalYellow'), { collide: true });
  k.box(9, 0.12, 0.12, -6.4, 0.95, 1.5, m.get('hazard'), { cast: false });
  return k.result();
};

/** Landmark: enormous concrete submarine pen with arched bays. */
export const buildPenHall: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  k.box(70, 22, 50, 0, -4, 0, m.get('concrete'), { tile: 6 });
  k.box(74, 3, 54, 0, 18, 0, m.get('concreteDark'), { tile: 6 });
  k.snow(74, 54, 0, 21, 0, 0.4);
  for (let i = 0; i < 3; i++) k.box(16, 14, 0.5, -22 + i * 22, -4, -25.2, m.get('windowDark'), { cast: false });
  return k.result();
};
