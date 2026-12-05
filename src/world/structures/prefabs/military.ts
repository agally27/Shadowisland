import * as THREE from 'three';
import { PrefabKit, num, type PrefabBuilder } from '../PrefabKit';
import { lightConeGeometry } from '../../../rendering/geometry';

/** Steel watchtower with an enclosed cabin and a searchlight mount anchor. */
export const buildWatchtower: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const H = 8.5;
  const s = 1.7;
  for (const [x, z] of [[-s, -s], [s, -s], [s, s], [-s, s]] as const) {
    const leg = k.box(0.22, H + 0.6, 0.22, x * 1.08, -0.3, z * 1.08, m.get('metalDark'), { collide: true });
    leg.rotation.set(z * 0.02, 0, -x * 0.02);
    k.box(0.7, 0.3, 0.7, x * 1.08, -0.25, z * 1.08, m.get('concreteDark'), { cast: false });
  }
  // Cross bracing on each face at three levels.
  for (let level = 0; level < 3; level++) {
    const y = 1.4 + level * 2.6;
    for (const [x, z, ry] of [[0, -s, 0], [0, s, 0], [-s, 0, Math.PI / 2], [s, 0, Math.PI / 2]] as const) {
      const brace = k.box(s * 2.6, 0.1, 0.1, x * 1.05, y, z * 1.05, m.get('metalDark'), { ry, cast: true });
      brace.rotation.z = 0.7;
      const brace2 = k.box(s * 2.6, 0.1, 0.1, x * 1.05, y, z * 1.05, m.get('metalDark'), { ry });
      brace2.rotation.z = -0.7;
    }
  }
  // Platform, half walls, roof.
  k.box(4.4, 0.25, 4.4, 0, H, 0, m.get('metalDark'));
  for (const [x, z, w, d] of [[0, -2.15, 4.4, 0.1], [0, 2.15, 4.4, 0.1], [-2.15, 0, 0.1, 4.4], [2.15, 0, 0.1, 4.4]] as const) {
    k.box(w, 1.15, d, x, H + 0.25, z, m.get('corrugatedOlive'));
  }
  for (const [x, z] of [[-2.1, -2.1], [2.1, -2.1], [2.1, 2.1], [-2.1, 2.1]] as const) k.box(0.12, 2.3, 0.12, x, H + 0.25, z, m.get('metalDark'));
  const roof = k.box(5, 0.18, 5, 0, H + 2.55, 0, m.get('metalDark'));
  roof.rotation.x = 0.05;
  k.snow(4.9, 4.9, 0, H + 2.73, 0, 0.2);
  k.snow(4.2, 4.2, 0, H + 0.25, 0, 0.05);
  k.mesh(new THREE.SphereGeometry(0.16, 8, 6), m.get('redBeacon'), 0, H + 3.05, 0, { cast: false });
  // Ladder.
  k.box(0.06, H, 0.06, -0.35, 0, s + 0.45, m.get('steel'));
  k.box(0.06, H, 0.06, 0.35, 0, s + 0.45, m.get('steel'));
  for (let i = 0; i < 24; i++) k.box(0.7, 0.04, 0.04, 0, 0.3 + i * 0.34, s + 0.45, m.get('steel'), { cast: false });
  // Searchlight mount on the front rail (local -Z faces "outward").
  k.anchor('searchlight', 0, H + 1.65, -2.3);
  return k.result();
};

