import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/GameEvents';
import { INTERACTION_CONFIG } from '../config/gameConfig';

/** Anything the player can use with the interact key. */
export interface Interactable {
  readonly id: string;
  /** World position used for range / facing checks. */
  readonly position: THREE.Vector3;
  enabled: boolean;
  prompt(): string;
  interact(): void;
  /** Override the default interaction range. */
  range?: number;
}

/**
 * Finds the best interactable in front of the player each frame, publishes
 * the prompt, and triggers it on the interact action.
 */
export class InteractionSystem {
  private readonly items = new Map<string, Interactable>();
  private focused: Interactable | null = null;
  /** Last prompt published; `undefined` forces the next frame to publish. */
  private lastPrompt: string | null | undefined = undefined;
  private readonly tmp = new THREE.Vector3();

  constructor(private readonly events: EventBus<GameEvents>) {}

  register(item: Interactable): void {
    this.items.set(item.id, item);
  }

  unregister(id: string): void {
    this.items.delete(id);
    if (this.focused?.id === id) this.focused = null;
  }

  get(id: string): Interactable | undefined {
    return this.items.get(id);
  }

  update(playerPos: THREE.Vector3, viewForward: THREE.Vector3, interactPressed: boolean): void {
    let best: Interactable | null = null;
    let bestScore = -Infinity;
    for (const item of this.items.values()) {
      if (!item.enabled) continue;
      this.tmp.subVectors(item.position, playerPos);
      this.tmp.y = 0;
      const dist = this.tmp.length();
      const range = item.range ?? INTERACTION_CONFIG.maxDistance;
      if (dist > range) continue;
      const facing = dist < 0.4 ? 1 : this.tmp.divideScalar(dist).dot(viewForward);
      if (facing < INTERACTION_CONFIG.minFacingDot) continue;
      const score = facing * 2 - dist;
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }
    this.focused = best;
    const prompt = best ? best.prompt() : null;
    if (prompt !== this.lastPrompt) {
      this.lastPrompt = prompt;
      this.events.emit('interaction:focus', { prompt });
    }
    if (best && interactPressed) {
      best.interact();
      this.events.emit('interaction:performed', { id: best.id });
      this.lastPrompt = undefined; // force prompt refresh (Open → Close, or gone for one-shot items)
    }
  }
}
