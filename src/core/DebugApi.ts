import * as THREE from 'three';
import type { Game } from './Game';
import type { GameSettings } from './Settings';
import { GROUPS } from './PhysicsWorld';

/**
 * Read-mostly automation / diagnostics hooks exposed on `window.__shadowIsland`.
 * Used by Playwright tests and handy in the browser console. Contains no
 * gameplay logic of its own.
 */
export interface ShadowIslandDebugApi {
  readonly state: string;
  readonly frameCount: number;
  player(): { x: number; y: number; z: number; grounded: boolean; stance: string; speed: number; ground: number };
  camera(): { x: number; y: number; z: number; yaw: number; pitch: number };
  teleport(x: number, z: number, facingDeg?: number): void;
  look(dx: number, dy: number): void;
  start(): void;
  pause(): void;
  resume(): void;
  settings(patch?: Partial<GameSettings>): GameSettings;
  guards(): Array<{ id: string; state: string; x: number; z: number; suspicion: number; facing: number; canSee: boolean; inCone: boolean }>;
  /** Diagnostics: first collider hit between two points on the AI vision ray filter (null = clear). */
  lineOfSight(a: number[], b: number[]): { distance: number; point: number[] } | null;
  alertPhase(): string;
  objectives(): { index: number; complete: boolean; capture: number; capturing: boolean };
  /** Terrain height at a world point. */
  ground(x: number, z: number): number;
  /** Current wind (m/s incl. gusts), gust 0..1, steady wind, fog density. */
  weather(): { wind: [number, number]; gust: number; prevailing: [number, number]; fog: number; snowLights: number; snowBeams: number; glows: number };
  /** Tree trunks (x, y, z) within r metres of (x, z), nearest first. */
  trees(x: number, z: number, r: number): Array<[number, number, number]>;
  /** Start a wind gust now (peak 0..1). */
  forceGust(peak?: number): void;
  /** Audio bus levels (RMS 0..1), context state and score intensity. */
  /** Record the audio mix (base64 WebM; needs ?audio=1 in test mode). */
  recordAudio(seconds: number): Promise<string>;
  /** Play a named sound effect (sound test); false if the name is unknown. */
  playSound(name: string): boolean;
  /** Camera mode and whether the first-person rifle is drawn. */
  /** Reload the latest checkpoint (as the result screen's button does). */
  restartCheckpoint(): void;
  /** Quit to the main menu (as the pause menu's button does). */
  quitToMenu(): void;
  /** Base power: cut or not, searchlights running, and where to stand at the breaker board. */
  power(): { cut: boolean; searchlightsOn: number; festive: number; breakerStand: number[] | null };
  /** Number of Christmas-light bulbs. */
  festiveBulbs(): number;
  /** Put a small NaN-emitting quad in front of the camera (post-processing robustness test). */
  injectNaN(on: boolean): void;
  /** Scan the HDR frame for NaN / infinity / half-float overflow (see RenderPipeline.probeHdr). */
  probeHdr(hide?: string[]): { nan: number; inf: number; huge: number; max: number; at: number[] | null };
  view(): { mode: 'first' | 'third'; viewModel: boolean };
  audio(): { enabled: boolean; state: string; intensity: number; master: number; music: number; sfx: number; ambience: number };
  inventory(): string[];
  renderInfo(): { calls: number; triangles: number; fps: number; frameMs: number; simMs: number };
  structures(): string[];
  assetErrors(): string[];
  /** Visible renderable count per world subsystem (profiling aid). */
  sceneStats(): Record<string, number>;
  /** Enable/disable hostile AI (deterministic automated tests). */
  setAIEnabled(on: boolean): void;
  /** Capture mode (?capture=1): advance `n` frames of `dt` seconds each. */
  step(n?: number, dt?: number): void;
  /** Diagnostics: skip rendering (measures simulation CPU in isolation). */
  setRenderEnabled(on: boolean): void;
  interactionPrompt(): string | null;
  /** Stealth read-out: visibility state and highest guard suspicion. */
  stealth(): { visibility: string; detection: number };
  /** Pin a guard to a post facing a compass heading (deterministic stealth tests). */
  holdGuard(id: string, x: number, z: number, headingDeg: number): void;
  /** Number of live footprint decals. */
  footprints(): number;
  searchlights(): Array<{ id: string; lamp: number[]; dir: number[]; tracking: boolean }>;
  /** Fix the camera at a world pose looking at a target (null restores the follow camera). */
  viewFrom(position: number[] | null, target?: number[]): void;
  /** Jump the mission to an objective index (tests). */
  setObjective(index: number): void;
  /** Rifle state. */
  rifle(): { scoped: boolean; fov: number; ammo: number; reserve: number; cycle: number; reloading: boolean; shots: number };
  /** Enter / leave the scope (optionally at a zoom level index). */
  scope(on: boolean, zoom?: number): void;
  /** Point the sight line exactly at a world point (from the current eye). */
  aimAt(x: number, y: number, z: number): void;
  /** Remove sway / recoil (deterministic tests). */
  setRifleSteady(on: boolean): void;
  /** Result of the last round that landed. */
  lastShot(): { hit: string; guardId?: string; headshot?: boolean; distance: number } | null;
  /** Guard world positions including whether they are dead / found. */
  guardBodies(): Array<{ id: string; dead: boolean; found: boolean; x: number; y: number; z: number }>;
}

