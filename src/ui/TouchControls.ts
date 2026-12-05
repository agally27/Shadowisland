import type { InputManager } from '../core/InputManager';
import { el } from './dom';

/** Virtual key codes the touch buttons press (bound in config/controls.ts). */
export const TOUCH_CODES = {
  run: 'TouchRun',
  crouch: 'TouchCrouch',
  jump: 'TouchJump',
  interact: 'TouchInteract',
  pause: 'TouchPause',
  aim: 'TouchAim',
  fire: 'TouchFire',
  reload: 'TouchReload',
  zoomIn: 'TouchZoomIn',
  zoomOut: 'TouchZoomOut',
} as const;

/** True on phones and tablets (coarse primary pointer), or with ?touch=1. */
export function isTouchDevice(): boolean {
  if (new URLSearchParams(location.search).get('touch') === '1') return true;
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return coarse && navigator.maxTouchPoints > 0;
}

const JOYSTICK_RADIUS = 56;
/** Touch drag pixels → look delta (mouse-equivalent pixels). */
const LOOK_SCALE = 1.6;

/**
 * On-screen controls for touch devices: a floating movement stick (left half),
 * drag-to-look (right half), and Run / Crouch toggles plus Jump, Use and Pause
 * buttons. Everything is fed into InputManager, so gameplay code is unchanged.
 */
export class TouchControls {
  readonly root: HTMLDivElement;
  private readonly stickBase: HTMLDivElement;
  private readonly stickKnob: HTMLDivElement;
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private lookId: number | null = null;
  /** Second finger on the look side: pinch adjusts the scope zoom. */
  private pinchId: number | null = null;
  private pinchPos = { x: 0, y: 0 };
  private pinchStart = 0;
  private scopeButton!: HTMLButtonElement;
  private lookLast = { x: 0, y: 0 };
  private readonly toggles = new Map<string, HTMLButtonElement>();

  constructor(parent: HTMLElement, private readonly input: InputManager) {
    this.root = el('div', 'touch-controls hidden', undefined, parent);
    this.root.setAttribute('data-testid', 'touch-controls');
    const moveZone = el('div', 'touch-zone touch-move', undefined, this.root);
    const lookZone = el('div', 'touch-zone touch-look', undefined, this.root);
    this.stickBase = el('div', 'touch-stick hidden', undefined, this.root);
    this.stickKnob = el('div', 'touch-knob', undefined, this.stickBase);
    el('div', 'touch-hint', 'Drag left to move · drag right to look', this.root);

    moveZone.addEventListener('pointerdown', this.onMoveDown);
    lookZone.addEventListener('pointerdown', this.onLookDown);
    window.addEventListener('pointermove', this.onPointerMove, { passive: false });
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);

