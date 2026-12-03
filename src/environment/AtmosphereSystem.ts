import * as THREE from 'three';
import {
  TIME_OF_DAY_PRESETS, WEATHER_PRESETS, WIND_DIRECTION,
  type TimeOfDayId, type TimeOfDayPreset, type WeatherId, type WeatherPreset,
} from '../config/environment';
import type { QualityPreset } from '../config/quality';
import { SkyDome } from './SkyDome';
import { Snowfall } from './Snowfall';
import { DistantLandscape } from './DistantLandscape';
import { SNOW_COVER_UNIFORMS } from '../rendering/SnowCover';
import { TERRAIN_UNIFORMS } from '../world/terrain/TerrainMaterial';

/**
 * Owns sky, fog, sun/moon + hemisphere lighting, the image-based environment
 * map, snowfall and wind. Time of day and weather are applied from presets;
 * a continuous day/night cycle would interpolate presets over time and call
 * `applyPreset` with the blended values.
 */
export class AtmosphereSystem {
  readonly sky = new SkyDome();
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly fog: THREE.FogExp2;
  readonly distant: DistantLandscape;
  snowfall: Snowfall;
  /** Far snow layer: large, sparse, fog-faded flakes for depth. */
  snowfallFar: Snowfall;
  /** Dense close layer that only appears in a blizzard (driving snow right at the lens). */
  snowfallNear: Snowfall;
  readonly sunDirection = new THREE.Vector3();
  timeOfDay!: TimeOfDayPreset;
  weather!: WeatherPreset;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly envScene = new THREE.Scene();
  private shadowExtent = 55;
  private readonly wind = new THREE.Vector2();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly renderer: THREE.WebGLRenderer,
    quality: QualityPreset,
  ) {
    this.fog = new THREE.FogExp2(0x8090a0, 0.002);
    scene.fog = this.fog;
    scene.add(this.sky.mesh);
    this.distant = new DistantLandscape(7351);
    scene.add(this.distant.group);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.pmrem = new THREE.PMREMGenerator(renderer);
    const envSky = new THREE.Mesh(this.sky.mesh.geometry, this.sky.mesh.material);
    this.envScene.add(envSky);

    this.snowfall = new Snowfall(quality.snowParticles);
    scene.add(this.snowfall.points);
    this.snowfallFar = new Snowfall(Math.round(quality.snowParticles * 0.45), new THREE.Vector3(190, 70, 190), 2.2);
    scene.add(this.snowfallFar.points);
    this.snowfallNear = new Snowfall(Math.round(quality.snowParticles * 0.5), new THREE.Vector3(22, 14, 22), 0.75);
    scene.add(this.snowfallNear.points);
    this.applyQuality(quality);
  }

  applyQuality(q: QualityPreset): void {
    this.sun.castShadow = q.shadows;
    this.sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
    this.sun.shadow.radius = q.shadowRadius;
    this.shadowExtent = q.shadowMapSize >= 4096 ? 70 : 55;
    const cam = this.sun.shadow.camera;
    cam.left = -this.shadowExtent;
    cam.right = this.shadowExtent;
    cam.top = this.shadowExtent;
    cam.bottom = -this.shadowExtent;
    cam.near = 1;
    cam.far = 600;
    cam.updateProjectionMatrix();
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    if (this.snowfall.capacity !== q.snowParticles) {
      this.scene.remove(this.snowfall.points, this.snowfallFar.points, this.snowfallNear.points);
      this.snowfall.dispose();
      this.snowfallFar.dispose();
      this.snowfallNear.dispose();
      this.snowfallNear = new Snowfall(Math.round(q.snowParticles * 0.5), new THREE.Vector3(22, 14, 22), 0.75);
      this.scene.add(this.snowfallNear.points);
      this.snowfall = new Snowfall(q.snowParticles);
      this.snowfallFar = new Snowfall(Math.round(q.snowParticles * 0.45), new THREE.Vector3(190, 70, 190), 2.2);
      this.scene.add(this.snowfall.points, this.snowfallFar.points);
      if (this.weather) this.configureSnow();
    }
  }

  apply(timeId: TimeOfDayId, weatherId: WeatherId): void {
    this.timeOfDay = TIME_OF_DAY_PRESETS[timeId];
    this.weather = WEATHER_PRESETS[weatherId];
    const t = this.timeOfDay;
    const w = this.weather;

    const el = THREE.MathUtils.degToRad(t.sunElevation);
    const az = THREE.MathUtils.degToRad(t.sunAzimuth);
    this.sunDirection.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();

    const u = this.sky.uniforms;
    u.uZenith.value.set(t.skyZenith);
    u.uHorizon.value.set(t.fogColor).lerp(new THREE.Color(t.skyHorizon), 0.55);
    u.uGround.value.set(t.skyGround);
    u.uSunGlow.value.set(t.sunGlow).multiplyScalar(w.fogMultiplier > 1.5 ? 0.3 : 1);
    u.uSunDir.value.copy(this.sunDirection);
    u.uStars.value = t.sunIntensity < 0.7 && w.fogMultiplier < 1.5 ? 1 : 0;
    u.uAurora.value = w.fogMultiplier < 1.5 ? t.aurora : 0;
    u.uCloudCover.value = Math.min(0.95, 0.35 + w.snowIntensity * 0.3 + (w.fogMultiplier - 1) * 0.2);
    u.uCloudColor.value.set(t.fogColor).lerp(new THREE.Color(t.skyZenith), 0.25).multiplyScalar(t.sunIntensity < 0.6 ? 0.55 : 1.05);
    SNOW_COVER_UNIFORMS.uSnowAmount.value = 0.45 + Math.min(1, w.snowIntensity) * 0.35;

    this.fog.color.set(t.fogColor);
    this.fog.density = t.fogDensity * w.fogMultiplier;
    const horizon = u.uHorizon.value.clone().lerp(this.fog.color, Math.min(1, 0.4 + (w.fogMultiplier - 1) * 0.5));
    const lightTint = new THREE.Color(t.hemiSky).multiplyScalar(Math.min(1.1, 0.35 + t.sunIntensity * 0.35));
    this.distant.setAtmosphere(
      horizon,
      new THREE.Color(0x323a46).multiply(lightTint).multiplyScalar(1.4),
      new THREE.Color(0xdfe5ee).multiply(lightTint),
    );
    this.distant.group.visible = w.fogMultiplier < 2;
    // Heavy weather mutes direct light.
    const overcast = THREE.MathUtils.clamp((w.fogMultiplier - 1) * 0.35, 0, 0.6);
    this.sun.color.set(t.sunColor);
    this.sun.intensity = t.sunIntensity * (1 - overcast);
    this.hemi.color.set(t.hemiSky);
    this.hemi.groundColor.set(t.hemiGround);
    this.hemi.intensity = t.hemiIntensity * (1 + overcast * 0.3);

    this.wind.set(WIND_DIRECTION.x, WIND_DIRECTION.z).multiplyScalar(w.windStrength * 3.2);
    this.configureSnow();
    this.snowfall.setFog(this.fog.color, this.fog.density);
    this.snowfallFar.setFog(this.fog.color, this.fog.density);
    this.snowfallNear.setFog(this.fog.color, this.fog.density);
    TERRAIN_UNIFORMS.uSparkle.value = t.sunIntensity < 0.8 ? 0.35 : Math.min(1, 0.4 + t.sunIntensity * 0.3) * (1 - overcast);
    TERRAIN_UNIFORMS.uWindDir.value.set(WIND_DIRECTION.x, WIND_DIRECTION.z);
    this.rebuildEnvironment(t.envIntensity);
  }

  private configureSnow(): void {
    const w = this.weather;
    const color = new THREE.Color(0xf4f7fb).multiplyScalar(this.timeOfDay.snowBrightness).lerp(this.fog.color, 0.15);
    const opts = { fall: w.fallSpeed, windX: this.wind.x, windZ: this.wind.y, color, pixelRatio: this.renderer.getPixelRatio() };
    this.snowfall.configure({ ...opts, intensity: w.snowIntensity });
    this.snowfallFar.configure({ ...opts, intensity: w.snowIntensity * 0.8, color: color.clone().lerp(this.fog.color, 0.35) });
    this.snowfallNear.configure({ ...opts, intensity: (w.snowIntensity - 1.6) / 0.7 });
  }

  private rebuildEnvironment(intensity: number): void {
    this.envTarget?.dispose();
    this.sky.mesh.position.set(0, 0, 0);
    this.envTarget = this.pmrem.fromScene(this.envScene, 0.02, 0.1, 5000);
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = intensity;
  }

  get windVector(): THREE.Vector2 {
    return this.wind;
  }

  /** Perception multiplier (0..1) for AI sight in current light/weather. */
  get visibilityFactor(): number {
    return this.timeOfDay.visibility * this.weather.visibility;
  }

  get artificialLights(): boolean {
    return this.timeOfDay.artificialLights;
  }

  update(time: number, camera: THREE.Camera, focus: THREE.Vector3): void {
    this.sky.followCamera(camera);
    this.sky.uniforms.uTime.value = time;
    this.snowfall.update(time, camera);
    this.snowfallFar.update(time, camera);
    this.snowfallNear.update(time, camera);
    // Shadow frustum follows the focus point, snapped to shadow texels to avoid shimmer.
    const texel = (this.shadowExtent * 2) / this.sun.shadow.mapSize.x;
    const fx = Math.round(focus.x / texel) * texel;
    const fz = Math.round(focus.z / texel) * texel;
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.position.set(fx, focus.y, fz).addScaledVector(this.sunDirection, 300);
    this.sun.target.updateMatrixWorld();
  }

  dispose(): void {
    this.envTarget?.dispose();
    this.pmrem.dispose();
    this.snowfall.dispose();
    this.snowfallFar.dispose();
    this.snowfallNear.dispose();
  }
}
