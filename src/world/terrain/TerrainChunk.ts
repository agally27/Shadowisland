import * as THREE from 'three';
import type { TerrainHeightSampler } from './TerrainHeightSampler';
import { smoothstep } from '../../utils/math';

const SNOW = new THREE.Color(0.8, 0.84, 0.9);
const SNOW_SHADE = new THREE.Color(0.66, 0.72, 0.82);
const ROAD = new THREE.Color(0.36, 0.36, 0.37);
const ROAD_TRACK = new THREE.Color(0.5, 0.52, 0.55);
const PAD = new THREE.Color(0.5, 0.51, 0.53);
const SHORE = new THREE.Color(0.17, 0.18, 0.2);
const SEABED = new THREE.Color(0.08, 0.1, 0.12);

/**
 * Builds the geometry for one terrain chunk at one LOD. Vertices are in world
 * space (the mesh sits at the origin) so neighbouring chunks share exact
 * positions along their edges. A downward skirt hides cracks between
 * different LODs.
 */
export function buildChunkGeometry(
  sampler: TerrainHeightSampler,
  originX: number,
  originZ: number,
  size: number,
  segments: number,
): THREE.BufferGeometry {
  const n = segments + 1;
  const step = size / segments;
  // Sample with a 1-vertex border for smooth cross-chunk normals.
  const g = n + 2;
  const heights = new Float32Array(g * g);
  const roadW = new Float32Array(n * n);
  const padW = new Float32Array(n * n);
  const roadInfo = new Float32Array(n * n * 2);
  for (let j = 0; j < g; j++) {
    for (let i = 0; i < g; i++) {
      const x = originX + (i - 1) * step;
      const z = originZ + (j - 1) * step;
      const inner = i >= 1 && i <= n && j >= 1 && j <= n;
      if (inner) {
        const s = sampler.sample(x, z);
        heights[j * g + i] = s.h;
        roadW[(j - 1) * n + (i - 1)] = s.roadW;
        padW[(j - 1) * n + (i - 1)] = s.padW;
        roadInfo[((j - 1) * n + (i - 1)) * 2] = Math.min(s.roadDist, 30);
        roadInfo[((j - 1) * n + (i - 1)) * 2 + 1] = s.roadHalfWidth;
      } else {
        heights[j * g + i] = sampler.heightAt(x, z);
      }
    }
  }

  const skirtCount = 4 * segments;
  const vertCount = n * n + skirtCount * 2;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const rock = new Float32Array(vertCount);
  const road = new Float32Array(vertCount * 2).fill(30);
  const col = new THREE.Color();

  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const v = j * n + i;
      const x = originX + i * step;
      const z = originZ + j * step;
      const h = heights[(j + 1) * g + (i + 1)]!;
      const hl = heights[(j + 1) * g + i]!;
      const hr = heights[(j + 1) * g + i + 2]!;
      const hd = heights[j * g + i + 1]!;
      const hu = heights[(j + 2) * g + i + 1]!;
      let nx = hl - hr;
      let ny = 2 * step;
      let nz = hd - hu;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;

      positions.set([x, h, z], v * 3);
      normals.set([nx, ny, nz], v * 3);
      uvs[v * 2] = x / 7;
      uvs[v * 2 + 1] = z / 7;

      // Surface painting.
      const varN = sampler.variation(x, z, 0.02);
      col.copy(SNOW).lerp(SNOW_SHADE, smoothstep(-0.2, 0.6, varN) * 0.5);
      const pw = smoothstep(0.75, 0.98, padW[v]!);
      if (pw > 0) {
        const patch = smoothstep(-0.1, 0.35, sampler.variation(x, z, 0.08));
        col.lerp(PAD, pw * (1 - patch * 0.75));
      }
      const rw = smoothstep(0.35, 0.8, roadW[v]!);
      if (rw > 0) {
        // Compacted tyre tracks read lighter than the gravel crown.
        const track = smoothstep(0.55, 0.85, Math.abs(sampler.variation(x, z, 0.3)));
        col.lerp(ROAD, rw * 0.85).lerp(ROAD_TRACK, rw * track * 0.35);
      }
      const shore = 1 - smoothstep(0.4, 2.2, h);
      if (shore > 0) col.lerp(SHORE, shore * 0.9);
      if (h < -1.5) col.lerp(SEABED, smoothstep(-1.5, -8, h));
      colors.set([col.r, col.g, col.b], v * 3);
      // Rock on steep slopes; built surfaces never show rock.
      // Exposed rock: steep faces, plus patches on moderate slopes, ridges and
      // high ground (wind-scoured), broken up by noise. Built surfaces never.
      const steep = smoothstep(0.95, 0.78, ny);
      const scoured = smoothstep(0.2, 0.5, sampler.variation(x, z, 0.028)) * smoothstep(0.99, 0.9, ny);
      const alpine = smoothstep(90, 200, h) * smoothstep(0.99, 0.9, ny) * 0.8;
      // Outcrops: the shader keeps snow on their up-facing ledges.
      const outcrop = sampler.rockExposure(x, z) * 0.95;
      rock[v] = Math.min(1, Math.max(steep, scoured, alpine, outcrop)) * (1 - Math.max(pw, rw)) * smoothstep(-1, 2, h);
      road[v * 2] = roadInfo[v * 2]!;
      road[v * 2 + 1] = roadInfo[v * 2 + 1]!;
    }
  }

  const indices: number[] = [];
  for (let j = 0; j < segments; j++) {
    for (let i = 0; i < segments; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Skirt: walk the border clockwise, duplicate each vertex downward.
  const border: number[] = [];
  for (let i = 0; i < segments; i++) border.push(i); // top row (j=0)
  for (let j = 0; j < segments; j++) border.push(j * n + segments); // right column
  for (let i = segments; i > 0; i--) border.push(segments * n + i); // bottom row
  for (let j = segments; j > 0; j--) border.push(j * n); // left column
  const skirtDepth = step * 1.5 + 2;
  let sv = n * n;
  const ringTop: number[] = [];
  const ringBottom: number[] = [];
  for (const b of border) {
    for (const [dst, drop] of [[sv, 0], [sv + 1, skirtDepth]] as const) {
      positions[dst * 3] = positions[b * 3]!;
      positions[dst * 3 + 1] = positions[b * 3 + 1]! - drop;
      positions[dst * 3 + 2] = positions[b * 3 + 2]!;
      normals.set([normals[b * 3]!, normals[b * 3 + 1]!, normals[b * 3 + 2]!], dst * 3);
      colors.set([colors[b * 3]!, colors[b * 3 + 1]!, colors[b * 3 + 2]!], dst * 3);
      uvs[dst * 2] = uvs[b * 2]!;
      uvs[dst * 2 + 1] = uvs[b * 2 + 1]!;
      rock[dst] = rock[b]!;
      road[dst * 2] = road[b * 2]!;
      road[dst * 2 + 1] = road[b * 2 + 1]!;
    }
    ringTop.push(sv);
    ringBottom.push(sv + 1);
    sv += 2;
  }
  for (let k = 0; k < border.length; k++) {
    const k2 = (k + 1) % border.length;
    const t0 = ringTop[k]!;
    const t1 = ringTop[k2]!;
    const b0 = ringBottom[k]!;
    const b1 = ringBottom[k2]!;
    // Both windings: skirts must be visible from either side of the seam.
    indices.push(t0, t1, b0, t1, b1, b0, t0, b0, t1, t1, b0, b1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aRock', new THREE.BufferAttribute(rock, 1));
  geo.setAttribute('aRoad', new THREE.BufferAttribute(road, 2));
  geo.setIndex(vertCount > 65535 ? new THREE.Uint32BufferAttribute(indices, 1) : new THREE.Uint16BufferAttribute(indices, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
