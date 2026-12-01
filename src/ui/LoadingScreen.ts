import { el } from './dom';

export class LoadingScreen {
  readonly root: HTMLDivElement;
  private readonly bar: HTMLDivElement;
  private readonly label: HTMLDivElement;

  constructor(parent: HTMLElement) {
    this.root = el('div', 'screen loading', undefined, parent);
    this.root.setAttribute('data-testid', 'loading-screen');
    const title = el('div', 'title', undefined, this.root);
    title.innerHTML = 'OPERATION <b>SHADOW ISLAND</b>';
    const progress = el('div', 'progress', undefined, this.root);
    this.bar = el('div', '', undefined, progress);
    this.label = el('div', 'label', 'Initialising', this.root);
  }

  set(progress: number, label: string): void {
    this.bar.style.width = `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%`;
    this.label.textContent = label;
  }
}
