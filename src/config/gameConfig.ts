/**
 * Central gameplay / engine tuning. Systems read from here rather than
 * embedding magic numbers, so balancing never requires touching system code.
 */
export const PHYSICS_CONFIG = {
  gravity: -22,
  /** Frames longer than this (tab switch, hitch) are clamped. */
  maxFrameDelta: 0.12,
} as const;

/** Rapier collision group bits (membership / filter use the same bits). */
export const COLLISION_GROUPS = {
  STATIC: 0x0001,
  PLAYER: 0x0002,
  GUARD: 0x0004,
  TRIGGER: 0x0008,
} as const;

export const PLAYER_CONFIG = {
  radius: 0.34,
  standingHeight: 1.8,
  crouchHeight: 1.15,
  walkSpeed: 3.1,
  runSpeed: 6.4,
  crouchSpeed: 1.6,
  groundAcceleration: 16,
  airAcceleration: 3,
  jumpVelocity: 6.8,
  turnLambda: 12,
  maxSlopeClimbDeg: 47,
  minSlopeSlideDeg: 52,
  stepHeight: 0.42,
  stepMinWidth: 0.2,
  snapToGround: 0.45,
  skinOffset: 0.02,
} as const;

export const CAMERA_CONFIG = {
  near: 0.1,
  far: 6000,
  distance: 4.3,
  crouchDistance: 3.5,
  runDistance: 4.8,
  shoulderOffset: 0.6,
  heightStanding: 1.58,
  heightCrouched: 1.05,
  minPitch: -1.25,
  maxPitch: 0.95,
  defaultPitch: -0.18,
  collisionRadiusPadding: 0.22,
  followLambda: 18,
  zoomLambda: 10,
  baseMouseSensitivity: 0.0022,
} as const;

/** Radius (m) at which actions emit noise that guards can hear. */
export const NOISE_CONFIG = {
  run: 15,
  walk: 5.5,
  crouch: 1.2,
  land: 9,
  footstepInterval: { walk: 0.52, run: 0.33, crouch: 0.7 },
} as const;

export const AI_CONFIG = {
  walkSpeed: 1.6,
  investigateSpeed: 2.4,
  chaseSpeed: 5.4,
  turnLambda: 5,
  waypointTolerance: 0.6,
  vision: {
    range: 30,
    fovDeg: 105,
    nearRange: 4.5,
    nearFovDeg: 220,
    eyeHeight: 1.65,
    checkInterval: 0.1,
  },
  /** Suspicion gain per second at point-blank range with full visibility. */
  suspicionGain: 2.4,
  suspicionDecay: 0.18,
  suspiciousThreshold: 0.3,
  alertThreshold: 1.0,
  investigateTime: 7,
  searchTime: 14,
  captureDistance: 1.7,
  alertBroadcastRadius: 90,
} as const;

export const INTERACTION_CONFIG = {
  maxDistance: 2.2,
  /** Minimum dot product between camera-forward and target direction. */
  minFacingDot: 0.35,
} as const;
