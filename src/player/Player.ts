import * as THREE from 'three';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import type { InputManager } from '../core/InputManager';
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/GameEvents';
import type { CharacterVisual } from '../characters/CharacterAnimator';
import type { SurfaceKind } from '../world/terrain/TerrainHeightSampler';
import { PlayerController } from './PlayerController';
import type { ThirdPersonCamera } from './ThirdPersonCamera';
import { NOISE_CONFIG } from '../config/gameConfig';
import { angleDelta } from '../utils/math';

export interface FootstepListener {
  (surface: SurfaceKind, intensity: number): void;
}

/**
 * The player operative: input → intent → physics controller → visual + noise.
 */
export class Player {
  readonly controller: PlayerController;
  readonly visual: CharacterVisual;
  private stepTimer = 0;
  private readonly moveDir = new THREE.Vector3();
  private readonly tmpF = new THREE.Vector3();
  private readonly tmpR = new THREE.Vector3();
  onFootstep: FootstepListener | null = null;
  /** True while the player is inside an interior / under cover (affects AI sight in future). */
  running = false;
  /** Scoped in: the operative holds still (stance changes still allowed). */
  movementLocked = false;
  /** First-person view: strafe, and keep the body turned with the view. */
  firstPerson = false;

  constructor(
    physics: PhysicsWorld,
    visual: CharacterVisual,
    spawn: THREE.Vector3,
    facing: number,
    private readonly events: EventBus<GameEvents>,
    private readonly surfaceAt: (x: number, z: number) => SurfaceKind,
    /** Natural boundary: positions the operative cannot enter (deep sea). */
    private readonly isImpassable: (x: number, z: number) => boolean = () => false,
  ) {
    this.visual = visual;
    this.controller = new PlayerController(physics, spawn, facing);
    this.syncVisual();
  }

  get position(): THREE.Vector3 {
    return this.controller.position;
  }

  get crouched(): boolean {
    return this.controller.stance === 'crouching';
  }

  /** Approximate visibility silhouette points (feet, chest, head) for AI line-of-sight. */
  visibilityPoints(): THREE.Vector3[] {
    const p = this.controller.position;
    const h = this.controller.height;
    return [
      new THREE.Vector3(p.x, p.y + h * 0.92, p.z),
      new THREE.Vector3(p.x, p.y + h * 0.6, p.z),
      new THREE.Vector3(p.x, p.y + 0.25, p.z),
    ];
  }

  update(dt: number, input: InputManager, camera: ThirdPersonCamera): void {
    const axis = this.movementLocked ? { x: 0, y: 0 } : input.moveAxis();
    camera.forward(this.tmpF);
    camera.right(this.tmpR);
    this.moveDir.set(0, 0, 0).addScaledVector(this.tmpF, axis.y).addScaledVector(this.tmpR, axis.x);
    if (this.moveDir.lengthSq() > 1) this.moveDir.normalize();
    this.running = input.isDown('run') && !input.isDown('crouch') && this.moveDir.lengthSq() > 0.01;

    const prevX = this.position.x;
    const prevY = this.position.y;
    const prevZ = this.position.z;
    this.controller.step(dt, {
      direction: this.moveDir,
      run: this.running,
      crouch: input.isDown('crouch'),
      jump: !this.movementLocked && input.wasPressed('jump'),
      faceYaw: this.firstPerson ? camera.yaw : undefined,
    });
    // The freezing sea is the island's boundary: refuse moves into deep water.
    if (this.isImpassable(this.position.x, this.position.z) && !this.isImpassable(prevX, prevZ)) {
      this.controller.teleport(new THREE.Vector3(prevX, prevY, prevZ));
    }

    this.updateFootsteps(dt);
    if (this.controller.landedSpeed > 0) {
      this.emitNoise(NOISE_CONFIG.land * Math.min(1, this.controller.landedSpeed / 10), 'landing');
      this.onFootstep?.(this.surfaceAt(this.position.x, this.position.z), 1.4);
    }
    this.syncVisual();
    // Head follows the camera's view when it is roughly ahead of the body.
    const rel = angleDelta(this.controller.facing, camera.yaw);
    this.visual.animator.update(dt, {
      speed: this.controller.actualSpeed,
      stance: this.controller.stance,
      grounded: this.controller.grounded,
      verticalVelocity: this.controller.velocity.y,
      turnRate: this.controller.turnRate,
      lookYaw: Math.abs(rel) < 1.9 ? rel : 0,
    });
  }

  private updateFootsteps(dt: number): void {
    const c = this.controller;
    if (!c.grounded || c.actualSpeed < 0.4) {
      this.stepTimer = 0;
      return;
    }
    const gait = c.stance === 'crouching' ? 'crouch' : c.actualSpeed > 4.5 ? 'run' : 'walk';
    const interval = NOISE_CONFIG.footstepInterval[gait];
    this.stepTimer += dt;
    if (this.stepTimer >= interval) {
      this.stepTimer -= interval;
      const surface = this.surfaceAt(this.position.x, this.position.z);
      const radius = NOISE_CONFIG[gait] * (surface === 'road' || surface === 'pad' ? 1.15 : 1);
      this.emitNoise(radius, 'footstep');
      this.onFootstep?.(surface, gait === 'run' ? 1 : gait === 'walk' ? 0.6 : 0.25);
    }
  }

  private emitNoise(radius: number, source: 'footstep' | 'landing'): void {
    this.events.emit('noise', { position: this.position.clone(), radius, source });
  }

  private syncVisual(): void {
    this.visual.root.position.copy(this.controller.position);
    this.visual.root.rotation.y = this.controller.facing;
  }

  teleport(feet: THREE.Vector3, facing: number): void {
    this.controller.teleport(feet, facing);
    this.syncVisual();
  }
}
