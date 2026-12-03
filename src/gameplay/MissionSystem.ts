import type * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { GameEvents, ObjectiveView } from '../core/GameEvents';

export type ObjectiveArea =
  | { shape: 'circle'; x: number; z: number; radius: number }
  | { shape: 'box'; minX: number; maxX: number; minZ: number; maxZ: number };

export type ObjectiveDef =
  | { id: string; text: string; kind: 'reach'; area: ObjectiveArea; completeMessage?: string }
  | { id: string; text: string; kind: 'collect'; itemId: string; completeMessage?: string }
  | { id: string; text: string; kind: 'interact'; targetId: string; completeMessage?: string }
  /** Kill every listed guard (any order, any means). */
  | { id: string; text: string; kind: 'eliminate'; guardIds: readonly string[]; completeMessage?: string };

export interface MissionDef {
  id: string;
  name: string;
  briefing: string;
  objectives: readonly ObjectiveDef[];
  completeText: string;
}

function inArea(a: ObjectiveArea, p: THREE.Vector3): boolean {
  if (a.shape === 'circle') return Math.hypot(p.x - a.x, p.z - a.z) <= a.radius;
  return p.x >= a.minX && p.x <= a.maxX && p.z >= a.minZ && p.z <= a.maxZ;
}

/**
 * Runs a mission as an ordered list of objectives. Objectives complete from
 * world state (areas), inventory changes or interactions. Each completed
 * objective requests a checkpoint.
 */
export class MissionSystem {
  private index = 0;
  private readonly killed = new Set<string>();
  private finished = false;
  onCheckpoint: ((reason: string) => void) | null = null;

  constructor(private readonly mission: MissionDef, private readonly events: EventBus<GameEvents>) {
    events.on('inventory:changed', ({ items }) => {
      const o = this.active;
      if (o?.kind === 'collect' && items.some((i) => i.id === o.itemId)) this.complete();
    });
    events.on('interaction:performed', ({ id }) => {
      const o = this.active;
      if (o?.kind === 'interact' && o.targetId === id) this.complete();
    });
    events.on('guard:killed', ({ id }) => {
      this.killed.add(id);
      this.checkEliminate();
    });
  }

  get name(): string {
    return this.mission.name;
  }

  get briefing(): string {
    return this.mission.briefing;
  }

  get active(): ObjectiveDef | null {
    return this.finished ? null : this.mission.objectives[this.index] ?? null;
  }

  get progressIndex(): number {
    return this.index;
  }

  get isComplete(): boolean {
    return this.finished;
  }

  /** Guards killed so far (checkpoint save / restore). */
  get kills(): string[] {
    return [...this.killed];
  }

  private checkEliminate(): void {
    const o = this.active;
    if (o?.kind !== 'eliminate') return;
    const left = o.guardIds.filter((g) => !this.killed.has(g)).length;
    if (left === 0) this.complete();
    else this.publish();
  }

  /** Restore progress (checkpoint reload). */
  setProgress(index: number, kills: readonly string[] = []): void {
    this.killed.clear();
    for (const k of kills) this.killed.add(k);
    this.index = Math.min(index, this.mission.objectives.length);
    this.finished = this.index >= this.mission.objectives.length;
    this.publish();
  }

  update(playerPos: THREE.Vector3): void {
    const o = this.active;
    if (o?.kind === 'reach' && inArea(o.area, playerPos)) this.complete();
  }

  private complete(): void {
    const o = this.active;
    if (!o) return;
    this.index++;
    if (o.completeMessage) this.events.emit('mission:message', { text: o.completeMessage, tone: 'success' });
    if (this.index >= this.mission.objectives.length) {
      this.finished = true;
      this.publish();
      this.events.emit('mission:complete', { missionName: this.mission.name });
      return;
    }
    this.publish();
    this.onCheckpoint?.(o.id);
    this.checkEliminate();
  }

  publish(): void {
    const objectives: ObjectiveView[] = this.mission.objectives.map((o, i) => ({
      id: o.id,
      text: o.kind === 'eliminate' && i === this.index && !this.finished
        ? `${o.text} (${o.guardIds.filter((g) => this.killed.has(g)).length}/${o.guardIds.length})`
        : o.text,
      state: i < this.index ? 'complete' : i === this.index && !this.finished ? 'active' : 'pending',
    }));
    this.events.emit('mission:objectives', { missionName: this.mission.name, objectives });
  }
}
