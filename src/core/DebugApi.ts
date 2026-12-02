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
  objectives(): { index: number; complete: boolean };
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
    objectives: () => ({ index: game.mission.progressIndex, complete: game.mission.isComplete }),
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
  };
  window.__shadowIsland = api;
}
