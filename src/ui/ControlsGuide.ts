import { CONTROL_GUIDE } from '../config/controls';
import { el } from './dom';

/** Renders the key binding table (used in the HUD guide and menus). */
export function controlsTable(parent: HTMLElement): HTMLDivElement {
  const table = el('div', 'controls-table', undefined, parent);
  for (const c of CONTROL_GUIDE) {
    el('span', 'key', c.keys, table);
    el('span', '', c.label, table);
  }
  return table;
}
