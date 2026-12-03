import type { EventBus } from '../core/EventBus';
import type { AlertPhase, GameEvents } from '../core/GameEvents';
import { el, show } from './dom';
import { controlsTable } from './ControlsGuide';
import { ScopeOverlay } from './ScopeOverlay';

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/** In-game heads-up display driven by game events and per-frame status. */
export class HUD {
  readonly root: HTMLDivElement;
  private readonly missionName: HTMLDivElement;
  private readonly objectiveList: HTMLUListElement;
  private readonly alert: HTMLDivElement;
  private readonly prompt: HTMLDivElement;
  private readonly promptText: HTMLSpanElement;
  private readonly stance: HTMLDivElement;
  private readonly noiseBar: HTMLDivElement;
  private readonly zone: HTMLDivElement;
  private readonly stealth: HTMLDivElement;
  private readonly detectBar: HTMLDivElement;
  private readonly guide: HTMLDivElement;
  private readonly toasts: HTMLDivElement;
  private readonly compass: HTMLDivElement;
  private readonly zoneTitle: HTMLDivElement;
  private readonly boundary: HTMLDivElement;
  private readonly lockHint: HTMLDivElement;
  readonly scope: ScopeOverlay;
  private readonly ammo: HTMLDivElement;
  private readonly hitMarker: HTMLDivElement;
  private hitTimer = 0;
  private zoneTimer = 0;
  private noise = 0;

  constructor(parent: HTMLElement, events: EventBus<GameEvents>) {
    this.root = el('div', 'hud hidden', undefined, parent);
    this.root.setAttribute('data-testid', 'hud');
    this.scope = new ScopeOverlay(this.root);
    this.hitMarker = el('div', 'hit-marker', '', this.root);
    const obj = el('div', 'objectives', undefined, this.root);
    this.missionName = el('div', 'mission', '', obj);
    this.objectiveList = el('ul', '', undefined, obj);
    this.compass = el('div', 'compass', 'N', this.root);
    this.alert = el('div', 'alert-banner hidden', '', this.root);
    this.alert.setAttribute('data-testid', 'alert-banner');
    el('div', 'crosshair', undefined, this.root);
    this.prompt = el('div', 'prompt hidden', undefined, this.root);
    this.prompt.setAttribute('data-testid', 'interaction-prompt');
    el('span', 'key', 'E', this.prompt);
    this.promptText = el('span', '', '', this.prompt);
    const status = el('div', 'status', undefined, this.root);
    this.zone = el('div', 'zone', '', status);
    this.stealth = el('div', 'stealth is-unseen', 'Unseen', status);
    this.stealth.setAttribute('data-testid', 'stealth-status');
    const detect = el('div', 'detect', undefined, status);
    detect.title = 'Detection';
    this.detectBar = el('div', '', undefined, detect);
    this.stance = el('div', 'stance', 'Standing', status);
    this.ammo = el('div', 'ammo', 'Rifle 5 / 10', status);
    this.ammo.setAttribute('data-testid', 'ammo');
    const noise = el('div', 'noise', undefined, status);
    this.noiseBar = el('div', '', undefined, noise);
    this.guide = el('div', 'guide', undefined, this.root);
    controlsTable(this.guide);
    this.toasts = el('div', 'toasts', undefined, this.root);
    this.zoneTitle = el('div', 'zone-title', '', this.root);
    this.boundary = el('div', 'boundary-warning hidden', 'Freezing water — turn back', this.root);
    this.lockHint = el('div', 'lock-hint hidden', 'Click to capture the mouse · or drag to look', this.root);

    events.on('mission:objectives', ({ missionName, objectives }) => {
      this.missionName.textContent = missionName;
      this.objectiveList.innerHTML = '';
      for (const o of objectives) el('li', o.state, o.text, this.objectiveList);
    });
    events.on('interaction:focus', ({ prompt }) => {
      show(this.prompt, prompt !== null);
      if (prompt) this.promptText.textContent = prompt;
    });
    events.on('mission:message', ({ text, tone }) => this.toast(text, tone));
    events.on('alert:phase', ({ phase, timer }) => this.setAlert(phase, timer));
    events.on('noise', ({ radius, source }) => {
      if (source === 'footstep' || source === 'landing') this.noise = Math.max(this.noise, radius);
    });
    events.on('rifle:fired', ({ ammo, reserve }) => {
      this.ammo.textContent = `Rifle ${ammo} / ${reserve}`;
    });
    events.on('guard:killed', ({ headshot, distance }) => {
      this.hitMarker.innerHTML = `${headshot ? 'Head shot' : 'Target down'}<small>${Math.round(distance)} m</small>`;
      this.hitMarker.classList.add('visible');
      this.hitTimer = 1.8;
    });
    events.on('guard:bodyFound', () => this.toast('A body has been found. The garrison is searching.', 'warning'));
    events.on('zone:entered', ({ name }) => this.showZoneTitle(name));
  }

