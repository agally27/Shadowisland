import './styles.css';
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/GameEvents';
import type { SettingsStore } from '../core/Settings';
import { LoadingScreen } from './LoadingScreen';
import { MainMenu, PauseMenu, ResultScreen, type MainMenuActions, type PauseActions } from './Menus';
import { SettingsPanel } from './SettingsPanel';
import { HUD } from './HUD';
import { PerfOverlay } from './PerfOverlay';

/**
 * Composes all HTML/CSS interface layers over the canvas. Holds no game logic;
 * the Game wires actions to callbacks.
 */
export class UIManager {
  readonly loading: LoadingScreen;
  readonly menu: MainMenu;
  readonly pause: PauseMenu;
  readonly settings: SettingsPanel;
  readonly hud: HUD;
  readonly perf: PerfOverlay;
  readonly result: ResultScreen;
  private settingsReturn: (() => void) | null = null;

  constructor(
    readonly root: HTMLElement,
    events: EventBus<GameEvents>,
    store: SettingsStore,
    briefing: string,
    menuActions: MainMenuActions,
    pauseActions: PauseActions,
  ) {
    this.hud = new HUD(root, events);
    this.perf = new PerfOverlay(root);
    this.menu = new MainMenu(root, briefing, menuActions);
    this.pause = new PauseMenu(root, pauseActions);
    this.result = new ResultScreen(root);
    this.settings = new SettingsPanel(root, store);
    this.loading = new LoadingScreen(root);
    this.settings.onBack = () => {
      this.settings.close();
      this.settingsReturn?.();
    };
    events.on('inventory:changed', ({ items }) => this.pause.setInventory(items));
    events.on('mission:objectives', ({ objectives }) => this.pause.setObjectives(objectives));
    this.pause.setInventory([]);
  }

  openSettings(onReturn: () => void): void {
    this.settingsReturn = onReturn;
    this.settings.open();
  }

  get settingsOpen(): boolean {
    return !this.settings.root.classList.contains('hidden');
  }

  hideLoading(): void {
    this.loading.root.classList.add('hidden');
  }
}
