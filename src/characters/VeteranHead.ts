import * as THREE from 'three';

/**
 * The operative's head: an original, weathered man in his fifties. Sculpted
 * from a displaced sphere (brow, sockets, nose, cheekbones, narrowed jaw and
 * chin) and painted with a procedural skin map: cold-reddened weathered skin,
 * grey stubble, heavy brows, crow's feet and old combat scars (a long slash
 * from the left brow down the cheek, a split lip, a nicked right eyebrow, a
 * shrapnel pock under the right eye).
 *
 * UV layout follows THREE.SphereGeometry: u = 0.75 is the face (local -Z),
 * v runs top (1) to bottom (0).
 */

const W = 1024;
const H = 512;
const FACE_U = 0.75;

/** Canvas coordinates for a direction relative to the face (rad around, fraction down). */
function at(du: number, v: number): [number, number] {
  return [(FACE_U + du / (Math.PI * 2)) * W, v * H];
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

let faceTexture: THREE.CanvasTexture | null = null;

export function veteranFaceTexture(): THREE.CanvasTexture {
  if (faceTexture) return faceTexture;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const rand = rng(4127);

  // Weathered skin base with mottling.
  g.fillStyle = '#b88a6c';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 2 + rand() * 14;
    const tone = rand();
    g.fillStyle = tone < 0.5 ? `rgba(120,70,50,${0.03 + rand() * 0.05})` : `rgba(215,170,140,${0.03 + rand() * 0.05})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const blob = (du: number, v: number, rx: number, ry: number, color: string) => {
    const [x, y] = at(du, v);
    const grad = g.createRadialGradient(x, y, 0, x, y, rx);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.save();
    g.translate(x, y);
    g.scale(1, ry / rx);
    g.translate(-x, -y);
    g.fillStyle = grad;
    g.fillRect(x - rx, y - rx, rx * 2, rx * 2);
    g.restore();
  };
  // Cold: red nose, cheeks and ear tips; sallow under-eyes.
  blob(0, 0.56, 26, 34, 'rgba(170,60,50,0.45)');
  blob(-0.45, 0.58, 40, 30, 'rgba(165,70,60,0.3)');
  blob(0.45, 0.58, 40, 30, 'rgba(165,70,60,0.3)');
  blob(-0.3, 0.5, 26, 12, 'rgba(90,60,70,0.35)');
  blob(0.3, 0.5, 26, 12, 'rgba(90,60,70,0.35)');

  // Short grizzled hair at the sides and back, below the cap line.
  for (let i = 0; i < 9000; i++) {
    const u = rand();
    const du = (u - FACE_U) * Math.PI * 2;
    const front = Math.abs(((du + Math.PI) % (Math.PI * 2)) - Math.PI);
    const v = 0.3 + rand() * 0.22;
    if (front < 0.95) continue; // face and temples stay bare
    if (v > 0.44 + (front - 0.95) * 0.12 && front < 2.2) continue; // above the ears only at the sides
    const grey = 70 + rand() * 120;
    g.strokeStyle = `rgba(${grey},${grey * 0.96},${grey * 0.92},0.55)`;
    g.lineWidth = 1;
    const x = u * W;
    const y = v * H;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rand() - 0.5) * 3, y + 3 + rand() * 3);
    g.stroke();
  }

  // Stubble: salt and pepper on the jaw, chin and upper lip.
  for (let i = 0; i < 14000; i++) {
    const du = (rand() - 0.5) * 2.4;
    const v = 0.58 + rand() * 0.24;
    const a = Math.abs(du);
    // Jaw line: beard covers the lower face, thins up the cheeks.
    const top = 0.6 + Math.max(0, 0.55 - a) * 0.03 + (a > 0.75 ? (a - 0.75) * 0.25 : 0);
    if (v < top || a > 1.15) continue;
    if (Math.abs(du) < 0.2 && v > 0.645 && v < 0.675) continue; // the lips
    const grey = rand() < 0.45 ? 175 + rand() * 50 : 40 + rand() * 40;
    g.fillStyle = `rgba(${grey},${grey * 0.95},${grey * 0.9},${0.35 + rand() * 0.35})`;
    const [x, y] = at(du, v);
    g.fillRect(x, y, 1.4, 1.4);
  }

  // Lips: thin, chapped.
  {
    const [x, y] = at(0, 0.66);
    g.fillStyle = 'rgba(120,55,50,0.75)';
    g.beginPath();
    g.ellipse(x, y, 30, 5, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(60,25,25,0.8)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x - 30, y);
    g.quadraticCurveTo(x, y + 2, x + 30, y - 1);
    g.stroke();
  }

  // Eyes: deep sockets, narrowed lids, pale grey irises.
  for (const s of [-1, 1]) {
    const [x, y] = at(s * 0.33, 0.47);
    const socket = g.createRadialGradient(x, y, 2, x, y, 26);
    socket.addColorStop(0, 'rgba(50,30,30,0.65)');
    socket.addColorStop(1, 'rgba(50,30,30,0)');
    g.fillStyle = socket;
    g.fillRect(x - 28, y - 28, 56, 56);
    g.fillStyle = '#d8d2c6';
    g.beginPath();
    g.ellipse(x, y, 13, 4.2, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#6f7a80';
    g.beginPath();
    g.arc(x + s * -1, y, 4.2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#111';
    g.beginPath();
    g.arc(x + s * -1, y, 1.8, 0, Math.PI * 2);
    g.fill();
    // Heavy upper lid and lower lid line.
    g.strokeStyle = 'rgba(70,40,35,0.9)';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(x - 15, y + 1);
    g.quadraticCurveTo(x, y - 7, x + 15, y);
    g.stroke();
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x - 12, y + 3);
    g.quadraticCurveTo(x, y + 6, x + 13, y + 3);
    g.stroke();
    // Crow's feet.
    g.strokeStyle = 'rgba(110,70,55,0.5)';
    for (let k = -1; k <= 1; k++) {
      g.beginPath();
      g.moveTo(x + s * 17, y + k * 2);
      g.lineTo(x + s * 29, y + k * 6);
      g.stroke();
    }
    // Brows: thick, grey-black, low.
    for (let k = 0; k < 140; k++) {
      const t = rand();
      const bx = x - 18 + t * 36;
      const by = y - 13 - Math.sin(t * Math.PI) * 4 + (rand() - 0.5) * 4;
      // Nick through the right brow (s = 1 is the character's left on screen-right; scar on his right brow).
      if (s === -1 && t > 0.55 && t < 0.68) continue;
      const grey = rand() < 0.3 ? 160 : 45;
      g.strokeStyle = `rgba(${grey},${grey},${grey - 5},0.8)`;
      g.beginPath();
      g.moveTo(bx, by);
      g.lineTo(bx + s * 3, by - 1.5);
      g.stroke();
    }
  }

  // Forehead creases and the nasolabial folds.
  g.strokeStyle = 'rgba(105,65,50,0.45)';
  g.lineWidth = 1.4;
  for (const v of [0.36, 0.385, 0.41]) {
    const [x, y] = at(0, v);
    g.beginPath();
    g.moveTo(x - 60, y + 2);
    g.quadraticCurveTo(x, y - 3, x + 60, y + 2);
    g.stroke();
  }
  for (const s of [-1, 1]) {
    const [x, y] = at(s * 0.14, 0.56);
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + s * 14, y + 30, x + s * 12, y + 55);
    g.stroke();
  }

  // Scars.
  const scar = (pts: Array<[number, number]>, width: number) => {
    const p = pts.map(([du, v]) => at(du, v));
    for (const [w, col] of [[width + 3, 'rgba(120,50,50,0.45)'], [width, 'rgba(232,190,175,0.95)']] as const) {
      g.strokeStyle = col;
      g.lineWidth = w;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(p[0]![0], p[0]![1]);
      for (let i = 1; i < p.length; i++) g.lineTo(p[i]![0], p[i]![1]);
      g.stroke();
    }
    // Old stitch marks across it.
    g.strokeStyle = 'rgba(200,150,140,0.8)';
    g.lineWidth = 1.2;
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, ay] = p[i]!;
      const [bx, by] = p[i + 1]!;
      const len = Math.hypot(bx - ax, by - ay);
      const nx = -(by - ay) / len;
      const ny = (bx - ax) / len;
      for (let t = 0.2; t < 1; t += 0.3) {
        const cx = ax + (bx - ax) * t;
        const cy = ay + (by - ay) * t;
        g.beginPath();
        g.moveTo(cx - nx * 5, cy - ny * 5);
        g.lineTo(cx + nx * 5, cy + ny * 5);
        g.stroke();
      }
    }
  };
  // Long slash: right brow (his right = -u side) down across the cheek to the jaw.
  scar([[-0.24, 0.41], [-0.3, 0.46], [-0.4, 0.53], [-0.47, 0.61], [-0.5, 0.7]], 3.2);
  // Split lip and chin.
  scar([[0.06, 0.635], [0.075, 0.67], [0.09, 0.72]], 2.2);
  // Short nick at the temple.
  scar([[0.62, 0.4], [0.7, 0.43]], 2);
  // Shrapnel pocks under the left eye.
  for (const [du, v] of [[0.28, 0.53], [0.33, 0.545], [0.24, 0.555]] as const) {
    const [x, y] = at(du, v);
    g.fillStyle = 'rgba(225,180,165,0.9)';
    g.beginPath();
    g.arc(x, y, 2.4, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(110,50,45,0.5)';
    g.stroke();
  }

  faceTexture = new THREE.CanvasTexture(c);
  faceTexture.colorSpace = THREE.SRGBColorSpace;
  faceTexture.anisotropy = 4;
  return faceTexture;
}

/** Gaussian bump on the unit sphere around a direction (angular sigma in rad). */
function bump(d: THREE.Vector3, cx: number, cy: number, cz: number, sx: number, sy: number): number {
  // Angular offsets: around (horizontal) and up (vertical) relative to centre.
  const az = Math.atan2(d.x, -d.z) - Math.atan2(cx, -cz);
  const el = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1)) - Math.asin(THREE.MathUtils.clamp(cy, -1, 1));
  return Math.exp(-((az * az) / (2 * sx * sx) + (el * el) / (2 * sy * sy)));
}

/** Sculpted head geometry (radius ~0.1 m), facing -Z. */
export function veteranHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.1, 40, 28);
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  const d = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    let r = 0.1;
    const front = Math.max(0, -d.z);
    // Brow ridge, deep sockets, strong cheekbones.
    r += 0.0075 * bump(d, 0, 0.2, -1, 0.55, 0.1) * front;
    for (const s of [-1, 1]) {
      r -= 0.009 * bump(d, s * 0.33, 0.08, -0.94, 0.16, 0.1);
      r += 0.0055 * bump(d, s * 0.62, -0.08, -0.78, 0.22, 0.12);
    }
    // Nose: bridge to tip, slightly crooked (broken once).
    r += 0.024 * bump(d, 0.02, -0.12, -0.99, 0.085, 0.16) * front;
    r += 0.006 * bump(d, 0.015, -0.24, -0.97, 0.13, 0.05);
    // Mouth recess and a square chin.
    r -= 0.004 * bump(d, 0, -0.45, -0.89, 0.25, 0.05);
    r += 0.008 * bump(d, 0, -0.66, -0.75, 0.3, 0.1);
    let x = d.x * r * 0.86;
    let y = d.y * r * 1.12;
    let z = d.z * r * 1.0;
    // Jaw: narrower and pulled forward below the cheekbones; flatter skull back.
    if (d.y < -0.15) {
      const t = THREE.MathUtils.smoothstep(-d.y, 0.15, 0.85);
      x *= 1 - 0.2 * t;
      z = z * (1 - 0.12 * t) - 0.008 * t * front;
    }
    if (d.z > 0.4) z *= 0.93;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}