/** Chain-link fence from (0,0) to (toX,toZ) in parent-local space, following terrain. */
export const buildFence: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const toX = num(p, 'toX', 10) - num(p, '__x', 0);
  const toZ = num(p, 'toZ', 0) - num(p, '__z', 0);
  const height = num(p, 'height', 3);
  const len = Math.hypot(toX, toZ);
  const spans = Math.max(1, Math.round(len / 3));
  const dirX = toX / len;
  const dirZ = toZ / len;
  const yaw = Math.atan2(-dirZ, dirX);
  const linkMat = m.get('chainLink');
  linkMat.alphaToCoverage = true;
  let groupStart = 0;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i <= spans; i++) {
    const t = (i / spans) * len;
    const x = dirX * t;
    const z = dirZ * t;
    const y = ctx.groundY(x, z);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    k.cylinder(0.05, height + 0.6, x, y - 0.5, z, m.get('steel'), { segments: 6 });
    // Warning sign every few posts, facing outward.
    if (i % 5 === 2 && i < spans) {
      const sign = k.box(0.6, 0.42, 0.03, x + Math.sin(yaw) * 0.08, y + 1.3, z + Math.cos(yaw) * 0.08, m.get('signYellow'), { ry: yaw, cast: false });
      sign.rotation.y = yaw;
      const stripe = k.box(0.62, 0.08, 0.035, x + Math.sin(yaw) * 0.09, y + 1.48, z + Math.cos(yaw) * 0.09, m.get('hazard'), { ry: yaw, cast: false });
      stripe.rotation.y = yaw;
    }
    // Outrigger arm carrying barbed wire.
    const arm = k.box(0.05, 0.6, 0.05, x, y + height, z, m.get('steel'), { cast: false });
    arm.rotation.set(Math.cos(yaw) * 0.6, 0, Math.sin(yaw) * 0.6);
    if (i < spans) {
      const t2 = ((i + 1) / spans) * len;
      const x2 = dirX * t2;
      const z2 = dirZ * t2;
      const y2 = ctx.groundY(x2, z2);
      const spanLen = t2 - t;
      const midY = Math.min(y, y2);
      const panel = new THREE.PlaneGeometry(spanLen, height + Math.abs(y2 - y) * 0.5);
      const uv = panel.attributes['uv'] as THREE.BufferAttribute;
      for (let v = 0; v < uv.count; v++) uv.setXY(v, (uv.getX(v) * spanLen) / 0.16, (uv.getY(v) * height) / 0.16);
      k.mesh(panel, linkMat, (x + x2) / 2, midY + height / 2 + 0.05, (z + z2) / 2, { ry: yaw, cast: true, receive: false });
      // Top rail and snow drift along the base.
      const rail = k.box(spanLen, 0.05, 0.05, (x + x2) / 2, midY + height, (z + z2) / 2, m.get('steel'), { ry: yaw, cast: false });
      rail.rotation.y = yaw;
      for (const wy of [0.25, 0.45]) {
        const wire = k.box(spanLen, 0.015, 0.015, (x + x2) / 2, midY + height + wy, (z + z2) / 2, m.get('metalDark'), { ry: yaw, cast: false });
        wire.position.x += Math.sin(yaw) * wy * 0.6;
        wire.position.z += Math.cos(yaw) * wy * 0.6;
      }
      const drift = k.box(spanLen, 0.35, 0.7, (x + x2) / 2, midY - 0.2, (z + z2) / 2, m.get('snow'), { ry: yaw, cast: false });
      drift.rotation.x = 0.0;
    }
    // Collider every 4 spans (and at the end).
    if ((i > 0 && i % 4 === 0) || i === spans) {
      const a = (groupStart / spans) * len;
      const b = (i / spans) * len;
      const cx = dirX * ((a + b) / 2);
      const cz = dirZ * ((a + b) / 2);
      const hh = (height + (maxY - minY) + 1) / 2;
      k.collider('box', (b - a) / 2, hh, 0.12, cx, minY - 0.5 + hh, cz, yaw).barrier = true;
      groupStart = i;
      minY = Infinity;
      maxY = -Infinity;
      const yy = ctx.groundY(dirX * b, dirZ * b);
      minY = maxY = yy;
    }
  }
  return k.result();
};

/** Concrete jersey barrier (extruded safety-shape profile). */
export const buildJerseyBarrier: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const shape = new THREE.Shape();
  shape.moveTo(-0.3, 0);
  shape.lineTo(0.3, 0);
  shape.lineTo(0.26, 0.25);
  shape.lineTo(0.1, 0.4);
  shape.lineTo(0.08, 0.82);
  shape.lineTo(-0.08, 0.82);
  shape.lineTo(-0.1, 0.4);
  shape.lineTo(-0.26, 0.25);
  shape.lineTo(-0.3, 0);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false });
  geo.translate(0, 0, -1.5);
  geo.rotateY(Math.PI / 2);
  const uv = geo.attributes['uv'] as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2, uv.getY(i) / 2);
  for (const [dx, dz] of [[-1.55, 0], [1.55, 0]] as const) {
    k.mesh(geo, k.m.get('concrete'), dx, 0, dz);
    k.snow(2.9, 0.18, dx, 0.82, dz, 0.07);
  }
  k.collider('box', 3.1, 0.45, 0.3, 0, 0.45, 0);
  return k.result();
};

/** Road lamp with emissive head and a faked additive light pool. */
export const buildLampPost: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  k.cylinder(0.25, 0.4, 0, -0.1, 0, m.get('concreteDark'), { segments: 8, collide: false });
  k.cylinder(0.08, 7.2, 0, 0, 0, m.get('metalDark'), { rTop: 0.06, segments: 8 });
  k.collider('cylinder', 0.15, 3.6, 0, 0, 3.6, 0);
  k.box(1.6, 0.08, 0.08, 0.75, 7.0, 0, m.get('metalDark'));
  k.box(0.6, 0.18, 0.35, 1.45, 6.85, 0, m.get('metalDark'));
  k.box(0.5, 0.05, 0.28, 1.45, 6.82, 0, m.get('lampBulb'), { cast: false });
  k.snow(0.62, 0.36, 1.45, 7.03, 0, 0.06);
  // Static (batched): night on/off toggles the shared material's visibility.
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(13, 13), m.lightPool());
  pool.castShadow = false;
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(1.45, ctx.groundY(1.45, 0) + 0.06, 0);
  pool.renderOrder = 2;
  k.root.add(pool);
  const cone = new THREE.Mesh(lightConeGeometry(6.8, 3.4, 0.22), m.lightCone());
  cone.position.set(1.45, 6.8, 0);
  k.root.add(cone);
  k.anchor('lamp', 1.45, 6.75, 0);
  return k.result();
};

