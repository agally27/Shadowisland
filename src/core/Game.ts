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
import { HELIPORT_SPAWN } from '../config/world/heliportLayout';
import { getZone } from '../config/world/zones';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { World } from '../world/World';
import { AtmosphereSystem } from '../environment/AtmosphereSystem';
import { createSoldier } from '../characters/ProceduralSoldier';
import { Player } from '../player/Player';
import { ThirdPersonCamera } from '../player/ThirdPersonCamera';
import { AISystem } from '../ai/AISystem';
import type { VisionTarget } from '../ai/perception/Perception';
import { InteractionSystem } from '../gameplay/InteractionSystem';
import { Inventory } from '../gameplay/Inventory';
import { MissionSystem } from '../gameplay/MissionSystem';
import { CheckpointSystem } from '../gameplay/CheckpointSystem';
import { HeliportSector } from '../gameplay/SectorSetup';
import { HELIPORT_MISSION } from '../gameplay/missions/heliportInfiltration';
import { AudioManager } from '../audio/AudioManager';
import { SniperRifle, RIFLE_CONFIG } from '../gameplay/SniperRifle';
import { GROUPS } from './PhysicsWorld';
import { UIManager } from '../ui/UIManager';
import { installDebugApi } from './DebugApi';
import { TouchControls, isTouchDevice } from '../ui/TouchControls';
import { FootprintSystem } from '../environment/Footprints';
import { GroundMist } from '../environment/GroundMist';
import { SteamSystem, type SteamEmitter } from '../environment/Steam';

export interface GameOptions {
  quality?: QualityLevel;
  /** Automated-test mode: no audio, no pointer-lock pause, debug hooks. */
  test: boolean;
  /**
   * Frame-capture mode: the real-time loop is not started; frames advance only
   * through the debug API's `step()` with a fixed delta (offline video capture).
   */
  capture?: boolean;
  showPerf?: boolean;
  timeOfDay?: GameSettings['timeOfDay'];
  weather?: GameSettings['weather'];
}

