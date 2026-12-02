/**
 * Asset manifest — the single place where asset identifiers map to files.
 *
 * Every visual asset in the game is requested by id. If an entry has a `url`
 * (a GLB/glTF file under /public/models), the AssetManager loads it; if the
 * url is absent or loading fails, the registered procedural fallback is used.
 * To replace a placeholder with an authored model, drop the GLB into
 * public/models and set its `url` here — no gameplay code changes.
 */
export interface AssetEntry {
  /** Path relative to the site root, e.g. 'models/watchtower.glb'. */
  url?: string;
  /** Uniform scale applied to a loaded model. */
  scale?: number;
  description: string;
}

export const ASSET_MANIFEST = {
  'character.operative': { description: 'Player operative (rigged, animations: idle/walk/run/crouch).' },
  'character.guard': { description: 'Arctic garrison soldier (rigged, shares operative skeleton).' },
  'structure.hangar': { description: 'Quonset maintenance hangar.' },
  'structure.controlTower': { description: 'Heliport control tower.' },
  'structure.barracks': { description: 'Prefabricated barracks / office block.' },
  'structure.watchtower': { description: 'Timber/steel watchtower with searchlight mount.' },
  'prop.container': { description: '20/40ft shipping container.' },
  'prop.helicopter': { description: 'Medium transport helicopter.' },
  'prop.apc': { description: '8x8 armoured personnel carrier.' },
  'prop.truck': { description: '6x6 military truck (cargo / fuel variants).' },
  'structure.headquarters': { description: 'Two-storey command building.' },
  'structure.garage': { description: 'Three-bay vehicle maintenance garage.' },
  'prop.fuelTank': { description: 'Vertical fuel storage tank.' },
  'vegetation.pine': { description: 'Snow-laden pine tree with LODs.' },
} satisfies Record<string, AssetEntry>;

export type AssetId = keyof typeof ASSET_MANIFEST;

export const getAssetEntry = (id: AssetId): AssetEntry => ASSET_MANIFEST[id];
