/** Small, dependency-free numeric helpers shared across systems. */

export const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Frame-rate independent exponential damping factor. */
export const damp = (current: number, target: number, lambda: number, dt: number): number =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));

/** Shortest signed angle difference a→b in radians, in [-PI, PI]. */
export const angleDelta = (a: number, b: number): number => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

export const dampAngle = (current: number, target: number, lambda: number, dt: number): number =>
  current + angleDelta(current, target) * (1 - Math.exp(-lambda * dt));

export interface Vec2 {
  x: number;
  z: number;
}

/** Closest point on segment AB to P (XZ plane). Returns parameter t and squared distance. */
export function closestOnSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const abx = bx - ax;
  const abz = bz - az;
  const len2 = abx * abx + abz * abz;
  const t = len2 > 0 ? clamp(((px - ax) * abx + (pz - az) * abz) / len2, 0, 1) : 0;
  const cx = ax + abx * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return { t, x: cx, z: cz, dist2: dx * dx + dz * dz };
}

/** Rotate a local XZ offset by a yaw angle (radians, around +Y). */
export function rotateXZ(x: number, z: number, yaw: number): Vec2 {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return { x: x * c + z * s, z: -x * s + z * c };
}

/**
 * Signed distance from (px, pz) to a closed polygon: positive inside,
 * negative outside (metres).
 */
export function sdPolygon(px: number, pz: number, pts: ReadonlyArray<readonly [number, number]>): number {
  let d2 = Infinity;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!;
    const b = pts[j]!;
    const c = closestOnSegment(px, pz, a[0], a[1], b[0], b[1]);
    if (c.dist2 < d2) d2 = c.dist2;
    if ((a[1] > pz) !== (b[1] > pz) && px < ((b[0] - a[0]) * (pz - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  const d = Math.sqrt(d2);
  return inside ? d : -d;
}
