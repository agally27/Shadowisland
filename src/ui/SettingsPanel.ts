import type { GameSettings, SettingsStore } from '../core/Settings';
import { QUALITY_LEVELS, QUALITY_PRESETS } from '../config/quality';
import { TIME_OF_DAY_PRESETS, WEATHER_PRESETS } from '../config/environment';
import { button, el } from './dom';

/** Settings screen bound directly to the SettingsStore. */
export class SettingsPanel {
  readonly root: HTMLDivElement;
  private readonly inputs: Array<() => void> = [];
  onBack: () => void = () => {};

  constructor(parent: HTMLElement, private readonly store: SettingsStore) {
    this.root = el('div', 'screen dim hidden', undefined, parent);
    this.root.setAttribute('data-testid', 'settings');
    const panel = el('div', 'panel', undefined, this.root);
    el('h2', '', 'Settings', panel);

    el('h3', '', 'Graphics', panel);
    this.select(panel, 'Quality', 'quality', QUALITY_LEVELS.map((q) => [q, QUALITY_PRESETS[q].label]));
    this.select(panel, 'Time of day', 'timeOfDay', Object.entries(TIME_OF_DAY_PRESETS).map(([k, v]) => [k, v.label]));
    this.select(panel, 'Weather', 'weather', Object.entries(WEATHER_PRESETS).map(([k, v]) => [k, v.label]));
    this.range(panel, 'Field of view', 'fov', 50, 90, 1);
    this.check(panel, 'Lower quality automatically if slow', 'autoQuality');
    this.check(panel, 'Performance overlay', 'showPerformance');

    el('h3', '', 'Controls', panel);
    this.select(panel, 'View (V)', 'cameraMode', [['first', 'First person'], ['third', 'Third person']]);
    this.range(panel, 'Mouse sensitivity', 'mouseSensitivity', 0.2, 3, 0.05);
    this.check(panel, 'Invert vertical look', 'invertY');
    this.check(panel, 'Show control guide', 'showControls');

    el('h3', '', 'Audio', panel);
    this.range(panel, 'Master volume', 'masterVolume', 0, 1, 0.05);
    this.range(panel, 'Music volume', 'musicVolume', 0, 1, 0.05);

    el('div', 'note', 'Time of day and weather are environment presets; a dynamic cycle is planned. Some quality changes (texture resolution) apply on reload.', panel);
    const actions = el('div', 'actions', undefined, panel);
    button('Back', () => this.onBack(), 'btn primary', actions);
  }

  open(): void {
    for (const sync of this.inputs) sync();
    this.root.classList.remove('hidden');
  }

  close(): void {
    this.root.classList.add('hidden');
  }

  private row(parent: HTMLElement, label: string): HTMLDivElement {
    const row = el('div', 'row', undefined, parent);
    el('label', '', label, row);
    return row;
  }

  private select<K extends keyof GameSettings>(parent: HTMLElement, label: string, key: K, options: Array<[string, string]>): void {
    const s = el('select', 'interactive', undefined, this.row(parent, label));
    s.setAttribute('data-setting', key);
    for (const [value, text] of options) {
      const o = el('option', '', text, s);
      o.value = value;
    }
    s.addEventListener('change', () => this.store.update({ [key]: s.value } as Partial<GameSettings>));
    this.inputs.push(() => (s.value = String(this.store.get()[key])));
  }

  private range<K extends keyof GameSettings>(parent: HTMLElement, label: string, key: K, min: number, max: number, step: number): void {
    const r = el('input', 'interactive', undefined, this.row(parent, label));
    r.type = 'range';
    r.min = String(min);
    r.max = String(max);
    r.step = String(step);
    r.addEventListener('input', () => this.store.update({ [key]: Number(r.value) } as Partial<GameSettings>));
    this.inputs.push(() => (r.value = String(this.store.get()[key])));
  }

  private check<K extends keyof GameSettings>(parent: HTMLElement, label: string, key: K): void {
    const c = el('input', 'interactive', undefined, this.row(parent, label));
    c.type = 'checkbox';
    c.addEventListener('change', () => this.store.update({ [key]: c.checked } as Partial<GameSettings>));
    this.inputs.push(() => (c.checked = Boolean(this.store.get()[key])));
  }
}
