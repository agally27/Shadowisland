import type * as THREE from 'three';

export interface PerformanceSnapshot {
  fps: number;
  frameMs: number;
  worstFrameMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  heapMB: number | null;
  custom: Record<string, string | number>;
}

/**
 * Collects frame timing and renderer statistics. Systems may publish extra
 * counters (`setCounter`) which the diagnostics overlay displays.
 */
export class PerformanceMonitor {
  private frames = 0;
  private accum = 0;
  private worst = 0;
  private snapshot: PerformanceSnapshot = {
    fps: 0, frameMs: 0, worstFrameMs: 0, drawCalls: 0, triangles: 0,
    geometries: 0, textures: 0, programs: 0, heapMB: null, custom: {},
  };
  private readonly counters: Record<string, string | number> = {};
  private lastFrameCalls = 0;
  private lastFrameTris = 0;

  setCounter(name: string, value: string | number): void {
    this.counters[name] = value;
  }

  /** Call after rendering each frame. */
  recordFrame(dt: number, renderer: THREE.WebGLRenderer): void {
    this.frames++;
    this.accum += dt;
    this.worst = Math.max(this.worst, dt);
    this.lastFrameCalls = renderer.info.render.calls;
    this.lastFrameTris = renderer.info.render.triangles;
    if (this.accum >= 0.5) {
      const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
      this.snapshot = {
        fps: this.frames / this.accum,
        frameMs: (this.accum / this.frames) * 1000,
        worstFrameMs: this.worst * 1000,
        drawCalls: this.lastFrameCalls,
        triangles: this.lastFrameTris,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        programs: renderer.info.programs?.length ?? 0,
        heapMB: mem ? mem.usedJSHeapSize / 1048576 : null,
        custom: { ...this.counters },
      };
      this.frames = 0;
      this.accum = 0;
      this.worst = 0;
    }
  }

  get latest(): Readonly<PerformanceSnapshot> {
    return this.snapshot;
  }
}
