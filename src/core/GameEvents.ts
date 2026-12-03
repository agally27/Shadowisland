import type * as THREE from 'three';
import type { GameSettings } from './Settings';

export type GameState = 'boot' | 'loading' | 'menu' | 'playing' | 'paused' | 'failed' | 'complete' | 'error';

export type AlertPhase = 'infiltration' | 'caution' | 'alert' | 'evasion';

export interface NoiseEvent {
  position: THREE.Vector3;
  radius: number;
  source: 'footstep' | 'landing' | 'interaction' | 'other';
}

export interface ObjectiveView {
  id: string;
  text: string;
  state: 'pending' | 'active' | 'complete';
}

/** Every cross-system event in the game. */
export interface GameEvents {
  'state:changed': { from: GameState; to: GameState };
  'settings:changed': GameSettings;
  'loading:progress': { progress: number; label: string };
  'noise': NoiseEvent;
  'interaction:focus': { prompt: string | null };
  'interaction:performed': { id: string };
  'inventory:changed': { items: ReadonlyArray<{ id: string; name: string; description: string }> };
  'mission:objectives': { missionName: string; objectives: readonly ObjectiveView[] };
  'mission:message': { text: string; tone: 'info' | 'success' | 'warning' };
  'mission:complete': { missionName: string };
  'checkpoint:saved': { id: string };
  'alert:phase': { phase: AlertPhase; timer: number };
  'player:captured': { by: string };
  'zone:entered': { zoneId: string; name: string };
  'guard:killed': { id: string; headshot: boolean; distance: number };
  'guard:bodyFound': { id: string; by: string };
  'rifle:fired': { ammo: number; reserve: number };
}
