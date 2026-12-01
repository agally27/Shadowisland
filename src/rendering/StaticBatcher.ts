import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Merges static meshes that share a material (and shadow flags, attribute
 * layout) into single meshes. A zone built from hundreds of prefab parts
 * collapses to a few dozen draw calls. Objects flagged `userData.dynamic`
 * (doors, rotating searchlights, light pools) are left untouched.
 */
export function batchStatic(root: THREE.Object3D, name: string): { before: number; after: number; batched: THREE.Group } {
  root.updateMatrixWorld(true);
  const inverseRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<string, { material: THREE.Material; cast: boolean; receive: boolean; geos: THREE.BufferGeometry[] }>();
  const toRemove: THREE.Mesh[] = [];
  let before = 0;

  const visit = (obj: THREE.Object3D, dynamic: boolean): void => {
    const isDynamic = dynamic || obj.userData['dynamic'] === true;
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && !(obj as THREE.InstancedMesh).isInstancedMesh && !isDynamic && !Array.isArray(mesh.material)) {
      before++;
      const geo = mesh.geometry.clone();
      geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverseRoot, mesh.matrixWorld));
      const attrs = Object.keys(geo.attributes).sort().join(',');
      const key = `${mesh.material.uuid}|${mesh.castShadow}|${mesh.receiveShadow}|${geo.index ? 'i' : 'n'}|${attrs}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { material: mesh.material, cast: mesh.castShadow, receive: mesh.receiveShadow, geos: [] };
        buckets.set(key, bucket);
      }
      // Mirrored transforms flip winding; normalise by converting to non-indexed is unnecessary here
      // because prefabs never use negative scale.
      bucket.geos.push(geo);
      toRemove.push(mesh);
    }
    for (const child of obj.children) visit(child, isDynamic);
  };
  visit(root, false);

  for (const m of toRemove) m.removeFromParent();

  const batched = new THREE.Group();
  batched.name = `${name}:batched`;
  for (const bucket of buckets.values()) {
    const merged = mergeGeometries(bucket.geos, false);
    for (const g of bucket.geos) g.dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, bucket.material);
    mesh.castShadow = bucket.cast;
    mesh.receiveShadow = bucket.receive;
    mesh.matrixAutoUpdate = false;
    batched.add(mesh);
  }
  root.add(batched);
  // Drop now-empty groups to keep the graph small.
  const prune = (obj: THREE.Object3D): void => {
    for (const child of [...obj.children]) {
      prune(child);
      if (child.type === 'Group' && child.children.length === 0 && child !== batched) child.removeFromParent();
    }
  };
  prune(root);
  return { before, after: batched.children.length, batched };
}
