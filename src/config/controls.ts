/**
 * Input action bindings. Gameplay code only ever queries *actions*; key codes
 * live exclusively here so remapping is a data change (future settings UI).
 * Codes follow KeyboardEvent.code (layout independent).
 */
export type GameAction =
  | 'moveForward'
  | 'moveBackward'
  | 'moveLeft'
  | 'moveRight'
  | 'run'
  | 'crouch'
  | 'jump'
  | 'interact'
  | 'pause'
  | 'togglePerf'
  | 'toggleControls'
  | 'toggleDebug'
  | 'aim'
  | 'fire'
  | 'reload'
  | 'zoom'
  /** Step the scope magnification up / down (touch buttons, pinch). */
  | 'zoomIn'
  | 'zoomOut'
  /** Switch between first- and third-person view. */
  | 'toggleView';

export type InputBindings = Record<GameAction, readonly string[]>;

export const DEFAULT_BINDINGS: InputBindings = {
  moveForward: ['KeyW', 'ArrowUp'],
  moveBackward: ['KeyS', 'ArrowDown'],
  moveLeft: ['KeyA', 'ArrowLeft'],
  moveRight: ['KeyD', 'ArrowRight'],
  // Touch* codes are virtual keys pressed by the on-screen touch controls.
  run: ['ShiftLeft', 'ShiftRight', 'TouchRun'],
  // Ctrl is the requested crouch key. Browsers reserve Ctrl+W (close tab), so
  // C is bound as an always-safe alternative.
  crouch: ['ControlLeft', 'ControlRight', 'KeyC', 'TouchCrouch'],
  jump: ['Space', 'TouchJump'],
  interact: ['KeyE', 'TouchInteract'],
  pause: ['Escape', 'KeyP', 'TouchPause'],
  togglePerf: ['F2', 'Backquote'],
  toggleControls: ['KeyH'],
  toggleDebug: ['F4'],
  // Sniper rifle. Mouse buttons arrive as 'Mouse0' / 'Mouse2' while the pointer is locked.
  aim: ['Mouse2', 'KeyQ', 'TouchAim'],
  fire: ['Mouse0', 'KeyF', 'TouchFire'],
  reload: ['KeyR', 'TouchReload'],
  zoom: ['KeyZ'],
  zoomIn: ['TouchZoomIn'],
  zoomOut: ['TouchZoomOut'],
  toggleView: ['KeyV'],
};

/** Keys whose browser default action must be suppressed while playing. */
export const PREVENT_DEFAULT_CODES = new Set([
  'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'F2', 'F4', 'Tab',
  'ControlLeft', 'ControlRight',
]);

export const CONTROL_GUIDE: ReadonlyArray<{ keys: string; label: string }> = [
  { keys: 'W A S D', label: 'Move' },
  { keys: 'Mouse', label: 'Look' },
  { keys: 'Shift', label: 'Run (noisy)' },
  { keys: 'Ctrl / C', label: 'Crouch (quiet)' },
  { keys: 'Space', label: 'Jump' },
  { keys: 'E', label: 'Interact' },
  { keys: 'RMB / Q', label: 'Rifle scope' },
  { keys: 'LMB / F', label: 'Fire' },
  { keys: 'Wheel / Z', label: 'Scope zoom' },
  { keys: 'Shift (scoped)', label: 'Hold breath' },
  { keys: 'R', label: 'Reload' },
  { keys: 'V', label: 'First / third person' },
  { keys: 'Esc', label: 'Pause' },
  { keys: 'H', label: 'Toggle this guide' },
  { keys: '` / F2', label: 'Performance overlay' },
  { keys: 'F4', label: 'Debug: guard vision' },
];
