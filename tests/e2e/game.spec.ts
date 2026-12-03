import { expect, test } from '@playwright/test';
import { bootGame, frames, holdKey, player, startPlaying, teleport, trackErrors } from './helpers';

// Heliport zone centre (see src/config/world/zones.ts); layout coordinates are relative to it.
const HZ = { x: 120, z: 380 };

test.describe('boot & rendering', () => {
  test('loads to the main menu with a rendered 3D scene and no errors', async ({ page }) => {
    const errors = trackErrors(page);
    await bootGame(page);
    await expect(page.getByTestId('main-menu')).toBeVisible();
    await frames(page, 5);
    const info = await page.evaluate(() => window.__shadowIsland!.renderInfo());
    expect(info.calls).toBeGreaterThan(20);
    expect(info.triangles).toBeGreaterThan(50_000);
    const structures = await page.evaluate(() => window.__shadowIsland!.structures());
    expect(structures).toEqual(expect.arrayContaining(['hangar-1', 'control-tower', 'ops-office', 'tower-se', 'hq', 'garage', 'gate-south', 'gate-north',
      'research-block', 'main-gate', 'sw-gate', 'pt-west', 'power-house', 'insertion-craft', 'cove-stairs',
      'ped-gate', 'pt-east', 'fuel-point', 'parking-bays', 'genset', 'equipment-store']));
    expect(await page.evaluate(() => window.__shadowIsland!.assetErrors())).toEqual([]);
    await page.screenshot({ path: 'test-results/menu.png' });
    expect(errors).toEqual([]);
  });

  test('switching quality presets at runtime keeps rendering', async ({ page }) => {
    const errors = trackErrors(page);
    await bootGame(page);
    for (const quality of ['medium', 'high', 'low'] as const) {
      await page.evaluate((q) => window.__shadowIsland!.settings({ quality: q }), quality);
      await frames(page, 3);
    }
    await page.evaluate(() => window.__shadowIsland!.settings({ timeOfDay: 'night', weather: 'blizzard' }));
    await frames(page, 3);
    expect(errors).toEqual([]);
  });
});

