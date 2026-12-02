import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { SeededRandom } from '../../utils/random';

/**
 * Procedural snow-laden conifer generator. Produces merged, vertex-coloured
 * geometry (needles + snow load + trunk) per variant and LOD so trees render
 * as a single instanced draw call per cell/variant/LOD.
 */
const NEEDLE_DARK = new THREE.Color(0.03, 0.06, 0.045);
const NEEDLE_LIGHT = new THREE.Color(0.06, 0.105, 0.075);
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

export interface PineGeometry {
  /** Opaque trunk + inner foliage mass (vertex coloured). */
  core: THREE.BufferGeometry;
  /** Alpha-tested branch cards (uv + vertex colour); null for low LOD. */
  cards: THREE.BufferGeometry | null;
}

/**
 * Snow-laden spruce: a dark inner foliage mass for silhouette density plus
 * whorls of drooping, alpha-tested branch cards textured with procedurally
 * drawn needles and snow clumps. Low LOD is cones only.
 */
export function createPineGeometry(seed: number, detail: 'high' | 'low'): PineGeometry {
  const rng = new SeededRandom(seed);
  const parts: THREE.BufferGeometry[] = [];
  const height = 1; // unit height, scaled per instance
  const radial = detail === 'high' ? 9 : 5;
  const tiers = detail === 'high' ? 7 + rng.int(0, 2) : 3;
  const coreScale = detail === 'high' ? 0.72 : 1;

  const trunk = new THREE.CylinderGeometry(0.01, 0.026, height * 0.4, detail === 'high' ? 6 : 4);
  trunk.translate(0, height * 0.2, 0);
  paint(trunk, () => TRUNK);
  parts.push(stripToCommon(trunk));

  const tmp = new THREE.Color();
  const tierInfo: Array<{ y: number; h: number; r: number }> = [];
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1 || 1);
    const baseY = height * (0.1 + f * 0.72);
    const tierH = height * (0.32 - f * 0.13);
    const radius = height * (0.28 - f * 0.21) * (0.9 + rng.next() * 0.2);
    tierInfo.push({ y: baseY, h: tierH, r: radius });
    const cone = new THREE.ConeGeometry(radius * coreScale, tierH, radial, detail === 'high' ? 2 : 1, true);
    const pos = cone.attributes['position'] as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const atRim = y < -tierH * 0.45;
      const jag = 1 + (rng.next() - 0.5) * (atRim ? 0.4 : 0.15);
      pos.setXYZ(i, x * jag, y - (atRim ? rng.next() * tierH * 0.2 : 0), z * jag);
    }
    cone.computeVertexNormals();
    cone.rotateY(rng.next() * Math.PI);
    cone.translate(0, baseY + tierH / 2, 0);
    paint(cone, (y, ny) => {
      const local = (y - baseY) / tierH;
      tmp.copy(NEEDLE_DARK).lerp(NEEDLE_LIGHT, local * 0.6);
      const snow = Math.max(0, Math.min(1, (ny - 0.3) * 2.2)) * (0.45 + local * 0.5) * (detail === 'high' ? 0.75 : 1.1);
      return tmp.lerp(SNOW, Math.min(1, snow));
    });
    parts.push(stripToCommon(cone));
  }
  const core = mergeGeometries(parts, false)!;
  core.computeBoundingSphere();
  if (detail === 'low') return { core, cards: null };

  // Branch whorls: horizontal-ish cards radiating from the trunk, drooping.
  const cards: THREE.BufferGeometry[] = [];
  tierInfo.forEach((tier, ti) => {
    const count = Math.max(4, Math.round(8 - ti * 0.6));
    const offset = rng.next() * Math.PI * 2;
    for (let c = 0; c < count; c++) {
      const len = tier.r * (1.05 + rng.next() * 0.3);
      const width = Math.max(0.06, tier.r * 0.85);
      const card = new THREE.PlaneGeometry(len, width, 2, 1);
      card.rotateX(-Math.PI / 2);
      card.translate(len / 2, 0, 0);
      // Droop increases toward the tip (bend the outer vertices down).
      const pos = card.attributes['position'] as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i) / len;
        pos.setY(i, pos.getY(i) - u * u * len * (0.35 + rng.next() * 0.1) - u * len * 0.15);
      }
      card.computeVertexNormals();
      card.rotateY(offset + (c / count) * Math.PI * 2 + (rng.next() - 0.5) * 0.4);
      card.translate(0, tier.y + tier.h * (0.55 + rng.next() * 0.2), 0);
      // Darker toward the trunk (self-occlusion).
      const uv = card.attributes['uv'] as THREE.BufferAttribute;
      const colors = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const u = uv.getX(i);
        const v = 0.55 + u * 0.5;
        colors.set([v, v, v], i * 3);
      }
      card.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      cards.push(card);
    }
  });
  const cardGeo = mergeGeometries(cards, false)!;
  cardGeo.computeBoundingSphere();
  return { core, cards: cardGeo };
}

let branchTexture: THREE.Texture | null = null;

