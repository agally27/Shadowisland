import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { SeededRandom } from '../../utils/random';

/**
 * Procedural snow-laden conifer generator. Produces merged, vertex-coloured
 * geometry (needles + snow load + trunk) per variant and LOD so trees render
 * as a single instanced draw call per cell/variant/LOD.
 */
// Arctic spruce foliage is very dark blue-green; snow carries the brightness.
const NEEDLE_DARK = new THREE.Color(0.016, 0.034, 0.028);
const NEEDLE_LIGHT = new THREE.Color(0.04, 0.072, 0.055);
const SNOW = new THREE.Color(0.86, 0.9, 0.96);
export const TREE_SNOW_COLOR = SNOW;
const TRUNK = new THREE.Color(0.12, 0.095, 0.08);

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
  /** Alpha-tested branch sprays (uv + vertex colour); null for low LOD. */
  cards: THREE.BufferGeometry | null;
}

/** Shape of one tree variant (all in units of tree height). */
interface SpruceShape {
  /** Crown radius at its widest (bottom whorl). */
  maxRadius: number;
  /** Height where the live crown starts (bare trunk below). */
  crownBase: number;
  /** Profile exponent: >1 narrows faster toward the top (spire). */
  taper: number;
  /** Number of branch whorls (high LOD). */
  whorls: number;
  /** Fraction of branches missing (older, wind-thinned trees). */
  gaps: number;
  /** How far branch tips hang down (× branch length). */
  droop: number;
}

const SHAPES: readonly SpruceShape[] = [
  { maxRadius: 0.23, crownBase: 0.07, taper: 0.95, whorls: 16, gaps: 0.06, droop: 0.32 },  // classic spruce
  { maxRadius: 0.27, crownBase: 0.05, taper: 0.88, whorls: 15, gaps: 0.04, droop: 0.38 },  // full, heavy-limbed
  { maxRadius: 0.2, crownBase: 0.1, taper: 1.05, whorls: 17, gaps: 0.1, droop: 0.45 },     // narrow Arctic spire
  { maxRadius: 0.22, crownBase: 0.13, taper: 1.0, whorls: 14, gaps: 0.2, droop: 0.4 },     // old, wind-thinned
];
export const SPRUCE_VARIANTS = SHAPES.length;

/**
 * Snow-laden Arctic spruce.
 *
 * - **Silhouette:** a narrow spire whose radius follows a per-variant
 *   profile, with irregular whorls of drooping branches and a bare trunk
 *   below the crown.
 * - **High LOD:** branch sprays (pairs of crossed, drooping alpha cards, so a
 *   branch has volume from every angle) around a small, very dark inner mass
 *   that stops you seeing through the crown. Snow is applied in the shader to
 *   upward-facing card sides only (see `patchSpruceCards`), so undersides stay
 *   dark.
 * - **Low LOD:** a jagged "sawtooth" spindle: each whorl flares out and down,
 *   with angular noise, and snow on the upper ledges.
 */