test.describe('player', () => {
  test('walks with W, stays grounded on the terrain', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // Open ground east of the compound, facing south (away from the fence).
    await teleport(page, HZ.x + 150, HZ.z + 20, 180);
    const before = await player(page);
    await holdKey(page, 'KeyW', 25);
    const after = await player(page);
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(3);
    expect(after.grounded).toBe(true);
    expect(Math.abs(after.y - after.ground)).toBeLessThan(0.35);
  });

  test('running is faster than walking and crouching is slower', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    const measure = async (keys: string[]) => {
      await teleport(page, HZ.x + 150, HZ.z + 20, 180);
      for (const k of keys) await page.keyboard.down(k);
      await frames(page, 6); // accelerate
      const a = await player(page);
      await frames(page, 15);
      const b = await player(page);
      for (const k of keys) await page.keyboard.up(k);
      return { dist: Math.hypot(b.x - a.x, b.z - a.z), stance: b.stance };
    };
    const walk = await measure(['KeyW']);
    const run = await measure(['ShiftLeft', 'KeyW']);
    const crouch = await measure(['KeyC', 'KeyW']);
    expect(run.dist).toBeGreaterThan(walk.dist * 1.4);
    expect(crouch.dist).toBeLessThan(walk.dist * 0.8);
    expect(crouch.stance).toBe('crouching');
  });

  test('jump leaves the ground and lands again', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    await teleport(page, HZ.x + 150, HZ.z + 20, 180);
    await frames(page, 3);
    const ground = await player(page);
    await page.keyboard.press('Space');
    await frames(page, 2);
    const air = await player(page);
    expect(air.y).toBeGreaterThan(ground.y + 0.2);
    await frames(page, 20);
    const landed = await player(page);
    expect(landed.grounded).toBe(true);
    expect(Math.abs(landed.y - landed.ground)).toBeLessThan(0.35);
  });

  test('cannot walk through the hangar wall', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // Hangar centre (54, 338), 44 m long along X; its closed back wall is at x ≈ 32.
    // Approach the back wall from the west, walking east.
    await teleport(page, 22, 338, 90);
    await holdKey(page, 'KeyW', 40);
    const p = await player(page);
    expect(p.x).toBeLessThan(32.2);
    expect(p.x).toBeGreaterThan(27); // actually moved up to the wall
  });

  test('cannot pass through the perimeter fence', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // East fence runs north-south at x = 230; approach from outside heading west.
    await teleport(page, 236, HZ.z + 40, 270);
    await holdKey(page, 'KeyW', 30);
    const p = await player(page);
    expect(p.x).toBeGreaterThan(230.1);
    expect(p.x).toBeLessThan(231.5);
  });

  test('collision streams across the island: grounded far from the base', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // In the cove gully ~390 m from the heliport, outside the pinned collision area.
    await teleport(page, -200, 600, 90);
    await holdKey(page, 'KeyW', 25);
    const p = await player(page);
    expect(p.grounded).toBe(true);
    expect(Math.abs(p.y - p.ground)).toBeLessThan(0.4);
    expect(p.x).toBeGreaterThan(-197);
  });

  test('the perimeter wall blocks the player', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // In the patrol strip between the outer fence and the west wall (wall face at x ≈ -63.6).
    await teleport(page, -68, 330, 90);
    await holdKey(page, 'KeyW', 30);
    const p = await player(page);
    expect(p.x).toBeGreaterThan(-66.5); // walked up to the wall
    expect(p.x).toBeLessThan(-63.6); // but not through it
  });

  test('the south-west gate is passable from the cove path', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // On the cove path just outside the gate, facing in through it (gate at -21, 489.4).
    await teleport(page, -27, 495, 48);
    await page.keyboard.down('ShiftLeft');
    await holdKey(page, 'KeyW', 150);
    await page.keyboard.up('ShiftLeft');
    const p = await player(page);
    // Distance travelled past the wall line along the inward normal.
    const inward = (p.x + 21) * 0.71 + (p.z - 489.4) * -0.7;
    expect(inward).toBeGreaterThan(0.5);
  });

  test('the pedestrian turnstile beside the main gate is locked', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    await teleport(page, 350, 416.9, 270);
    await holdKey(page, 'KeyW', 40);
    const p = await player(page);
    expect(p.x).toBeLessThan(349.5); // walked up to it
    // Stops against the turnstile's outer face (x ≈ 345.2); passing it would put x below ~344.
    expect(p.x).toBeGreaterThan(344.5);
  });

  test('the facility is visible above the landing cove', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    await teleport(page, -178, 642, 42);
    await frames(page, 4);
    const p = await player(page);
    // From eye height on the beach to just above the south-west corner of the wall.
    const hit = await page.evaluate((y) => window.__shadowIsland!.lineOfSight([-178, y, 642], [-30, 41, 480]), p.ground + 1.7);
    expect(hit).toBeNull();
  });

  test('the freezing sea blocks the player at the coast', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // The landing-cove beach; the shingle shelves into deep water south of z ≈ 665.
    await teleport(page, -178, 642, 180);
    await page.keyboard.down('ShiftLeft');
    await holdKey(page, 'KeyW', 30);
    await page.keyboard.up('ShiftLeft');
    const p = await player(page);
    expect(p.z).toBeGreaterThan(646); // moved toward the sea
    expect(p.ground).toBeGreaterThan(-1.2); // but never into deep water
  });

  test('new installation structures and vehicles have collision', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // HQ at world (38, 400), 13 m deep: front face at z ≈ 406.5. Walk north into its
    // solid west wing (the centre of the front is the enterable lobby).
    await teleport(page, 30, 420, 0);
    await holdKey(page, 'KeyW', 35);
    const hq = await player(page);
    expect(hq.z).toBeGreaterThan(406.6);
    expect(hq.z).toBeLessThan(410);
    // Truck parked at world (70, 410), lying along X. Walk north into its side.
    await teleport(page, 70, 418, 0);
    await holdKey(page, 'KeyW', 25);
    const truck = await player(page);
    expect(truck.z).toBeGreaterThan(411.4);
    expect(truck.z).toBeLessThan(414);
  });

  test('the HQ lobby is enterable through its doorway', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // Lobby doorway at x = 38 on the HQ front (z ≈ 406.5); the lobby is 5 m deep.
    await teleport(page, 38, 413, 0);
    await holdKey(page, 'KeyW', 35);
    const p = await player(page);
    expect(p.z).toBeLessThan(405.5); // through the doorway
    expect(p.z).toBeGreaterThan(401.4); // stopped by the lobby back wall / desk
  });

  test('mouse look rotates the camera', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    const a = await page.evaluate(() => window.__shadowIsland!.camera());
    await page.evaluate(() => window.__shadowIsland!.look(400, -120));
    await frames(page, 3);
    const b = await page.evaluate(() => window.__shadowIsland!.camera());
    expect(Math.abs(b.yaw - a.yaw)).toBeGreaterThan(0.5);
    expect(b.pitch).not.toBeCloseTo(a.pitch, 2);
  });
});

