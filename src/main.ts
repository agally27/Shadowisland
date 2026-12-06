import { Game, type GameOptions } from './core/Game';
import { ErrorScreen } from './ui/Menus';
import { QUALITY_LEVELS, type QualityLevel } from './config/quality';
import { TIME_OF_DAY_PRESETS, WEATHER_PRESETS, type TimeOfDayId, type WeatherId } from './config/environment';

/**
 * Entry point. URL parameters (for testing / support):
 *   ?quality=low|medium|high|ultra  ?perf=1  ?test=1  ?audio=1 (keep audio on in test mode)  ?capture=1 (offline frame stepping)  ?time=dawn|overcast|dusk|night  ?weather=clear|snow|blizzard
 */
function parseOptions(): GameOptions {
  const q = new URLSearchParams(location.search);
  const quality = q.get('quality');
  const time = q.get('time');
  const weather = q.get('weather');
  return {
    test: q.get('test') === '1' || q.get('capture') === '1',
    capture: q.get('capture') === '1',
    audio: q.get('audio') === '1',
    quality: quality && (QUALITY_LEVELS as readonly string[]).includes(quality) ? (quality as QualityLevel) : undefined,
    showPerf: q.has('perf') ? q.get('perf') === '1' : undefined,
    timeOfDay: time && time in TIME_OF_DAY_PRESETS ? (time as TimeOfDayId) : undefined,
    weather: weather && weather in WEATHER_PRESETS ? (weather as WeatherId) : undefined,
  };
}

async function boot(): Promise<void> {
  const container = document.getElementById('app')!;
  const uiRoot = document.getElementById('ui-root')!;
  const game = new Game(container, uiRoot, parseOptions());
  try {
    await game.init();
  } catch (err) {
    console.error('[ShadowIsland] fatal start-up error', err);
    const message = err instanceof Error ? err.message : String(err);
    ErrorScreen.show(uiRoot, 'The game could not be started on this device.', message);
  }
}

void boot();