export function createPineGeometry(seed: number, detail: 'high' | 'low', variant = 0): PineGeometry {
  const rng = new SeededRandom(seed);
  const shape = SHAPES[variant % SHAPES.length]!;
  const high = detail === 'high';
  const parts: THREE.BufferGeometry[] = [];

  const radiusAt = (f: number) => shape.maxRadius * Math.pow(Math.max(0, 1 - f), shape.taper);
  // Whorl heights from the crown base to just below the leader, slightly irregular spacing.
  const whorlCount = high ? shape.whorls : 6;
  const whorls: Array<{ y: number; r: number }> = [];
  for (let j = 0; j < whorlCount; j++) {
    const t = j / whorlCount;
    const y = shape.crownBase + (0.965 - shape.crownBase) * Math.pow(t, 0.85) + (rng.next() - 0.5) * 0.012;
    whorls.push({ y, r: Math.max(0.018, radiusAt(y)) * (0.85 + rng.next() * 0.3) });
  }

  const trunk = new THREE.CylinderGeometry(0.004, 0.022, 0.97, high ? 7 : 4, 1);
  trunk.translate(0, 0.485, 0);
  paint(trunk, () => TRUNK);
  parts.push(stripToCommon(trunk));

  // Sawtooth spindle: at each whorl the mass flares out and hangs down, then
  // pulls in toward the next whorl. Angular noise breaks up the outline.
  const radial = high ? 5 : 5;
  // High LOD: a small dark mass that only blocks see-through; the sprays make the shape.
  const scale = high ? 0.3 : 0.92;
  const noise = Array.from({ length: radial }, () => 0.75 + rng.next() * 0.5);
  const rings: Array<{ y: number; r: number; jitter: number[] }> = [];
  // The hidden high-LOD mass only needs every other whorl.
  const massWhorls = high ? whorls.filter((_, j) => j % 2 === 0) : whorls;
  massWhorls.forEach((w, j) => {
    const next = massWhorls[j + 1]?.y ?? 0.985;
    const jitter = Array.from({ length: radial }, (_, k) => noise[k]! * (0.8 + rng.next() * 0.4));
    // Outer, drooped edge of this whorl, then the inner neck just above it.
    rings.push({ y: w.y - w.r * shape.droop * 0.5, r: w.r * scale, jitter });
    rings.push({ y: w.y + (next - w.y) * 0.25, r: w.r * scale * (high ? 0.75 : 0.38), jitter: jitter.map((v) => 0.9 + (v - 1) * 0.3) });
  });
  rings.push({ y: 1, r: 0, jitter: new Array<number>(radial).fill(1) });
  const verts: number[] = [];
  const ringPoint = (ring: { y: number; r: number; jitter: number[] }, k: number, rot: number) => {
    const a = (k / radial) * Math.PI * 2 + rot;
    const r = ring.r * ring.jitter[k % radial]!;
    return [Math.cos(a) * r, ring.y, Math.sin(a) * r] as const;
  };
  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i]!;
    const r1 = rings[i + 1]!;
    const rot0 = i * 0.37;
    const rot1 = (i + 1) * 0.37;
    for (let k = 0; k < radial; k++) {
      const a = ringPoint(r0, k, rot0);
      const b = ringPoint(r0, k + 1, rot0);
      const c = ringPoint(r1, k, rot1);
      const d = ringPoint(r1, k + 1, rot1);
      verts.push(...a, ...c, ...b, ...b, ...c, ...d);
    }
  }
  const spindle = new THREE.BufferGeometry();
  spindle.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  spindle.computeVertexNormals();
  const tmp = new THREE.Color();
  paint(spindle, (y, ny) => {
    // Inner mass (high LOD) stays nearly black; the far LOD carries the snow itself.
    if (high) return tmp.copy(NEEDLE_DARK).multiplyScalar(0.6);
    tmp.copy(NEEDLE_DARK).lerp(NEEDLE_LIGHT, 0.3 + y * 0.4);
    const snow = THREE.MathUtils.clamp((ny - 0.25) * 2.4, 0, 1) * (high ? 0.25 : 0.85) * (0.6 + rng.next() * 0.4);
    return tmp.lerp(SNOW, snow);
  });
  parts.push(spindle);
  const core = mergeGeometries(parts, false)!;
  core.computeBoundingSphere();
  if (!high) return { core, cards: null };

  // Branch sprays: per whorl, branches radiate from the trunk, each a pair of
  // crossed cards (one lying flat, one rolled about the branch axis).
  const cards: THREE.BufferGeometry[] = [];
  const addCard = (len: number, width: number, droop: number, roll: number, yaw: number, y: number, lift: number, shade: number) => {
    const card = new THREE.PlaneGeometry(len, width, 2, 1);
    card.rotateX(-Math.PI / 2);
    card.rotateX(roll);
    card.translate(len / 2, 0, 0);
    const pos = card.attributes['position'] as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) / len;
      // Rise a little from the trunk, sag through the middle, tip turns up slightly.
      const sag = lift * u * len - u * u * len * droop + Math.pow(u, 4) * len * droop * 0.35;
      pos.setY(i, pos.getY(i) + sag);
    }
    card.computeVertexNormals();
    card.rotateY(yaw);
    card.translate(0, y, 0);
    const uv = card.attributes['uv'] as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      // Self-shadowing: dark near the trunk and low in the crown.
      const v = shade * (0.45 + uv.getX(i) * 0.6);
      colors.set([v, v, v], i * 3);
    }
    card.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    cards.push(card);
  };
  whorls.forEach((w, j) => {
    const f = j / whorls.length;
    const count = Math.max(3, Math.round(7 - f * 3.5));
    const offset = rng.next() * Math.PI * 2;
    const shade = 0.6 + f * 0.45;
    for (let c = 0; c < count; c++) {
      if (rng.next() < shape.gaps * (1 - f)) continue;
      // Uneven branch lengths and heights break up the whorls' regular tiers.
      const len = Math.max(0.03, w.r * (0.7 + rng.next() * 0.6));
      const by = w.y + (rng.next() - 0.5) * 0.035;
      const yaw = offset + (c / count) * Math.PI * 2 + (rng.next() - 0.5) * 0.5;
      const droop = shape.droop * (0.8 + rng.next() * 0.4);
      const lift = 0.15 + f * 0.35;
      const roll = (rng.next() < 0.5 ? -1 : 1) * (0.9 + rng.next() * 0.4);
      addCard(len, len * 0.75, droop, 0, yaw, by, lift, shade);
      addCard(len * 0.85, len * 0.55, droop * 0.9, roll, yaw + (rng.next() - 0.5) * 0.2, by - len * 0.03, lift, shade * 0.9);
      // Inner filler spray between whorls: no see-through gaps near the trunk.
      if (rng.next() < 0.3) {
        addCard(len * 0.6, len * 0.5, droop * 0.6, (rng.next() - 0.5) * 0.8, yaw + Math.PI / count, by + len * 0.12, lift, shade * 0.75);
      }
    }
  });
  // Leader: a small upright tuft at the very top.
  for (let k = 0; k < 3; k++) {
    const card = new THREE.PlaneGeometry(0.03, 0.07);
    card.translate(0, 0.95, 0);
    card.rotateY((k / 3) * Math.PI);
    card.setAttribute('uv', new THREE.Float32BufferAttribute([0.9, 1, 0.9, 0, 0.2, 1, 0.2, 0], 2));
    const colors = new Float32Array(12).fill(1);
    card.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    cards.push(card);
  }
  const cardGeo = mergeGeometries(cards, false)!;
  cardGeo.computeBoundingSphere();
  return { core, cards: cardGeo };
}

