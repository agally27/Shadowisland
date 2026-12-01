import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { getAssetEntry, type AssetId } from '../assets/manifest';

export type ProceduralFactory = () => THREE.Object3D;

/**
 * Loads and caches assets referenced by id from the manifest. Each id may have
 * a procedural fallback registered; failures are logged, never fatal.
 */
export class AssetManager {
  private readonly loader = new GLTFLoader();
  private readonly gltfCache = new Map<string, Promise<GLTF | null>>();
  private readonly fallbacks = new Map<AssetId, ProceduralFactory>();
  readonly errors: string[] = [];

  registerFallback(id: AssetId, factory: ProceduralFactory): void {
    this.fallbacks.set(id, factory);
  }

  private loadGLTF(url: string): Promise<GLTF | null> {
    let p = this.gltfCache.get(url);
    if (!p) {
      p = this.loader.loadAsync(url).catch((err: unknown) => {
        const msg = `Failed to load model "${url}": ${err instanceof Error ? err.message : String(err)}`;
        console.warn(`[AssetManager] ${msg} — using procedural fallback.`);
        this.errors.push(msg);
        return null;
      });
      this.gltfCache.set(url, p);
    }
    return p;
  }

  /** Whether an authored file is configured for this id. */
  hasAuthoredAsset(id: AssetId): boolean {
    return Boolean(getAssetEntry(id).url);
  }

  /**
   * Instantiate an asset: authored GLB if configured and loadable, otherwise
   * the procedural fallback. Returns a fresh clone each call.
   */
  async instantiate(id: AssetId): Promise<THREE.Object3D> {
    const entry = getAssetEntry(id);
    if (entry.url) {
      const gltf = await this.loadGLTF(`${import.meta.env.BASE_URL}${entry.url}`);
      if (gltf) {
        const obj = gltf.scene.clone(true);
        if (entry.scale) obj.scale.setScalar(entry.scale);
        obj.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        return obj;
      }
    }
    const factory = this.fallbacks.get(id);
    if (!factory) throw new Error(`No asset or fallback registered for "${id}"`);
    return factory();
  }
}
