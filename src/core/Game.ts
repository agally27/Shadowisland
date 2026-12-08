import * as THREE from 'three';
import { EventBus } from './EventBus';
import type { GameEvents, GameState } from './GameEvents';
import { SettingsStore, type GameSettings } from './Settings';
import { InputManager } from './InputManager';
import { PhysicsWorld } from './PhysicsWorld';
import { RenderPipeline } from './RenderPipeline';
import { AssetManager } from './AssetManager';
import { PerformanceMonitor } from './PerformanceMonitor';
import { GameLoop } from './GameLoop';
import { QUALITY_PRESETS, type QualityLevel } from '../config/quality';
import { CAMERA_CONFIG } from '../config/gameConfig';
import { SPAWNS } from '../config/world/fortressLayout';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { World } from '../world/World';
import { AtmosphereSystem } from '../environment/AtmosphereSystem';
import { createSoldier } from '../characters/ProceduralSoldier';
import { Player } from '../player/Player';
import { ThirdPersonCamera } from '../player/ThirdPersonCamera';
import { FirstPersonCamera } from '../player/FirstPersonCamera';
import { WeaponViewModel } from '../player/WeaponViewModel';
import { FESTIVE_BUILDINGS, FestiveLights } from '../environment/FestiveLights';
import { AISystem } from '../ai/AISystem';
import type { VisionTarget } from '../ai/perception/Perception';
import { DoorController } from '../gameplay/DoorController';
import { InteractionSystem } from '../gameplay/InteractionSystem';
import { Inventory } from '../gameplay/Inventory';
import { MissionSystem } from '../gameplay/MissionSystem';
import { CheckpointSystem } from '../gameplay/CheckpointSystem';
import { FortressSector } from '../gameplay/SectorSetup';
import { FORTRESS_MISSION } from '../gameplay/missions/fortressAssault';
import { AudioManager } from '../audio/AudioManager';
import { SniperRifle, RIFLE_CONFIG } from '../gameplay/SniperRifle';
import { GROUPS } from './PhysicsWorld';
import { UIManager } from '../ui/UIManager';
import { installDebugApi } from './DebugApi';
import { TouchControls, isTouchDevice } from '../ui/TouchControls';
import { FootprintSystem } from '../environment/Footprints';
import { GroundMist } from '../environment/GroundMist';
import { SteamSystem, type SteamEmitter } from '../environment/Steam';
import { LightGlows, type GlowSource } from '../environment/LightGlows';
import type { SnowLampSource } from '../environment/SnowLighting';
import { Searchlight, BEAM_LENGTH, BEAM_HALF_ANGLE } from '../ai/Searchlight';
import { QUALITY_LEVELS } from '../config/quality';

export interface GameOptions {
  quality?: QualityLevel;
  /** Automated-test mode: no audio, no pointer-lock pause, debug hooks. */
  test: boolean;
  /**
   * Frame-capture mode: the real-time loop is not started; frames advance only
   * through the debug API's `step()` with a fixed delta (offline video capture).
   */
  capture?: boolean;
  /** Keep audio on in test mode (automated audio checks). */
  audio?: boolean;
  showPerf?: boolean;
  timeOfDay?: GameSettings['timeOfDay'];
  weather?: GameSettings['weather'];
}

/** A target that can never be seen — used while no one is playing (menus). */
/** Hip-fire spread (rad, full width). */
const HIP_SPREAD = 0.012;
const NO_TARGET: VisionTarget = {
  position: new THREE.Vector3(0, -10000, 0),
  crouched: true,
  running: false,
  visibilityPoints: () => [new THREE.Vector3(0, -10000, 0)],
};

/**
 * Composition root and lifecycle owner. Creates every system, runs the
 * loading sequence, owns the game-state machine and the per-frame update
 * order. Systems never reach into each other through the Game; they receive
 * dependencies at construction and communicate through the EventBus.
 */
