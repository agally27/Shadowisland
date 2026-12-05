import * as THREE from 'three';
import {
  TIME_OF_DAY_PRESETS, WEATHER_PRESETS, WIND_DIRECTION,
  type TimeOfDayId, type TimeOfDayPreset, type WeatherId, type WeatherPreset,
} from '../config/environment';
import type { QualityPreset } from '../config/quality';
import { SkyDome } from './SkyDome';
import { Snowfall } from './Snowfall';
import { WindSystem } from './WindSystem';
import { SnowLighting } from './SnowLighting';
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
  /** Dense close layer: driving snow right at the lens in a blizzard and in gusts. */
  snowfallNear: Snowfall;
  /** Blowing snow skimming the ground, driven by wind and gusts. */
  blowingSnow: Snowfall;
  /** Prevailing wind and gusts; drives every wind-borne effect. */
  readonly wind = new WindSystem();
  /** Searchlights and lamps that light up falling snow. */
  readonly snowLighting = new SnowLighting();
  readonly sunDirection = new THREE.Vector3();
  timeOfDay!: TimeOfDayPreset;
  weather!: WeatherPreset;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly envScene = new THREE.Scene();
  private shadowExtent = 55;
  private baseFogDensity = 0.002;
  private quality: QualityPreset;
  private groundFn: ((x: number, z: number) => number) | null = null;
  private obstacles: Array<{ x: number; z: number; r: number }> = [];
  private readonly eddies = Array.from({ length: 6 }, () => new THREE.Vector4());
  private readonly viewport = new THREE.Vector2();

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

    this.quality = quality;
    [this.snowfall, this.snowfallFar, this.snowfallNear, this.blowingSnow] = this.createSnow(quality);
    this.applyQuality(quality);
  }

  /** Main, far, near and ground layers sized for a quality preset. */
  private createSnow(q: QualityPreset): [Snowfall, Snowfall, Snowfall, Snowfall] {
    const lighting = this.snowLighting;
    const streaks = q.snowStreaks;
    const main = new Snowfall(q.snowParticles, { lighting, streaks, gustDensity: 0.35 });
    // Far: large, sparse, fog-faded flakes for depth (and the scope's view).
    const far = new Snowfall(Math.round(q.snowParticles * 0.45), {
      box: new THREE.Vector3(190, 70, 190), size: 2.2, lighting, streaks: false, gustDensity: 0.3,
    });
    // Near: soft, larger-looking flakes crossing right in front of the lens.
    const near = new Snowfall(Math.round(q.snowParticles * 0.5), {
      box: new THREE.Vector3(22, 14, 22), size: 0.6, lighting, streaks, gustDensity: 0.7, windScale: 1.15,
    });
    const ground = new Snowfall(q.blowingSnowParticles, {
      box: new THREE.Vector3(56, 6, 56), size: 0.55, ground: true, lighting, streaks, gustDensity: 0.65, windScale: 1.6,
    });
    if (this.groundFn) ground.setGround(this.groundFn);
    for (const l of [main, far, near, ground]) this.scene.add(l.points);
    return [main, far, near, ground];
  }

  /** Terrain height for blowing snow (ground layer). */
  setGround(fn: (x: number, z: number) => number): void {
    this.groundFn = fn;
    this.blowingSnow.setGround(fn);
  }

  /** Structures (xz centre, radius) whose lee makes snow eddy. */
  setObstacles(list: Array<{ x: number; z: number; r: number }>): void {
    this.obstacles = list;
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
    this.snowLighting.maxLamps = q.snowLightLamps;
    const prev = this.quality;
    this.quality = q;
    if (prev !== q && (prev.snowParticles !== q.snowParticles || prev.snowStreaks !== q.snowStreaks || prev.blowingSnowParticles !== q.blowingSnowParticles)) {
      for (const l of this.layers) {
        this.scene.remove(l.points);
        l.dispose();
      }
      [this.snowfall, this.snowfallFar, this.snowfallNear, this.blowingSnow] = this.createSnow(q);
      if (this.weather) this.configureSnow();
    }
  }

  private get layers(): Snowfall[] {
    return [this.snowfall, this.snowfallFar, this.snowfallNear, this.blowingSnow];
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
    // Snow cloud hides the sun's disc in heavy weather; a soft glow remains.
    u.uSunDisc.value = THREE.MathUtils.clamp(1 - (w.fogMultiplier - 1) * 1.2, 0, 1);
    u.uStars.value = t.sunIntensity < 0.7 && w.fogMultiplier < 1.5 ? 1 : 0;
    u.uAurora.value = w.fogMultiplier < 1.5 ? t.aurora : 0;
    u.uCloudCover.value = Math.min(0.95, 0.35 + w.snowIntensity * 0.3 + (w.fogMultiplier - 1) * 0.2);
    u.uCloudColor.value.set(t.fogColor).lerp(new THREE.Color(t.skyZenith), 0.25).multiplyScalar(t.sunIntensity < 0.6 ? 0.55 : 1.05);
    SNOW_COVER_UNIFORMS.uSnowAmount.value = 0.45 + Math.min(1, w.snowIntensity) * 0.35;

    this.fog.color.set(t.fogColor);
    this.baseFogDensity = t.fogDensity * w.fogMultiplier;
    this.fog.density = this.baseFogDensity;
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

    this.wind.configure(w.windStrength);
    this.snowLighting.level = t.artificialLights ? 1 : 0;
    this.configureSnow();
    for (const l of this.layers) l.setFog(this.fog.color, this.fog.density);
    TERRAIN_UNIFORMS.uSparkle.value = t.sunIntensity < 0.8 ? 0.35 : Math.min(1, 0.4 + t.sunIntensity * 0.3) * (1 - overcast);
    TERRAIN_UNIFORMS.uWindDir.value.set(WIND_DIRECTION.x, WIND_DIRECTION.z);
    this.rebuildEnvironment(t.envIntensity);
  }

  private configureSnow(): void {
    const w = this.weather;
    const color = new THREE.Color(0xf4f7fb).multiplyScalar(this.timeOfDay.snowBrightness).lerp(this.fog.color, 0.15);
    const opts = { fall: w.fallSpeed, color, pixelRatio: this.renderer.getPixelRatio() };
    this.snowfall.configure({ ...opts, intensity: w.snowIntensity });
    this.snowfallFar.configure({ ...opts, intensity: w.snowIntensity * 0.8, color: color.clone().lerp(this.fog.color, 0.35) });
    this.snowfallNear.configure({ ...opts, intensity: (w.snowIntensity - 1.6) / 0.7 });
    // Blowing snow needs wind and loose snow; gusts lift much more of it.
    const drift = w.snowIntensity > 0 || w.windStrength > 1 ? THREE.MathUtils.clamp((w.windStrength - 0.6) / 1.4, 0, 0.75) : 0;
    this.blowingSnow.configure({ ...opts, intensity: drift, color: color.clone().multiplyScalar(1.05) });
  }

  private rebuildEnvironment(intensity: number): void {
    this.envTarget?.dispose();
    this.sky.mesh.position.set(0, 0, 0);
    this.envTarget = this.pmrem.fromScene(this.envScene, 0.02, 0.1, 5000);
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = intensity;
  }

  /** Steady weather wind (m/s) for ballistics and the scope readout. */
  get windVector(): THREE.Vector2 {
    return this.wind.prevailing;
  }

  /** Current wind including gusts (m/s), for wind-borne visuals. */
  get windNow(): THREE.Vector2 {
    return this.wind.vector;
  }

  /** 0..1 current gust strength. */
  get gust(): number {
    return this.wind.gust;
  }

  /** Perception multiplier (0..1) for AI sight in current light/weather. */
  get visibilityFactor(): number {
    return this.timeOfDay.visibility * this.weather.visibility;
  }

  get artificialLights(): boolean {
    return this.timeOfDay.artificialLights;
  }

  update(time: number, dt: number, camera: THREE.Camera, focus: THREE.Vector3): void {
    this.sky.followCamera(camera);
    this.sky.uniforms.uTime.value = time;
    this.wind.update(dt);
    // Gusts thicken the air: visibility drops while the gust passes, but stays playable.
    const gustFog = 1 + this.wind.gust * 0.5 * Math.min(1, this.weather.windStrength / 1.2);
    this.fog.density = this.baseFogDensity * gustFog;
    this.updateEddies(camera.position);
    this.snowLighting.update(camera.position);
    this.renderer.getDrawingBufferSize(this.viewport);
    for (const l of this.layers) {
      l.setFog(this.fog.color, this.fog.density);
      l.update(time, dt, camera, this.wind, this.viewport);
    }
    // Shadow frustum follows the focus point, snapped to shadow texels to avoid shimmer.
    const texel = (this.shadowExtent * 2) / this.sun.shadow.mapSize.x;
    const fx = Math.round(focus.x / texel) * texel;
    const fz = Math.round(focus.z / texel) * texel;
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.position.set(fx, focus.y, fz).addScaledVector(this.sunDirection, 300);
    this.sun.target.updateMatrixWorld();
  }

  /** Nearest structures to the camera become eddies, centred in their lee. */
  private updateEddies(cam: THREE.Vector3): void {
    const w = this.wind.vector;
    const speed = Math.max(0.001, w.length());
    const dx = w.x / speed;
    const dz = w.y / speed;
    const near = this.obstacles
      .map((o) => ({ o, d: (o.x - cam.x) ** 2 + (o.z - cam.z) ** 2 }))
      .filter((e) => e.d < 70 * 70)
      .sort((a, b) => a.d - b.d)
      .slice(0, this.eddies.length);
    const strength = Math.min(1.4, 0.3 + speed / 8);
    near.forEach(({ o }, i) => this.eddies[i]!.set(o.x + dx * o.r * 0.8, o.z + dz * o.r * 0.8, o.r * 1.1, strength));
    const list = this.eddies.slice(0, near.length);
    this.snowfall.setEddies(list);
    this.snowfallNear.setEddies(list);
    this.blowingSnow.setEddies(list);
  }

  dispose(): void {
    this.envTarget?.dispose();
    this.pmrem.dispose();
    for (const l of this.layers) l.dispose();
  }
}