/** Tapered lattice communications mast with beacons and dishes. */
export const buildCommsMast: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  const H = num(p, 'height', 24);
  const base = Math.max(1.2, H * 0.06);
  const legs = 3;
  for (let i = 0; i < legs; i++) {
    const a = (i / legs) * Math.PI * 2;
    const x0 = Math.cos(a) * base;
    const z0 = Math.sin(a) * base;
    const leg = new THREE.CylinderGeometry(0.05, 0.08, H, 5);
    leg.translate(0, H / 2, 0);
    const mesh = k.mesh(leg, m.get('steel'), x0, 0, z0);
    mesh.rotation.set(Math.sin(a) * Math.atan(base * 0.8 / H), 0, -Math.cos(a) * Math.atan(base * 0.8 / H));
    k.collider('cylinder', 0.15, H / 4, 0, x0, H / 4, z0);
  }
  const levels = Math.floor(H / 2.5);
  for (let l = 1; l < levels; l++) {
    const y = l * 2.5;
    const r = base * (1 - (y / H) * 0.8);
    const ring = new THREE.TorusGeometry(r, 0.03, 3, legs);
    k.mesh(ring, m.get('steel'), 0, y, 0, { rx: Math.PI / 2, cast: false });
  }
  k.mesh(new THREE.SphereGeometry(0.2, 8, 6), m.get('redBeacon'), 0, H + 0.2, 0, { cast: false });
  k.mesh(new THREE.SphereGeometry(0.15, 8, 6), m.get('redBeacon'), 0, H * 0.55, base * 0.5, { cast: false });
  k.mesh(new THREE.SphereGeometry(0.9, 14, 6, 0, Math.PI * 2, 0, Math.PI / 3), m.get('corrugatedWhite'), base * 0.4, H * 0.7, 0, { rz: -1.3 });
  k.mesh(new THREE.SphereGeometry(0.7, 14, 6, 0, Math.PI * 2, 0, Math.PI / 3), m.get('corrugatedWhite'), -base * 0.3, H * 0.62, 0.3, { rz: 1.2, ry: 0.6 });
  k.box(1.8, 1.6, 1.2, base + 1.4, 0, 0, m.get('corrugatedGrey'), { collide: true });
  k.snow(1.9, 1.3, base + 1.4, 1.6, 0, 0.1);
  return k.result();
};

export const buildRadome: PrefabBuilder = (ctx, p) => {
  const k = new PrefabKit(ctx);
  const r = num(p, 'radius', 10);
  k.cylinder(r * 0.8, r * 0.5, 0, -0.5, 0, k.m.get('concrete'), { segments: 24, collide: true, tile: 3 });
  const dome = new THREE.SphereGeometry(r, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.62);
  k.mesh(dome, k.m.get('corrugatedWhite'), 0, r * 0.5 + r * 0.35, 0);
  k.collider('cylinder', r, r * 0.7, 0, 0, r, 0);
  return k.result();
};

/** Landmark: dockside jib crane. */
export const buildCrane: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  for (const [x, z] of [[-3, -3], [3, -3], [3, 3], [-3, 3]] as const) k.box(0.8, 26, 0.8, x, 0, z, m.get('metalYellow'));
  k.box(8, 4, 8, 0, 26, 0, m.get('metalYellow'));
  k.box(4, 3, 4, 0, 30, 0, m.get('corrugatedGrey'));
  k.box(48, 1.4, 1.4, 14, 31, 0, m.get('metalYellow'));
  k.box(14, 1.2, 1.2, -9, 31, 0, m.get('metalYellow'));
  k.box(4, 3, 3, -14, 28, 0, m.get('concreteDark'));
  k.box(0.1, 16, 0.1, 30, 15, 0, m.get('steel'), { cast: false });
  k.mesh(new THREE.SphereGeometry(0.4, 8, 6), m.get('redBeacon'), 38, 32, 0, { cast: false });
  k.snow(48, 1.5, 14, 31.7, 0, 0.1);
  return k.result();
};

export const buildGenerator: PrefabBuilder = (ctx) => {
  const k = new PrefabKit(ctx);
  const m = k.m;
  k.box(4.4, 0.25, 2.4, 0, -0.05, 0, m.get('concreteDark'), { cast: false });
  k.box(4, 1.9, 2, 0, 0.2, 0, m.get('metalPainted'), { collide: true });
  k.box(3.6, 0.9, 0.05, 0, 0.6, 1.03, m.get('metalDark'), { cast: false });
  k.cylinder(0.12, 1.4, 1.5, 2.1, -0.5, m.get('steel'), { segments: 8 });
  k.anchor('steam', 1.5, 3.55, -0.5);
  k.snow(4, 2, 0, 2.1, 0, 0.12);
  k.mesh(new THREE.SphereGeometry(0.08, 6, 4), m.get('redBeacon'), -1.7, 1.8, 1.03, { cast: false });
  return k.result();
};
