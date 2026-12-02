import * as THREE from 'three';
import { createTextureSet, type TextureSet } from './ProceduralTextures';
import { applySnowCover } from './SnowCover';

/** Exterior materials that accumulate snow on upward-facing surfaces. */
const SNOWABLE = new Set<string>([
  'concrete', 'concreteDark', 'asphalt', 'corrugatedOlive', 'corrugatedGrey', 'corrugatedWhite',
  'metalDark', 'metalPainted', 'metalYellow', 'steel', 'rubber', 'wood', 'hazard', 'fabricDark',
  'vehicleOlive', 'vehicleGrey', 'vehicleWhite', 'claddingGreen', 'claddingRust', 'claddingSand', 'concretePanel', 'canvas',
  'sandbag', 'tentCanvas', 'signYellow',
]);

/** Container / vehicle paint palette (linear-ish sRGB hex). */
export const PAINT_COLORS = [0x7a2f22, 0x3d5163, 0x4d5a3a, 0x8a8f93, 0x96702a] as const;

export type MaterialKey =
  | 'concrete' | 'concreteDark' | 'asphalt' | 'snow' | 'ice'
  | 'corrugatedOlive' | 'corrugatedGrey' | 'corrugatedWhite'
  | 'metalDark' | 'metalPainted' | 'metalYellow' | 'steel' | 'rubber'
  | 'glass' | 'glassLit' | 'windowLit' | 'windowDark' | 'lampBulb' | 'redBeacon'
  | 'wood' | 'helipad' | 'hazard' | 'fabricDark' | 'rock' | 'bark' | 'interiorFloor' | 'interiorWall' | 'paper'
  | 'chainLink' | 'vehicleOlive' | 'vehicleGrey' | 'vehicleWhite'
  | 'claddingGreen' | 'claddingRust' | 'claddingSand' | 'concretePanel' | 'canvas'
  | 'furniture' | 'furnitureMetal' | 'floodLens' | 'sandbag' | 'tentCanvas' | 'signYellow';

/**
 * Shared PBR material cache. Sharing materials (rather than creating one per
 * mesh) keeps shader programs low and lets the StaticBatcher merge geometry.
 */
export class MaterialLibrary {
  readonly textures: TextureSet;
  private readonly cache = new Map<string, THREE.Material>();
  private readonly nightEmissive: Array<{ mat: THREE.MeshStandardMaterial; on: number }> = [];
  private lightPoolMaterial: THREE.MeshBasicMaterial | null = null;

  constructor(textureSize: number, anisotropy: number) {
    this.textures = createTextureSet(textureSize, anisotropy);
  }

  get(key: MaterialKey): THREE.MeshStandardMaterial {
    let m = this.cache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (!m) {
      m = this.create(key);
      m.name = key;
      if (SNOWABLE.has(key)) applySnowCover(m);
      this.cache.set(key, m);
    }
    return m;
  }

