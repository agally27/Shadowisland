import { expect, type Page } from '@playwright/test';
import type { ShadowIslandDebugApi } from '../../src/core/DebugApi';

export type Api = ShadowIslandDebugApi;

/** Collect console errors and uncaught exceptions for the whole test. */
export function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  return errors;
}

/** Load the game in test mode and wait for the main menu. */
export async function bootGame(page: Page, query = 'quality=low&test=1'): Promise<void> {
  await page.goto(`/?${query}`);
  await page.waitForFunction(() => window.__shadowIsland?.state === 'menu', null, { timeout: 120_000 });
}

/** Start the mission and (optionally) disable AI for deterministic movement tests. */
export async function startPlaying(page: Page, ai = false): Promise<void> {
  await page.evaluate((enableAi) => {
    window.__shadowIsland!.setAIEnabled(enableAi);
    window.__shadowIsland!.start();
  }, ai);
  await expect.poll(() => page.evaluate(() => window.__shadowIsland!.state)).toBe('playing');
}

export async function player(page: Page) {
  return page.evaluate(() => window.__shadowIsland!.player());
}

/** Wait for a number of rendered frames (robust to slow software rendering). */
export async function frames(page: Page, n: number): Promise<void> {
  const start = await page.evaluate(() => window.__shadowIsland!.frameCount);
  await page.waitForFunction((target) => window.__shadowIsland!.frameCount >= target, start + n, { timeout: 240_000 });
}

/** Hold a key for a given number of rendered frames. */
export async function holdKey(page: Page, key: string, frameCount: number): Promise<void> {
  await page.keyboard.down(key);
  await frames(page, frameCount);
  await page.keyboard.up(key);
}

export async function teleport(page: Page, x: number, z: number, facingDeg = 0): Promise<void> {
  await page.evaluate(([px, pz, f]) => window.__shadowIsland!.teleport(px!, pz!, f!), [x, z, facingDeg]);
  await frames(page, 3);
}
