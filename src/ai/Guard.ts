import * as THREE from 'three';
import { RAPIER, GROUPS, type PhysicsWorld } from '../core/PhysicsWorld';
import type { GuardPlacement, PatrolWaypoint } from '../config/world/heliportLayout';
import type { CharacterVisual } from '../characters/CharacterAnimator';
import { AI_CONFIG, PHYSICS_CONFIG } from '../config/gameConfig';
import { StateMachine } from './StateMachine';
import { GUARD_STATES, type GuardStateId } from './GuardStates';
import { VisionSensor, HearingSensor, type VisionTarget } from './perception/Perception';
import { angleDelta, dampAngle } from '../utils/math';

export type Stimulus = { position: THREE.Vector3; kind: 'sight' | 'noise' | 'alarm' };

const indicatorTextures = new Map<string, THREE.Texture>();
function indicatorTexture(symbol: string, color: string): THREE.Texture {
  const key = symbol + color;
  let tex = indicatorTextures.get(key);
  if (!tex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.font = 'bold 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.strokeText(symbol, 32, 34);
    ctx.fillStyle = color;
    ctx.fillText(symbol, 32, 34);
    tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    indicatorTextures.set(key, tex);
  }
  return tex;
}

/**
 * Patrolling garrison soldier. Movement uses a Rapier kinematic character
 * controller so guards collide with the world like the player. Behaviour is
 * delegated to a state machine (GuardStates.ts); perception to sensors.
 */
export class Guard {
  readonly id: string;
  readonly position = new THREE.Vector3();
  facing = 0;
  /** Additional head yaw used when scanning. */
  headYaw = 0;
  suspicion = 0;
  stimulus: Stimulus | null = null;
  lastKnownPlayer: THREE.Vector3 | null = null;
  canSeePlayer = false;
  seeStrength = 0;
  routeIndex = 0;
  routeDirection = 1;
  waitTimer = 0;
  /** Search waypoints generated around the last known position. */
  searchPoints: THREE.Vector3[] = [];
  readonly route: THREE.Vector3[];
  readonly waits: number[];
  readonly mode: GuardPlacement['mode'];
  readonly homeFacing: number;
  readonly vision: VisionSensor;
  readonly hearing = new HearingSensor(1);
  readonly fsm: StateMachine<Guard, GuardStateId>;
  speed = 0;
  private readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private verticalVelocity = 0;
  private grounded = false;
  private stuckTimer = 0;
  private lastProgressPos = new THREE.Vector3();
  private readonly indicator: THREE.Sprite;
  private readonly visionDebug: THREE.Mesh;
  private visionTimer = Math.random() * 0.1;

  constructor(
    placement: GuardPlacement,
    zoneOrigin: THREE.Vector2,
    readonly visual: CharacterVisual,
    physics: PhysicsWorld,
    private readonly kcc: RAPIER.KinematicCharacterController,
    groundHeight: (x: number, z: number) => number,
  ) {
    this.id = placement.id;
    this.mode = placement.mode;
    this.route = placement.route.map((w: PatrolWaypoint) => {
      const x = zoneOrigin.x + w.x;
      const z = zoneOrigin.y + w.z;
      return new THREE.Vector3(x, groundHeight(x, z), z);
    });
    this.waits = placement.route.map((w) => w.wait ?? 0);
    this.position.copy(this.route[0]!);
    this.homeFacing = -THREE.MathUtils.degToRad(placement.facing ?? 0);
    this.facing = this.route.length > 1
      ? Math.atan2(-(this.route[1]!.x - this.route[0]!.x), -(this.route[1]!.z - this.route[0]!.z))
      : this.homeFacing;

    this.vision = new VisionSensor(physics, {
      range: AI_CONFIG.vision.range,
      fovDeg: AI_CONFIG.vision.fovDeg,
      nearRange: AI_CONFIG.vision.nearRange,
      nearFovDeg: AI_CONFIG.vision.nearFovDeg,
    });

    const center = this.position.clone().add(new THREE.Vector3(0, 0.92, 0));
    this.body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(center.x, center.y, center.z));
    this.collider = physics.world.createCollider(RAPIER.ColliderDesc.capsule(0.58, 0.32).setCollisionGroups(GROUPS.guard), this.body);

