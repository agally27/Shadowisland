import * as THREE from 'three';
import { RAPIER, GROUPS, type PhysicsWorld } from '../core/PhysicsWorld';
import { PLAYER_CONFIG, PHYSICS_CONFIG } from '../config/gameConfig';
import type { Stance } from '../characters/CharacterAnimator';
import { angleDelta, clamp, dampAngle } from '../utils/math';

export interface MoveIntent {
  /** World-space horizontal direction (unit or zero). */
  direction: THREE.Vector3;
  run: boolean;
  crouch: boolean;
  jump: boolean;
  /** First person: the body turns with the view instead of the movement. */
  faceYaw?: number;
}

/**
 * Kinematic capsule character driven by Rapier's KinematicCharacterController:
 * slope limits, auto-stepping, ground snapping and collision sliding.
 * Holds no rendering or input code — the Player composes those.
 */
export class PlayerController {
  readonly position = new THREE.Vector3(); // feet
  readonly velocity = new THREE.Vector3();
  facing = 0;
  stance: Stance = 'standing';
  grounded = false;
  /** Horizontal speed actually achieved last step (after collisions). */
  actualSpeed = 0;
  landedSpeed = 0;
  /** Body yaw angular velocity (rad/s) from the last step. */
  turnRate = 0;
  private readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private readonly kcc: RAPIER.KinematicCharacterController;
  private halfHeight: number;
  private wasGrounded = false;
  private readonly cfg = PLAYER_CONFIG;
  private readonly upRay = new THREE.Vector3(0, 1, 0);

