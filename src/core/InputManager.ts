import type { GameAction, InputBindings } from '../config/controls';
import { DEFAULT_BINDINGS, PREVENT_DEFAULT_CODES } from '../config/controls';

/**
 * Keyboard + mouse input with action mapping and pointer lock.
 * - `isDown(action)` — held this frame.
 * - `wasPressed(action)` — went down since the previous `endFrame()`.
 * - Mouse look deltas accumulate between frames; when pointer lock is not
 *   available (denied, headless, iframe) dragging with a mouse button held
 *   rotates the camera instead.
 */
export class InputManager {
  private readonly down = new Set<string>();
  private readonly pressed = new Set<string>();
  private bindings: InputBindings = DEFAULT_BINDINGS;
  private mouseDX = 0;
  /** Analog movement from the touch stick (x = right, y = forward). */
  private analog = { x: 0, y: 0 };
  private mouseDY = 0;
  private dragging = false;
  private enabled = true;
  private wheel = 0;
  /**
   * Mouse buttons act as keys ('Mouse0' left, 'Mouse2' right) only while the
   * pointer is locked, so the click that captures the mouse never fires.
   * Tests and touch builds set this to accept them unlocked.
   */
  mouseButtonsUnlocked = false;
  private readonly lockListeners = new Set<(locked: boolean) => void>();

  constructor(private readonly element: HTMLElement) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    element.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('pointerlockchange', this.onLockChange);
    element.addEventListener('contextmenu', (e) => e.preventDefault());
    element.addEventListener('wheel', this.onWheel, { passive: true });
  }

  /** Wheel steps since the last call (+ = scroll down / away). */
  consumeWheel(): number {
    const w = this.wheel;
    this.wheel = 0;
    return w;
  }

  setBindings(bindings: InputBindings): void {
    this.bindings = bindings;
  }

  /** When disabled (menus), gameplay queries report nothing held. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.down.clear();
      this.pressed.clear();
      this.mouseDX = this.mouseDY = 0;
      this.analog = { x: 0, y: 0 };
    }
  }

  isDown(action: GameAction): boolean {
    if (!this.enabled) return false;
    return this.bindings[action].some((c) => this.down.has(c));
  }

  wasPressed(action: GameAction): boolean {
    return this.bindings[action].some((c) => this.pressed.has(c));
  }

  /** Movement intent in camera space: x = right, y = forward, each in [-1, 1]. */
  moveAxis(): { x: number; y: number } {
    const x = (this.isDown('moveRight') ? 1 : 0) - (this.isDown('moveLeft') ? 1 : 0);
    const y = (this.isDown('moveForward') ? 1 : 0) - (this.isDown('moveBackward') ? 1 : 0);
    if ((x === 0 && y === 0) && this.enabled) return { x: this.analog.x, y: this.analog.y };
    return { x, y };
  }

  /** Analog movement intent from a virtual stick, each axis in [-1, 1]. */
  setAnalogMove(x: number, y: number): void {
    this.analog = { x, y };
  }

  consumeMouseDelta(): { dx: number; dy: number } {
    const d = { dx: this.mouseDX, dy: this.mouseDY };
    this.mouseDX = this.mouseDY = 0;
    return d;
  }

  /** Inject a synthetic look delta (used by automated tests / debug API). */
  /** Virtual wheel steps (touch pinch): negative zooms in, like scrolling up. */
  injectWheel(steps: number): void {
    if (this.enabled) this.wheel += steps;
  }

  injectMouseDelta(dx: number, dy: number): void {
    this.mouseDX += dx;
    this.mouseDY += dy;
  }

  /** Programmatic key state (automation hooks). */
  setKey(code: string, isDown: boolean): void {
    if (isDown) {
      if (!this.down.has(code)) this.pressed.add(code);
      this.down.add(code);
    } else {
      this.down.delete(code);
    }
  }

  endFrame(): void {
    this.pressed.clear();
  }

  get pointerLocked(): boolean {
    return document.pointerLockElement === this.element;
  }

  async requestPointerLock(): Promise<boolean> {
    if (this.pointerLocked) return true;
    try {
      // unadjustedMovement gives raw mouse input where supported.
      await (this.element.requestPointerLock as (o?: object) => Promise<void> | void).call(this.element, {
        unadjustedMovement: true,
      });
      return true;
    } catch {
      try {
        await this.element.requestPointerLock();
        return true;
      } catch {
        return false;
      }
    }
  }

  exitPointerLock(): void {
    if (this.pointerLocked) document.exitPointerLock();
  }

  onPointerLockChange(listener: (locked: boolean) => void): () => void {
    this.lockListeners.add(listener);
    return () => this.lockListeners.delete(listener);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.element.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('pointerlockchange', this.onLockChange);
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT')) return;
    if (this.enabled && PREVENT_DEFAULT_CODES.has(e.code)) e.preventDefault();
    if (!e.repeat) this.pressed.add(e.code);
    this.down.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.down.delete(e.code);
  };

  private readonly onBlur = (): void => {
    this.down.clear();
  };

  private readonly onMouseDown = (e: MouseEvent): void => {
    if (this.enabled && (this.pointerLocked || this.mouseButtonsUnlocked)) {
      const code = `Mouse${e.button}`;
      this.pressed.add(code);
      this.down.add(code);
      if (this.pointerLocked) return;
    }
    if (!this.pointerLocked && e.button !== 1) this.dragging = true;
  };

  private readonly onMouseUp = (e: MouseEvent): void => {
    this.down.delete(`Mouse${e.button}`);
    this.dragging = false;
  };

  private readonly onWheel = (e: WheelEvent): void => {
    if (!this.enabled) return;
    this.wheel += Math.sign(e.deltaY);
  };

  private readonly onMouseMove = (e: MouseEvent): void => {
    if (!this.enabled) return;
    if (this.pointerLocked || this.dragging) {
      // Guard against occasional huge spikes some browsers emit on lock.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    }
  };

  private readonly onLockChange = (): void => {
    const locked = this.pointerLocked;
    if (locked) this.dragging = false;
    for (const l of this.lockListeners) l(locked);
  };
}
