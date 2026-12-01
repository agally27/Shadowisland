import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/GameEvents';
import type { InventoryItem } from './Inventory';

export interface CheckpointData {
  id: string;
  position: THREE.Vector3;
  facing: number;
  objectiveIndex: number;
  inventory: InventoryItem[];
  /** Ids of world interactables already consumed (e.g. picked-up intel). */
  consumed: string[];
}

/**
 * Stores the most recent checkpoint in memory. Restarting after capture or
 * from the pause menu restores player, mission progress and inventory.
 * (Persistence across sessions is a planned extension — see roadmap.)
 */
export class CheckpointSystem {
  private current: CheckpointData | null = null;

  constructor(private readonly events: EventBus<GameEvents>) {}

  save(data: CheckpointData): void {
    this.current = {
      ...data,
      position: data.position.clone(),
      inventory: data.inventory.map((i) => ({ ...i })),
      consumed: [...data.consumed],
    };
    this.events.emit('checkpoint:saved', { id: data.id });
  }

  get latest(): Readonly<CheckpointData> | null {
    return this.current;
  }
}
