import * as THREE from 'three';
import { SeededRandom } from '../utils/random';

/**
 * Runtime-generated, tileable PBR texture sources. These stand in for authored
 * texture sets (see AssetManifest) and keep the repository free of binary or
 * third-party art. All generators are deterministic.
 */

/** Tileable fractal value noise in [0,1]. */
export function tileableNoise(size: number, basePeriod: number, octaves: number, seed: number, gain = 0.5): Float32Array {
  const out = new Float32Array(size * size);
  const rng = new SeededRandom(seed);
  let amp = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const period = basePeriod << o;
    const lattice = new Float32Array(period * period);
    for (let i = 0; i < lattice.length; i++) lattice[i] = rng.next();
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * period;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      const y1 = (y0 + 1) % period;
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * period;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const sx = tx * tx * (3 - 2 * tx);
        const x1 = (x0 + 1) % period;
        const a = lattice[y0 * period + x0]!;
        const b = lattice[y0 * period + x1]!;
        const c = lattice[y1 * period + x0]!;
        const d = lattice[y1 * period + x1]!;
        out[y * size + x]! += amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
      }
    }
    norm += amp;
    amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i]! /= norm;
  return out;
}

/** Convert a tileable height field to a tangent-space normal map. */
export function normalMapFromHeight(height: Float32Array, size: number, strength: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const h = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)]!;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
      const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  return finishData(data, size, THREE.NoColorSpace);
}

/** Greyscale (or tinted) albedo from a height field. */
export function albedoFromHeight(
  height: Float32Array,
  size: number,
  low: THREE.Color,
  high: THREE.Color,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const c = new THREE.Color();
  // Interpolate in sRGB space for intuitive authoring.
  const lo = low.clone().convertLinearToSRGB();
  const hi = high.clone().convertLinearToSRGB();
  for (let i = 0; i < size * size; i++) {
    c.copy(lo).lerp(hi, height[i]!);
    data[i * 4] = c.r * 255;
    data[i * 4 + 1] = c.g * 255;
    data[i * 4 + 2] = c.b * 255;
    data[i * 4 + 3] = 255;
  }
  return finishData(data, size, THREE.SRGBColorSpace);
}

function finishData(data: Uint8Array, size: number, colorSpace: THREE.ColorSpace): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = colorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void, srgb = true): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

export interface TextureSet {
  snowNormal: THREE.Texture;
  snowDetail: THREE.Texture;
  concreteAlbedo: THREE.Texture;
  concreteNormal: THREE.Texture;
  corrugatedNormal: THREE.Texture;
  grime: THREE.Texture;
  panelNormal: THREE.Texture;
  helipad: THREE.Texture;
  camoOperative: THREE.Texture;
  camoGuard: THREE.Texture;
  fabricNormal: THREE.Texture;
  woodAlbedo: THREE.Texture;
  rockAlbedo: THREE.Texture;
  rockNormal: THREE.Texture;
  barkAlbedo: THREE.Texture;
}

