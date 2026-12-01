import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/GameEvents';

export interface InventoryItem {
  id: string;
  name: string;
  description: string;
}

/** Player inventory. Items are data; equipment/weapons will extend this. */
export class Inventory {
  private items: InventoryItem[] = [];

  constructor(private readonly events: EventBus<GameEvents>) {}

  add(item: InventoryItem): void {
    if (this.has(item.id)) return;
    this.items.push(item);
    this.emit();
  }

  remove(id: string): void {
    this.items = this.items.filter((i) => i.id !== id);
    this.emit();
  }

  has(id: string): boolean {
    return this.items.some((i) => i.id === id);
  }

  list(): readonly InventoryItem[] {
    return this.items;
  }

  restore(items: readonly InventoryItem[]): void {
    this.items = items.map((i) => ({ ...i }));
    this.emit();
  }

  private emit(): void {
    this.events.emit('inventory:changed', { items: this.items });
  }
}
