import * as THREE from 'three';
import type { State } from './StateMachine';
import type { Guard } from './Guard';
import { AI_CONFIG } from '../config/gameConfig';
import { dampAngle } from '../utils/math';

export type GuardStateId = 'patrol' | 'suspicious' | 'investigating' | 'alert' | 'searching' | 'returning';

/** Escalation shared by calm states: returns the state to switch to, if any. */
function escalate(g: Guard): GuardStateId | undefined {
  if (g.suspicion >= AI_CONFIG.alertThreshold) return 'alert';
  if (g.suspicion >= AI_CONFIG.suspiciousThreshold) {
    if (g.canSeePlayer && g.lastKnownPlayer) g.stimulus = { position: g.lastKnownPlayer.clone(), kind: 'sight' };
    if (g.stimulus) return 'suspicious';
  }
  return undefined;
}

function scan(g: Guard, dt: number, amplitude: number, speed: number, t: number): void {
  g.headYaw = dampAngle(g.headYaw, Math.sin(t * speed) * amplitude, 4, dt);
}

function startPause(g: Guard, seconds: number): void {
  g.waitTimer = seconds;
  // Look over a shoulder: pick a body angle to turn to while pausing.
  g.lookTarget = g.facing + (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.9);
}

const patrol: State<Guard, GuardStateId> = {
  id: 'patrol',
  enter(g) {
    g.stimulus = null;
    g.waitTimer = 0;
    g.lookTarget = null;
  },
  update(g, dt) {
    const next = escalate(g);
    if (next) return next;
    const P = AI_CONFIG.patrol;
    if (g.mode === 'stationary' || g.route.length < 2) {
      if (g.position.distanceTo(g.route[0]!) > 0.8) g.moveTowards(g.route[0]!, g.walkSpeed, dt);
      else g.halt(dt);
      g.facing = dampAngle(g.facing, g.homeFacing, 2, dt);
      scan(g, dt, 1.0, 0.45, g.fsm.timeInState);
      return;
    }
    if (g.waitTimer > 0) {
      g.waitTimer -= dt;
      g.halt(dt);
      if (g.lookTarget !== null && g.waitTimer > 0.8) g.facing = dampAngle(g.facing, g.lookTarget, 1.6, dt);
      scan(g, dt, 0.9, 0.8, g.fsm.timeInState);
      return;
    }
    // Occasional unscripted stop to look around mid-route.
    g.midRouteTimer -= dt;
    if (g.midRouteTimer <= 0) {
      g.midRouteTimer = P.midRouteCheckInterval * (0.6 + Math.random() * 0.8);
      if (Math.random() < P.midRouteChance) {
        startPause(g, P.pauseMin + Math.random() * (P.pauseMax - P.pauseMin) * 0.6);
        return;
      }
    }
    g.headYaw = dampAngle(g.headYaw, Math.sin(g.fsm.timeInState * 0.35) * 0.35, 2, dt); // casual glance while walking
    const scripted = g.waits[g.routeIndex] ?? 0;
    // Waypoints without a scripted wait are rounded off early for smooth corners.
    const tolerance = scripted > 0 ? AI_CONFIG.waypointTolerance : P.cornerLookAhead;
    if (g.moveTowards(g.route[g.routeIndex]!, g.walkSpeed, dt, tolerance)) {
      if (scripted > 0) startPause(g, scripted);
      else if (Math.random() < g.pauseChance * 0.5) startPause(g, P.pauseMin + Math.random() * (P.pauseMax - P.pauseMin));
      if (g.mode === 'loop') {
        g.routeIndex = (g.routeIndex + 1) % g.route.length;
      } else {
        if (g.routeIndex + g.routeDirection >= g.route.length || g.routeIndex + g.routeDirection < 0) g.routeDirection *= -1;
        g.routeIndex += g.routeDirection;
      }
    }
  },
};

const suspicious: State<Guard, GuardStateId> = {
  id: 'suspicious',
  enter(g) {
    g.waitTimer = 1.4;
  },
  update(g, dt) {
    if (g.suspicion >= AI_CONFIG.alertThreshold) return 'alert';
    g.halt(dt);
    if (g.stimulus) g.faceTowards(g.stimulus.position, dt, 6);
    g.headYaw = dampAngle(g.headYaw, 0, 6, dt);
    g.waitTimer -= dt;
    if (g.waitTimer <= 0) return g.stimulus ? 'investigating' : 'returning';
  },
};