/** Builds the complete procedural texture set at the requested resolution. */
export function createTextureSet(size: number, anisotropy: number): TextureSet {
  const s = size;
  const half = Math.max(128, s / 2);

  const snowH = tileableNoise(s, 8, 6, 11, 0.55);
  const snowNormal = normalMapFromHeight(snowH, s, 2.2);
  const snowDetail = albedoFromHeight(tileableNoise(half, 4, 5, 12), half, new THREE.Color(0.86, 0.89, 0.94), new THREE.Color(1, 1, 1));

  const concH = tileableNoise(s, 6, 6, 21, 0.6);
  const concreteAlbedo = albedoFromHeight(concH, s, new THREE.Color(0.38, 0.39, 0.4), new THREE.Color(0.66, 0.67, 0.68));
  const concreteNormal = normalMapFromHeight(tileableNoise(s, 32, 3, 22, 0.5), s, 1.4);

  // Corrugated sheet: sinusoidal ridges across U (8 per tile) plus dents.
  const corr = new Float32Array(half * half);
  const dents = tileableNoise(half, 4, 3, 31);
  for (let y = 0; y < half; y++) {
    for (let x = 0; x < half; x++) {
      corr[y * half + x] = Math.sin((x / half) * Math.PI * 2 * 8) * 0.5 + 0.5 + (dents[y * half + x]! - 0.5) * 0.15;
    }
  }
  const corrugatedNormal = normalMapFromHeight(corr, half, 7);

  const grimeH = tileableNoise(s, 4, 6, 41, 0.6);
  const streak = tileableNoise(s, 16, 2, 42);
  const grimeData = new Float32Array(s * s);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const i = y * s + x;
      // Vertical streaks: sample streak noise compressed vertically.
      const st = streak[(Math.floor(y / 8) * 8) % s * s + x]!;
      grimeData[i] = Math.min(1, 0.55 + grimeH[i]! * 0.5 - Math.max(0, st - 0.55) * 0.8);
    }
  }
  const grime = albedoFromHeight(grimeData, s, new THREE.Color(0.45, 0.43, 0.4), new THREE.Color(1, 1, 1));

  // Metal panels: 4x4 grid seams with slight bevel.
  const panel = new Float32Array(half * half);
  const pn = tileableNoise(half, 8, 3, 51);
  for (let y = 0; y < half; y++) {
    for (let x = 0; x < half; x++) {
      const gx = ((x / half) * 4) % 1;
      const gy = ((y / half) * 2) % 1;
      const edge = Math.min(gx, 1 - gx, gy, 1 - gy);
      panel[y * half + x] = Math.min(1, edge * 30) * 0.9 + pn[y * half + x]! * 0.1;
    }
  }
  const panelNormal = normalMapFromHeight(panel, half, 3);

  const helipad = canvasTexture(s, (ctx, n) => {
    const img = ctx.createImageData(n, n);
    for (let i = 0; i < n * n; i++) {
      const v = 70 + concH[(i % n) + Math.floor(i / n) * n]! * 60;
      img.data[i * 4] = v;
      img.data[i * 4 + 1] = v + 2;
      img.data[i * 4 + 2] = v + 5;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    ctx.strokeStyle = 'rgba(230, 196, 70, 0.92)';
    ctx.lineWidth = n * 0.035;
    ctx.beginPath();
    ctx.arc(n / 2, n / 2, n * 0.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(235, 235, 235, 0.9)';
    const w = n * 0.07;
    ctx.fillRect(n * 0.36, n * 0.3, w, n * 0.4);
    ctx.fillRect(n * 0.64 - w, n * 0.3, w, n * 0.4);
    ctx.fillRect(n * 0.36, n * 0.47, n * 0.28, w);
    // Wind-blown snow drifts over the markings.
    const drift = tileableNoise(n, 3, 4, 61);
    const img2 = ctx.getImageData(0, 0, n, n);
    for (let i = 0; i < n * n; i++) {
      const sn = Math.max(0, Math.min(1, (drift[i]! - 0.5) * 3.2));
      img2.data[i * 4] = img2.data[i * 4]! * (1 - sn) + 235 * sn;
      img2.data[i * 4 + 1] = img2.data[i * 4 + 1]! * (1 - sn) + 240 * sn;
      img2.data[i * 4 + 2] = img2.data[i * 4 + 2]! * (1 - sn) + 248 * sn;
    }
    ctx.putImageData(img2, 0, 0);
  });

  const camo = (seed: number, palette: string[]) =>
    canvasTexture(half, (ctx, n) => {
      const rng = new SeededRandom(seed);
      ctx.fillStyle = palette[0]!;
      ctx.fillRect(0, 0, n, n);
      for (let p = 1; p < palette.length; p++) {
        ctx.fillStyle = palette[p]!;
        for (let i = 0; i < 26; i++) {
          const x = rng.range(0, n);
          const y = rng.range(0, n);
          const r = rng.range(n * 0.03, n * 0.09);
          for (const [ox, oy] of [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]] as const) {
            ctx.beginPath();
            ctx.ellipse(x + ox, y + oy, r * rng.range(1, 2.2), r, rng.range(0, Math.PI), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    });
  // Operative: brush-stroke winter pattern — white base, grey and slate
  // strokes, fine dark specks (modern arctic multi-terrain style).
  const camoOperative = canvasTexture(half, (ctx, n) => {
    const rng = new SeededRandom(171);
    ctx.fillStyle = '#e6e9ea';
    ctx.fillRect(0, 0, n, n);
    const stroke = (color: string, count: number, w: number, len: number) => {
      ctx.strokeStyle = color;
      ctx.lineCap = 'round';
      for (let i = 0; i < count; i++) {
        const x = rng.range(0, n);
        const y = rng.range(0, n);
        const a = rng.range(-0.6, 0.6) - 0.5;
        const l = len * rng.range(0.6, 1.4);
        ctx.lineWidth = w * rng.range(0.6, 1.3);
        for (const [ox, oy] of [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]] as const) {
          ctx.beginPath();
          ctx.moveTo(x + ox, y + oy);
          ctx.quadraticCurveTo(x + ox + Math.cos(a) * l * 0.5 + rng.range(-4, 4), y + oy + Math.sin(a) * l * 0.5 + rng.range(-4, 4), x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
          ctx.stroke();
        }
      }
    };
    stroke('#c3c8cc', 70, n * 0.035, n * 0.22);
    stroke('#9ea6ad', 45, n * 0.022, n * 0.16);
    stroke('#6f7880', 28, n * 0.012, n * 0.1);
    ctx.fillStyle = '#4d555c';
    for (let i = 0; i < 260; i++) ctx.fillRect(rng.range(0, n), rng.range(0, n), rng.range(1, 3), rng.range(1, 3));
  });
  // Garrison: grey-blue winter pattern, distinct from the operative.
  const camoGuard = camo(72, ['#9aa3ad', '#7c8691', '#c2c9d0', '#5f6a75']);
  const fabricNormal = normalMapFromHeight(tileableNoise(half, 32, 2, 73), half, 0.8);

  const woodAlbedo = canvasTexture(half, (ctx, n) => {
    const grain = tileableNoise(n, 2, 4, 81);
    const img = ctx.createImageData(n, n);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const g = grain[(y % n) * n + ((x * 7) % n)]!;
        const plank = Math.floor((y / n) * 4);
        const seam = ((y / n) * 4) % 1 < 0.04 ? 0.45 : 1;
        const base = (0.55 + plank * 0.05 + g * 0.3) * seam;
        const i = (y * n + x) * 4;
        img.data[i] = 120 * base;
        img.data[i + 1] = 92 * base;
        img.data[i + 2] = 62 * base;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });

  const rockH = tileableNoise(half, 4, 6, 91, 0.6);
  const rockAlbedo = albedoFromHeight(rockH, half, new THREE.Color(0.16, 0.165, 0.175), new THREE.Color(0.42, 0.43, 0.45));
  const rockNormal = normalMapFromHeight(rockH, half, 4);
  const barkH = new Float32Array(128 * 128);
  const bn = tileableNoise(128, 8, 3, 95);
  for (let i = 0; i < barkH.length; i++) barkH[i] = (Math.sin(((i % 128) / 128) * Math.PI * 24) * 0.5 + 0.5) * 0.6 + bn[i]! * 0.4;
  const barkAlbedo = albedoFromHeight(barkH, 128, new THREE.Color(0.08, 0.06, 0.05), new THREE.Color(0.26, 0.2, 0.16));

  const set: TextureSet = {
    snowNormal, snowDetail, concreteAlbedo, concreteNormal, corrugatedNormal, grime, panelNormal,
    helipad, camoOperative, camoGuard, fabricNormal, woodAlbedo, rockAlbedo, rockNormal, barkAlbedo,
  };
  for (const t of Object.values(set)) (t as THREE.Texture).anisotropy = anisotropy;
  return set;
}
