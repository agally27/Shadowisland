import * as THREE from 'three';
import { GROUPS, type PhysicsWorld } from '../core/PhysicsWorld';
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/GameEvents';
import type { Guard } from '../ai/Guard';
import type { AudioManager } from '../audio/AudioManager';
import { damp } from '../utils/math';

/** Rifle handling and ballistics. Tuned for 100–300 m shots across the compound. */
export const RIFLE_CONFIG = {
  magazine: 5,
  reserve: 10,
  /** Bolt cycle after a shot (s). */
  cycleTime: 1.3,
  reloadTime: 3.2,
  /** Scope fields of view (deg), cycled with the wheel / zoom key. */
  zoomFovs: [14, 7, 4] as const,
  muzzleVelocity: 830,
  gravity: 9.81,
  /** Lateral acceleration per m/s of wind (crosswind drift). */
  windDrift: 0.9,
  /** Range (m) at which the sight line and the trajectory cross. */
  zeroRange: 150,
  maxRange: 1200,
  /** Hits above this height over the feet count as head shots. */
  headHeight: 1.45,
  /** Sway amplitude (rad) standing / crouched. */
  sway: { standing: 0.0035, crouched: 0.0018 },
  /** Hold breath: how long it lasts, steadiness while held, shake once exhausted. */
  breath: { hold: 5, recover: 4, heldFactor: 0.15, exhausted: 3, exhaustedFactor: 2.5 },
  recoil: 0.016,
  /** Alert radii (m): the suppressed report at the shooter, a miss striking, a body falling. */
  noise: { shot: 14, impact: 9, body: 6 },
};

export interface ShotResult {
  hit: 'guard' | 'static' | 'none';
  guardId?: string;
  headshot?: boolean;
  distance: number;
  point?: THREE.Vector3;
}

interface Round {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  origin: THREE.Vector3;
  age: number;
  done: boolean;
}

const STEP = 0.005;

/**
 * Bolt-action precision rifle with a variable-power scope. Rounds are
 * simulated (gravity, crosswind, travel time) and hit-tested with stepped
 * physics rays against the world and guards, so a miss strikes the ground or a
 * wall and makes noise there; a hit kills the guard.
 */
