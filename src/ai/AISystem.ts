import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { AlertPhase, GameEvents, NoiseEvent } from '../core/GameEvents';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import { RAPIER, GROUPS } from '../core/PhysicsWorld';
import type { Guard } from './Guard';
import type { Searchlight } from './Searchlight';
import type { SecurityCamera } from './SecurityCamera';
import type { VisionTarget } from './perception/Perception';
import { AI_CONFIG } from '../config/gameConfig';

const PHASE_DURATION: Record<Exclude<AlertPhase, 'infiltration'>, number> = {
  alert: 0, // lasts while any guard is in alert
  evasion: 30,
  caution: 40,
};

/**
 * Coordinates all hostile AI: perception ticks, noise propagation, alarm
 * broadcasts and the compound-wide alert phase
 * (infiltration → alert → evasion → caution → infiltration).
 */
export class AISystem {
  readonly guards: Guard[] = [];
  readonly searchlights: Searchlight[] = [];
  readonly cameras: SecurityCamera[] = [];
  readonly sharedController: RAPIER.KinematicCharacterController;
  phase: AlertPhase = 'infiltration';
  phaseTimer = 0;
  private debug = false;
  private captured = false;
  enabled = true;
  /** Scales hearing (wind and snow mask sound). */
  hearingFactor = 1;
  /** Scales sight range (darkness, weather). */
  visibilityFactor = 1;
  /** Called for each guard footstep (footprints in the snow). */
  onGuardStep: ((position: THREE.Vector3, facing: number, side: 1 | -1) => void) | null = null;
  private readonly stepDistance = new Map<Guard, { d: number; side: 1 | -1; last: THREE.Vector3 }>();

  private bodyCheckTimer = 0;

  constructor(private readonly events: EventBus<GameEvents>, private readonly physics: PhysicsWorld) {
    this.sharedController = physics.world.createCharacterController(0.02);
    this.sharedController.setMaxSlopeClimbAngle(THREE.MathUtils.degToRad(45));
    this.sharedController.enableAutostep(0.4, 0.2, false);
    this.sharedController.enableSnapToGround(0.5);
    this.sharedController.setSlideEnabled(true);
    events.on('noise', (n) => this.onNoise(n));
  }

  /**
   * Stealth read-out for the HUD: 'visible' when any guard has line of sight,
   * 'hidden' when the player is inside a guard's view but behind cover,
   * otherwise 'unseen'. `detection` is the highest guard suspicion (0..1).
   */
  stealthStatus(): { visibility: 'visible' | 'hidden' | 'unseen'; detection: number } {
    let visibility: 'visible' | 'hidden' | 'unseen' = 'unseen';
    let detection = 0;
    if (!this.enabled) return { visibility, detection };
    for (const g of this.guards) {
      if (g.dead) continue;
      detection = Math.max(detection, Math.min(1, g.suspicion));
      if (g.canSeePlayer) visibility = 'visible';
      else if (g.playerInConeCovered && visibility === 'unseen') visibility = 'hidden';
    }
    for (const s of this.searchlights) if (s.illuminating > 0) visibility = 'visible';
    return { visibility, detection };
  }

  setDebug(on: boolean): void {
    this.debug = on;
    for (const g of this.guards) g.setDebugVisible(on);
  }

  get debugEnabled(): boolean {
    return this.debug;
  }

  private onNoise(noise: NoiseEvent): void {
    if (!this.enabled) return;
    for (const g of this.guards) {
      if (g.dead || g.state === 'alert') continue;
      if (g.hearing.hears(g.position, noise, this.hearingFactor)) g.notify({ position: noise.position, kind: 'noise' });
    }
  }

  /** Alarm: alert guards near a position (searchlight / camera / guard broadcast). */
  raiseAlarm(at: THREE.Vector3, radius: number = AI_CONFIG.alertBroadcastRadius): void {
    for (const g of this.guards) {
      if (!g.dead && g.position.distanceTo(at) <= radius) {
        g.notify({ position: at, kind: 'alarm' });
        if (g.state !== 'alert') g.fsm.change('alert');
      }
    }
  }

