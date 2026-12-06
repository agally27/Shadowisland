import type { QualityLevel } from '../config/quality';
import { QUALITY_LEVELS } from '../config/quality';
import type { TimeOfDayId, WeatherId } from '../config/environment';
import { TIME_OF_DAY_PRESETS, WEATHER_PRESETS } from '../config/environment';

/** Player-facing settings, persisted to localStorage. */
export interface GameSettings {
  quality: QualityLevel;
  mouseSensitivity: number;
  invertY: boolean;
  fov: number;
  masterVolume: number;
  /** Background score level (0..1), relative to the master volume. */
  musicVolume: number;
  showPerformance: boolean;
  showControls: boolean;
  timeOfDay: TimeOfDayId;
  weather: WeatherId;
  /** Drop quality automatically when the frame rate stays low. */
  autoQuality: boolean;
  /** First-person (default) or over-the-shoulder third-person view. */
  cameraMode: CameraMode;
}

export type CameraMode = 'first' | 'third';

const STORAGE_KEY = 'shadow-island.settings.v3';

export const DEFAULT_SETTINGS: GameSettings = {
  quality: 'high',
  mouseSensitivity: 1,
  invertY: false,
  fov: 62,
  masterVolume: 0.7,
  musicVolume: 0.5,
  showPerformance: false,
  showControls: true,
  timeOfDay: 'dusk',
  weather: 'blizzard',
  autoQuality: true,
  cameraMode: 'first',
};

function sanitize(raw: Partial<GameSettings>): GameSettings {
  const s = { ...DEFAULT_SETTINGS, ...raw };
  if (!QUALITY_LEVELS.includes(s.quality)) s.quality = DEFAULT_SETTINGS.quality;
  if (!(s.timeOfDay in TIME_OF_DAY_PRESETS)) s.timeOfDay = DEFAULT_SETTINGS.timeOfDay;
  if (!(s.weather in WEATHER_PRESETS)) s.weather = DEFAULT_SETTINGS.weather;
  s.mouseSensitivity = Math.min(3, Math.max(0.2, Number(s.mouseSensitivity) || 1));
  s.fov = Math.min(90, Math.max(45, Number(s.fov) || 62));
  s.masterVolume = Math.min(1, Math.max(0, Number(s.masterVolume)));
  if (Number.isNaN(s.masterVolume)) s.masterVolume = DEFAULT_SETTINGS.masterVolume;
  if (s.cameraMode !== 'first' && s.cameraMode !== 'third') s.cameraMode = DEFAULT_SETTINGS.cameraMode;
  s.musicVolume = Math.min(1, Math.max(0, Number(s.musicVolume)));
  if (Number.isNaN(s.musicVolume)) s.musicVolume = DEFAULT_SETTINGS.musicVolume;
  return s;
}

/** Picks a sensible default quality from the device before any saved choice. */
function detectQuality(): QualityLevel {
  const cores = navigator.hardwareConcurrency ?? 4;
  const ua = navigator.userAgent;
  // iPadOS reports a desktop Mac user agent; touch points give it away.
  const tablet = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  const mobile = /Mobi|Android|iPhone|iPad/i.test(ua) || tablet;
  if (mobile || cores <= 2) return 'low';
  if (cores <= 4) return 'medium';
  return 'high';
}

export class SettingsStore {
  private current: GameSettings;
  private readonly listeners = new Set<(s: GameSettings) => void>();

  constructor(overrides: Partial<GameSettings> = {}) {
    let stored: Partial<GameSettings> = { quality: detectQuality() };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) stored = { ...stored, ...(JSON.parse(raw) as Partial<GameSettings>) };
    } catch {
      // Storage unavailable (private mode / sandbox) — defaults are fine.
    }
    this.current = sanitize({ ...stored, ...overrides });
  }

  get(): Readonly<GameSettings> {
    return this.current;
  }

  update(patch: Partial<GameSettings>): void {
    this.current = sanitize({ ...this.current, ...patch });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.current));
    } catch {
      // Ignore persistence failures.
    }
    for (const l of this.listeners) l(this.current);
  }

  subscribe(listener: (s: GameSettings) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