let branchTexture: THREE.Texture | null = null;
let snowTexture: THREE.Texture | null = null;
const TEX_W = 256;
const TEX_H = 128;

/**
 * Spruce spray: a main stem along U with alternating side shoots, each
 * covered in short, dense needles (darker inside, lighter tips), tapering to
 * the tip. Alpha cut-out. No snow: snow is a separate layer (`getBranchSnowTexture`).
 */
export function getBranchTexture(): THREE.Texture {
  if (branchTexture) return branchTexture;
  const W = TEX_W;
  const H = TEX_H;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!;
  const rng = new SeededRandom(4242);
  c.clearRect(0, 0, W, H);
  c.lineCap = 'round';
  const line = (x0: number, y0: number, x1: number, y1: number, w: number, color: string) => {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
  };
  // Outline of the spray: widest a third of the way out, rounded tip.
  const halfWidth = (x: number) => (H / 2 - 4) * Math.sin(Math.min(1, x / W) * Math.PI * 0.92 + 0.25) * (1 - (x / W) * 0.35);
  const shoots: Array<[number, number, number, number]> = [[0, H / 2, W * 0.98, H / 2]];
  for (let x = 8; x < W * 0.92; x += 9 + rng.next() * 6) {
    for (const side of [-1, 1]) {
      const span = halfWidth(x) * (0.75 + rng.next() * 0.3);
      shoots.push([x, H / 2, x + span * (0.9 + rng.next() * 0.4), H / 2 + side * span]);
    }
  }
  // Twigs first (dark), then needles in two passes: dark inner, lighter outer.
  for (const [x0, y0, x1, y1] of shoots) line(x0, y0, x1, y1, x0 === 0 ? 3 : 1.4, '#231a14');
  for (const pass of [0, 1]) {
    for (const [x0, y0, x1, y1] of shoots) {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const dir = Math.atan2(y1 - y0, x1 - x0);
      const steps = len / (pass === 0 ? 1.3 : 2.2);
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const x = x0 + (x1 - x0) * t;
        const y = y0 + (y1 - y0) * t;
        const nl = (pass === 0 ? 5 : 3.5) * (1 - t * 0.4) * (0.7 + rng.next() * 0.6);
        for (const side of [-1, 1]) {
          const g = pass === 0 ? 26 + rng.next() * 18 : 48 + rng.next() * 30;
          const a = dir + side * (0.7 + rng.next() * 0.5) + (pass === 1 ? -0.25 * side : 0);
          line(x, y, x + Math.cos(a) * nl, y + Math.sin(a) * nl, pass === 0 ? 1.8 : 1.2, `rgb(${g * 0.42},${g},${g * 0.7})`);
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  branchTexture = tex;
  return tex;
}

/**
 * Snow lying on a spray: elongated drifts along the stem and shoots, heavier
 * toward the trunk, clumped rather than uniform. Alpha = coverage.
 */
export function getBranchSnowTexture(): THREE.Texture {
  if (snowTexture) return snowTexture;
  const W = TEX_W;
  const H = TEX_H;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!;
  const rng = new SeededRandom(777);
  c.clearRect(0, 0, W, H);
  for (let i = 0; i < 95; i++) {
    const x = Math.pow(rng.next(), 1.3) * W * 0.92 + 4;
    const spread = (H / 2) * (1 - x / W) * 0.8;
    const y = H / 2 + rng.range(-spread, spread);
    const r = rng.range(4, 9) * (1 - (x / W) * 0.45);
    c.save();
    c.translate(x, y);
    c.rotate(rng.range(-0.3, 0.3) + (y > H / 2 ? 0.45 : -0.45) * (1 - x / W));
    c.scale(2.6, 1);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
    c.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  snowTexture = tex;
  return tex;
}

/**
 * Snow on spruce sprays: on the upward-facing side of each card the snow
 * layer covers the needles (and fills small gaps between them); undersides
 * and steep cards stay dark. Amount follows the global snow cover.
 */
export function patchSpruceCards(shader: THREE.WebGLProgramParametersWithUniforms, snowAmount: { value: number }): void {
  shader.uniforms['uBranchSnow'] = { value: getBranchSnowTexture() };
  shader.uniforms['uSnowAmount'] = snowAmount;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform sampler2D uBranchSnow;\nuniform float uSnowAmount;')
    .replace(
      '#include <alphatest_fragment>',
      `{
        vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        float side = gl_FrontFacing ? 1.0 : -1.0;
        float facing = dot(normalize(vNormal) * side, upV);
        float snow = texture2D(uBranchSnow, vMapUv).a * smoothstep(0.05, 0.55, facing) * clamp(uSnowAmount * 1.3, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.82, 0.88) * clamp(0.35 + vColor.r * 0.7, 0.5, 1.05), snow);
        diffuseColor.a = max(diffuseColor.a, snow * 0.9);
      }
      #include <alphatest_fragment>`,
    );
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