  update(dt: number, target: VisionTarget, lightBoost: (target: VisionTarget) => number): void {
    if (!this.enabled) return;
    // Searchlights flood the target with light, making guards see further.
    let lit = 0;
    for (const s of this.searchlights) {
      if (s.update(dt, target)) this.raiseAlarm(target.position, 70);
      lit = Math.max(lit, s.illuminating);
    }
    for (const c of this.cameras) {
      const alarmAt = c.update(dt, target, this.visibilityFactor);
      if (alarmAt) this.raiseAlarm(alarmAt);
    }
    const rangeMul = Math.min(1.4, this.visibilityFactor * (1 + lit * 0.9) + lightBoost(target));

    let anyAlert = false;
    let anySeeing = false;
    for (const g of this.guards) {
      if (g.dead) {
        g.update(dt);
        continue;
      }
      const before = g.state;
      g.perceive(dt, target, rangeMul);
      g.update(dt);
      this.trackSteps(g);
      if (g.state === 'alert') {
        anyAlert = true;
        if (before !== 'alert' && g.lastKnownPlayer) this.raiseAlarm(g.lastKnownPlayer);
        // Guards in alert share the player's position while someone sees them.
        if (g.canSeePlayer) {
          anySeeing = true;
          if (!this.captured && g.position.distanceTo(target.position) <= AI_CONFIG.captureDistance) {
            this.captured = true;
            this.events.emit('player:captured', { by: g.id });
          }
        }
      }
    }
    this.bodyCheckTimer -= dt;
    if (this.bodyCheckTimer <= 0) {
      this.bodyCheckTimer = 0.3;
      this.checkBodies();
    }
    if (anySeeing) for (const g of this.guards) if (!g.dead && g.state === 'alert') g.lastKnownPlayer = target.position.clone();
    this.updatePhase(dt, anyAlert, anySeeing);
  }

  /** Living guards who see a fallen colleague raise the alarm around the body. */
  private checkBodies(): void {
    const eye = new THREE.Vector3();
    const look = new THREE.Vector3();
    const to = new THREE.Vector3();
    const chest = new THREE.Vector3();
    for (const body of this.guards) {
      if (!body.dead || body.bodyFound) continue;
      chest.copy(body.position).setY(body.position.y + 0.35);
      for (const g of this.guards) {
        if (g.dead) continue;
        const range = (g.state === 'patrol' ? AI_CONFIG.bodyDiscovery.range : AI_CONFIG.bodyDiscovery.range * 1.5) * Math.max(0.6, this.visibilityFactor);
        to.subVectors(chest, g.eye(eye));
        const d = to.length();
        if (d > range) continue;
        to.divideScalar(d);
        if (d > 3 && to.dot(g.lookDirection(look)) < Math.cos(THREE.MathUtils.degToRad(AI_CONFIG.bodyDiscovery.fovDeg / 2))) continue;
        if (!this.physics.hasLineOfSight(eye, chest, GROUPS.visionQuery)) continue;
        body.bodyFound = true;
        this.events.emit('guard:bodyFound', { id: body.id, by: g.id });
        this.raiseAlarm(body.position, AI_CONFIG.bodyDiscovery.alarmRadius);
        break;
      }
    }
  }

  private trackSteps(g: Guard): void {
    if (!this.onGuardStep) return;
    let s = this.stepDistance.get(g);
    if (!s) {
      s = { d: 0, side: 1, last: g.position.clone() };
      this.stepDistance.set(g, s);
    }
    const moved = Math.hypot(g.position.x - s.last.x, g.position.z - s.last.z);
    s.last.copy(g.position);
    if (moved > 3) return; // teleport / reset
    s.d += moved;
    const stride = g.state === 'alert' ? 1.1 : 0.72;
    if (s.d >= stride) {
      s.d -= stride;
      s.side = s.side === 1 ? -1 : 1;
      this.onGuardStep(g.position, g.facing, s.side);
    }
  }

  private setPhase(phase: AlertPhase, timer: number): void {
    const changed = phase !== this.phase;
    this.phase = phase;
    this.phaseTimer = timer;
    if (changed) this.events.emit('alert:phase', { phase, timer });
  }

  private updatePhase(dt: number, anyAlert: boolean, anySeeing: boolean): void {
    if (anyAlert && (anySeeing || this.phase !== 'evasion')) {
      if (this.phase !== 'alert') this.setPhase('alert', 0);
      return;
    }
    if (this.phase === 'alert' && !anySeeing) {
      this.setPhase('evasion', PHASE_DURATION.evasion);
      return;
    }
    if (this.phase === 'evasion' || this.phase === 'caution') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        if (this.phase === 'evasion') {
          this.setPhase('caution', PHASE_DURATION.caution);
          for (const g of this.guards) if (g.state === 'alert' || g.state === 'searching') g.fsm.change('returning');
        } else {
          this.setPhase('infiltration', 0);
        }
      } else {
        this.events.emit('alert:phase', { phase: this.phase, timer: this.phaseTimer });
      }
    }
  }

  reset(): void {
    this.captured = false;
    for (const g of this.guards) g.reset();
    for (const s of this.searchlights) s.reset();
    for (const c of this.cameras) c.reset();
    this.setPhase('infiltration', 0);
  }
}
