import type * as THREE from 'three';

export type Stance = 'standing' | 'crouching';

/** Locomotion inputs every character animator understands. */
export interface LocomotionState {
  /** Horizontal speed in m/s. */
  speed: number;
  stance: Stance;
  grounded: boolean;
  verticalVelocity: number;
  /** 0..1, raised weapon / alert posture (guards). */
  alertness?: number;
  /** Yaw angular velocity (rad/s), used to lean into turns. */
  turnRate?: number;
  /** Desired head yaw relative to the body (rad), e.g. toward the camera's view. */
  lookYaw?: number;
}

/**
 * Animation contract. The procedural rig implements it today; a skinned GLB
 * character would implement it with an AnimationMixer (idle/walk/run/crouch
 * clips blended by `speed` and `stance`) without changing gameplay code.
 */
export interface CharacterAnimator {
  update(dt: number, state: LocomotionState): void;
}

export interface CharacterVisual {
  root: THREE.Object3D;
  animator: CharacterAnimator;
  /** Object to attach a look-at / head target to. */
  head: THREE.Object3D;
  /** Upper-torso attachment point (weapon lights, equipment). */
  chest?: THREE.Object3D;
  /** Rifle muzzle attachment (torch beam), if armed. */
  muzzle?: THREE.Object3D;
}
