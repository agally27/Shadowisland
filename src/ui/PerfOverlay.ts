import type { PerformanceSnapshot } from '../core/PerformanceMonitor';
import { el, show } from './dom';

/** Developer diagnostics: FPS, frame time and renderer statistics. */
export class PerfOverlay {
  readonly root: HTMLDivElement;
  private visible = false;

  constructor(parent: HTMLElement) {
    this.root = el('div', 'perf hidden', '', parent);
    this.root.setAttribute('data-testid', 'perf-overlay');
  }

  setVisible(v: boolean): void {
    this.visible = v;
    show(this.root, v);
  }

  get isVisible(): boolean {
    return this.visible;
  }

  update(s: Readonly<PerformanceSnapshot>, renderer: string): void {
    if (!this.visible) return;
    const fpsClass = s.fps < 45 ? 'bad' : '';
    const lines = [
      `<span class="${fpsClass}">FPS ${s.fps.toFixed(0).padStart(4)}</span>   ${s.frameMs.toFixed(1)} ms (worst ${s.worstFrameMs.toFixed(0)})`,
      `Renderer   ${renderer}`,
      `Draw calls ${s.drawCalls}`,
      `Triangles  ${(s.triangles / 1000).toFixed(0)}k`,
      `Geometries ${s.geometries}   Textures ${s.textures}`,
      `Programs   ${s.programs}`,
      s.heapMB !== null ? `JS heap    ${s.heapMB.toFixed(0)} MB` : '',
      ...Object.entries(s.custom).map(([k, v]) => `${k.padEnd(10)} ${v}`),
    ].filter(Boolean);
    this.root.innerHTML = lines.join('\n');
  }
}