const investigating: State<Guard, GuardStateId> = {
  id: 'investigating',
  enter(g) {
    g.waitTimer = AI_CONFIG.investigateTime;
  },
  update(g, dt) {
    if (g.suspicion >= AI_CONFIG.alertThreshold) return 'alert';
    if (g.canSeePlayer && g.lastKnownPlayer) g.stimulus = { position: g.lastKnownPlayer.clone(), kind: 'sight' };
    if (!g.stimulus) return 'returning';
    const arrived = g.moveTowards(g.stimulus.position, AI_CONFIG.investigateSpeed, dt);
    if (arrived) {
      g.halt(dt);
      g.waitTimer -= dt;
      scan(g, dt, 1.3, 1.1, g.fsm.timeInState);
    }
    if (g.fsm.timeInState > 25 || g.waitTimer <= 0) {
      g.suspicion = Math.min(g.suspicion, AI_CONFIG.suspiciousThreshold * 0.5);
      return 'returning';
    }
  },
};

const alert: State<Guard, GuardStateId> = {
  id: 'alert',
  enter(g) {
    g.waitTimer = 0;
    g.headYaw = 0;
  },
  update(g, dt) {
    const target = g.lastKnownPlayer;
    if (!target) return 'searching';
    if (g.canSeePlayer) {
      g.waitTimer = 0;
      const dist = g.position.distanceTo(target);
      // Close in, but stop at capture range.
      if (dist > AI_CONFIG.captureDistance * 0.8) g.moveTowards(target, AI_CONFIG.chaseSpeed, dt);
      else {
        g.halt(dt);
        g.faceTowards(target, dt, 8);
      }
    } else {
      g.waitTimer += dt;
      const arrived = g.moveTowards(target, AI_CONFIG.chaseSpeed * 0.85, dt);
      if (arrived || g.waitTimer > 6) return 'searching';
    }
  },
};

const searching: State<Guard, GuardStateId> = {
  id: 'searching',
  enter(g) {
    const origin = g.lastKnownPlayer ?? g.position;
    g.searchPoints = [];
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 4 + Math.random() * 10;
      g.searchPoints.push(new THREE.Vector3(origin.x + Math.cos(a) * r, origin.y, origin.z + Math.sin(a) * r));
    }
    g.waitTimer = 0;
  },
  update(g, dt) {
    if (g.canSeePlayer && g.suspicion > AI_CONFIG.suspiciousThreshold) {
      g.suspicion = Math.max(g.suspicion, AI_CONFIG.alertThreshold);
      return 'alert';
    }
    const target = g.searchPoints[0];
    if (!target) return 'returning';
    if (g.waitTimer > 0) {
      g.waitTimer -= dt;
      g.halt(dt);
      scan(g, dt, 1.2, 1.4, g.fsm.timeInState);
      if (g.waitTimer <= 0) g.searchPoints.shift();
    } else if (g.moveTowards(target, AI_CONFIG.investigateSpeed, dt)) {
      g.waitTimer = 2.2;
    }
    if (g.fsm.timeInState > AI_CONFIG.searchTime) {
      g.suspicion = AI_CONFIG.suspiciousThreshold * 0.5;
      return 'returning';
    }
  },
};

const returning: State<Guard, GuardStateId> = {
  id: 'returning',
  enter(g) {
    g.stimulus = null;
    // Resume at the nearest waypoint.
    let best = 0;
    let bestD = Infinity;
    g.route.forEach((p, i) => {
      const d = p.distanceTo(g.position);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    g.routeIndex = best;
  },
  update(g, dt) {
    const next = escalate(g);
    if (next) return next;
    g.headYaw = dampAngle(g.headYaw, 0, 3, dt);
    if (g.moveTowards(g.route[g.routeIndex]!, g.walkSpeed, dt)) return 'patrol';
  },
};

export const GUARD_STATES: Record<GuardStateId, State<Guard, GuardStateId>> = {
  patrol, suspicious, investigating, alert, searching, returning,
};