export class Game {
  readonly events = new EventBus<GameEvents>();
  readonly settings: SettingsStore;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 1, CAMERA_CONFIG.near, CAMERA_CONFIG.far);
  readonly perf = new PerformanceMonitor();
  /** Debug/capture: fixed camera pose that replaces the follow camera while set. */
  cameraOverride: { position: THREE.Vector3; target: THREE.Vector3 } | null = null;
  /** On-screen controls (phones / tablets only). */
  touch: TouchControls | null = null;
  readonly assets = new AssetManager();
  pipeline!: RenderPipeline;
  physics!: PhysicsWorld;
  input!: InputManager;
  materials!: MaterialLibrary;
  world!: World;
  atmosphere!: AtmosphereSystem;
  player!: Player;
  tpCamera!: ThirdPersonCamera;
  readonly fpCamera = new FirstPersonCamera();
  readonly viewModel = new WeaponViewModel();
  /** Christmas lights on the command post and HQ. */
  festive!: FestiveLights;
  /** First-person view (default) or the over-the-shoulder camera. */
  firstPerson = true;
  ai!: AISystem;
  interactions!: InteractionSystem;
  inventory!: Inventory;
  mission!: MissionSystem;
  checkpoints!: CheckpointSystem;
  sector!: FortressSector;
  audio: AudioManager;
  ui!: UIManager;
  footprints!: FootprintSystem;
  mist!: GroundMist;
  steam!: SteamSystem;
  rifle!: SniperRifle;
  private loop: GameLoop | null = null;
  private stateValue: GameState = 'boot';
  private time = 0;
  private menuOrbit = 0;
  private lastLockLoss = 0;
  private lampPositions: THREE.Vector3[] = [];
  /** Halos for lamps, beacons and searchlight lenses. */
  glows!: LightGlows;
  private readonly lensGlows: Array<{ glow: GlowSource; light: Searchlight }> = [];
  /** Drift of the snow texture inside searchlight beams (integrated wind). */
  private readonly beamDrift = new THREE.Vector3();
  private lowFpsTime = 0;
  private autoQualityCooldown = 0;
  private readonly spawnPosition = new THREE.Vector3();
  private spawnFacing = 0;
  frameCount = 0;
  /** Smoothed CPU time of the simulation part of a frame (excludes rendering). */
  simMsAvg = 0;
  /** Diagnostics: disable rendering to measure simulation CPU cost in isolation. */
  renderEnabled = true;

  constructor(
    private readonly container: HTMLElement,
    private readonly uiRoot: HTMLElement,
    readonly options: GameOptions,
  ) {
    const overrides: Partial<GameSettings> = {};
    if (options.quality) overrides.quality = options.quality;
    if (options.showPerf !== undefined) overrides.showPerformance = options.showPerf;
    if (options.timeOfDay) overrides.timeOfDay = options.timeOfDay;
    if (options.weather) overrides.weather = options.weather;
    this.settings = new SettingsStore(overrides);
    this.audio = new AudioManager(options.test && !options.audio);
    this.scene.name = 'shadow-island';
  }

  get state(): GameState {
    return this.stateValue;
  }

  private setState(next: GameState): void {
    const from = this.stateValue;
    if (from === next) return;
    this.stateValue = next;
    this.touch?.setVisible(next === 'playing');
    this.events.emit('state:changed', { from, to: next });
  }

  private nextFrame(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }

  async init(): Promise<void> {
    this.setState('loading');
    const s = this.settings.get();
    const quality = QUALITY_PRESETS[s.quality];
    this.ui = new UIManager(
      this.uiRoot,
      this.events,
      this.settings,
      FORTRESS_MISSION.briefing,
      { start: () => this.startMission(), settings: () => this.openSettingsFrom('menu') },
      {
        resume: () => this.resume(),
        restart: () => this.restartFromCheckpoint(),
        settings: () => this.openSettingsFrom('pause'),
        quit: () => this.quitToMenu(),
      },
    );
    const progress = async (p: number, label: string) => {
      this.ui.loading.set(p, label);
      this.events.emit('loading:progress', { progress: p, label });
      await this.nextFrame();
    };

    await progress(0.02, 'Initialising renderer');
    this.pipeline = new RenderPipeline(this.container, this.scene, this.camera);
    this.pipeline.applyQuality(quality);
    this.pipeline.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.ui.result.show('failed', 'Graphics context lost', 'The browser reset the graphics device. Reload the page to continue.', [['Reload', () => location.reload()]]);
    });
    this.input = new InputManager(this.pipeline.canvas);
    if (isTouchDevice()) {
      this.touch = new TouchControls(this.uiRoot, this.input);
      this.uiRoot.classList.add('is-touch');
    }

    await progress(0.04, 'Starting physics');
    this.physics = await PhysicsWorld.create();

    await progress(0.05, 'Generating materials');
    this.materials = new MaterialLibrary(quality.textureSize, Math.min(quality.anisotropy, this.pipeline.maxAnisotropy));

    // Single player: the operative starts on the vantage (the attacker spawn).
    const spawn = SPAWNS.attacker;
    const spawnX = spawn.x;
    const spawnZ = spawn.z;
    this.world = new World(
      { scene: this.scene, physics: this.physics, materials: this.materials, assets: this.assets, events: this.events, quality },
      [{ x: spawnX, z: spawnZ, r: 10 }],
    );
    this.spawnPosition.set(spawnX, this.world.groundHeight(spawnX, spawnZ) + 0.05, spawnZ);
    this.spawnFacing = -THREE.MathUtils.degToRad(spawn.facing);
    await this.world.load(this.spawnPosition, (p, label) => progress(0.06 + p * 0.7, label));

    await progress(0.8, 'Configuring atmosphere');
    this.atmosphere = new AtmosphereSystem(this.scene, this.pipeline.renderer, quality);

    await progress(0.84, 'Deploying operative');
    const visual = createSoldier(this.materials, 'operative');
    this.scene.add(visual.root);
    this.player = new Player(
      this.physics, visual, this.spawnPosition, this.spawnFacing, this.events, this.world.surfaceKind, this.world.isImpassable,
    );
    this.footprints = new FootprintSystem(this.world.sampler);
    this.scene.add(this.footprints.mesh);
    this.mist = new GroundMist(this.world.sampler);
    this.scene.add(this.mist.mesh);
    const emitters: SteamEmitter[] = [];
    for (const s of this.world.structures.values()) {
      for (const [name, anchor] of Object.entries(s.anchors)) {
        if (name.startsWith('steam')) emitters.push({ position: anchor.getWorldPosition(new THREE.Vector3()), kind: 'steam' });
        if (name.startsWith('smoke')) emitters.push({ position: anchor.getWorldPosition(new THREE.Vector3()), kind: 'smoke' });
      }
    }
    this.steam = new SteamSystem(emitters);
    this.scene.add(this.steam.mesh);
    let footSide: 1 | -1 = 1;
    this.player.onFootstep = (surface, intensity) => {
      this.audio.footstep(surface, intensity);
      if (surface !== 'rock') {
        footSide = footSide === 1 ? -1 : 1;
        const p = this.player.position;
        this.footprints.stamp(p.x, p.y, p.z, this.player.controller.facing, footSide, this.time);
      }
    };
    this.tpCamera = new ThirdPersonCamera(this.camera, this.physics, this.world.groundHeight);
    this.tpCamera.snapBehind(this.spawnFacing);
    // The camera joins the scene so the weapon viewmodel parented to it renders.
    this.scene.add(this.camera);
    this.camera.add(this.viewModel.root);

    await progress(0.88, 'Garrison taking positions');
    this.ai = new AISystem(this.events, this.physics);
    this.ai.onGuardStep = (pos, facing, side) => {
      this.footprints.stamp(pos.x, pos.y, pos.z, facing, side, this.time);
      this.audio.guardStep(pos, this.ai.phase === 'alert');
    };
    // Positional ambience: generators hum, radios crackle.
    for (const st of this.world.structures.values()) {
      const type = st.placement.type;
      const kind = type === 'genset' || type === 'generator' ? 'generator' : type === 'commsMast' || st.id === 'command-post' ? 'radio' : null;
      if (!kind) continue;
      const p = st.root.getWorldPosition(new THREE.Vector3());
      p.y += kind === 'radio' ? 2 : 1;
      this.audio.addEmitter(kind, p);
    }
    this.rifle = new SniperRifle(this.physics, this.events, () => this.ai.guards, this.audio, () => this.atmosphere.windVector);
    // Without pointer lock (tests, touch) mouse buttons still drive the rifle.
    if (this.options.test || this.touch) this.input.mouseButtonsUnlocked = true;
    this.interactions = new InteractionSystem(this.events);
    this.inventory = new Inventory(this.events);
    this.checkpoints = new CheckpointSystem(this.events);
    this.sector = new FortressSector({
      scene: this.scene, physics: this.physics, materials: this.materials, quality, world: this.world, ai: this.ai,
      interactions: this.interactions, inventory: this.inventory, events: this.events, playerPosition: () => this.player.position,
    });
    this.mission = new MissionSystem(FORTRESS_MISSION, this.events);
    this.mission.onCheckpoint = (id) => this.saveCheckpoint(id);
    const breaker = this.sector.breaker;
    if (breaker) breaker.onCut = (live) => this.setPowerCut(breaker.cut, live);
    const snowLamps: SnowLampSource[] = [];
    for (const s of this.world.structures.values()) {
      for (const name of ['lamp', 'doorLamp']) {
        const a = s.anchors[name];
        if (!a) continue;
        const position = a.getWorldPosition(new THREE.Vector3());
        this.lampPositions.push(position);
        // Floodlight masts throw light much further into the snow than door lamps.
        const flood = s.placement.type === 'floodMast' || s.placement.type === 'lightTrailer';
        snowLamps.push(flood
          ? { position, radius: 20, color: new THREE.Color(1.0, 0.9, 0.75).multiplyScalar(1.5) }
          : { position, radius: 8, color: new THREE.Color(1.0, 0.78, 0.5).multiplyScalar(1.1) });
      }
    }
    this.festive = new FestiveLights(FESTIVE_BUILDINGS.flatMap((b) => {
      const st = this.world.structures.get(b.id);
      return st ? [{ root: st.root, runs: b.runs }] : [];
    }));
    this.scene.add(this.festive.group);
    snowLamps.push(...this.festive.snowLamps);
    this.atmosphere.snowLighting.setSources(this.ai.searchlights, snowLamps);
    this.atmosphere.snowLighting.setBeamShape(BEAM_LENGTH, BEAM_HALF_ANGLE);
    this.atmosphere.setGround((x, z) => Math.max(this.world.sampler.heightAt(x, z), 0));
    this.atmosphere.setObstacles(this.world.windObstacles);
    this.glows = new LightGlows(this.buildGlowSources());
    this.scene.add(this.glows.mesh);

    this.applySettings(this.settings.get(), true);
    this.settings.subscribe((next) => this.applySettings(next, false));
    this.wireEvents();

    await progress(0.93, 'Compiling shaders');
    this.physics.step(1 / 60);
    this.updateMenuCamera(0);
    this.world.update(0, 0, this.camera.position, this.player.position);
    this.atmosphere.update(0, 0, this.camera, this.player.position);
    await this.pipeline.precompile();

    await progress(1, 'Ready');
    this.mission.publish();
    this.saveCheckpoint('insertion');
    this.ui.hideLoading();
    this.enterMenu();
    this.loop = new GameLoop((dt, t) => this.frame(dt, t));
    if (!this.options.capture) this.loop.start();
    installDebugApi(this);
  }

  private buildGlowSources(): GlowSource[] {
    const out: GlowSource[] = [];
    const warm = new THREE.Color(1.0, 0.8, 0.56).multiplyScalar(1.5);
    const red = new THREE.Color(1.0, 0.1, 0.05).multiplyScalar(2.4);
    let beacon = 0;
    for (const e of this.world.lightEmitters) {
      // One halo per fixture: skip bulbs right next to one already added.
      if (out.some((o) => o.position.distanceToSquared(e.position) < 0.5 * 0.5)) continue;
      if (e.kind === 'beacon') out.push({ position: e.position, color: red, size: 1.1, blink: (beacon++ * 0.37) % 1 });
      else out.push({ position: e.position, color: warm, size: THREE.MathUtils.clamp(0.7 + e.radius * 4, 0.8, 2.6) });
    }
    out.push(...this.festive.glows);
    for (const light of this.ai.searchlights) {
      const glow: GlowSource = {
        position: new THREE.Vector3(), color: new THREE.Color(1.0, 0.95, 0.85).multiplyScalar(1.4), size: 1.8, direction: light.direction,
      };
      this.lensGlows.push({ glow, light });
      out.push(glow);
    }
    return out;
  }

  /**
   * Automatic quality fallback: if the frame rate stays below 28 fps for five
   * seconds of play, drop one quality level (never below Low). Off in tests.
   */
  private updateAutoQuality(dt: number): void {
    const s = this.settings.get();
    if (!s.autoQuality || this.options.test || this.state !== 'playing') return;
    this.autoQualityCooldown = Math.max(0, this.autoQualityCooldown - dt);
    const fps = this.perf.latest.fps;
    this.lowFpsTime = fps > 0 && fps < 28 ? this.lowFpsTime + dt : Math.max(0, this.lowFpsTime - dt * 2);
    const level = QUALITY_LEVELS.indexOf(s.quality);
    if (this.lowFpsTime > 5 && this.autoQualityCooldown <= 0 && level > 0) {
      const next = QUALITY_LEVELS[level - 1]!;
      this.lowFpsTime = 0;
      this.autoQualityCooldown = 20;
      this.settings.update({ quality: next });
      this.events.emit('mission:message', { text: `Graphics lowered to ${QUALITY_PRESETS[next].label} to keep the frame rate up.`, tone: 'info' });
    }
  }

  // ------------------------------------------------------------------- power
  /** True once the generator has been sabotaged: the base is blacked out. */
  powerCut = false;

  /**
   * Base lighting from the time of day and the power state. Electric lights
   * (searchlights, floodlights, lamps, Christmas lights) need the generator;
   * torches burn regardless.
   */
  private applyLights(): void {
    const quality = QUALITY_PRESETS[this.settings.get().quality];
    const night = this.atmosphere.artificialLights;
    const lightsOn = night && !this.powerCut;
    this.materials.setArtificialLights(lightsOn);
    for (const sl of this.ai.searchlights) sl.setEnabled(lightsOn);
    this.glows.setLevel(lightsOn && quality.lightGlows ? 1 : 0);
    this.festive.setLevel(lightsOn ? 1 : 0);
    this.sector.setIndustrialLightLevel(lightsOn ? this.atmosphere.timeOfDay.industrialLight : 0);
    this.sector.setTorches(night && this.atmosphere.timeOfDay.sunIntensity < 2.3);
    this.atmosphere.snowLighting.level = lightsOn ? 1 : 0;
  }

  /**
   * Cut or restore base power. `live` = the operative just threw the breakers
   * (sound, message, and the noise draws nearby guards); otherwise it is a
   * silent restore from a checkpoint or a restart.
   */
  private setPowerCut(cut: boolean, live: boolean): void {
    this.powerCut = cut;
    this.applyLights();
    this.audio.setGenerators(!cut, !live);
    const breaker = this.sector.breaker;
    if (!live || !cut || !breaker) return;
    this.audio.powerDown(breaker.position);
    this.events.emit('noise', { position: breaker.position.clone(), radius: 26, source: 'interaction' });
  }

  // ---------------------------------------------------------------- settings
  private applySettings(s: GameSettings, initial: boolean): void {
    const quality = QUALITY_PRESETS[s.quality];
    if (!initial) {
      this.pipeline.applyQuality(quality);
      this.atmosphere.applyQuality(quality);
      this.world.applyQuality(quality);
    }
    this.atmosphere.apply(s.timeOfDay, s.weather);
    this.pipeline.setExposure(this.atmosphere.timeOfDay.exposure);
    // Colour grade: sRGB hex → linear Color, then back to display space for the pass.
    const toDisplay = (hex: number) => new THREE.Color(hex).convertLinearToSRGB();
    this.pipeline.setGrade(toDisplay(this.atmosphere.timeOfDay.gradeHighlight), toDisplay(this.atmosphere.timeOfDay.gradeShadow));
    this.applyLights();
    const t = this.atmosphere.timeOfDay;
    const w = this.atmosphere.weather;
    const mistColor = new THREE.Color(t.fogColor).lerp(new THREE.Color(0xffffff), t.sunIntensity < 0.8 ? 0.12 : 0.35);
    this.steam?.setLight(new THREE.Color(t.hemiSky).lerp(new THREE.Color(0xffffff), 0.5).multiplyScalar(Math.min(1, 0.35 + t.sunIntensity * 0.3)));
    this.mist.configure(t.mist * (w.fogMultiplier > 2 ? 0.5 : 1), mistColor, this.atmosphere.fog.color, this.atmosphere.fog.density);
    this.world.vegetation.setWind(this.atmosphere.weather.windStrength);
    this.ai.visibilityFactor = this.atmosphere.visibilityFactor;
    this.ai.hearingFactor = 1 / (1 + this.atmosphere.weather.windStrength * 0.35);
    this.tpCamera.baseFov = s.fov;
    this.tpCamera.sensitivity = s.mouseSensitivity;
    this.tpCamera.invertY = s.invertY;
    this.firstPerson = s.cameraMode === 'first';
    this.player.firstPerson = this.firstPerson;
    this.player.visual.root.visible = !this.firstPerson && !this.rifle.scoped;
    this.audio.setVolume(s.masterVolume);
    this.audio.setMusicVolume(s.musicVolume);
    this.ui.perf.setVisible(s.showPerformance);
    // The keyboard guide is meaningless on touch devices.
    this.ui.hud.setGuideVisible(s.showControls && !this.touch);
  }

  private openSettingsFrom(origin: 'menu' | 'pause'): void {
    this.audio.uiClick();
    if (origin === 'menu') this.ui.menu.show(false);
    else this.ui.pause.show(false);
    this.ui.openSettings(() => {
      if (origin === 'menu') this.ui.menu.show(true);
      else this.ui.pause.show(true);
    });
  }

  // ------------------------------------------------------------------ events
  private wireEvents(): void {
    const gesture = () => this.audio.unlock();
    window.addEventListener('pointerdown', gesture);
    window.addEventListener('keydown', gesture);

    this.input.onPointerLockChange((locked) => {
      if (!locked && this.state === 'playing' && !this.options.test) {
        this.lastLockLoss = performance.now();
        this.pause();
      }
    });
    this.pipeline.canvas.addEventListener('click', () => {
      if (this.state === 'playing' && !this.input.pointerLocked && !this.options.test && !this.touch) void this.input.requestPointerLock();
    });
    this.events.on('player:captured', () => this.onCaptured());
    this.events.on('mission:complete', () => this.onMissionComplete());
    this.events.on('alert:phase', ({ phase }) => {
      if (phase !== this.lastPhase) this.audio.alertStinger(phase);
      this.lastPhase = phase;
    });
    this.wireAudioEvents();
  }

  private completedObjectives = 0;

  /** Sound effects for gameplay events (no-ops while audio is locked or in tests). */
  private wireAudioEvents(): void {
    this.events.on('guard:killed', ({ id, distance }) => {
      const g = this.ai.guards.find((x) => x.id === id);
      if (g) this.audio.bodyFall(g.position, 0.35 + Math.min(0.5, distance / 900));
    });
    this.events.on('interaction:performed', ({ id }) => {
      const item = this.interactions.get(id);
      if (item instanceof DoorController) this.audio.door(item.position, item.isOpen);
      else this.audio.pickup();
    });
    this.events.on('mission:objectives', ({ objectives }) => {
      const done = objectives.filter((o) => o.state === 'complete').length;
      if (done > this.completedObjectives && this.state === 'playing') this.audio.objectiveChime();
      this.completedObjectives = done;
    });
    this.events.on('checkpoint:saved', ({ id }) => {
      if (id !== 'insertion' && this.state === 'playing') this.audio.checkpoint();
    });
  }

  private wasHoldingBreath = false;

  /** Feed the audio: listener, wind, and how tense the moment is. */
  private updateAudio(dt: number): void {
    const cam = this.camera;
    cam.getWorldDirection(this.audioForward);
    this.audio.setListener(cam.position, this.audioForward);
    this.audio.setWind(this.atmosphere.windNow.length(), this.atmosphere.gust);
    let tension = 0.08;
    let detection = 0;
    if (this.state === 'playing' || this.state === 'paused') {
      const base = { infiltration: 0.15, caution: 0.5, evasion: 0.6, alert: 1 }[this.ai.phase];
      detection = this.ai.stealthStatus().detection;
      tension = base + detection * 0.35 + (this.rifle.scoped ? 0.08 : 0);
      if (this.mission.capturing) tension += 0.25 + 0.2 * this.mission.captureProgress;
      const holding = this.rifle.holdingBreath;
      if (holding !== this.wasHoldingBreath) this.audio.breath(holding, !holding && this.rifle.exhausted > 0);
      this.wasHoldingBreath = holding;
    }
    this.audio.setTension(tension, detection);
    this.audio.update(dt);
  }

  private readonly audioForward = new THREE.Vector3();

  private lastPhase = 'infiltration';

  // ------------------------------------------------------------- transitions
  private enterMenu(): void {
    this.setState('menu');
    this.audio.setPaused(false);
    this.audio.startScore();
    this.input.setEnabled(false);
    this.ui.hud.show(false);
    this.ui.pause.show(false);
    this.ui.result.hide();
    this.ui.menu.show(true);
  }

  startMission(): void {
    this.audio.unlock();
    this.audio.uiClick();
    this.ui.menu.show(false);
    this.ui.hud.show(true);
    this.input.setEnabled(true);
    this.tpCamera.snapBehind(this.player.controller.facing);
    this.world.zones.resetTracking();
    this.setState('playing');
    if (!this.options.test && !this.touch) void this.input.requestPointerLock();
    this.events.emit('mission:message', { text: 'On the ridge. Scope in and thin the wall before you move.', tone: 'info' });
  }

  pause(): void {
    if (this.state !== 'playing') return;
    this.input.consumeWheel();
    this.setState('paused');
    this.audio.setPaused(true);
    this.input.setEnabled(false);
    this.input.exitPointerLock();
    this.ui.pause.show(true);
  }

  resume(): void {
    if (this.state !== 'paused') return;
    this.audio.uiClick();
    this.ui.pause.show(false);
    this.ui.settings.close();
    this.input.setEnabled(true);
    this.setState('playing');
    this.audio.setPaused(false);
    if (!this.options.test && !this.touch) void this.input.requestPointerLock();
  }

  private saveCheckpoint(id: string): void {
    this.checkpoints.save({
      id,
      position: this.player.position,
      facing: this.player.controller.facing,
      objectiveIndex: this.mission.progressIndex,
      inventory: [...this.inventory.list()],
      consumed: this.sector.consumed(),
      kills: this.mission.kills,
      ammo: [this.rifle.ammo, this.rifle.reserve],
    });
  }

  restartFromCheckpoint(): void {
    const cp = this.checkpoints.latest;
    if (!cp) return;
    this.audio.uiClick();
    this.world.ensureCollision(cp.position.x, cp.position.z);
    this.player.teleport(cp.position, cp.facing);
    this.tpCamera.snapBehind(cp.facing);
    this.inventory.restore(cp.inventory);
    this.mission.setProgress(cp.objectiveIndex, cp.kills);
    this.sector.restore(cp.consumed);
    this.ai.reset();
    this.layBodies(cp.kills);
    this.rifle.restore(cp.ammo[0], cp.ammo[1]);
    this.setScoped(false);
    this.audio.setPaused(false);
    this.audio.startScore();
    this.ui.result.hide();
    this.ui.pause.show(false);
    this.ui.hud.show(true);
    this.input.setEnabled(true);
    this.setState('playing');
    if (!this.options.test && !this.touch) void this.input.requestPointerLock();
  }

  quitToMenu(): void {
    this.audio.uiClick();
    this.world.ensureCollision(this.spawnPosition.x, this.spawnPosition.z);
    this.player.teleport(this.spawnPosition, this.spawnFacing);
    this.inventory.restore([]);
    this.mission.setProgress(0);
    this.sector.restore([]);
    this.ai.reset();
    this.rifle.restore(RIFLE_CONFIG.magazine, RIFLE_CONFIG.reserve);
    this.setScoped(false);
    this.saveCheckpoint('insertion');
    this.input.exitPointerLock();
    this.enterMenu();
  }

  /** Guards killed before a checkpoint stay where they fell. */
  private layBodies(ids: readonly string[]): void {
    const down = new THREE.Vector3(0, 0, 1);
    for (const g of this.ai.guards) {
      if (!ids.includes(g.id)) continue;
      g.kill(down, true);
      g.bodyFound = true;
    }
  }

  private setScoped(on: boolean): void {
    if (this.rifle.scoped !== on) {
      this.rifle.setScoped(on);
      this.audio.scope(on);
    }
    this.player.visual.root.visible = !on && !this.firstPerson;
    this.ui.hud.setScoped(on);
    this.touch?.setScoped(on);
  }

  private lookDx = 0;
  private lookDy = 0;

  /** First-person rifle: visible in first person when not scoped. */
  private updateViewModel(dt: number, playing: boolean): void {
    const vm = this.viewModel;
    vm.root.visible = (playing || this.state === 'paused') && this.firstPerson && !this.rifle.scoped && !this.cameraOverride;
    if (!playing || !vm.root.visible) return;
    const r = this.rifle;
    vm.update(dt, {
      bobPhase: this.fpCamera.bobPhase,
      bobAmount: this.fpCamera.bobAmount,
      lookDx: this.lookDx,
      lookDy: this.lookDy,
      running: this.player.running && this.player.controller.actualSpeed > 3,
      crouched: this.player.crouched,
      cycling: r.cycle / RIFLE_CONFIG.cycleTime,
      reloading: r.reloading > 0,
    });
  }

  private readonly eyeTmp = new THREE.Vector3();
  private readonly sightTmp = new THREE.Vector3();

  /** Rifle eye point: the operative's eye height for the current stance. */
  rifleEye(out = this.eyeTmp): THREE.Vector3 {
    const p = this.player.position;
    return out.set(p.x, p.y + (this.player.crouched ? 1.12 : 1.6), p.z);
  }

  /** Sight line: camera yaw / pitch plus weapon sway and recoil. */
  rifleSight(out = this.sightTmp): THREE.Vector3 {
    const o = this.rifle.aimOffset();
    const yaw = this.tpCamera.yaw + o.yaw;
    const pitch = this.tpCamera.pitch + o.pitch;
    const cp = Math.cos(pitch);
    return out.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
  }

  private updateRifleInput(): void {
    const input = this.input;
    const r = this.rifle;
    if (input.wasPressed('aim')) {
      if (r.scoped) this.setScoped(false);
      else if (this.player.controller.grounded) this.setScoped(true);
    }
    const zoomBefore = r.zoomIndex;
    const wheel = input.consumeWheel();
    if (r.scoped && wheel !== 0) r.cycleZoom(wheel < 0 ? 1 : -1);
    if (r.scoped && input.wasPressed('zoom')) r.nextZoom();
    if (r.scoped && input.wasPressed('zoomIn')) r.cycleZoom(1);
    if (r.scoped && input.wasPressed('zoomOut')) r.cycleZoom(-1);
    if (r.zoomIndex !== zoomBefore) this.audio.zoomClick();
    if (input.wasPressed('reload')) r.reload();
    if (input.wasPressed('fire')) {
      if (r.scoped) {
        if (r.fire(this.rifleEye(), this.rifleSight())) this.viewModel.fire();
      } else if (this.firstPerson) {
        // Hip fire: from the eye along the view, with a little spread.
        const sight = this.rifleSight();
        sight.x += (Math.random() - 0.5) * HIP_SPREAD;
        sight.y += (Math.random() - 0.5) * HIP_SPREAD;
        sight.z += (Math.random() - 0.5) * HIP_SPREAD;
        if (r.fire(this.rifleEye(), sight.normalize())) this.viewModel.fire();
      }
    }
  }

  private applyScopeCamera(): void {
    const eye = this.rifleEye();
    const sight = this.rifleSight();
    this.camera.position.copy(eye);
    this.camera.lookAt(eye.x + sight.x, eye.y + sight.y, eye.z + sight.z);
    if (this.camera.fov !== this.rifle.fov) {
      this.camera.fov = this.rifle.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  private updateScopeHud(): void {
    const r = this.rifle;
    const eye = this.rifleEye();
    const sight = this.rifleSight();
    const hit = this.physics.castRay(eye, sight, RIFLE_CONFIG.maxRange, GROUPS.shotQuery);
    const w = this.atmosphere.windVector;
    const yaw = this.tpCamera.yaw;
    this.ui.hud.scope.update({
      fov: r.fov,
      magnification: r.magnification,
      range: hit ? hit.distance : null,
      crosswind: w.x * Math.cos(yaw) - w.y * Math.sin(yaw),
      ammo: r.ammo,
      reserve: r.reserve,
      breath: r.breath,
      holding: r.holdingBreath,
      exhausted: r.exhausted > 0,
      cycling: r.cycle > 0,
      reloading: r.reloading > 0,
    });
  }

  private onCaptured(): void {
    if (this.state !== 'playing') return;
    this.audio.captured();
    this.setScoped(false);
    this.setState('failed');
    this.input.setEnabled(false);
    this.input.exitPointerLock();
    this.ui.result.show('failed', 'Captured', 'You were detected and taken by the garrison. Mission failed.', [
      ['Retry from checkpoint', () => this.restartFromCheckpoint()],
      ['Main menu', () => this.quitToMenu()],
    ]);
  }

  private onMissionComplete(): void {
    this.audio.missionComplete();
    this.setState('complete');
    this.input.setEnabled(false);
    this.input.exitPointerLock();
    this.ui.result.show('success', 'Fortress Taken', FORTRESS_MISSION.completeText, [
      ['Continue exploring', () => {
        this.ui.result.hide();
        this.input.setEnabled(true);
        this.setState('playing');
        if (!this.options.test && !this.touch) void this.input.requestPointerLock();
      }],
      ['Main menu', () => this.quitToMenu()],
    ]);
  }

  // ------------------------------------------------------------------- frame
  private lightBoost = (target: VisionTarget): number => {
    if (!this.atmosphere.artificialLights || this.powerCut) return 0;
    for (const p of this.lampPositions) {
      const dx = p.x - target.position.x;
      const dz = p.z - target.position.z;
      if (dx * dx + dz * dz < 49) return 0.3;
    }
    return 0;
  };

  private updateMenuCamera(dt: number): void {
    // Slow cinematic orbit around the fortress.
    this.menuOrbit += dt * 0.02;
    const zone = this.world.playableZone;
    const a = this.menuOrbit + 0.55;
    const r = 115 + Math.sin(this.menuOrbit * 0.7) * 15;
    const x = zone.x + Math.cos(a) * r;
    const z = zone.z + Math.sin(a) * r;
    const y = Math.max(this.world.groundHeight(x, z) + 14, zone.padHeight + 20);
    this.camera.position.set(x, y, z);
    // Look slightly past the compound centre so the mountains frame the shot.
    this.camera.lookAt(zone.x - Math.cos(a) * 40, zone.padHeight + 6, zone.z - Math.sin(a) * 40);
    if (this.camera.fov !== 50) {
      this.camera.fov = 50;
      this.camera.updateProjectionMatrix();
    }
  }

  private handleGlobalInput(): void {
    const input = this.input;
    if (input.wasPressed('togglePerf')) this.settings.update({ showPerformance: !this.settings.get().showPerformance });
    if (this.state === 'playing') {
      if (input.wasPressed('toggleControls')) this.settings.update({ showControls: !this.ui.hud.guideVisible });
      if (input.wasPressed('toggleDebug')) this.ai.setDebug(!this.ai.debugEnabled);
      if (input.wasPressed('toggleView')) this.settings.update({ cameraMode: this.firstPerson ? 'third' : 'first' });
      // Escape when not pointer-locked (lock loss already pauses).
      if (input.wasPressed('pause') && performance.now() - this.lastLockLoss > 300) this.pause();
    } else if (this.state === 'paused') {
      if (input.wasPressed('pause') && !this.ui.settingsOpen && performance.now() - this.lastLockLoss > 300) this.resume();
    }
  }

  /** Searchlight beam atmosphere and lens halos follow the weather each frame. */
  private updateWeatherEffects(dt: number): void {
    const w = this.atmosphere.windNow;
    const weather = this.atmosphere.weather;
    this.beamDrift.x += w.x * dt;
    this.beamDrift.z += w.y * dt;
    this.beamDrift.y -= weather.fallSpeed * dt;
    const heavy = (weather.snowIntensity - 0.4) / 1.9 + this.atmosphere.gust * 0.3;
    Searchlight.updateAtmosphere(this.time, this.atmosphere.fog.density, heavy, this.beamDrift);
    for (const { glow, light } of this.lensGlows) glow.position.copy(light.origin).addScaledVector(light.direction, 0.35);
    this.festive.update(this.time);
    this.glows.update(this.time, this.atmosphere.fog.density);
  }

  /** Advance exactly one frame with a fixed delta (capture mode). */
  stepFrame(dt: number): void {
    this.captureTime += dt;
    this.frame(dt, this.captureTime);
  }

  private captureTime = 0;

  private frame(dt: number, time: number): void {
    const cpuStart = performance.now();
    this.time += dt;
    this.frameCount++;
    this.handleGlobalInput();
    const playing = this.state === 'playing';

    if (playing) {
      const { dx, dy } = this.input.consumeMouseDelta();
      this.lookDx = dx;
      this.lookDy = dy;
      // Scoped, the view turns in proportion to the magnified field.
      const k = this.rifle.scoped ? (this.rifle.fov / this.tpCamera.baseFov) * 1.2 : 1;
      this.tpCamera.applyMouse(dx * k, dy * k);
      this.player.movementLocked = this.rifle.scoped;
      this.player.update(dt, this.input, this.tpCamera);
      this.ai.update(dt, this.player, this.lightBoost);
      this.physics.step(dt);
      this.updateRifleInput();
      this.rifle.update(dt, { crouched: this.player.crouched, holdBreath: this.input.isDown('run') });
      this.interactions.update(this.player.position, this.tpCamera.forward(), this.input.wasPressed('interact'));
      this.mission.update(this.player.position, dt);
      this.sector.update(dt);
      if (this.firstPerson) {
        const c = this.player.controller;
        this.fpCamera.update(dt, this.camera, this.tpCamera.yaw, this.tpCamera.pitch, this.tpCamera.baseFov, {
          position: this.player.position, crouched: this.player.crouched, running: this.player.running,
          grounded: c.grounded, speed: c.actualSpeed, landedSpeed: c.landedSpeed,
        });
      } else {
        this.tpCamera.update(dt, {
          position: this.player.position, crouched: this.player.crouched, running: this.player.running, facing: this.player.controller.facing,
        });
      }
      if (this.rifle.scoped) this.applyScopeCamera();
      if (this.cameraOverride) {
        this.camera.position.copy(this.cameraOverride.position);
        this.camera.lookAt(this.cameraOverride.target);
      }
    }
    this.updateViewModel(dt, playing);
    if (this.state === 'menu') {
      this.ai.update(dt, NO_TARGET, () => 0);
      this.physics.step(dt);
      this.sector.update(dt);
      this.updateMenuCamera(dt);
    }

    if (this.state !== 'paused') {
      const focus = playing ? this.player.position : this.camera.position;
      this.world.update(dt, this.time, this.camera.position, this.player.position);
      this.atmosphere.update(this.time, dt, this.camera, focus);
      this.updateWeatherEffects(dt);
      this.footprints.update(this.time);
      this.mist.update(dt, this.camera.position, this.atmosphere.windNow, this.atmosphere.gust);
      this.steam.update(this.time, this.atmosphere.windNow);
    }
    this.updateAudio(dt);

    if (playing) {
      const heading = THREE.MathUtils.radToDeg(-this.tpCamera.yaw);
      this.ui.hud.update(dt, {
        stance: this.player.crouched ? 'Crouched' : this.player.running ? 'Running' : this.player.controller.actualSpeed > 0.3 ? 'Walking' : 'Standing',
        heading,
        nearBoundary: this.world.waterDepth(this.player.position.x, this.player.position.z) > 0.2,
        pointerLocked: this.input.pointerLocked || this.options.test || this.touch !== null,
        ...this.ai.stealthStatus(),
      });
      if (this.rifle.scoped) this.updateScopeHud();
    }

    this.updateAutoQuality(dt);
    const simMs = performance.now() - cpuStart;
    this.simMsAvg = this.simMsAvg * 0.9 + simMs * 0.1;
    if (this.renderEnabled) this.pipeline.render(time);
    this.perf.setCounter('sim cpu', `${this.simMsAvg.toFixed(2)} ms`);
    this.perf.setCounter('chunks', `${this.world.terrain.chunkCount} (+${this.world.terrain.pendingJobs} queued)`);
    this.perf.setCounter('trees', `${this.world.vegetation.treeCount} (${this.world.vegetation.nearTreeCount} full)`);
    this.perf.setCounter('colliders', `${this.physics.colliderCount} · ${this.world.collision.loadedCount} tiles`);
    this.perf.setCounter('ai', `${this.ai.guards.length} guards · ${this.ai.phase}`);
    this.perf.setCounter('pos', `${this.player.position.x.toFixed(0)}, ${this.player.position.y.toFixed(1)}, ${this.player.position.z.toFixed(0)}`);
    this.perf.recordFrame(dt, this.pipeline.renderer);
    this.ui.perf.update(this.perf.latest, `WebGL2 · ${this.settings.get().quality}`);
    this.input.endFrame();
  }

  dispose(): void {
    this.loop?.stop();
    this.input.dispose();
    this.atmosphere.dispose();
    this.pipeline.dispose();
    this.physics.dispose();
    this.audio.dispose();
    this.events.clear();
  }
}