declare global {
  interface Window {
    __shadowIsland?: ShadowIslandDebugApi;
  }
}

export function installDebugApi(game: Game): void {
  const api: ShadowIslandDebugApi = {
    get state() {
      return game.state;
    },
    get frameCount() {
      return game.frameCount;
    },
    player: () => {
      const p = game.player.position;
      return {
        x: p.x, y: p.y, z: p.z,
        grounded: game.player.controller.grounded,
        stance: game.player.controller.stance,
        speed: game.player.controller.actualSpeed,
        ground: game.world.groundHeight(p.x, p.z),
      };
    },
    camera: () => ({ ...game.camera.position, yaw: game.tpCamera.yaw, pitch: game.tpCamera.pitch }),
    teleport: (x, z, facingDeg = 0) => {
      const facing = -THREE.MathUtils.degToRad(facingDeg);
      game.world.ensureCollision(x, z);
      game.player.teleport(new THREE.Vector3(x, game.world.groundHeight(x, z) + 0.1, z), facing);
      game.tpCamera.snapBehind(facing);
    },
    look: (dx, dy) => game.input.injectMouseDelta(dx, dy),
    start: () => game.startMission(),
    pause: () => game.pause(),
    resume: () => game.resume(),
    settings: (patch) => {
      if (patch) game.settings.update(patch);
      return { ...game.settings.get() };
    },
    guards: () =>
      game.ai.guards.map((g) => ({
        id: g.id, state: g.state, x: g.position.x, z: g.position.z, suspicion: g.suspicion,
        facing: g.facing, canSee: g.canSeePlayer, inCone: g.playerInConeCovered || g.canSeePlayer,
      })),
    lineOfSight: (a, b) => {
      const pa = new THREE.Vector3(a[0], a[1], a[2]);
      const pb = new THREE.Vector3(b[0], b[1], b[2]);
      const dir = pb.clone().sub(pa);
      const len = dir.length();
      const hit = game.physics.castRay(pa, dir.normalize(), len, GROUPS.visionQuery);
      return hit ? { distance: hit.distance, point: hit.point.toArray() } : null;
    },
    alertPhase: () => game.ai.phase,
    objectives: () => ({
      index: game.mission.progressIndex, complete: game.mission.isComplete,
      capture: game.mission.captureProgress, capturing: game.mission.capturing,
    }),
    ground: (x, z) => game.world.groundHeight(x, z),
    weather: () => {
      const a = game.atmosphere;
      const u = a.snowLighting.uniforms;
      return {
        wind: [a.windNow.x, a.windNow.y], gust: a.gust, prevailing: [a.windVector.x, a.windVector.y], fog: a.fog.density,
        snowLights: u.uLampCount.value, snowBeams: u.uBeamCount.value, glows: game.glows.mesh.visible ? game.glows.mesh.count : 0,
      };
    },
    trees: (x, z, r) => game.world.vegetation.trunkPositions
      .filter((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < r * r)
      .sort((a, b) => (a.x - x) ** 2 + (a.z - z) ** 2 - ((b.x - x) ** 2 + (b.z - z) ** 2))
      .map((p) => [p.x, p.y, p.z] as [number, number, number]),
    forceGust: (peak = 1) => game.atmosphere.wind.forceGust(peak),
    audio: () => game.audio.levels(),
    recordAudio: (seconds) => game.audio.record(seconds),
    festiveBulbs: () => game.festive.count,
    injectNaN: (on) => {
      const old = game.camera.getObjectByName('debug-nan');
      if (old) game.camera.remove(old);
      if (!on) return;
      const mat = new THREE.ShaderMaterial({
        uniforms: { uZero: { value: 0 } },
        vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform float uZero; void main() { float n = uZero / uZero; gl_FragColor = vec4(n, sqrt(-1.0 - uZero), n, 1.0); }',
      });
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.02), mat);
      quad.name = 'debug-nan';
      quad.position.set(0.05, 0.03, -1);
      quad.frustumCulled = false;
      game.camera.add(quad);
    },
    probeHdr: (hide) => game.pipeline.probeHdr(hide),
    view: () => ({ mode: game.firstPerson ? 'first' : 'third', viewModel: game.viewModel.root.visible }),
    restartCheckpoint: () => game.restartFromCheckpoint(),
    quitToMenu: () => game.quitToMenu(),
    power: () => {
      const b = game.sector.breaker;
      return {
        cut: game.powerCut,
        searchlightsOn: game.ai.searchlights.filter((s) => s.isEnabled).length,
        festive: game.festive.lightLevel,
        breakerStand: b ? [b.stand.x, b.stand.y, b.stand.z] : null,
      };
    },
    playSound: (name) => {
      const a = game.audio;
      const p = game.camera.position.clone().add(game.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(4));
      const sounds: Record<string, () => void> = {
        powerDown: () => a.powerDown(p),
        doorOpen: () => a.door(p, true),
        doorClose: () => a.door(p, false),
        pickup: () => a.pickup(),
        shot: () => a.rifleShot(),
        bodyFall: () => a.bodyFall(p, 0),
        guardStep: () => a.guardStep(p, false),
        footstep: () => a.footstep('snow', 1),
        scope: () => a.scope(true),
        zoom: () => a.zoomClick(),
        breathIn: () => a.breath(true),
        breathOut: () => a.breath(false, true),
        chime: () => a.objectiveChime(),
        alert: () => a.alertStinger('alert'),
        caution: () => a.alertStinger('caution'),
      };
      sounds[name]?.();
      return name in sounds;
    },
    inventory: () => game.inventory.list().map((i) => i.id),
    renderInfo: () => ({
      calls: game.perf.latest.drawCalls,
      triangles: game.perf.latest.triangles,
      fps: game.perf.latest.fps,
      frameMs: game.perf.latest.frameMs,
      simMs: game.simMsAvg,
    }),
    structures: () => [...game.world.structures.keys()],
    assetErrors: () => [...game.assets.errors],
    setRenderEnabled: (on) => {
      game.renderEnabled = on;
    },
    step: (n = 1, dt = 1 / 30) => {
      for (let i = 0; i < n; i++) game.stepFrame(dt);
    },
    setAIEnabled: (on) => {
      game.ai.enabled = on;
    },
    interactionPrompt: () => {
      const el = document.querySelector('[data-testid="interaction-prompt"]');
      return el && !el.classList.contains('hidden') ? (el.textContent ?? '').replace(/^E/, '') : null;
    },
    stealth: () => game.ai.stealthStatus(),
    holdGuard: (id, x, z, heading) => {
      const g = game.ai.guards.find((gg) => gg.id === id);
      if (!g) throw new Error(`No guard ${id}`);
      game.world.ensureCollision(x, z);
      g.holdPosition(x, z, game.world.groundHeight(x, z), heading);
    },
    footprints: () => game.footprints?.count ?? 0,
    viewFrom: (position, target = [0, 0, 0]) => {
      game.cameraOverride = position
        ? { position: new THREE.Vector3(position[0], position[1], position[2]), target: new THREE.Vector3(target[0], target[1], target[2]) }
        : null;
    },
    searchlights: () =>
      game.ai.searchlights.map((s) => ({ id: s.id, lamp: s.lampWorld.toArray(), dir: s.direction.toArray(), tracking: s.tracking })),
    sceneStats: () => {
      const stats: Record<string, number> = {};
      const frustum = new THREE.Frustum().setFromProjectionMatrix(
        new THREE.Matrix4().multiplyMatrices(game.camera.projectionMatrix, game.camera.matrixWorldInverse),
      );
      const walk = (o: THREE.Object3D, bucket: string): void => {
        if (!o.visible) return;
        const m = o as THREE.Mesh;
        if ((m.isMesh || (o as THREE.Points).isPoints) && (!o.frustumCulled || frustum.intersectsObject(o))) {
          stats[bucket] = (stats[bucket] ?? 0) + 1;
          if (m.isMesh) {
            const g = m.geometry;
            const tris = (g.index ? g.index.count : g.attributes['position']!.count) / 3;
            const inst = (o as THREE.InstancedMesh).isInstancedMesh ? (o as THREE.InstancedMesh).count : 1;
            stats[`${bucket} tris`] = (stats[`${bucket} tris`] ?? 0) + Math.round(tris * inst);
          }
        }
        for (const c of o.children) walk(c, bucket);
      };
      for (const child of game.scene.children) {
        if (child.name === 'world') for (const sub of child.children) walk(sub, `world/${sub.name.split(':')[0]}`);
        else walk(child, child.name || child.type);
      }
      stats['batching'] = 0;
      (stats as Record<string, unknown>)['batchingDetail'] = game.world.batchingStats;
      return stats;
    },
    setObjective: (index) => game.mission.setProgress(index),
    rifle: () => ({
      scoped: game.rifle.scoped, fov: game.rifle.fov, ammo: game.rifle.ammo, reserve: game.rifle.reserve,
      cycle: game.rifle.cycle, reloading: game.rifle.reloading > 0, shots: game.rifle.shotsFired,
    }),
    scope: (on, zoom) => {
      if (on !== game.rifle.scoped) {
        game.rifle.setScoped(on);
        game.player.visual.root.visible = !on;
        game.ui.hud.setScoped(on);
        game.touch?.setScoped(on);
      }
      if (zoom !== undefined) game.rifle.zoomIndex = zoom;
    },
    aimAt: (x, y, z) => {
      const eye = game.rifleEye(new THREE.Vector3());
      const d = new THREE.Vector3(x, y, z).sub(eye);
      game.tpCamera.yaw = Math.atan2(-d.x, -d.z);
      game.tpCamera.pitch = Math.asin(d.y / d.length());
    },
    setRifleSteady: (on) => {
      game.rifle.steady = on;
    },
    lastShot: () => {
      const r = game.rifle.lastShot;
      return r ? { hit: r.hit, guardId: r.guardId, headshot: r.headshot, distance: r.distance } : null;
    },
    guardBodies: () => game.ai.guards.map((g) => ({
      id: g.id, dead: g.dead, found: g.bodyFound, x: g.position.x, y: g.position.y, z: g.position.z,
    })),
  };
  window.__shadowIsland = api;
}
