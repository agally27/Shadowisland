import * as THREE from 'three';
import type { PhysicsWorld } from '../../core/PhysicsWorld';
import type { TerrainHeightSampler } from './TerrainHeightSampler';

export interface SectionBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cellSize: number;
}

/**
 * Creates the Rapier heightfield for a playable section plus invisible
 * boundary walls. Samples the same height function, on the same 2 m grid, as
 * the LOD0 render mesh so collision and visuals coincide.
 */
export function createSectionCollider(physics: PhysicsWorld, sampler: TerrainHeightSampler, b: SectionBounds): void {
  const cols = Math.round((b.maxX - b.minX) / b.cellSize);
  const rows = Math.round((b.maxZ - b.minZ) / b.cellSize);
  const heights = new Float32Array((rows + 1) * (cols + 1));
  for (let xi = 0; xi <= cols; xi++) {
    const x = b.minX + xi * b.cellSize;
    for (let zi = 0; zi <= rows; zi++) {
      const z = b.minZ + zi * b.cellSize;
      heights[zi + xi * (rows + 1)] = sampler.heightAt(x, z);
    }
  }
  const sizeX = b.maxX - b.minX;
  const sizeZ = b.maxZ - b.minZ;
  physics.addHeightfield(new THREE.Vector3(b.minX + sizeX / 2, 0, b.minZ + sizeZ / 2), rows, cols, heights, sizeX, sizeZ);

  // Boundary walls keep the player inside the generated collision area.
  const wallH = 600;
  const t = 2;
  const cx = b.minX + sizeX / 2;
  const cz = b.minZ + sizeZ / 2;
  const walls: Array<[number, number, number, number]> = [
    [cx, b.minZ + 4 - t, sizeX / 2, t],
    [cx, b.maxZ - 4 + t, sizeX / 2, t],
    [b.minX + 4 - t, cz, t, sizeZ / 2],
    [b.maxX - 4 + t, cz, t, sizeZ / 2],
  ];
  for (const [x, z, hx, hz] of walls) {
    physics.addStaticShape({ shape: 'box', size: new THREE.Vector3(hx, wallH / 2, hz), position: new THREE.Vector3(x, 0, z) });
  }
}
