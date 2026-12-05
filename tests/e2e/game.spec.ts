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
      'research-block', 'main-gate', 'sw-gate', 'pt-west', 'power-house', 'insertion-craft',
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
    // On the cliff ledge path ~400 m from the heliport, outside the pinned collision area.
    await teleport(page, -190, 614, 312);
    await holdKey(page, 'KeyW', 25);
    const p = await player(page);
    expect(p.grounded).toBe(true);
    expect(Math.abs(p.y - p.ground)).toBeLessThan(0.4);
    expect(p.x).toBeLessThan(-191);
  });

  test('the perimeter wall blocks the player', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // In the strip between the outer fence and the west wall (wall face at x ≈ -21.1).
    await teleport(page, -23.8, 350, 90);
    await holdKey(page, 'KeyW', 30);
    const p = await player(page);
    expect(p.x).toBeGreaterThan(-22.4); // walked up to the wall
    expect(p.x).toBeLessThan(-21.1); // but not through it
  });

  test('the south-west gate is passable from the cove path', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // On the ridge path just outside the postern (gate at 8, 504), facing in through it.
    await teleport(page, -4, 507.5, 83.5);
    await holdKey(page, 'KeyW', 150);
    const p = await player(page);
    expect(p.x).toBeGreaterThan(10);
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

  test('the compound is visible from the ridge overlook', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    await teleport(page, -63, 439, 96);
    await frames(page, 4);
    const p = await player(page);
    // From eye height on the overlook to the postern and into the compound.
    for (const target of [[14, 37, 494], [60, 37, 450]]) {
      const eye = [p.x, p.y + 1.6, p.z];
      const hit = await page.evaluate(([e, t]) => window.__shadowIsland!.lineOfSight(e, t), [eye, target] as const);
      expect(hit).toBeNull();
    }
    // The overlook stands above the compound.
    expect(p.ground).toBeGreaterThan(44);
  });

  test('the freezing sea blocks the player at the coast', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // The landing-cove shingle; it shelves into deep water to the south.
    await teleport(page, -98, 714, 180);
    await page.keyboard.down('ShiftLeft');
    await holdKey(page, 'KeyW', 30);
    await page.keyboard.up('ShiftLeft');
    const p = await player(page);
    expect(p.z).toBeGreaterThan(718); // moved toward the sea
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
    // Earlier objectives (overlook, eliminate) are covered by the rifle tests: start at the infiltration step.
    await page.evaluate(() => window.__shadowIsland!.setObjective(2));
    // Inside the fence → infiltration complete.
    await teleport(page, HZ.x + 60, HZ.z + 70, 0);
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.objectives().index)).toBe(3);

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
    expect((await page.evaluate(() => window.__shadowIsland!.objectives())).index).toBe(4);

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
    await teleport(page, -98, 714, 0); // down on the cove beach, far out of sight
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