  /** Container/vehicle paint variants share textures, differ by colour. */
  paint(index: number): THREE.MeshStandardMaterial {
    const key = `paint.${index % PAINT_COLORS.length}`;
    let m = this.cache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: PAINT_COLORS[index % PAINT_COLORS.length],
        map: this.textures.grime,
        normalMap: this.textures.corrugatedNormal,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughness: 0.62,
        metalness: 0.35,
      });
      m.name = key;
      applySnowCover(m);
      this.cache.set(key, m);
    }
    return m;
  }

  /** Switch emissive "night" materials (windows, lamps) on or off. */
  setArtificialLights(on: boolean): void {
    for (const { mat, on: intensity } of this.nightEmissive) mat.emissiveIntensity = on ? intensity : 0;
    if (this.lightPoolMaterial) this.lightPoolMaterial.visible = on;
  }

  /** Additive warm ground decal faking a lamp's light pool (no real light cost). */
  lightPool(): THREE.MeshBasicMaterial {
    if (!this.lightPoolMaterial) {
      const size = 128;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d')!;
      const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.lightPoolMaterial = new THREE.MeshBasicMaterial({
        map: tex,
        color: 0xffb46a,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        fog: true,
      });
      this.lightPoolMaterial.name = 'lightPool';
    }
    return this.lightPoolMaterial;
  }

  private emissive(color: number, intensity: number, base: number): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({ color: base, emissive: color, emissiveIntensity: intensity, roughness: 0.4 });
    this.nightEmissive.push({ mat, on: intensity });
    return mat;
  }

  private create(key: MaterialKey): THREE.MeshStandardMaterial {
    const t = this.textures;
    switch (key) {
      case 'concrete':
        return new THREE.MeshStandardMaterial({ map: t.concreteAlbedo, normalMap: t.concreteNormal, roughness: 0.92, color: 0xd5d8dc });
      case 'concreteDark':
        return new THREE.MeshStandardMaterial({ map: t.concreteAlbedo, normalMap: t.concreteNormal, roughness: 0.95, color: 0x8b8f94 });
      case 'asphalt':
        return new THREE.MeshStandardMaterial({ map: t.concreteAlbedo, normalMap: t.concreteNormal, roughness: 0.9, color: 0x55595f });
      case 'snow':
        return new THREE.MeshStandardMaterial({ color: 0xf2f5fa, normalMap: t.snowNormal, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.82, map: t.snowDetail });
      case 'ice':
        return new THREE.MeshStandardMaterial({ color: 0xbfd6e6, roughness: 0.15, metalness: 0.05 });
      case 'corrugatedOlive':
        return new THREE.MeshStandardMaterial({ color: 0x56604a, map: t.grime, normalMap: t.corrugatedNormal, roughness: 0.6, metalness: 0.4 });
      case 'corrugatedGrey':
        return new THREE.MeshStandardMaterial({ color: 0x7d838a, map: t.grime, normalMap: t.corrugatedNormal, roughness: 0.55, metalness: 0.5 });
      case 'corrugatedWhite':
        return new THREE.MeshStandardMaterial({ color: 0xc8cbc8, map: t.grime, normalMap: t.corrugatedNormal, roughness: 0.6, metalness: 0.3 });
      case 'metalDark':
        return new THREE.MeshStandardMaterial({ color: 0x2c3034, normalMap: t.panelNormal, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.55, metalness: 0.7 });
      case 'metalPainted':
        return new THREE.MeshStandardMaterial({ color: 0x5b6457, map: t.grime, normalMap: t.panelNormal, roughness: 0.5, metalness: 0.45 });
      case 'metalYellow':
        return new THREE.MeshStandardMaterial({ color: 0xb58a1e, map: t.grime, roughness: 0.55, metalness: 0.4 });
      case 'steel':
        return new THREE.MeshStandardMaterial({ color: 0x9aa1a8, roughness: 0.35, metalness: 0.9 });
      case 'rubber':
        return new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.9 });
      case 'glass':
        return new THREE.MeshStandardMaterial({ color: 0x1d2a33, roughness: 0.08, metalness: 0.6, transparent: true, opacity: 0.85 });
      case 'glassLit':
        return this.emissive(0xffc985, 1.6, 0x3a3a30);
      case 'windowLit':
        return this.emissive(0xffcf8a, 2.2, 0x2a2620);
      case 'windowDark':
        return new THREE.MeshStandardMaterial({ color: 0x141a20, roughness: 0.1, metalness: 0.7 });
      case 'lampBulb':
        return this.emissive(0xffd9a0, 9, 0xffffff);
      case 'redBeacon':
        return this.emissive(0xff2a1a, 6, 0x400000);
      case 'wood':
        return new THREE.MeshStandardMaterial({ map: t.woodAlbedo, roughness: 0.85 });
      case 'helipad':
        return new THREE.MeshStandardMaterial({ map: t.helipad, normalMap: t.concreteNormal, roughness: 0.9 });
      case 'hazard':
        return new THREE.MeshStandardMaterial({ color: 0xa8361f, roughness: 0.7, map: t.grime });
      case 'fabricDark':
        return new THREE.MeshStandardMaterial({ color: 0x2a2e33, normalMap: t.fabricNormal, roughness: 0.95 });
      case 'rock':
        return new THREE.MeshStandardMaterial({ map: t.rockAlbedo, normalMap: t.rockNormal, roughness: 0.95, vertexColors: true });
      case 'bark':
        return new THREE.MeshStandardMaterial({ map: t.barkAlbedo, roughness: 0.95 });
      case 'interiorFloor':
        return new THREE.MeshStandardMaterial({ color: 0x4c4a45, map: t.concreteAlbedo, roughness: 0.75 });
      case 'interiorWall':
        return new THREE.MeshStandardMaterial({ color: 0xa9a99e, map: t.grime, roughness: 0.9 });
      case 'chainLink': {
        const size = 128;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d')!;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(0, 0); ctx.lineTo(size, size);
        ctx.moveTo(size, 0); ctx.lineTo(0, size);
        ctx.stroke();
        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 4;
        return new THREE.MeshStandardMaterial({
          color: 0x8c949b, alphaMap: tex, alphaTest: 0.45, side: THREE.DoubleSide, metalness: 0.8, roughness: 0.45,
        });
      }
      case 'vehicleOlive':
        return new THREE.MeshStandardMaterial({ color: 0x4a5240, map: t.grime, normalMap: t.panelNormal, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.55, metalness: 0.35 });
      case 'vehicleGrey':
        return new THREE.MeshStandardMaterial({ color: 0x6b7178, map: t.grime, normalMap: t.panelNormal, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.5, metalness: 0.4 });
      case 'vehicleWhite':
        return new THREE.MeshStandardMaterial({ color: 0xb9bdb8, map: t.grime, normalMap: t.panelNormal, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.5, metalness: 0.35 });
      case 'claddingGreen':
        return new THREE.MeshStandardMaterial({ color: 0x4f5a4c, map: t.grime, normalMap: t.corrugatedNormal, roughness: 0.62, metalness: 0.35 });
      case 'claddingRust':
        return new THREE.MeshStandardMaterial({ color: 0x6e3b2c, map: t.grime, normalMap: t.corrugatedNormal, roughness: 0.68, metalness: 0.3 });
      case 'claddingSand':
        return new THREE.MeshStandardMaterial({ color: 0x8f8670, map: t.grime, normalMap: t.corrugatedNormal, roughness: 0.66, metalness: 0.25 });
      case 'concretePanel':
        return new THREE.MeshStandardMaterial({ color: 0xbfc2c2, map: t.concreteAlbedo, normalMap: t.panelNormal, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.9 });
      case 'canvas':
        return new THREE.MeshStandardMaterial({ color: 0x5a5e48, normalMap: t.fabricNormal, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.95 });
      case 'furniture':
        return new THREE.MeshStandardMaterial({ map: t.woodAlbedo, roughness: 0.7 });
      case 'furnitureMetal':
        return new THREE.MeshStandardMaterial({ color: 0x5b6457, map: t.grime, roughness: 0.5, metalness: 0.45 });
      case 'floodLens':
        return this.emissive(0xfff0d8, 14, 0xffffff);
      case 'sandbag':
        return new THREE.MeshStandardMaterial({ color: 0x8a7e62, normalMap: t.fabricNormal, normalScale: new THREE.Vector2(1.5, 1.5), roughness: 0.97 });
      case 'tentCanvas':
        return new THREE.MeshStandardMaterial({ color: 0xc9c7b8, normalMap: t.fabricNormal, side: THREE.DoubleSide, roughness: 0.95 });
      case 'signYellow':
        return new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.6, metalness: 0.2 });
      case 'paper':
        return new THREE.MeshStandardMaterial({ color: 0xe9e2c8, roughness: 0.9, emissive: 0x332e20, emissiveIntensity: 0.4 });
    }
  }
}
