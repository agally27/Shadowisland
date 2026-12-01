import { button, el } from './dom';
import { controlsTable } from './ControlsGuide';

export interface MainMenuActions {
  start(): void;
  settings(): void;
}

export class MainMenu {
  readonly root: HTMLDivElement;
  private readonly startButton: HTMLButtonElement;

  constructor(parent: HTMLElement, briefing: string, actions: MainMenuActions) {
    this.root = el('div', 'screen menu hidden', undefined, parent);
    this.root.setAttribute('data-testid', 'main-menu');
    const inner = el('div', 'menu-inner', undefined, this.root);
    el('div', 'kicker', 'Classified // Arctic Theatre', inner);
    const h1 = el('h1', '', undefined, inner);
    h1.innerHTML = 'OPERATION<b>SHADOW ISLAND</b>';
    el('p', 'brief', briefing, inner);
    const buttons = el('div', 'buttons', undefined, inner);
    this.startButton = button('Begin Infiltration', actions.start, 'btn primary', buttons);
    this.startButton.setAttribute('data-testid', 'start-button');
    button('Settings', actions.settings, 'btn', buttons);
    const controls = el('div', '', undefined, inner);
    el('h3', 'kicker', 'Controls', controls).style.margin = '14px 0 8px';
    controlsTable(controls);
    el('div', 'foot', 'v0.1 Foundation Build — Sector 1 of 8 playable', inner);
  }

  show(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
    if (visible) this.startButton.focus();
  }
}

export interface PauseActions {
  resume(): void;
  restart(): void;
  settings(): void;
  quit(): void;
}

export class PauseMenu {
  readonly root: HTMLDivElement;
  private readonly inventory: HTMLDivElement;
  private readonly objectives: HTMLDivElement;

  constructor(parent: HTMLElement, actions: PauseActions) {
    this.root = el('div', 'screen dim hidden', undefined, parent);
    this.root.setAttribute('data-testid', 'pause-menu');
    const panel = el('div', 'panel', undefined, this.root);
    el('h2', '', 'Paused', panel);
    const acts = el('div', 'actions', undefined, panel);
    button('Resume', actions.resume, 'btn primary', acts).setAttribute('data-testid', 'resume-button');
    button('Restart from checkpoint', actions.restart, 'btn', acts);
    button('Settings', actions.settings, 'btn', acts);
    button('Quit to main menu', actions.quit, 'btn', acts);
    el('h3', '', 'Objectives', panel);
    this.objectives = el('div', '', undefined, panel);
    el('h3', '', 'Inventory', panel);
    this.inventory = el('div', '', undefined, panel);
    el('h3', '', 'Controls', panel);
    controlsTable(panel);
  }

  show(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
  }

  setInventory(items: ReadonlyArray<{ name: string; description: string }>): void {
    this.inventory.innerHTML = '';
    if (items.length === 0) el('div', 'note', 'No items collected.', this.inventory);
    for (const i of items) {
      const row = el('div', 'row', undefined, this.inventory);
      el('label', '', i.name, row);
      el('span', 'note', i.description, row).style.margin = '0';
    }
  }

  setObjectives(list: ReadonlyArray<{ text: string; state: string }>): void {
    this.objectives.innerHTML = '';
    for (const o of list) {
      const row = el('div', 'row', undefined, this.objectives);
      el('label', '', o.text, row);
      el('span', 'key', o.state, row);
    }
  }
}

export class ResultScreen {
  readonly root: HTMLDivElement;
  private readonly title: HTMLHeadingElement;
  private readonly text: HTMLParagraphElement;
  private readonly actions: HTMLDivElement;

  constructor(parent: HTMLElement) {
    this.root = el('div', 'screen dim hidden', undefined, parent);
    this.root.setAttribute('data-testid', 'result-screen');
    const panel = el('div', 'panel result', undefined, this.root);
    this.title = el('h2', '', '', panel);
    this.text = el('p', '', '', panel);
    this.actions = el('div', 'actions', undefined, panel);
  }

  show(kind: 'failed' | 'success', title: string, text: string, buttons: Array<[string, () => void]>): void {
    this.title.className = kind;
    this.title.textContent = title;
    this.text.textContent = text;
    this.actions.innerHTML = '';
    buttons.forEach(([label, fn], i) => button(label, fn, i === 0 ? 'btn primary' : 'btn', this.actions));
    this.root.classList.remove('hidden');
  }

  hide(): void {
    this.root.classList.add('hidden');
  }
}

export class ErrorScreen {
  static show(parent: HTMLElement, message: string, detail?: string): void {
    const root = el('div', 'screen dim', undefined, parent);
    const panel = el('div', 'panel error-box', undefined, root);
    el('h2', '', 'Unable to start', panel);
    el('p', '', message, panel);
    if (detail) el('pre', '', detail, panel);
  }
}
