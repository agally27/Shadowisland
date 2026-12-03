/**
 * Time-of-day and weather presets. The AtmosphereSystem blends between these;
 * a full dynamic day/night cycle only needs to interpolate preset keyframes.
 */
export type TimeOfDayId = 'day' | 'dawn' | 'overcast' | 'dusk' | 'night';
export type WeatherId = 'clear' | 'snow' | 'gale' | 'blizzard';

export interface TimeOfDayPreset {
  label: string;
  /** Sun (or moon) elevation and azimuth in degrees. Azimuth 0 = north (-Z), 90 = east (+X). */
  sunElevation: number;
  sunAzimuth: number;
  sunColor: number;
  sunIntensity: number;
  skyZenith: number;
  skyHorizon: number;
  skyGround: number;
  sunGlow: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  envIntensity: number;
  fogColor: number;
  fogDensity: number;
  exposure: number;
  /** Whether artificial lights (lamps, windows, searchlights) are switched on. */
  artificialLights: boolean;
  /** 0..1 perception multiplier for guards' sight range in this lighting. */
  visibility: number;
  /** Intensity multiplier for industrial floodlights / light towers. */
  industrialLight: number;
  /** Snowflake brightness (relative); low light dims distant flakes. */
  snowBrightness: number;
  /** Aurora borealis strength in the sky (0 = none). */
  aurora: number;
  /** Ground mist density (0..1). */
  mist: number;
  /** Colour grade: highlight tint and shadow tint (display-space multipliers). */
  gradeHighlight: number;
  gradeShadow: number;
}

export const TIME_OF_DAY_PRESETS: Record<TimeOfDayId, TimeOfDayPreset> = {
  // Bright, cold, hazy Arctic daylight: pale blue sky, cyan-blue aerial
  // perspective, dark exposed rock against snow.
  day: {
    label: 'Arctic Day',
    sunElevation: 24,
    sunAzimuth: 150,
    sunColor: 0xfff2e4,
    sunIntensity: 2.4,
    skyZenith: 0x4f86bd,
    skyHorizon: 0xb8d4e8,
    skyGround: 0xa8bdd0,
    sunGlow: 0xfff6e8,
    hemiSky: 0xbcd6f0,
    hemiGround: 0x6c7f94,
    hemiIntensity: 1.15,
    envIntensity: 0.9,
    fogColor: 0x95b8d6,
    fogDensity: 0.0017,
    exposure: 0.62,
    artificialLights: false,
    visibility: 1,
    industrialLight: 0,
    snowBrightness: 1,
    mist: 0.22,
    aurora: 0,
    gradeHighlight: 0xf4f8ff,
    gradeShadow: 0xc8dcff,
  },
  dawn: {
    label: 'Polar Dawn',
    sunElevation: 9,
    sunAzimuth: 120,
    sunColor: 0xffc49a,
    sunIntensity: 2.2,
    skyZenith: 0x4d6a8f,
    skyHorizon: 0xd9b8a8,
    skyGround: 0x9aa4b0,
    sunGlow: 0xffb27a,
    hemiSky: 0xb5c6dc,
    hemiGround: 0x5d6470,
    hemiIntensity: 0.9,
    envIntensity: 0.7,
    fogColor: 0xa9b3c2,
    fogDensity: 0.0022,
    exposure: 0.95,
    artificialLights: true,
    visibility: 0.85,
    industrialLight: 0.6,
    snowBrightness: 0.95,
    mist: 0.6,
    aurora: 0,
    gradeHighlight: 0xfff4ec,
    gradeShadow: 0xd8dcf4,
  },
  overcast: {
    label: 'Overcast Day',
    sunElevation: 22,
    sunAzimuth: 170,
    sunColor: 0xe8eef7,
    sunIntensity: 1.5,
    skyZenith: 0x7d8a9b,
    skyHorizon: 0xb4bdc8,
    skyGround: 0xb0b8c2,
    sunGlow: 0xffffff,
    hemiSky: 0xd6deea,
    hemiGround: 0x7a828c,
    hemiIntensity: 1.0,
    envIntensity: 0.75,
    fogColor: 0xa3adb9,
    fogDensity: 0.0024,
    exposure: 0.7,
    artificialLights: false,
    visibility: 1,
    industrialLight: 0,
    snowBrightness: 0.9,
    mist: 0.35,
    aurora: 0,
    gradeHighlight: 0xf2f6fa,
    gradeShadow: 0xd0dcec,
  },
  /** Default: late afternoon sliding into dusk — cold blue-grey with a faint low sun. */
  dusk: {
    label: 'Arctic Dusk',
    sunElevation: 6,
    sunAzimuth: 235,
    sunColor: 0xf2b48e,
    sunIntensity: 1.15,
    skyZenith: 0x25344d,
    skyHorizon: 0x8a95a8,
    skyGround: 0x5c6677,
    sunGlow: 0xcf9677,
    hemiSky: 0x7b8cab,
    hemiGround: 0x353c4a,
    hemiIntensity: 0.9,
    envIntensity: 0.55,
    fogColor: 0x6a778b,
    fogDensity: 0.0022,
    exposure: 0.98,
    artificialLights: true,
    visibility: 0.75,
    industrialLight: 0.95,
    snowBrightness: 0.82,
    mist: 0.18,
    aurora: 0,
    gradeHighlight: 0xeef0fa,
    gradeShadow: 0xb9c8ea,
  },
  night: {
    label: 'Polar Night',
    sunElevation: 28,
    sunAzimuth: 200,
    sunColor: 0x9db4ff,
    sunIntensity: 0.62,
    skyZenith: 0x070d1a,
    skyHorizon: 0x22304a,
    skyGround: 0x171e2a,
    sunGlow: 0x5c74b0,
    hemiSky: 0x4a6090,
    hemiGround: 0x151a24,
    hemiIntensity: 0.75,
    envIntensity: 0.45,
    fogColor: 0x1f2a3e,
    fogDensity: 0.0026,
    exposure: 1.55,
    artificialLights: true,
    visibility: 0.5,
    industrialLight: 1,
    snowBrightness: 0.6,
    mist: 0.6,
    aurora: 1,
    gradeHighlight: 0xe8f0ff,
    gradeShadow: 0xb8ccff,
  },
};

export interface WeatherPreset {
  label: string;
  snowIntensity: number;
  fallSpeed: number;
  windStrength: number;
  fogMultiplier: number;
  /** Multiplier on guards' sight range. */
  visibility: number;
}

export const WEATHER_PRESETS: Record<WeatherId, WeatherPreset> = {
  clear: { label: 'Light Flurries', snowIntensity: 0.25, fallSpeed: 0.9, windStrength: 0.25, fogMultiplier: 0.65, visibility: 1 },
  snow: { label: 'Snowfall', snowIntensity: 1, fallSpeed: 1.2, windStrength: 0.55, fogMultiplier: 1, visibility: 0.85 },
  gale: { label: 'Wind-driven Snow', snowIntensity: 1.5, fallSpeed: 1.7, windStrength: 1.15, fogMultiplier: 1.35, visibility: 0.72 },
  /**
   * Default: a driving blizzard. Dense, fast, sideways snow and a hard wind,
   * but the fog is held back enough that the compound's lights still read
   * from the ridge overlook (~100–150 m).
   */
  blizzard: { label: 'Blizzard', snowIntensity: 2.3, fallSpeed: 2.6, windStrength: 1.7, fogMultiplier: 1.75, visibility: 0.6 },
};

/** Base wind direction (unit XZ) — weather scales its strength. */
export const WIND_DIRECTION = { x: 0.82, z: 0.57 } as const;
