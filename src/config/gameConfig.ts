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
  /** Blocks AI line of sight only (foliage, snow banks); nothing collides with it. */
  OCCLUDER: 0x0010,
  /** See-through barriers (chain-link fences): stop bodies, not sight, rounds or the camera. */
  BARRIER: 0x0020,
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
  turnLambda: 10,
  /** Cap on body rotation speed (rad/s) so turns read as natural, not snappy. */
  maxTurnRate: 9,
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
  /** While running with an idle mouse, ease the camera in behind the operative. */
  autoFollowDelay: 1.2,
  autoFollowLambda: 1.4,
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
  /** Patrol behaviour defaults (per-guard overrides in the layout). */
  patrol: {
    acceleration: 2.5,
    pauseChance: 0.3,
    pauseMin: 1.8,
    pauseMax: 4.5,
    /** Mid-route stop-and-look: average seconds between checks, and chance per check. */
    midRouteCheckInterval: 14,
    midRouteChance: 0.35,
    /** Turn on the spot when the next heading is further away than this (rad). */
    turnInPlaceAngle: 1.0,
    cornerLookAhead: 2.2,
  },
  vision: {
    range: 30,
    fovDeg: 105,
    nearRange: 4.5,
    nearFovDeg: 220,
    /** All-round awareness radius (any direction, needs line of sight). */
    detectionRadius: 2.5,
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
  /** Spotting a fallen colleague: sight range (m), cone (deg) and alarm radius (m). */
  bodyDiscovery: { range: 24, fovDeg: 120, alarmRadius: 70 },
} as const;

export const INTERACTION_CONFIG = {
  maxDistance: 2.2,
  /** Minimum dot product between camera-forward and target direction. */
  minFacingDot: 0.35,
} as const;
