import * as THREE from 'three';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import type { BuiltDoor } from '../world/structures/StructureBuilder';
import type { Interactable } from './InteractionSystem';
import { damp } from '../utils/math';

/**
 * Hinged door: animates its pivot and swaps its static collider in/out.
 * Refuses to close while something stands in the doorway.
 */
export class DoorController implements Interactable {
  readonly id: string;
  readonly position = new THREE.Vector3();
  enabled = true;
  range = 2.4;
  private open = false;
  private angle = 0;

  constructor(
    private readonly door: BuiltDoor,
    private readonly physics: PhysicsWorld,
    private readonly isBlocked: (doorCenter: THREE.Vector3) => boolean,
    private readonly onBlocked: () => void,
  ) {
    this.id = door.id;
    this.position.copy(door.worldCollider.position);
  }

  get isOpen(): boolean {
    return this.open;
  }

  prompt(): string {
    return this.open ? 'Close door' : 'Open door';
  }

  interact(): void {
    if (this.open) {
      if (this.isBlocked(this.position)) {
        this.onBlocked();
        return;
      }
      this.open = false;
      const c = this.door.worldCollider;
      this.door.collider = this.physics.addStaticShape({ shape: 'box', size: c.size, position: c.position, rotation: c.rotation });
    } else {
      this.open = true;
      if (this.door.collider) {
        this.physics.removeCollider(this.door.collider);
        this.door.collider = null;
      }
    }
  }

  /** Force a state without animation (checkpoint restore). */
  setOpen(open: boolean): void {
    if (open !== this.open) this.interact();
    this.angle = this.open ? this.door.spec.openAngle : 0;
    this.door.spec.pivot.rotation.y = this.angle;
  }

  update(dt: number): void {
    const target = this.open ? this.door.spec.openAngle : 0;
    this.angle = damp(this.angle, target, 6, dt);
    this.door.spec.pivot.rotation.y = this.angle;
  }
}