test.describe('game flow & UI', () => {
  test('escape pauses and resume continues', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('pause-menu')).toBeVisible();
    expect(await page.evaluate(() => window.__shadowIsland!.state)).toBe('paused');
    await page.getByTestId('resume-button').click();
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.state)).toBe('playing');
    await expect(page.getByTestId('pause-menu')).toBeHidden();
  });

  test('performance overlay toggles with the backquote key', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    const overlay = page.getByTestId('perf-overlay');
    const initiallyVisible = await overlay.isVisible();
    await page.keyboard.press('Backquote');
    await frames(page, 2);
    await expect(overlay).toBeVisible({ visible: !initiallyVisible });
    await expect(page.getByTestId('hud')).toBeVisible();
  });

  test('door, intel pickup and objectives progress', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // Inside the fence → objective 1 complete.
    await teleport(page, HZ.x + 60, HZ.z + 70, 0);
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.objectives().index)).toBe(1);

    // Ops office at local (75, 56), door on its south face (z + 5).
    await teleport(page, HZ.x + 75, HZ.z + 56 + 6.3, 0);
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.interactionPrompt())).toBe('Open door');
    await page.keyboard.press('KeyE');
    await frames(page, 4);
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.interactionPrompt())).toBe('Close door');
    // Walk through the open doorway.
    await holdKey(page, 'KeyW', 20);
    const inside = await player(page);
    expect(inside.z).toBeLessThan(HZ.z + 56 + 4.5);

    // Desk with the manifest at local (5.9, -3.55) relative to the office.
    await teleport(page, HZ.x + 75 + 5.9, HZ.z + 56 - 2.2, 0);
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.interactionPrompt())).toBe('Take flight manifest');
    await page.keyboard.press('KeyE');
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.inventory())).toContain('flight-manifest');
    expect((await page.evaluate(() => window.__shadowIsland!.objectives())).index).toBe(2);

    // Exfiltration point beyond the north gate.
    await teleport(page, HZ.x - 10, HZ.z - 116, 0);
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.objectives().complete)).toBe(true);
    await expect(page.getByTestId('result-screen')).toBeVisible();
  });
});