    const buttons = el('div', 'touch-buttons', undefined, this.root);
    this.toggleButton(buttons, 'Run', TOUCH_CODES.run, TOUCH_CODES.crouch);
    this.toggleButton(buttons, 'Crouch', TOUCH_CODES.crouch, TOUCH_CODES.run);
    this.holdButton(buttons, 'Jump', TOUCH_CODES.jump);
    this.holdButton(buttons, 'Use', TOUCH_CODES.interact);
    // Rifle: scope toggles, fire / zoom / reload are presses (Run steadies the breath while scoped).
    const rifle = el('div', 'touch-buttons touch-rifle', undefined, this.root);
    this.scopeButton = this.holdButton(rifle, 'Scope', TOUCH_CODES.aim);
    this.holdButton(rifle, 'Reload', TOUCH_CODES.reload);
    // Scoped only: explicit zoom out / in (pinch on the look side works too) and Fire.
    this.holdButton(rifle, 'Zoom −', TOUCH_CODES.zoomOut, 'scoped-only');
    this.holdButton(rifle, 'Zoom +', TOUCH_CODES.zoomIn, 'scoped-only');
    this.holdButton(rifle, 'Fire', TOUCH_CODES.fire, 'scoped-only fire');
    const pause = el('button', 'touch-btn touch-pause', 'II', this.root);
    pause.type = 'button';
    pause.setAttribute('aria-label', 'Pause');
    this.bindPress(pause, TOUCH_CODES.pause);
  }

  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
    if (!visible) this.reset();
  }

  /** Releases every virtual key and the stick (on pause / menus). */
  reset(): void {
    this.stickId = this.lookId = this.pinchId = null;
    this.stickBase.classList.add('hidden');
    this.input.setAnalogMove(0, 0);
    for (const code of Object.values(TOUCH_CODES)) this.input.setKey(code, false);
    for (const b of this.toggles.values()) b.classList.remove('on');
  }

  private toggleButton(parent: HTMLElement, label: string, code: string, exclusive: string): void {
    const b = el('button', 'touch-btn', label, parent);
    b.type = 'button';
    this.toggles.set(code, b);
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const on = !b.classList.contains('on');
      b.classList.toggle('on', on);
      this.input.setKey(code, on);
      if (on) {
        this.toggles.get(exclusive)?.classList.remove('on');
        this.input.setKey(exclusive, false);
      }
    });
  }

  private holdButton(parent: HTMLElement, label: string, code: string, extra = ''): HTMLButtonElement {
    const b = el('button', `touch-btn ${extra}`.trim(), label, parent);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    this.bindPress(b, code);
    return b;
  }

  /** Scoped: show zoom − / + and Fire, hide Jump / Use, relabel Scope. */
  setScoped(on: boolean): void {
    this.root.classList.toggle('scoped', on);
    this.scopeButton.textContent = on ? 'Exit' : 'Scope';
    this.scopeButton.setAttribute('aria-label', on ? 'Exit' : 'Scope');
    if (on && this.stickId !== null) {
      // A thumb already on the stick when scoping in becomes a look drag.
      this.stickBase.classList.add('hidden');
      this.input.setAnalogMove(0, 0);
      this.stickId = null;
    }
    this.pinchId = null;
  }

  private bindPress(b: HTMLButtonElement, code: string): void {
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      b.classList.add('on');
      this.input.setKey(code, true);
    });
    const up = () => {
      b.classList.remove('on');
      this.input.setKey(code, false);
    };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('pointerleave', up);
  }

  private readonly onMoveDown = (e: PointerEvent): void => {
    e.preventDefault();
    // Scoped, the operative can't walk: either thumb aims, so the left side looks too.
    if (this.root.classList.contains('scoped')) {
      this.onLookDown(e);
      return;
    }
    if (this.stickId !== null) return;
    this.stickId = e.pointerId;
    this.stickOrigin = { x: e.clientX, y: e.clientY };
    const r = this.root.getBoundingClientRect();
    this.stickBase.style.left = `${e.clientX - r.left}px`;
    this.stickBase.style.top = `${e.clientY - r.top}px`;
    this.stickKnob.style.transform = 'translate(-50%, -50%)';
    this.stickBase.classList.remove('hidden');
  };

  private readonly onLookDown = (e: PointerEvent): void => {
    e.preventDefault();
    if (this.lookId !== null) {
      if (this.pinchId === null) {
        this.pinchId = e.pointerId;
        this.pinchPos = { x: e.clientX, y: e.clientY };
        this.pinchStart = Math.hypot(e.clientX - this.lookLast.x, e.clientY - this.lookLast.y);
      }
      return;
    }
    this.lookId = e.pointerId;
    this.lookLast = { x: e.clientX, y: e.clientY };
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (e.pointerId === this.stickId) {
      e.preventDefault();
      let dx = e.clientX - this.stickOrigin.x;
      let dy = e.clientY - this.stickOrigin.y;
      const len = Math.hypot(dx, dy);
      if (len > JOYSTICK_RADIUS) {
        dx = (dx / len) * JOYSTICK_RADIUS;
        dy = (dy / len) * JOYSTICK_RADIUS;
      }
      this.stickKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      // Small dead zone so resting a thumb on the stick doesn't creep.
      const mag = Math.min(1, len / JOYSTICK_RADIUS);
      const k = mag < 0.15 ? 0 : 1 / JOYSTICK_RADIUS;
      this.input.setAnalogMove(dx * k, -dy * k);
    } else if (e.pointerId === this.pinchId || (e.pointerId === this.lookId && this.pinchId !== null)) {
      e.preventDefault();
      if (e.pointerId === this.pinchId) this.pinchPos = { x: e.clientX, y: e.clientY };
      else this.lookLast = { x: e.clientX, y: e.clientY };
      // Spreading the fingers zooms in, pinching zooms out: one step per 45 px.
      const d = Math.hypot(this.pinchPos.x - this.lookLast.x, this.pinchPos.y - this.lookLast.y);
      const steps = Math.trunc((d - this.pinchStart) / 45);
      if (steps !== 0) {
        this.input.injectWheel(-steps);
        this.pinchStart += steps * 45;
      }
    } else if (e.pointerId === this.lookId) {
      e.preventDefault();
      this.input.injectMouseDelta((e.clientX - this.lookLast.x) * LOOK_SCALE, (e.clientY - this.lookLast.y) * LOOK_SCALE);
      this.lookLast = { x: e.clientX, y: e.clientY };
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (e.pointerId === this.stickId) {
      this.stickId = null;
      this.stickBase.classList.add('hidden');
      this.input.setAnalogMove(0, 0);
    } else if (e.pointerId === this.pinchId) {
      this.pinchId = null;
    } else if (e.pointerId === this.lookId) {
      this.lookId = null;
      this.pinchId = null;
    }
  };
}
