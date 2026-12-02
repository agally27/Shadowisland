/**
 * Time-of-day and weather presets. The AtmosphereSystem blends between these;
 * a full dynamic day/night cycle only needs to interpolate preset keyframes.
 */
export type TimeOfDayId = 'dawn' | 'overcast' | 'dusk' | 'night';
export type WeatherId = 'clear' | 'snow' | 'blizzard';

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
}

export const TIME_OF_DAY_PRESETS: Record<TimeOfDayId, TimeOfDayPreset> = {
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
  },
  dusk: {
    label: 'Arctic Dusk',
    sunElevation: 7,
    sunAzimuth: 235,
    sunColor: 0xff9e6b,
    sunIntensity: 1.9,
    skyZenith: 0x223552,
    skyHorizon: 0xb7848a,
    skyGround: 0x6c7484,
    sunGlow: 0xff8a50,
    hemiSky: 0x7f92b3,
    hemiGround: 0x3c4250,
    hemiIntensity: 0.85,
    envIntensity: 0.6,
    fogColor: 0x6f7c93,
    fogDensity: 0.0024,
    exposure: 1.05,
    artificialLights: true,
    visibility: 0.75,
    industrialLight: 0.85,
    snowBrightness: 0.85,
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
  blizzard: { label: 'Blizzard', snowIntensity: 1.8, fallSpeed: 2.4, windStrength: 1.5, fogMultiplier: 2.4, visibility: 0.55 },
};

/** Base wind direction (unit XZ) — weather scales its strength. */
export const WIND_DIRECTION = { x: 0.82, z: 0.57 } as const;
