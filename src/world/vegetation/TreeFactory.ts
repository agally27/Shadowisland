import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SeededRandom } from '../../utils/random';

/**
 * Procedural snow-laden conifer generator. Produces merged, vertex-coloured
 * geometry (needles + snow load + trunk) per variant and LOD so trees render
 * as a single instanced draw call per cell/variant/LOD.
 */
const NEEDLE_DARK = new THREE.Color(0.035, 0.07, 0.055);
const NEEDLE_LIGHT = new THREE.Color(0.07, 0.12, 0.085);
const SNOW = new THREE.Color(0.86, 0.9, 0.96);
export const TREE_SNOW_COLOR = SNOW;
const TRUNK = new THREE.Color(0.16, 0.11, 0.08);

function paint(geo: THREE.BufferGeometry, fn: (y: number, ny: number, i: number) => THREE.Color): void {
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  const nor = geo.attributes['normal'] as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const c = fn(pos.getY(i), nor.getY(i), i);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function stripToCommon(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const name of Object.keys(g.attributes)) {
    if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
  }
  return g;
}

export function createPineGeometry(seed: number, detail: 'high' | 'low'): THREE.BufferGeometry {
  const rng = new SeededRandom(seed);
  const parts: THREE.BufferGeometry[] = [];
  const height = 1; // unit height, scaled per instance
  const radial = detail === 'high' ? 8 : 5;
  const tiers = detail === 'high' ? 6 + rng.int(0, 2) : 3;

  const trunk = new THREE.CylinderGeometry(0.012, 0.026, height * 0.35, detail === 'high' ? 6 : 4);
  trunk.translate(0, height * 0.175, 0);
  paint(trunk, () => TRUNK);
  parts.push(stripToCommon(trunk));

  const tmp = new THREE.Color();
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1 || 1);
    const baseY = height * (0.12 + f * 0.7);
    const tierH = height * (0.34 - f * 0.14);
    const radius = height * (0.27 - f * 0.2) * (0.9 + rng.next() * 0.2);
    const cone = new THREE.ConeGeometry(radius, tierH, radial, 1, true);
    const pos = cone.attributes['position'] as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const atRim = y < -tierH * 0.45;
      // Droop and jag the lower rim so branches look irregular.
      const jag = atRim ? 1 + (rng.next() - 0.5) * 0.35 : 1;
      pos.setXYZ(i, x * jag, y - (atRim ? rng.next() * tierH * 0.18 : 0), z * jag);
    }
    cone.computeVertexNormals();
    cone.rotateY(rng.next() * Math.PI);
    cone.translate(0, baseY + tierH / 2, 0);
    // Snow on upward-facing upper surfaces; darker needles in the interior.
    paint(cone, (y, ny) => {
      const local = (y - baseY) / tierH;
      tmp.copy(NEEDLE_DARK).lerp(NEEDLE_LIGHT, local);
      const snow = Math.max(0, Math.min(1, (ny - 0.25) * 2.2)) * (0.55 + local * 0.5);
      return tmp.lerp(SNOW, Math.min(1, snow));
    });
    parts.push(stripToCommon(cone));
  }
  const merged = mergeGeometries(parts, false)!;
  merged.computeBoundingSphere();
  return merged;
}

/** Low boulder with snow cap. */
export function createRockGeometry(seed: number): THREE.BufferGeometry {
  const rng = new SeededRandom(seed);
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  const offsets = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let k = offsets.get(key);
    if (k === undefined) {
      k = 0.75 + rng.next() * 0.45;
      offsets.set(key, k);
    }
    const y = pos.getY(i);
    pos.setXYZ(i, pos.getX(i) * k * 1.3, (y < 0 ? y * 0.4 : y * 0.75) * k, pos.getZ(i) * k);
  }
  geo.computeVertexNormals();
  // Vertex colour multiplies the rock albedo texture; values > 1 brighten the
  // upward-facing faces to a snow cap.
  const tmp = new THREE.Color();
  const snowCap = new THREE.Color(3.2, 3.3, 3.5);
  paint(geo, (_y, ny) => tmp.setRGB(1, 1, 1).lerp(snowCap, Math.min(1, Math.max(0, (ny - 0.55) * 2.2))));
  return geo;
}
