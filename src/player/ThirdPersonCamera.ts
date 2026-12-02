import * as THREE from 'three';
import { CAMERA_CONFIG } from '../config/gameConfig';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import { clamp, damp, dampAngle } from '../utils/math';

export interface CameraTarget {
  position: THREE.Vector3;
  crouched: boolean;
  running: boolean;
  /** Body facing; the camera drifts behind it while running with an idle mouse. */
  facing?: number;
}

/**
 * Over-the-shoulder orbit camera. Mouse controls yaw/pitch; distance and pivot
 * height respond to stance; a physics ray keeps the camera out of walls and
 * terrain (fast pull-in, slow ease-out).
 */
export class ThirdPersonCamera {
  yaw = 0;
  pitch: number = CAMERA_CONFIG.defaultPitch;
  sensitivity = 1;
  invertY = false;
  baseFov = 62;
  private distance: number = CAMERA_CONFIG.distance;
  private height: number = CAMERA_CONFIG.heightStanding;
  private currentDistance: number = CAMERA_CONFIG.distance;
  private readonly pivot = new THREE.Vector3();
  private readonly smoothedTarget = new THREE.Vector3();
  private initialised = false;
  private fovKick = 0;

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private readonly physics: PhysicsWorld,
    private readonly groundHeight: (x: number, z: number) => number,
  ) {}

  /** Horizontal forward vector of the camera (for movement). */
  forward(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  right(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  /** Full look direction including pitch. */
  lookDirection(out = new THREE.Vector3()): THREE.Vector3 {
    const cp = Math.cos(this.pitch);
    return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }

  private mouseIdle = 0;

  applyMouse(dx: number, dy: number): void {
    if (dx !== 0 || dy !== 0) this.mouseIdle = 0;
    const s = CAMERA_CONFIG.baseMouseSensitivity * this.sensitivity;
    this.yaw -= dx * s;
    this.pitch = clamp(this.pitch - dy * s * (this.invertY ? -1 : 1), CAMERA_CONFIG.minPitch, CAMERA_CONFIG.maxPitch);
  }

  snapBehind(facing: number): void {
    this.yaw = facing;
    this.pitch = CAMERA_CONFIG.defaultPitch;
    this.initialised = false;
  }

  update(dt: number, target: CameraTarget, exclude?: unknown): void {
    void exclude;
    const C = CAMERA_CONFIG;
    this.mouseIdle += dt;
    if (target.running && target.facing !== undefined && this.mouseIdle > C.autoFollowDelay) {
      this.yaw = dampAngle(this.yaw, target.facing, C.autoFollowLambda, dt);
    }
    const wantDistance = target.crouched ? C.crouchDistance : target.running ? C.runDistance : C.distance;
    const wantHeight = target.crouched ? C.heightCrouched : C.heightStanding;
    this.distance = damp(this.distance, wantDistance, 3, dt);
    this.height = damp(this.height, wantHeight, 8, dt);

    if (!this.initialised) {
      this.smoothedTarget.copy(target.position);
      this.initialised = true;
    } else {
      this.smoothedTarget.x = damp(this.smoothedTarget.x, target.position.x, C.followLambda, dt);
      this.smoothedTarget.z = damp(this.smoothedTarget.z, target.position.z, C.followLambda, dt);
      // Vertical follows a bit softer to hide step-up pops.
      this.smoothedTarget.y = damp(this.smoothedTarget.y, target.position.y, 10, dt);
    }
    this.pivot.copy(this.smoothedTarget);
    this.pivot.y += this.height;

    const look = this.lookDirection();
    const right = this.right();
    // Shoulder point: offset sideways, checked for walls first.
    const shoulder = this.pivot.clone().addScaledVector(right, C.shoulderOffset);
    const toShoulder = shoulder.clone().sub(this.pivot);
    const shoulderLen = toShoulder.length();
    const sh = this.physics.castRay(this.pivot, toShoulder.normalize(), shoulderLen + C.collisionRadiusPadding);
    if (sh) shoulder.copy(this.pivot).addScaledVector(toShoulder, Math.max(0, sh.distance - C.collisionRadiusPadding));

    const back = look.clone().negate();
    const hit = this.physics.castRay(shoulder, back, this.distance + C.collisionRadiusPadding);
    const allowed = hit ? Math.max(0.35, hit.distance - C.collisionRadiusPadding) : this.distance;
    this.currentDistance = allowed < this.currentDistance ? allowed : damp(this.currentDistance, allowed, 4, dt);

    const pos = shoulder.clone().addScaledVector(back, this.currentDistance);
    const ground = this.groundHeight(pos.x, pos.z) + 0.35;
    if (pos.y < ground) pos.y = ground;
    this.camera.position.copy(pos);
    this.camera.lookAt(shoulder.addScaledVector(look, 12));

    this.fovKick = damp(this.fovKick, target.running ? 5 : 0, 4, dt);
    const fov = this.baseFov + this.fovKick;
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
