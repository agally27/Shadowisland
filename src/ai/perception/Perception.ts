import * as THREE from 'three';
import type { PhysicsWorld } from '../../core/PhysicsWorld';
import type { NoiseEvent } from '../../core/GameEvents';

/** Anything that can be seen by AI sensors (currently the player). */
export interface VisionTarget {
  readonly position: THREE.Vector3;
  readonly crouched: boolean;
  readonly running: boolean;
  visibilityPoints(): THREE.Vector3[];
}

export interface VisionParams {
  range: number;
  fovDeg: number;
  /** Close-range "peripheral" awareness. */
  nearRange?: number;
  nearFovDeg?: number;
}

export interface VisionResult {
  /** 0 = not visible, 1 = fully visible at point-blank range. */
  strength: number;
  distance: number;
  /** Fraction of silhouette points with clear line of sight. */
  exposure: number;
}

const NONE: VisionResult = { strength: 0, distance: Infinity, exposure: 0 };

/**
 * Cone-of-vision sensor with physics line-of-sight. Shared by guards,
 * searchlights and security cameras.
 */
export class VisionSensor {
  private readonly toTarget = new THREE.Vector3();

  constructor(private readonly physics: PhysicsWorld, public params: VisionParams) {}

  evaluate(eye: THREE.Vector3, forward: THREE.Vector3, target: VisionTarget, rangeMultiplier = 1): VisionResult {
    const p = this.params;
    const points = target.visibilityPoints();
    const chest = points[1] ?? target.position;
    this.toTarget.subVectors(chest, eye);
    const distance = this.toTarget.length();
    const range = p.range * rangeMultiplier;
    if (distance > range || distance < 1e-3) return distance < 1e-3 ? { strength: 1, distance, exposure: 1 } : NONE;
    this.toTarget.divideScalar(distance);
    const cos = this.toTarget.dot(forward);
    const inMain = cos >= Math.cos(THREE.MathUtils.degToRad(p.fovDeg / 2));
    const inNear = p.nearRange !== undefined && distance < p.nearRange &&
      cos >= Math.cos(THREE.MathUtils.degToRad((p.nearFovDeg ?? 180) / 2));
    if (!inMain && !inNear) return NONE;

    let visible = 0;
    for (const pt of points) if (this.physics.hasLineOfSight(eye, pt)) visible++;
    if (visible === 0) return NONE;
    const exposure = visible / points.length;
    const distFactor = 1 - Math.pow(distance / range, 1.6);
    const stance = target.crouched ? 0.5 : target.running ? 1.25 : 1;
    // Peripheral detections are weaker than direct sight.
    const peripheral = inMain ? 1 : 0.45;
    return { strength: Math.max(0, distFactor * exposure * stance * peripheral), distance, exposure };
  }
}

/** Hearing: a noise is heard if the listener is within its radius (scaled by wind/weather). */
export class HearingSensor {
  constructor(public sensitivity = 1) {}

  hears(listener: THREE.Vector3, noise: NoiseEvent, environmentFactor = 1): boolean {
    return listener.distanceTo(noise.position) <= noise.radius * this.sensitivity * environmentFactor;
  }
}