/** Procedurally painted spruce branch with snow clumps (alpha). */
export function getBranchTexture(): THREE.Texture {
  if (branchTexture) return branchTexture;
  const W = 256;
  const H = 128;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!;
  const rng = new SeededRandom(4242);
  c.clearRect(0, 0, W, H);
  c.lineCap = 'round';
  // Main stem along U; side twigs; dense needles tapering to the tip.
  const stem = (x0: number, y0: number, x1: number, y1: number, w: number) => {
    c.strokeStyle = '#2b2119';
    c.lineWidth = w;
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
  };
  stem(0, H / 2, W * 0.97, H / 2 + 2, 3);
  const twigs: Array<[number, number, number, number]> = [];
  for (let i = 0; i < 14; i++) {
    const x = (i / 14) * W * 0.9 + 6;
    const side = i % 2 === 0 ? -1 : 1;
    const span = (H / 2 - 6) * (1 - x / W) * (0.8 + rng.next() * 0.3);
    const x1 = x + span * 0.7;
    const y1 = H / 2 + side * span;
    stem(x, H / 2, x1, y1, 1.5);
    twigs.push([x, H / 2, x1, y1]);
  }
  const needle = (x: number, y: number, a: number, l: number) => {
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
  };
  for (const [x0, y0, x1, y1] of [[0, H / 2, W * 0.97, H / 2] as [number, number, number, number], ...twigs]) {
    const steps = Math.hypot(x1 - x0, y1 - y0) / 1.6;
    const dir = Math.atan2(y1 - y0, x1 - x0);
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t;
      const taper = 1 - (x / W) * 0.6;
      for (const side of [-1, 1]) {
        const g = 40 + rng.next() * 35;
        c.strokeStyle = `rgb(${g * 0.45},${g},${g * 0.62})`;
        c.lineWidth = 2;
        needle(x, y, dir + side * (0.9 + rng.next() * 0.4), (7 + rng.next() * 5) * taper);
      }
    }
  }
  // Snow clumps resting on top of the branch.
  // Elongated drifts lying along the stem and twigs, not round blobs.
  c.globalAlpha = 0.85;
  for (let i = 0; i < 70; i++) {
    const x = rng.range(4, W * 0.9);
    const spread = (H / 2) * (1 - x / W) * 0.75;
    const y = H / 2 + rng.range(-spread, spread);
    const r = rng.range(3, 7) * (1 - (x / W) * 0.4);
    c.save();
    c.translate(x, y);
    c.rotate(rng.range(-0.35, 0.35) + (y > H / 2 ? 0.5 : -0.5) * (1 - x / W));
    c.scale(3.2, 1);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, 'rgba(236,241,248,0.95)');
    g.addColorStop(0.6, 'rgba(222,230,240,0.7)');
    g.addColorStop(1, 'rgba(222,230,240,0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
    c.restore();
  }
  c.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  branchTexture = tex;
  return tex;
}

/** Low boulder with snow cap. */
export function createRockGeometry(seed: number): THREE.BufferGeometry {
  const rng = new SeededRandom(seed);
  // Indexed (shared vertices) so the displaced boulder shades smoothly.
  const geo = mergeVertices(new THREE.IcosahedronGeometry(1, 2).deleteAttribute('normal').deleteAttribute('uv'));
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  const offsets = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let k = offsets.get(key);
    if (k === undefined) {
      // Two-scale lumpiness: broad shape plus small facets of fractured rock.
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      k = 0.82 + Math.sin(px * 2.1 + pz * 1.3 + seed) * 0.12 + Math.sin(py * 5.3 + px * 4.1) * 0.05 + rng.next() * 0.08;
      offsets.set(key, k);
    }
    const y = pos.getY(i);
    pos.setXYZ(i, pos.getX(i) * k * 1.3, (y < 0 ? y * 0.4 : y * 0.75) * k, pos.getZ(i) * k);
  }
  geo.computeVertexNormals();
  // Spherical UVs for the rock albedo/normal textures.
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uvs[i * 2] = (Math.atan2(pos.getZ(i), pos.getX(i)) / (Math.PI * 2) + 0.5) * 3;
    uvs[i * 2 + 1] = pos.getY(i) * 1.5;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  // Vertex colour multiplies the rock albedo texture; values > 1 brighten the
  // upward-facing faces to a snow cap.
  const tmp = new THREE.Color();
  const snowCap = new THREE.Color(3.2, 3.3, 3.5);
  paint(geo, (_y, ny) => tmp.setRGB(1, 1, 1).lerp(snowCap, Math.min(1, Math.max(0, (ny - 0.55) * 2.2))));
  return geo;
}

/**
 * Jagged crag / outcrop: faceted (flat-shaded) and vertically stretched with
 * stepped strata, snow on upward facets. Breaks up snow fields like exposed
 * bedrock. Unit size; scaled per instance.
 */
export function createCragGeometry(seed: number): THREE.BufferGeometry {
  const rng = new SeededRandom(seed);
  const base = new THREE.IcosahedronGeometry(1, 1);
  const pos = base.attributes['position'] as THREE.BufferAttribute;
  const offsets = new Map<string, [number, number, number]>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let o = offsets.get(key);
    if (!o) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const k = 0.7 + rng.next() * 0.55;
      // Stepped strata: quantise height a little, stretch upward, lean.
      const yy = Math.round((y * 1.7) * 3) / 3 + (rng.next() - 0.5) * 0.15;
      o = [x * k + y * 0.15, Math.max(yy, -0.6) * k, z * k * 0.85];
      offsets.set(key, o);
    }
    pos.setXYZ(i, o[0], o[1], o[2]);
  }
  base.computeVertexNormals(); // non-indexed → faceted
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uvs[i * 2] = (pos.getX(i) + pos.getZ(i)) * 0.8;
    uvs[i * 2 + 1] = pos.getY(i) * 0.8;
  }
  base.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  const tmp = new THREE.Color();
  const snowCap = new THREE.Color(3.0, 3.15, 3.4);
  const dark = new THREE.Color(0.75, 0.8, 0.9);
  paint(base, (_y, ny) => tmp.copy(dark).lerp(snowCap, Math.min(1, Math.max(0, (ny - 0.62) * 3))));
  return base;
}