  show(visible: boolean): void {
    show(this.root, visible);
  }

  setGuideVisible(v: boolean): void {
    show(this.guide, v);
  }

  get guideVisible(): boolean {
    return !this.guide.classList.contains('hidden');
  }

  toast(text: string, tone: 'info' | 'success' | 'warning' = 'info'): void {
    const t = el('div', `toast ${tone}`, text, this.toasts);
    setTimeout(() => t.classList.add('fade'), 3500);
    setTimeout(() => t.remove(), 4200);
  }

  private setAlert(phase: AlertPhase, timer: number): void {
    if (phase === 'infiltration') {
      show(this.alert, false);
      return;
    }
    show(this.alert, true);
    this.alert.className = `alert-banner ${phase}`;
    const label = phase.toUpperCase();
    this.alert.textContent = phase === 'alert' ? label : `${label} ${timer.toFixed(1).padStart(4, '0')}`;
  }

  private showZoneTitle(name: string): void {
    this.zoneTitle.innerHTML = `<small>Entering</small>${name}`;
    this.zoneTitle.classList.add('visible');
    this.zone.textContent = name;
    this.zoneTimer = 4;
  }

  /** Scope mode: hides the hip crosshair and the clutter around the eyepiece. */
  setScoped(on: boolean): void {
    this.scope.show(on);
    this.root.classList.toggle('scoped', on);
  }

  /** Per-frame status update. Heading is a compass bearing in degrees. */
  update(
    dt: number,
    status: {
      stance: string; heading: number; nearBoundary: boolean; pointerLocked: boolean;
      visibility: 'visible' | 'hidden' | 'unseen'; detection: number;
    },
  ): void {
    this.stance.textContent = status.stance;
    const label = status.visibility === 'visible' ? 'Visible' : status.visibility === 'hidden' ? 'Hidden' : 'Unseen';
    if (this.stealth.textContent !== label) {
      this.stealth.textContent = label;
      // Prefixed: a bare 'hidden' class would collide with the display:none utility.
      this.stealth.className = `stealth is-${status.visibility}`;
    }
    this.detectBar.style.width = `${Math.round(status.detection * 100)}%`;
    this.detectBar.style.background = status.detection > 0.75 ? 'var(--ui-alert)' : status.detection > 0.3 ? 'var(--ui-warn)' : '#9fb3c0';
    this.noise = Math.max(0, this.noise - dt * 10);
    const frac = Math.min(1, this.noise / 16);
    this.noiseBar.style.width = `${frac * 100}%`;
    this.noiseBar.style.background = frac > 0.6 ? 'var(--ui-alert)' : frac > 0.3 ? 'var(--ui-warn)' : 'var(--ui-accent)';
    const h = ((status.heading % 360) + 360) % 360;
    this.compass.innerHTML = `${COMPASS[Math.round(h / 45) % 8]}<small>${Math.round(h).toString().padStart(3, '0')}°</small>`;
    show(this.boundary, status.nearBoundary);
    show(this.lockHint, !status.pointerLocked);
    if (this.hitTimer > 0) {
      this.hitTimer -= dt;
      if (this.hitTimer <= 0) this.hitMarker.classList.remove('visible');
    }
    if (this.zoneTimer > 0) {
      this.zoneTimer -= dt;
      if (this.zoneTimer <= 0) this.zoneTitle.classList.remove('visible');
    }
  }
}