    this.indicator = new THREE.Sprite(new THREE.SpriteMaterial({ map: indicatorTexture('?', '#ffd24a'), depthTest: false, transparent: true }));
    this.indicator.scale.set(0.6, 0.6, 0.6);
    this.indicator.position.y = 2.35;
    this.indicator.visible = false;
    this.indicator.renderOrder = 20;
    visual.root.add(this.indicator);

    const fov = THREE.MathUtils.degToRad(AI_CONFIG.vision.fovDeg);
    const fan = new THREE.CircleGeometry(AI_CONFIG.vision.range, 24, Math.PI / 2 - fov / 2, fov);
    fan.rotateX(-Math.PI / 2);
    this.visionDebug = new THREE.Mesh(fan, new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
    this.visionDebug.position.y = 0.15;
    this.visionDebug.visible = false;
    visual.root.add(this.visionDebug);

    this.fsm = new StateMachine<Guard, GuardStateId>(this, GUARD_STATES, this.mode === 'stationary' ? 'patrol' : 'patrol');
    this.lastProgressPos.copy(this.position);
    this.syncVisual();
  }

  get rapierCollider(): RAPIER.Collider {
    return this.collider;
  }

  get state(): GuardStateId {
    return this.fsm.state;
  }

  setDebugVisible(v: boolean): void {
    this.visionDebug.visible = v;
  }

