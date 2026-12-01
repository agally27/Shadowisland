import { PHYSICS_CONFIG } from '../config/gameConfig';

/**
 * requestAnimationFrame driver. Produces a clamped delta so a stalled tab or
 * long hitch never explodes the simulation.
 */
export class GameLoop {
  private handle = 0;
  private last = 0;
  private running = false;

  constructor(private readonly tick: (dt: number, time: number) => void) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const frame = (now: number) => {
      if (!this.running) return;
      this.handle = requestAnimationFrame(frame);
      const dt = Math.min((now - this.last) / 1000, PHYSICS_CONFIG.maxFrameDelta);
      this.last = now;
      this.tick(Math.max(dt, 0), now / 1000);
    };
    this.handle = requestAnimationFrame(frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.handle);
  }
}