/** A target that can never be seen — used while no one is playing (menus). */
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
  ai!: AISystem;
  interactions!: InteractionSystem;
  inventory!: Inventory;
  mission!: MissionSystem;
  checkpoints!: CheckpointSystem;
  sector!: HeliportSector;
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
    this.audio = new AudioManager(options.test);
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
      HELIPORT_MISSION.briefing,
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

    const zone = getZone('heliport');
    const spawnX = zone.x + HELIPORT_SPAWN.x;
    const spawnZ = zone.z + HELIPORT_SPAWN.z;
    this.world = new World(
      { scene: this.scene, physics: this.physics, materials: this.materials, assets: this.assets, events: this.events, quality },
      // Keep the insertion point and its view line toward the compound clear of trees.
      [
        { x: spawnX, z: spawnZ, r: 10 },
        { x: spawnX - Math.sin(-HELIPORT_SPAWN.facing * Math.PI / 180) * 18, z: spawnZ - Math.cos(-HELIPORT_SPAWN.facing * Math.PI / 180) * 18, r: 9 },
      ],
    );
    this.spawnPosition.set(spawnX, this.world.groundHeight(spawnX, spawnZ) + 0.05, spawnZ);
    this.spawnFacing = -THREE.MathUtils.degToRad(HELIPORT_SPAWN.facing);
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

    await progress(0.88, 'Garrison taking positions');
    this.ai = new AISystem(this.events, this.physics);
    this.ai.onGuardStep = (pos, facing, side) => this.footprints.stamp(pos.x, pos.y, pos.z, facing, side, this.time);
    this.rifle = new SniperRifle(this.physics, this.events, () => this.ai.guards, this.audio, () => this.atmosphere.windVector);
    // Without pointer lock (tests, touch) mouse buttons still drive the rifle.
    if (this.options.test || this.touch) this.input.mouseButtonsUnlocked = true;
    this.interactions = new InteractionSystem(this.events);
    this.inventory = new Inventory(this.events);
    this.checkpoints = new CheckpointSystem(this.events);
    this.sector = new HeliportSector({
      scene: this.scene, physics: this.physics, materials: this.materials, quality, world: this.world, ai: this.ai,
      interactions: this.interactions, inventory: this.inventory, events: this.events, playerPosition: () => this.player.position,
    });
    this.mission = new MissionSystem(HELIPORT_MISSION, this.events);
    this.mission.onCheckpoint = (id) => this.saveCheckpoint(id);
    for (const s of this.world.structures.values()) {
      for (const name of ['lamp', 'doorLamp']) {
        const a = s.anchors[name];
        if (a) this.lampPositions.push(a.getWorldPosition(new THREE.Vector3()));
      }
    }

    this.applySettings(this.settings.get(), true);
    this.settings.subscribe((next) => this.applySettings(next, false));
    this.wireEvents();

    await progress(0.93, 'Compiling shaders');
    this.physics.step(1 / 60);
    this.updateMenuCamera(0);
    this.world.update(0, 0, this.camera.position, this.player.position);
    this.atmosphere.update(0, this.camera, this.player.position);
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
    const lightsOn = this.atmosphere.artificialLights;
    this.materials.setArtificialLights(lightsOn);
    for (const sl of this.ai.searchlights) sl.setEnabled(lightsOn);
    this.sector.setIndustrialLightLevel(lightsOn ? this.atmosphere.timeOfDay.industrialLight : 0);
    this.sector.setTorches(lightsOn && this.atmosphere.timeOfDay.sunIntensity < 2.3);
    const t = this.atmosphere.timeOfDay;
    const w = this.atmosphere.weather;
    const mistColor = new THREE.Color(t.fogColor).lerp(new THREE.Color(0xffffff), t.sunIntensity < 0.8 ? 0.12 : 0.35);
    this.steam?.setLight(new THREE.Color(t.hemiSky).lerp(new THREE.Color(0xffffff), 0.5).multiplyScalar(Math.min(1, 0.35 + t.sunIntensity * 0.3)));
    this.mist.configure(t.mist * (w.fogMultiplier > 2 ? 0.5 : 1), mistColor, this.atmosphere.fog.color, this.atmosphere.fog.density);
    this.world.vegetation.setWind(this.atmosphere.weather.windStrength);
    this.audio.setWind(this.atmosphere.weather.windStrength);
    this.ai.visibilityFactor = this.atmosphere.visibilityFactor;
    this.ai.hearingFactor = 1 / (1 + this.atmosphere.weather.windStrength * 0.35);
    this.tpCamera.baseFov = s.fov;
    this.tpCamera.sensitivity = s.mouseSensitivity;
    this.tpCamera.invertY = s.invertY;
    this.audio.setVolume(s.masterVolume);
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
  }

  private lastPhase = 'infiltration';

  // ------------------------------------------------------------- transitions
  private enterMenu(): void {
    this.setState('menu');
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
    this.events.emit('mission:message', { text: 'Last job. Get up the cliffs and find the overlook on the ridge.', tone: 'info' });
  }

  pause(): void {
    if (this.state !== 'playing') return;
    this.input.consumeWheel();
    this.setState('paused');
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
    if (this.rifle.scoped !== on) this.rifle.setScoped(on);
    this.player.visual.root.visible = !on;
    this.ui.hud.setScoped(on);
    this.touch?.setScoped(on);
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
    const wheel = input.consumeWheel();
    if (r.scoped && wheel !== 0) r.cycleZoom(wheel < 0 ? 1 : -1);
    if (r.scoped && input.wasPressed('zoom')) r.nextZoom();
    if (r.scoped && input.wasPressed('zoomIn')) r.cycleZoom(1);
    if (r.scoped && input.wasPressed('zoomOut')) r.cycleZoom(-1);
    if (input.wasPressed('reload')) r.reload();
    if (r.scoped && input.wasPressed('fire')) r.fire(this.rifleEye(), this.rifleSight());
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
    this.setState('complete');
    this.input.setEnabled(false);
    this.input.exitPointerLock();
    this.ui.result.show('success', 'Sector Cleared', HELIPORT_MISSION.completeText, [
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
    if (!this.atmosphere.artificialLights) return 0;
    for (const p of this.lampPositions) {
      const dx = p.x - target.position.x;
      const dz = p.z - target.position.z;
      if (dx * dx + dz * dz < 49) return 0.3;
    }
    return 0;
  };

  private updateMenuCamera(dt: number): void {
    // Slow cinematic orbit around the heliport.
    this.menuOrbit += dt * 0.02;
    const zone = this.world.playableZone;
    const a = this.menuOrbit + 0.55;
    const r = 135 + Math.sin(this.menuOrbit * 0.7) * 20;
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
      // Escape when not pointer-locked (lock loss already pauses).
      if (input.wasPressed('pause') && performance.now() - this.lastLockLoss > 300) this.pause();
    } else if (this.state === 'paused') {
      if (input.wasPressed('pause') && !this.ui.settingsOpen && performance.now() - this.lastLockLoss > 300) this.resume();
    }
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
      this.mission.update(this.player.position);
      this.sector.update(dt);
      this.tpCamera.update(dt, {
        position: this.player.position, crouched: this.player.crouched, running: this.player.running, facing: this.player.controller.facing,
      });
      if (this.rifle.scoped) this.applyScopeCamera();
      if (this.cameraOverride) {
        this.camera.position.copy(this.cameraOverride.position);
        this.camera.lookAt(this.cameraOverride.target);
      }
    } else if (this.state === 'menu') {
      this.ai.update(dt, NO_TARGET, () => 0);
      this.physics.step(dt);
      this.sector.update(dt);
      this.updateMenuCamera(dt);
    }

    if (this.state !== 'paused') {
      const focus = playing ? this.player.position : this.camera.position;
      this.world.update(dt, this.time, this.camera.position, this.player.position);
      this.atmosphere.update(this.time, this.camera, focus);
      this.footprints.update(this.time);
      this.mist.update(dt, this.camera.position, this.atmosphere.windVector);
      this.steam.update(this.time, this.atmosphere.windVector);
    }
    this.audio.update(dt);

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