  constructor(private readonly physics: PhysicsWorld, spawn: THREE.Vector3, facing: number) {
    const c = this.cfg;
    this.halfHeight = (c.standingHeight - 2 * c.radius) / 2;
    this.position.copy(spawn);
    this.facing = facing;
    const center = this.centerFor(spawn, this.halfHeight);
    this.body = physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(center.x, center.y, center.z),
    );
    this.collider = physics.world.createCollider(
      RAPIER.ColliderDesc.capsule(this.halfHeight, c.radius).setCollisionGroups(GROUPS.player),
      this.body,
    );
    this.kcc = physics.world.createCharacterController(c.skinOffset);
    this.kcc.setUp({ x: 0, y: 1, z: 0 });
    this.kcc.setMaxSlopeClimbAngle(THREE.MathUtils.degToRad(c.maxSlopeClimbDeg));
    this.kcc.setMinSlopeSlideAngle(THREE.MathUtils.degToRad(c.minSlopeSlideDeg));
    this.kcc.enableAutostep(c.stepHeight, c.stepMinWidth, false);
    this.kcc.enableSnapToGround(c.snapToGround);
    this.kcc.setApplyImpulsesToDynamicBodies(true);
    this.kcc.setSlideEnabled(true);
  }

  get rapierCollider(): RAPIER.Collider {
    return this.collider;
  }

  get height(): number {
    return this.halfHeight * 2 + this.cfg.radius * 2;
  }

  private centerFor(feet: THREE.Vector3, halfHeight: number): THREE.Vector3 {
    return new THREE.Vector3(feet.x, feet.y + halfHeight + this.cfg.radius + this.cfg.skinOffset, feet.z);
  }

  teleport(feet: THREE.Vector3, facing?: number): void {
    this.position.copy(feet);
    this.velocity.set(0, 0, 0);
    if (facing !== undefined) this.facing = facing;
    const c = this.centerFor(feet, this.halfHeight);
    this.body.setTranslation({ x: c.x, y: c.y, z: c.z }, true);
    this.body.setNextKinematicTranslation({ x: c.x, y: c.y, z: c.z });
  }

  /** Is there room to stand up (no static geometry above the crouched head)? */
  private canStand(): boolean {
    const c = this.cfg;
    const top = this.position.y + this.height;
    const needed = c.standingHeight - this.height + 0.05;
    for (const [ox, oz] of [[0, 0], [c.radius * 0.7, 0], [-c.radius * 0.7, 0], [0, c.radius * 0.7], [0, -c.radius * 0.7]] as const) {
      const origin = new THREE.Vector3(this.position.x + ox, top - 0.05, this.position.z + oz);
      if (this.physics.castRay(origin, this.upRay, needed + 0.05)) return false;
    }
    return true;
  }

  private setStance(stance: Stance): void {
    if (stance === this.stance) return;
    if (stance === 'standing' && !this.canStand()) return;
    this.stance = stance;
    const h = stance === 'crouching' ? this.cfg.crouchHeight : this.cfg.standingHeight;
    this.halfHeight = (h - 2 * this.cfg.radius) / 2;
    this.collider.setHalfHeight(this.halfHeight);
    const c = this.centerFor(this.position, this.halfHeight);
    this.body.setTranslation({ x: c.x, y: c.y, z: c.z }, true);
  }

  step(dt: number, intent: MoveIntent): void {
    const c = this.cfg;
    this.setStance(intent.crouch ? 'crouching' : 'standing');
    const crouched = this.stance === 'crouching';
    const targetSpeed = intent.direction.lengthSq() < 1e-6 ? 0 : crouched ? c.crouchSpeed : intent.run ? c.runSpeed : c.walkSpeed;

    // Horizontal acceleration toward the target velocity.
    const accel = this.grounded ? c.groundAcceleration : c.airAcceleration;
    const tx = intent.direction.x * targetSpeed;
    const tz = intent.direction.z * targetSpeed;
    const k = 1 - Math.exp(-accel * dt);
    this.velocity.x += (tx - this.velocity.x) * k;
    this.velocity.z += (tz - this.velocity.z) * k;

    // Vertical.
    if (this.grounded) {
      this.velocity.y = -1.5;
      if (intent.jump && !crouched) {
        this.velocity.y = c.jumpVelocity;
        this.grounded = false;
      }
    } else {
      this.velocity.y = Math.max(this.velocity.y + PHYSICS_CONFIG.gravity * dt, -40);
    }

    // Face the movement direction.
    const before = this.facing;
    if (intent.faceYaw !== undefined) {
      this.facing = intent.faceYaw;
    } else if (targetSpeed > 0) {
      const desired = Math.atan2(-intent.direction.x, -intent.direction.z);
      const damped = dampAngle(this.facing, desired, c.turnLambda, dt);
      const maxStep = c.maxTurnRate * dt;
      this.facing += clamp(angleDelta(this.facing, damped), -maxStep, maxStep);
    }
    this.turnRate = dt > 0 ? angleDelta(before, this.facing) / dt : 0;

    const desiredMove = { x: this.velocity.x * dt, y: this.velocity.y * dt, z: this.velocity.z * dt };
    this.kcc.computeColliderMovement(this.collider, desiredMove, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, GROUPS.player);
    const move = this.kcc.computedMovement();
    const groundedNow = this.kcc.computedGrounded();

    this.landedSpeed = 0;
    if (groundedNow && !this.wasGrounded && this.velocity.y < -4) this.landedSpeed = -this.velocity.y;
    if (!groundedNow && this.velocity.y > 0 && move.y < desiredMove.y * 0.5) this.velocity.y = 0; // head bump
    this.grounded = groundedNow;
    this.wasGrounded = groundedNow;

    this.position.x += move.x;
    this.position.y += move.y;
    this.position.z += move.z;
    this.actualSpeed = dt > 0 ? Math.hypot(move.x, move.z) / dt : 0;
    // Collisions remove velocity into walls so we do not "stick" accelerating into them.
    if (dt > 0) {
      const ax = move.x / dt;
      const az = move.z / dt;
      if (Math.abs(ax) < Math.abs(this.velocity.x)) this.velocity.x = ax;
      if (Math.abs(az) < Math.abs(this.velocity.z)) this.velocity.z = az;
    }
    const center = this.centerFor(this.position, this.halfHeight);
    this.body.setNextKinematicTranslation({ x: center.x, y: center.y, z: center.z });
  }

  dispose(): void {
    this.physics.world.removeCharacterController(this.kcc);
    this.physics.world.removeRigidBody(this.body);
  }
}
