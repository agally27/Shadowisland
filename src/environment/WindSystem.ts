import * as THREE from 'three';
import { WIND_DIRECTION } from '../config/environment';

/** Small deterministic PRNG so gust timing is repeatable in tests. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sum of incommensurate sines: smooth, non-repeating, roughly -1..1. */
function wave(t: number, a: number, b: number, c: number): number {
  return (Math.sin(t * a) * 0.5 + Math.sin(t * b + 1.7) * 0.3 + Math.sin(t * c + 4.1) * 0.2);
}

interface Gust {
  attack: number;
  hold: number;
  decay: number;
  peak: number;
  /** Direction veer during the gust (radians). */
  veer: number;
  age: number;
}

/**
 * Prevailing wind plus gust events. The prevailing direction wanders slowly
 * around the island's wind direction; gusts build up, hold and fade, veering
 * the wind and raising its strength. Everything that moves with the wind
 * (snow layers, blowing snow, mist, steam, fog density) reads this.
 *
 * Ballistics and the scope's wind readout use `prevailing` (the steady
 * weather wind) so a shot does not depend on the gust under way.
 */
export class WindSystem {
  /** Current wind velocity (m/s, x/z) including gusts. */
  readonly vector = new THREE.Vector2();
  /** Steady weather wind (m/s) without gusts or wander. */
  readonly prevailing = new THREE.Vector2();
  /** 0..1 strength of the current gust envelope. */
  gust = 0;
  /** Current speed (m/s). */
  speed = 0;
  private base = 0;
  private baseAngle = Math.atan2(WIND_DIRECTION.z, WIND_DIRECTION.x);
  private time = 0;
  private current: Gust | null = null;
  private untilNext = 4;
  private readonly rand = mulberry32(9127);
  /** Scales how often and how hard gusts arrive (0 = calm weather). */
  private gustiness = 1;

  /** strength: weather wind strength (preset units; ×3.2 gives m/s). */
  configure(strength: number): void {
    this.base = strength * 3.2;
    this.prevailing.set(WIND_DIRECTION.x, WIND_DIRECTION.z).multiplyScalar(this.base);
    this.gustiness = THREE.MathUtils.clamp(strength / 1.2, 0.15, 1.6);
    this.untilNext = Math.min(this.untilNext, 3);
    this.update(0);
  }

  /** Start a gust now (debug / scripted moments). */
  forceGust(peak = 1): void {
    this.current = this.makeGust(peak);
  }

  private makeGust(peak?: number): Gust {
    const r = this.rand;
    return {
      attack: 1.6 + r() * 2.4,
      hold: 0.8 + r() * 2.6,
      decay: 2.5 + r() * 4,
      peak: peak ?? THREE.MathUtils.clamp((0.45 + r() * 0.55) * Math.min(1.2, this.gustiness), 0.2, 1),
      veer: (r() - 0.5) * 0.5,
      age: 0,
    };
  }

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    if (this.current) {
      const g = this.current;
      g.age += dt;
      let e: number;
      if (g.age < g.attack) e = THREE.MathUtils.smoothstep(g.age / g.attack, 0, 1);
      else if (g.age < g.attack + g.hold) e = 1 - 0.12 * Math.abs(Math.sin((g.age - g.attack) * 3.1));
      else e = 1 - THREE.MathUtils.smoothstep((g.age - g.attack - g.hold) / g.decay, 0, 1);
      this.gust = Math.max(0, e) * g.peak;
      if (g.age > g.attack + g.hold + g.decay) {
        this.current = null;
        this.untilNext = (5 + this.rand() * 13) / this.gustiness;
      }
    } else {
      this.gust = 0;
      this.untilNext -= dt;
      if (this.untilNext <= 0 && this.base > 0.5) this.current = this.makeGust();
    }
    // Lulls and surges between gusts, and a slow ±20° wander of direction.
    const lull = 0.78 + 0.22 * wave(t, 0.21, 0.53, 1.37);
    const wander = wave(t, 0.031, 0.077, 0.19) * 0.35;
    const veer = this.current ? this.current.veer * this.gust : 0;
    this.speed = this.base * (lull + this.gust * 1.15);
    const a = this.baseAngle + wander + veer;
    this.vector.set(Math.cos(a), Math.sin(a)).multiplyScalar(this.speed);
  }
}