  /** World-space eye position and look direction (body facing + head scan). */
  eye(out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.position).setY(this.position.y + AI_CONFIG.vision.eyeHeight);
  }

  lookDirection(out = new THREE.Vector3()): THREE.Vector3 {
    const a = this.facing + this.headYaw;
    return out.set(-Math.sin(a), -0.08, -Math.cos(a)).normalize();
  }

  /** Perception tick: updates sight of the target and suspicion. */
  perceive(dt: number, target: VisionTarget, rangeMultiplier: number): void {
    this.visionTimer -= dt;
    if (this.visionTimer <= 0) {
      this.visionTimer = AI_CONFIG.vision.checkInterval;
      const r = this.vision.evaluate(this.eye(), this.lookDirection(), target, rangeMultiplier);
      this.seeStrength = r.strength;
      this.canSeePlayer = r.strength > 0.02;
      if (this.canSeePlayer) this.lastKnownPlayer = target.position.clone();
    }
    if (this.canSeePlayer) {
      const gainScale = this.state === 'alert' ? 3 : 1;
      this.suspicion = Math.min(1.2, this.suspicion + AI_CONFIG.suspicionGain * this.seeStrength * gainScale * dt);
    } else if (this.state === 'patrol') {
      this.suspicion = Math.max(0, this.suspicion - AI_CONFIG.suspicionDecay * dt);
    }
  }

  /** Called when a sensor elsewhere (noise, alarm, colleague) reports something. */
  notify(stimulus: Stimulus): void {
    if (this.state === 'alert' && stimulus.kind !== 'alarm') return;
    this.stimulus = { position: stimulus.position.clone(), kind: stimulus.kind };
    if (stimulus.kind === 'alarm') {
      this.lastKnownPlayer = stimulus.position.clone();
      this.suspicion = Math.max(this.suspicion, AI_CONFIG.alertThreshold);
    } else {
      this.suspicion = Math.max(this.suspicion, AI_CONFIG.suspiciousThreshold + 0.05);
    }
  }

  /** Turn toward a point (smoothly). Returns remaining angle (rad). */
  faceTowards(point: THREE.Vector3, dt: number, lambda: number = AI_CONFIG.turnLambda): number {
    const desired = Math.atan2(-(point.x - this.position.x), -(point.z - this.position.z));
    this.facing = dampAngle(this.facing, desired, lambda, dt);
    return Math.abs(angleDelta(this.facing, desired));
  }

  /** Walk toward a point; returns true when within tolerance. */
  moveTowards(point: THREE.Vector3, speed: number, dt: number): boolean {
    const dx = point.x - this.position.x;
    const dz = point.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < AI_CONFIG.waypointTolerance) {
      this.move(0, 0, dt);
      return true;
    }
    const turn = this.faceTowards(point, dt);
    // Slow down while turning sharply so guards do not moonwalk.
    const s = speed * Math.max(0.2, 1 - turn / 1.4);
    this.move((dx / dist) * s, (dz / dist) * s, dt);
    // Stuck detection: if barely progressing for 2.5 s, report arrival.
    this.stuckTimer += dt;
    if (this.stuckTimer > 2.5) {
      const progressed = this.position.distanceTo(this.lastProgressPos);
      this.lastProgressPos.copy(this.position);
      this.stuckTimer = 0;
      if (progressed < 0.5) return true;
    }
    return false;
  }

  /** Apply a horizontal velocity for this frame via the character controller (adds gravity). */
  move(vx: number, vz: number, dt: number): void {
    this.verticalVelocity = this.grounded ? -1.5 : Math.max(this.verticalVelocity + PHYSICS_CONFIG.gravity * dt, -30);
    const desired = { x: vx * dt, y: this.verticalVelocity * dt, z: vz * dt };
    this.kcc.computeColliderMovement(this.collider, desired, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, GROUPS.guard);
    const m = this.kcc.computedMovement();
    this.grounded = this.kcc.computedGrounded();
    this.position.x += m.x;
    this.position.y += m.y;
    this.position.z += m.z;
    this.speed = dt > 0 ? Math.hypot(m.x, m.z) / dt : 0;
    this.body.setNextKinematicTranslation({ x: this.position.x, y: this.position.y + 0.92, z: this.position.z });
  }

  update(dt: number): void {
    this.fsm.update(dt);
    this.syncVisual();
    const st = this.state;
    const alertness = st === 'alert' ? 1 : st === 'patrol' || st === 'returning' ? 0 : 0.5;
    this.visual.animator.update(dt, { speed: this.speed, stance: 'standing', grounded: true, verticalVelocity: 0, alertness });
    // Indicator.
    const mat = this.indicator.material;
    if (st === 'alert') {
      this.indicator.visible = true;
      mat.map = indicatorTexture('!', '#ff3b30');
    } else if (st === 'suspicious' || st === 'investigating' || st === 'searching') {
      this.indicator.visible = true;
      mat.map = indicatorTexture('?', '#ffd24a');
    } else {
      this.indicator.visible = false;
    }
    this.visionDebug.rotation.y = this.headYaw;
    (this.visionDebug.material as THREE.MeshBasicMaterial).color.set(st === 'alert' ? 0xff4030 : this.canSeePlayer ? 0xffa020 : 0xffe08a);
  }

  private syncVisual(): void {
    this.visual.root.position.copy(this.position);
    this.visual.root.rotation.y = this.facing;
    this.visual.head.rotation.y = this.headYaw;
  }

  /** Reset to the start of the patrol (checkpoint reload). */
  reset(): void {
    this.position.copy(this.route[0]!);
    this.body.setTranslation({ x: this.position.x, y: this.position.y + 0.92, z: this.position.z }, true);
    this.body.setNextKinematicTranslation({ x: this.position.x, y: this.position.y + 0.92, z: this.position.z });
    this.routeIndex = 0;
    this.routeDirection = 1;
    this.suspicion = 0;
    this.stimulus = null;
    this.lastKnownPlayer = null;
    this.canSeePlayer = false;
    this.headYaw = 0;
    this.fsm.change('patrol');
    this.syncVisual();
  }
}
