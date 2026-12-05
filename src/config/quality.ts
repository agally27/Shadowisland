/** Graphics quality presets. Every rendering cost knob is centralised here. */
export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';

export interface QualityPreset {
  label: string;
  maxPixelRatio: number;
  renderScale: number;
  shadows: boolean;
  shadowMapSize: number;
  shadowRadius: number;
  postProcessing: boolean;
  msaaSamples: number;
  bloom: boolean;
  ambientOcclusion: boolean;
  snowParticles: number;
  /** Ground-hugging blowing-snow particles. */
  blowingSnowParticles: number;
  /** Fast flakes smear into motion streaks (gusts). */
  snowStreaks: boolean;
  /** Lamps (nearest to the camera) that light falling snow; beams always do. */
  snowLightLamps: number;
  /** Soft halos around lamps and searchlight lenses, blinking beacons. */
  lightGlows: boolean;
  /** Searchlight beams with drifting snow texture and a wide scatter halo. */
  beamDetail: boolean;
  /** Multiplier applied to terrain LOD switch distances. */
  terrainLodScale: number;
  vegetationDistance: number;
  vegetationHighDetailDistance: number;
  dynamicSpotLights: boolean;
  /** Real (shadowless) spotlights for floodlight masts / light towers. */
  industrialLights: number;
  textureSize: number;
  anisotropy: number;
}

export const QUALITY_PRESETS: Record<QualityLevel, QualityPreset> = {
  low: {
    label: 'Low',
    maxPixelRatio: 1,
    renderScale: 0.8,
    // No shadow pass: halves draw calls; the default on phones and tablets.
    shadows: false,
    shadowMapSize: 1024,
    shadowRadius: 1,
    postProcessing: false,
    msaaSamples: 0,
    bloom: false,
    ambientOcclusion: false,
    snowParticles: 2000,
    blowingSnowParticles: 800,
    snowStreaks: false,
    snowLightLamps: 3,
    lightGlows: true,
    beamDetail: false,
    terrainLodScale: 0.6,
    vegetationDistance: 320,
    vegetationHighDetailDistance: 70,
    dynamicSpotLights: false,
    industrialLights: 0,
    textureSize: 256,
    anisotropy: 1,
  },
  medium: {
    label: 'Medium',
    maxPixelRatio: 1,
    renderScale: 1,
    shadows: true,
    shadowMapSize: 2048,
    shadowRadius: 2,
    postProcessing: true,
    msaaSamples: 4,
    bloom: true,
    ambientOcclusion: false,
    snowParticles: 6000,
    blowingSnowParticles: 1600,
    snowStreaks: true,
    snowLightLamps: 6,
    lightGlows: true,
    beamDetail: true,
    terrainLodScale: 0.85,
    vegetationDistance: 650,
    vegetationHighDetailDistance: 110,
    dynamicSpotLights: true,
    industrialLights: 2,
    textureSize: 512,
    anisotropy: 4,
  },
  high: {
    label: 'High',
    maxPixelRatio: 1.5,
    renderScale: 1,
    shadows: true,
    shadowMapSize: 2048,
    shadowRadius: 3,
    postProcessing: true,
    msaaSamples: 4,
    bloom: true,
    ambientOcclusion: false,
    snowParticles: 10000,
    blowingSnowParticles: 2600,
    snowStreaks: true,
    snowLightLamps: 10,
    lightGlows: true,
    beamDetail: true,
    terrainLodScale: 1,
    vegetationDistance: 900,
    vegetationHighDetailDistance: 150,
    dynamicSpotLights: true,
    industrialLights: 4,
    textureSize: 1024,
    anisotropy: 8,
  },
  ultra: {
    label: 'Ultra',
    maxPixelRatio: 2,
    renderScale: 1,
    shadows: true,
    shadowMapSize: 4096,
    shadowRadius: 3,
    postProcessing: true,
    msaaSamples: 4,
    bloom: true,
    ambientOcclusion: true,
    snowParticles: 16000,
    blowingSnowParticles: 4000,
    snowStreaks: true,
    snowLightLamps: 10,
    lightGlows: true,
    beamDetail: true,
    terrainLodScale: 1.3,
    vegetationDistance: 1200,
    vegetationHighDetailDistance: 200,
    dynamicSpotLights: true,
    industrialLights: 6,
    textureSize: 1024,
    anisotropy: 16,
  },
};

export const QUALITY_LEVELS: readonly QualityLevel[] = ['low', 'medium', 'high', 'ultra'];
