import * as THREE from 'three';
import { clamp, damp } from '../utils/math';

export interface FirstPersonTarget {
  /** Feet position. */
  position: THREE.Vector3;
  crouched: boolean;
  running: boolean;
  grounded: boolean;
  /** Horizontal speed (m/s). */
  speed: number;
  /** Vertical speed on landing this frame (0 otherwise). */
  landedSpeed: number;
}

/** Eye heights; they match the rifle's sight line so scoping in does not jump. */
export const EYE_STANDING = 1.6;
export const EYE_CROUCHED = 1.12;

/**
 * First-person view from the operative's eyes. It shares yaw and pitch with
 * the orbit camera (so mouse look, sensitivity and invert-Y behave the same
 * in both views). It adds a small, gait-synced head bob and roll, a dip on
 * landing, a smooth crouch, a gentle FOV kick when running, and vertical
 * smoothing that hides step-up pops.
 */
export class FirstPersonCamera {
  private eye = EYE_STANDING;
  private smoothY = 0;
  private initialised = false;
  private phase = 0;
  private bob = 0;
  private dip = 0;
  private fovKick = 0;
  /** Bob phase (radians), for the weapon viewmodel to stay in step. */
  get bobPhase(): number {
    return this.phase;
  }
  /** 0..1 how much the head is bobbing. */
  get bobAmount(): number {
    return this.bob;
  }

  reset(): void {
    this.initialised = false;
  }

  update(dt: number, camera: THREE.PerspectiveCamera, yaw: number, pitch: number, baseFov: number, t: FirstPersonTarget): void {
    this.eye = damp(this.eye, t.crouched ? EYE_CROUCHED : EYE_STANDING, 10, dt);
    if (!this.initialised || Math.abs(t.position.y - this.smoothY) > 2) {
      this.smoothY = t.position.y;
      this.initialised = true;
    } else {
      this.smoothY = damp(this.smoothY, t.position.y, 18, dt);
    }

    // Head bob: one vertical dip per step, one side-to-side sway per stride.
    const moving = t.grounded ? clamp(t.speed / 4.5, 0, 1.2) : 0;
    this.bob = damp(this.bob, moving, 6, dt);
    const stepRate = t.running ? 2.6 : t.crouched ? 1.5 : 1.9; // strides per second at full speed
    this.phase += dt * Math.PI * stepRate * Math.max(0.35, Math.min(1.2, t.speed / 3.2));
    if (t.landedSpeed > 0) this.dip = Math.min(0.18, this.dip + t.landedSpeed * 0.018);
    this.dip = damp(this.dip, 0, 7, dt);

    const amp = this.bob * (t.running ? 1 : t.crouched ? 0.45 : 0.6);
    const bobY = (Math.abs(Math.sin(this.phase)) - 0.5) * 0.06 * amp;
    const bobX = Math.sin(this.phase) * 0.028 * amp;
    const roll = Math.sin(this.phase) * 0.008 * amp;

    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    camera.position.set(
      t.position.x + cy * bobX,
      this.smoothY + this.eye + bobY - this.dip,
      t.position.z - sy * bobX,
    );
    camera.rotation.set(pitch, yaw, roll, 'YXZ');

    this.fovKick = damp(this.fovKick, t.running && t.speed > 3 ? 4 : 0, 4, dt);
    const fov = baseFov + this.fovKick;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }
}