test.describe('stealth', () => {
  // A guard pinned inside the fence, facing north toward a 2.6 m container (world x 139–145, z 452.8–455.2).
  const setup = async (page: import('@playwright/test').Page) => {
    await bootGame(page);
    await startPlaying(page, true);
    await page.evaluate(() => {
      const a = window.__shadowIsland!;
      a.settings({ timeOfDay: 'overcast', weather: 'clear' }); // no searchlights
      a.holdGuard('g-south-gate', 142, 465, 0);
    });
  };
  const suspicion = (page: import('@playwright/test').Page) =>
    page.evaluate(() => window.__shadowIsland!.guards().find((g) => g.id === 'g-south-gate')!.suspicion);

  test('hiding behind a container avoids detection', async ({ page }) => {
    await setup(page);
    await teleport(page, 142, 450.4, 0); // directly behind the container, in the guard's view line
    await frames(page, 40);
    const s = await page.evaluate(() => window.__shadowIsland!.stealth());
    expect(s.visibility).toBe('hidden');
    expect(await suspicion(page)).toBeLessThan(0.3);
    const g = (await page.evaluate(() => window.__shadowIsland!.guards())).find((x) => x.id === 'g-south-gate')!;
    expect(g.state).toBe('patrol');
  });

  test('stepping into the open gets the player seen and detected', async ({ page }) => {
    await setup(page);
    await teleport(page, 147.5, 457, 0); // beside the container, ~9 m from the guard, in its cone
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.stealth().visibility), { timeout: 120_000 }).toBe('visible');
    await expect
      .poll(async () => (await page.evaluate(() => window.__shadowIsland!.guards())).find((g) => g.id === 'g-south-gate')!.state, {
        timeout: 180_000,
      })
      .not.toBe('patrol');
  });

  test('crouching in the open builds suspicion more slowly than standing', async ({ page }) => {
    await setup(page);
    await teleport(page, 143, 458.5, 0); // open ground in front of the container
    await frames(page, 12);
    const standing = await suspicion(page);
    await page.evaluate(() => window.__shadowIsland!.holdGuard('g-south-gate', 142, 465, 0)); // reset suspicion
    await page.keyboard.down('KeyC');
    await frames(page, 4);
    await page.evaluate(() => window.__shadowIsland!.holdGuard('g-south-gate', 142, 465, 0));
    await frames(page, 12);
    const crouched = await suspicion(page);
    await page.keyboard.up('KeyC');
    expect(standing).toBeGreaterThan(0.05);
    expect(crouched).toBeLessThan(standing * 0.8);
  });

  test('walking leaves footprints in the snow', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    await teleport(page, HZ.x + 150, HZ.z + 20, 180);
    const before = await page.evaluate(() => window.__shadowIsland!.footprints());
    await holdKey(page, 'KeyW', 30);
    const after = await page.evaluate(() => window.__shadowIsland!.footprints());
    expect(after).toBeGreaterThan(before + 3);
  });
});

test.describe('enemy AI', () => {
  test('guards patrol their routes', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page, true);
    await teleport(page, -178, 642, 0); // down on the cove beach, far out of sight
    const a = await page.evaluate(() => window.__shadowIsland!.guards());
    await frames(page, 40);
    const b = await page.evaluate(() => window.__shadowIsland!.guards());
    const moved = a.filter((g, i) => Math.hypot(g.x - b[i]!.x, g.z - b[i]!.z) > 1);
    expect(moved.length).toBeGreaterThanOrEqual(3);
    expect(b.every((g) => g.state === 'patrol')).toBe(true);
  });

  test('a guard spots the player standing in plain sight', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page, true);
    // Stationary south-gate guard at local (-2, 80) facing south; stand 7 m in front.
    await teleport(page, HZ.x - 2, HZ.z + 87, 0);
    await expect
      .poll(async () => (await page.evaluate(() => window.__shadowIsland!.guards())).find((g) => g.id === 'g-south-gate')!.state, {
        timeout: 90_000,
      })
      .not.toBe('patrol');
    await frames(page, 30);
    const phase = await page.evaluate(() => window.__shadowIsland!.alertPhase());
    expect(['alert', 'evasion', 'caution']).toContain(phase);
  });
});

test.describe('touch devices', () => {
  test.use({ viewport: { width: 750, height: 342 }, hasTouch: true, isMobile: true });

  test('on-screen stick moves the player and buttons crouch and pause', async ({ page }) => {
    // touch=1 forces the touch UI (headless Chromium reports a fine pointer).
    await bootGame(page, 'quality=low&test=1&touch=1');
    await page.getByTestId('start-button').tap();
    await expect(page.getByTestId('touch-controls')).toBeVisible();
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, pts: Array<[number, number]>) =>
      cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    const before = await player(page);
    await touch('touchStart', [[120, 230]]);
    for (let i = 1; i <= 6; i++) await touch('touchMove', [[120, 230 - i * 12]]);
    await frames(page, 8);
    await touch('touchEnd', []);
    const moved = await player(page);
    expect(Math.hypot(moved.x - before.x, moved.z - before.z)).toBeGreaterThan(1);
    await page.getByText('Crouch', { exact: true }).tap();
    await frames(page, 3);
    expect((await player(page)).stance).toBe('crouching');
    await page.locator('.touch-pause').tap();
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.state)).toBe('paused');
  });
});