export class SniperRifle {
  scoped = false;
  zoomIndex = 0;
  ammo = RIFLE_CONFIG.magazine;
  reserve = RIFLE_CONFIG.reserve;
  /** Remaining bolt-cycle time (s). */
  cycle = 0;
  /** Remaining reload time (s); 0 when not reloading. */
  reloading = 0;
  /** Breath reserve 0..1. */
  breath = 1;
  /** Seconds of post-hold shaking left. */
  exhausted = 0;
  holdingBreath = false;
  /** Debug / tests: no sway or recoil. */
  steady = false;
  lastShot: ShotResult | null = null;
  shotsFired = 0;
  private swayTime = Math.random() * 50;
  private swayFactor = 1;
  private recoil = 0;
  private recoilYaw = 0;
  private readonly rounds: Round[] = [];

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly events: EventBus<GameEvents>,
    private readonly guards: () => readonly Guard[],
    private readonly audio: AudioManager,
    private readonly wind: () => THREE.Vector2,
  ) {}

  get fov(): number {
    return RIFLE_CONFIG.zoomFovs[this.zoomIndex]!;
  }

  get magnification(): number {
    // Relative to a 62° unaided view.
    return Math.tan(THREE.MathUtils.degToRad(31)) / Math.tan(THREE.MathUtils.degToRad(this.fov / 2));
  }

  get ready(): boolean {
    return this.cycle <= 0 && this.reloading <= 0 && this.ammo > 0;
  }

  setScoped(on: boolean): void {
    this.scoped = on;
    if (!on) this.holdingBreath = false;
  }

  cycleZoom(step: number): void {
    const n = RIFLE_CONFIG.zoomFovs.length;
    this.zoomIndex = Math.max(0, Math.min(n - 1, this.zoomIndex + step));
  }

  /** Toggle through zoom levels (wraps). */
  nextZoom(): void {
    this.zoomIndex = (this.zoomIndex + 1) % RIFLE_CONFIG.zoomFovs.length;
  }

  reload(): boolean {
    if (this.reloading > 0 || this.ammo >= RIFLE_CONFIG.magazine || this.reserve <= 0) return false;
    this.reloading = RIFLE_CONFIG.reloadTime;
    this.audio.rifleReload();
    return true;
  }

  /** Sway + recoil offset applied to the sight line (rad). */
  aimOffset(): { yaw: number; pitch: number } {
    if (this.steady) return { yaw: 0, pitch: 0 };
    const t = this.swayTime;
    const a = this.amplitude * this.swayFactor;
    const breathing = this.holdingBreath ? 0 : Math.sin(t * 1.55) * 0.6;
    return {
      yaw: a * (Math.sin(t * 0.71) + 0.45 * Math.sin(t * 1.93 + 1.3)) + this.recoilYaw,
      pitch: a * (0.8 * Math.sin(t * 0.53 + 0.4) + 0.5 * Math.sin(t * 1.61) + breathing) + this.recoil,
    };
  }

  private amplitude = RIFLE_CONFIG.sway.standing;

  update(dt: number, s: { crouched: boolean; holdBreath: boolean }): void {
    this.swayTime += dt;
    this.amplitude = s.crouched ? RIFLE_CONFIG.sway.crouched : RIFLE_CONFIG.sway.standing;
    const B = RIFLE_CONFIG.breath;
    this.holdingBreath = this.scoped && s.holdBreath && this.breath > 0 && this.exhausted <= 0;
    if (this.holdingBreath) {
      this.breath = Math.max(0, this.breath - dt / B.hold);
      if (this.breath <= 0) this.exhausted = B.exhausted;
    } else {
      this.breath = Math.min(1, this.breath + dt / B.recover);
      this.exhausted = Math.max(0, this.exhausted - dt);
    }
    const want = this.holdingBreath ? B.heldFactor : this.exhausted > 0 ? B.exhaustedFactor : 1;
    this.swayFactor = damp(this.swayFactor, want, 3, dt);
    this.recoil = damp(this.recoil, 0, 5, dt);
    this.recoilYaw = damp(this.recoilYaw, 0, 5, dt);

    if (this.cycle > 0) this.cycle = Math.max(0, this.cycle - dt);
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) {
        this.reloading = 0;
        const n = Math.min(RIFLE_CONFIG.magazine - this.ammo, this.reserve);
        this.ammo += n;
        this.reserve -= n;
        this.events.emit('rifle:fired', { ammo: this.ammo, reserve: this.reserve });
      }
    }
    this.updateRounds(dt);
  }

  /**
   * Fire along `sight` (unit vector) from `eye`. The rifle is zeroed, so the
   * bore is tilted slightly above the sight line.
   */
  fire(eye: THREE.Vector3, sight: THREE.Vector3): boolean {
    if (!this.ready) {
      if (this.ammo <= 0 && this.cycle <= 0 && this.reloading <= 0) {
        this.audio.dryFire();
        if (!this.reload()) this.events.emit('mission:message', { text: 'Out of ammunition.', tone: 'warning' });
      }
      return false;
    }
    this.ammo--;
    this.shotsFired++;
    this.cycle = RIFLE_CONFIG.cycleTime;
    const C = RIFLE_CONFIG;
    const zero = (C.gravity * C.zeroRange) / (2 * C.muzzleVelocity * C.muzzleVelocity);
    const dir = sight.clone();
    dir.y += zero * Math.hypot(dir.x, dir.z);
    dir.normalize();
    this.rounds.push({ pos: eye.clone(), vel: dir.multiplyScalar(C.muzzleVelocity), origin: eye.clone(), age: 0, done: false });
    if (!this.steady) {
      this.recoil += C.recoil;
      this.recoilYaw += (Math.random() - 0.5) * C.recoil * 0.4;
    }
    this.audio.rifleShot();
    if (this.ammo > 0) this.audio.boltCycle();
    this.events.emit('noise', { position: eye.clone(), radius: C.noise.shot, source: 'other' });
    this.events.emit('rifle:fired', { ammo: this.ammo, reserve: this.reserve });
    return true;
  }

  private readonly next = new THREE.Vector3();
  private readonly seg = new THREE.Vector3();

  private updateRounds(dt: number): void {
    if (this.rounds.length === 0) return;
    const C = RIFLE_CONFIG;
    const w = this.wind();
    for (const r of this.rounds) {
      let remaining = dt;
      while (!r.done && remaining > 1e-6) {
        const h = Math.min(STEP, remaining);
        remaining -= h;
        r.age += h;
        this.next.copy(r.pos).addScaledVector(r.vel, h);
        this.seg.subVectors(this.next, r.pos);
        const len = this.seg.length();
        this.seg.divideScalar(len);
        const hit = this.physics.castRay(r.pos, this.seg, len, GROUPS.shotQuery);
        if (hit) {
          this.resolve(r, hit.point, hit.collider.handle);
          break;
        }
        r.pos.copy(this.next);
        r.vel.y -= C.gravity * h;
        r.vel.x += w.x * C.windDrift * h;
        r.vel.z += w.y * C.windDrift * h;
        if (r.pos.distanceTo(r.origin) > C.maxRange || r.pos.y < -5) {
          r.done = true;
          this.lastShot = { hit: 'none', distance: r.pos.distanceTo(r.origin) };
        }
      }
    }
    for (let i = this.rounds.length - 1; i >= 0; i--) if (this.rounds[i]!.done) this.rounds.splice(i, 1);
  }

  private resolve(r: Round, point: THREE.Vector3, handle: number): void {
    r.done = true;
    const C = RIFLE_CONFIG;
    const distance = point.distanceTo(r.origin);
    const guard = this.guards().find((g) => !g.dead && g.rapierCollider.handle === handle);
    if (guard) {
      const headshot = point.y > guard.position.y + C.headHeight;
      guard.kill(r.vel.clone().normalize());
      this.lastShot = { hit: 'guard', guardId: guard.id, headshot, distance, point: point.clone() };
      this.audio.rifleImpact(distance, true);
      this.events.emit('guard:killed', { id: guard.id, headshot, distance });
      this.events.emit('noise', { position: guard.position.clone(), radius: C.noise.body, source: 'other' });
      return;
    }
    this.lastShot = { hit: 'static', distance, point: point.clone() };
    this.audio.rifleImpact(distance, false);
    this.events.emit('noise', { position: point.clone(), radius: C.noise.impact, source: 'other' });
  }

  /** Restore ammunition (checkpoint / restart). */
  restore(ammo: number, reserve: number): void {
    this.ammo = ammo;
    this.reserve = reserve;
    this.cycle = 0;
    this.reloading = 0;
    this.breath = 1;
    this.exhausted = 0;
    this.rounds.length = 0;
    this.setScoped(false);
  }
}
