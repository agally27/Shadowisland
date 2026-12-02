import * as THREE from 'three';

/**
 * Geometry helpers that produce world-scaled UVs, so tiling textures keep a
 * constant texel density regardless of object size.
 */

/** Box whose UVs tile every `tile` metres on every face. */
export function tiledBox(w: number, h: number, d: number, tile = 2): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes['uv'] as THREE.BufferAttribute;
  // Face order: +x, -x, +y, -y, +z, -z ; 4 verts each.
  const faceDims: Array<[number, number]> = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    const [fu, fv] = faceDims[f]!;
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, (uv.getX(idx) * fu) / tile, (uv.getY(idx) * fv) / tile);
    }
  }
  uv.needsUpdate = true;
  return g;
}

/** Cylinder with world-scaled UVs. */
export function tiledCylinder(rTop: number, rBottom: number, h: number, segments: number, tile = 2, openEnded = false): THREE.CylinderGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBottom, h, segments, 1, openEnded);
  const uv = g.attributes['uv'] as THREE.BufferAttribute;
  const circ = Math.PI * 2 * Math.max(rTop, rBottom);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * circ) / tile, (uv.getY(i) * h) / tile);
  uv.needsUpdate = true;
  return g;
}

export interface MeshOptions {
  castShadow?: boolean;
  receiveShadow?: boolean;
}

/** Create a mesh positioned in its parent with shadow flags. */
export function mesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  opts: MeshOptions = {},
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = opts.castShadow ?? true;
  m.receiveShadow = opts.receiveShadow ?? true;
  return m;
}

/**
 * Open light cone pointing down -Y from its apex at the origin
 * (uv.y = 1 at the apex), for additive light-shaft materials.
 */
export function lightConeGeometry(length: number, radius: number, apexRadius = 0.15, segments = 18): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(apexRadius, radius, length, segments, 1, true);
  g.translate(0, -length / 2, 0);
  return g;
}
