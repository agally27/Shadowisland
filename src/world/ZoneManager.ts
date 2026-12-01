import type * as THREE from 'three';
import type { ZoneConfig } from '../config/world/zones';
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/GameEvents';

/**
 * Content provider for a zone. Zones load their content through providers so
 * that streaming (load when near / unload when far) is a policy change, not a
 * rewrite. v0.1 loads the playable sector and landmarks eagerly at start-up.
 */
export interface ZoneContentProvider {
  readonly zoneId: string;
  readonly loaded: boolean;
  load(): Promise<void>;
  unload?(): void;
}

/** Tracks which zone the player is in and drives zone content providers. */
export class ZoneManager {
  private current: ZoneConfig | null = null;
  private readonly providers = new Map<string, ZoneContentProvider>();

  constructor(private readonly zones: readonly ZoneConfig[], private readonly events: EventBus<GameEvents>) {}

  register(provider: ZoneContentProvider): void {
    this.providers.set(provider.zoneId, provider);
  }

  async loadAll(onEach?: (zoneId: string) => void): Promise<void> {
    for (const p of this.providers.values()) {
      if (!p.loaded) await p.load();
      onEach?.(p.zoneId);
    }
  }

  zoneAt(x: number, z: number): ZoneConfig | null {
    let best: ZoneConfig | null = null;
    let bestD = Infinity;
    for (const zone of this.zones) {
      const d = Math.hypot(x - zone.x, z - zone.z);
      if (d < zone.boundaryRadius && d < bestD) {
        bestD = d;
        best = zone;
      }
    }
    return best;
  }

  get currentZone(): ZoneConfig | null {
    return this.current;
  }

  update(position: THREE.Vector3): void {
    const zone = this.zoneAt(position.x, position.z);
    if (zone && zone !== this.current) this.events.emit('zone:entered', { zoneId: zone.id, name: zone.name });
    if (zone !== this.current) this.current = zone;
  }

  /** Forget the current zone so the next update re-announces it. */
  resetTracking(): void {
    this.current = null;
  }
}
