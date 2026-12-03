import { el, show } from './dom';

export interface ScopeStatus {
  fov: number;
  magnification: number;
  /** Laser range to whatever is under the reticle (m), or null beyond range. */
  range: number | null;
  /** Crosswind across the sight line (m/s, + = blowing to the right). */
  crosswind: number;
  ammo: number;
  reserve: number;
  breath: number;
  holding: boolean;
  exhausted: boolean;
  cycling: boolean;
  reloading: boolean;
}

const SVG = 'http://www.w3.org/2000/svg';

/**
 * Rifle scope view: black ocular ring with lens vignette, a mil-dot reticle
 * scaled to the true field of view (1 dot = 1 milliradian, for holdover and
 * wind), and range / wind / ammunition / breath read-outs.
 */
export class ScopeOverlay {
  readonly root: HTMLDivElement;
  private readonly svg: SVGSVGElement;
  private readonly range: HTMLDivElement;
  private readonly wind: HTMLDivElement;
  private readonly zoom: HTMLDivElement;
  private readonly ammo: HTMLDivElement;
  private readonly breath: HTMLDivElement;
  private readonly breathBar: HTMLDivElement;
  private readonly bolt: HTMLDivElement;
  private key = '';

  constructor(parent: HTMLElement) {
    this.root = el('div', 'scope hidden', undefined, parent);
    this.root.setAttribute('data-testid', 'scope');
    el('div', 'scope-lens', undefined, this.root);
    this.svg = document.createElementNS(SVG, 'svg');
    this.svg.classList.add('scope-reticle');
    this.root.appendChild(this.svg);
    const info = el('div', 'scope-info', undefined, this.root);
    this.zoom = el('div', 'scope-zoom', '', info);
    this.range = el('div', 'scope-range', '', info);
    this.wind = el('div', 'scope-wind', '', info);
    const right = el('div', 'scope-info right', undefined, this.root);
    this.ammo = el('div', 'scope-ammo', '', right);
    this.ammo.setAttribute('data-testid', 'scope-ammo');
    this.bolt = el('div', 'scope-bolt', '', right);
    this.breath = el('div', 'scope-breath', undefined, right);
    el('span', '', 'Breath', this.breath);
    const bar = el('div', 'bar', undefined, this.breath);
    this.breathBar = el('div', '', undefined, bar);
  }

  show(visible: boolean): void {
    show(this.root, visible);
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  private drawReticle(w: number, h: number, fov: number): void {
    const key = `${w}x${h}@${fov}`;
    if (key === this.key) return;
    this.key = key;
    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w, h) * 0.46;
    const pxPerMrad = (h / 2 / Math.tan((fov * Math.PI) / 360)) / 1000;
    const step = pxPerMrad < 5 ? 2 : 1;
    const parts: string[] = [];
    const line = (x1: number, y1: number, x2: number, y2: number, width: number) =>
      parts.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke-width="${width}"/>`);
    // Heavy posts from the edge of the field in to 10 mrad, then fine wires.
    const post = Math.min(R * 0.85, 10 * pxPerMrad);
    line(cx - R, cy, cx - post, cy, 5);
    line(cx + post, cy, cx + R, cy, 5);
    line(cx, cy + post, cx, cy + R, 5);
    line(cx, cy - R, cx, cy - post, 3);
    const gap = 3;
    line(cx - post, cy, cx - gap, cy, 1.1);
    line(cx + gap, cy, cx + post, cy, 1.1);
    line(cx, cy - post, cx, cy - gap, 1.1);
    line(cx, cy + gap, cx, cy + post, 1.1);
    for (let m = step; m < 10; m += step) {
      const d = m * pxPerMrad;
      if (d > post - 2) break;
      const r = m % 5 === 0 ? 2.4 : 1.7;
      for (const [x, y] of [[cx - d, cy], [cx + d, cy], [cx, cy - d], [cx, cy + d]] as const) {
        parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"/>`);
      }
    }
    // Range-finding bracket: a 1.8 m man fills it at 100 m when it spans 18 mrad.
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    this.svg.innerHTML = `<g class="wires">${parts.join('')}</g>`;
  }

  update(s: ScopeStatus): void {
    const w = this.root.clientWidth || window.innerWidth;
    const h = this.root.clientHeight || window.innerHeight;
    this.drawReticle(w, h, s.fov);
    this.zoom.textContent = `${s.magnification.toFixed(1)}×`;
    this.range.textContent = s.range === null ? 'RNG ----' : `RNG ${Math.round(s.range).toString().padStart(4, '0')} m`;
    const cw = s.crosswind;
    const arrow = Math.abs(cw) < 0.3 ? '·' : cw > 0 ? '→' : '←';
    this.wind.textContent = `WIND ${arrow} ${Math.abs(cw).toFixed(1)} m/s`;
    this.ammo.textContent = `${'▮'.repeat(s.ammo)}${'▯'.repeat(Math.max(0, 5 - s.ammo))}  ${s.reserve}`;
    this.bolt.textContent = s.reloading ? 'RELOADING' : s.cycling ? 'BOLT' : s.ammo === 0 ? 'EMPTY — R' : 'READY';
    this.bolt.className = `scope-bolt${s.reloading || s.cycling || s.ammo === 0 ? ' busy' : ''}`;
    this.breathBar.style.width = `${Math.round(s.breath * 100)}%`;
    this.breath.className = `scope-breath${s.holding ? ' holding' : ''}${s.exhausted ? ' exhausted' : ''}`;
  }
}