test.describe('rifle', () => {
  /** From the overlook: scope in, aim exactly at a guard's chest, click to fire, let the round land. */
  async function shoot(page: import('@playwright/test').Page, id: string): Promise<{ hit: string; guardId?: string } | null> {
    await page.evaluate((gid) => {
      const a = window.__shadowIsland!;
      a.setRifleSteady(true);
      a.scope(true, 1);
      const g = a.guardBodies().find((b) => b.id === gid)!;
      a.aimAt(g.x, g.y + 1.25, g.z);
    }, id);
    await frames(page, 2);
    await page.mouse.down({ button: 'left' });
    await frames(page, 2);
    await page.mouse.up({ button: 'left' });
    await frames(page, 20);
    return page.evaluate(() => window.__shadowIsland!.lastShot());
  }

  test('the scope shows a reticle and read-outs and hides the operative', async ({ page }) => {
    const errors = trackErrors(page);
    await bootGame(page);
    await startPlaying(page);
    await teleport(page, -63, 439, 96);
    await page.keyboard.press('KeyQ');
    await frames(page, 4);
    await expect(page.getByTestId('scope')).toBeVisible();
    await expect(page.getByTestId('scope-ammo')).toContainText('10');
    const r = await page.evaluate(() => window.__shadowIsland!.rifle());
    expect(r.scoped).toBe(true);
    expect(r.fov).toBeLessThan(20);
    // Z steps the magnification.
    await page.keyboard.press('KeyZ');
    await frames(page, 2);
    expect((await page.evaluate(() => window.__shadowIsland!.rifle())).fov).toBeLessThan(r.fov);
    await page.keyboard.press('KeyQ');
    await frames(page, 2);
    await expect(page.getByTestId('scope')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('a shot from the overlook kills the postern sentry; ammunition and reload work', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page, true);
    await teleport(page, -63, 439, 96);
    const shot = await shoot(page, 'g-sw-gate');
    expect(shot).toMatchObject({ hit: 'guard', guardId: 'g-sw-gate' });
    const body = (await page.evaluate(() => window.__shadowIsland!.guardBodies())).find((g) => g.id === 'g-sw-gate')!;
    expect(body.dead).toBe(true);
    // The kill was silent at this range: no alarm.
    expect(await page.evaluate(() => window.__shadowIsland!.alertPhase())).toBe('infiltration');
    const r = await page.evaluate(() => window.__shadowIsland!.rifle());
    expect(r.ammo).toBe(4);
    await page.keyboard.press('KeyR');
    await frames(page, 4);
    expect((await page.evaluate(() => window.__shadowIsland!.rifle())).reloading).toBe(true);
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.rifle().ammo), { timeout: 120_000 }).toBe(5);
    expect((await page.evaluate(() => window.__shadowIsland!.rifle())).reserve).toBe(9);
  });

  test('a guard who finds a body raises the alarm', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page, true);
    await teleport(page, -63, 439, 96);
    expect(await shoot(page, 'g-sw-gate')).toMatchObject({ hit: 'guard' });
    // Post another guard 8 m from the body, looking at it.
    await page.evaluate(() => window.__shadowIsland!.holdGuard('g-pads', 20, 488, 225));
    await expect
      .poll(async () => (await page.evaluate(() => window.__shadowIsland!.guardBodies())).find((g) => g.id === 'g-sw-gate')!.found, {
        timeout: 60_000,
      })
      .toBe(true);
    await frames(page, 4);
    expect(['alert', 'evasion', 'caution']).toContain(await page.evaluate(() => window.__shadowIsland!.alertPhase()));
  });

  test('mission: overlook, eliminate both targets, then infiltrate', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page, true);
    await teleport(page, -63, 439, 96);
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.objectives().index)).toBe(1);
    expect(await shoot(page, 'g-sw-gate')).toMatchObject({ hit: 'guard' });
    expect((await page.evaluate(() => window.__shadowIsland!.objectives())).index).toBe(1);
    // Pin the barracks patrol where the overlook has a clear line on it.
    await page.evaluate(() => window.__shadowIsland!.holdGuard('g-barracks', 60, 450, 270));
    await frames(page, 40);
    expect(await shoot(page, 'g-barracks')).toMatchObject({ hit: 'guard', guardId: 'g-barracks' });
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.objectives().index)).toBe(2);
    await page.evaluate(() => window.__shadowIsland!.scope(false));
    await teleport(page, HZ.x + 60, HZ.z + 70, 0);
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.objectives().index)).toBe(3);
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

  test('scope zooms in and back out with the touch buttons and a pinch, and exits', async ({ page }) => {
    await bootGame(page, 'quality=low&test=1&touch=1');
    await page.evaluate(() => window.__shadowIsland!.setAIEnabled(false));
    await page.getByTestId('start-button').tap();
    await teleport(page, -63, 439, 96);
    const fov = () => page.evaluate(() => window.__shadowIsland!.rifle().fov);
    const btn = (name: string) => page.getByRole('button', { name, exact: true });
    await expect(btn('Zoom +')).toBeHidden();
    await btn('Scope').tap();
    await expect(btn('Zoom +')).toBeVisible();
    const widest = await fov();
    await btn('Zoom +').tap();
    await btn('Zoom +').tap();
    await expect.poll(fov).toBeLessThan(widest);
    const tightest = await fov();
    // Zooming out must always be possible.
    await btn('Zoom −').tap();
    await expect.poll(fov).toBeGreaterThan(tightest);
    await btn('Zoom −').tap();
    await expect.poll(fov).toBe(widest);
    // Pinch on the look side: spread zooms in, pinch zooms out.
    const cdp = await page.context().newCDPSession(page);
    const pinch = async (from: number, to: number) => {
      const c = { x: 480, y: 170 };
      const pts = (d: number) => [{ x: c.x - d, y: c.y, id: 1 }, { x: c.x + d, y: c.y, id: 2 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pts(from)[0]!] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(from) });
      for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(from + ((to - from) * i) / 8) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await frames(page, 3);
    };
    await pinch(15, 75);
    await expect.poll(fov).toBeLessThan(widest);
    await pinch(75, 15);
    await expect.poll(fov).toBe(widest);
    // Either thumb aims while scoped (the left side is the move stick otherwise).
    for (const x0 of [520, 160]) {
      const yaw0 = await page.evaluate(() => window.__shadowIsland!.camera().yaw);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: 170, id: 1 }] });
      for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 - i * 12, y: 170, id: 1 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await frames(page, 3);
      const yaw1 = await page.evaluate(() => window.__shadowIsland!.camera().yaw);
      expect(Math.abs(yaw1 - yaw0)).toBeGreaterThan(0.02);
    }
    expect(Math.hypot((await player(page)).x + 63, (await player(page)).z - 439)).toBeLessThan(2);
    await btn('Exit').tap();
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.rifle().scoped)).toBe(false);
    await expect(btn('Jump')).toBeVisible();
  });
});
