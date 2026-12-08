import { expect, test } from '@playwright/test';
import { bootGame, frames, holdKey, player, startPlaying, teleport, trackErrors } from './helpers';

// The fortress zone sits at the world origin, so layout coordinates are world XZ
// (see src/config/world/fortressLayout.ts). The vantage is the sniper position / spawn.
const VANTAGE = { x: -163, z: 6, facing: 90 };
/** Open ground in the security strip west of the wall, facing north along it. */
const STRIP = { x: -65, z: -20, facing: 0 };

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
    expect(structures).toEqual(expect.arrayContaining(['main-gate', 'postern', 'command-post', 'hq', 'garage', 'barracks-a', 'barracks-b',
      'tower-nw', 'tower-ne', 'tower-se', 'tower-sw', 'tower-w', 'comms-mast', 'genset', 'gate-booth']));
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
    await teleport(page, STRIP.x, STRIP.z, STRIP.facing);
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
      await teleport(page, STRIP.x, STRIP.z, STRIP.facing);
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
    await teleport(page, STRIP.x, STRIP.z, STRIP.facing);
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

  test('cannot walk through a barracks wall', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // Barracks A: centre (-32, 24), 20 m along X, so its west end wall is at x = -42.
    await teleport(page, -48, 24, 90);
    await holdKey(page, 'KeyW', 40);
    const p = await player(page);
    expect(p.x).toBeLessThan(-42);
    expect(p.x).toBeGreaterThan(-46); // actually moved up to the wall
  });

  test('the outer fence blocks the player but not the view', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // West fence line at x = -70; approach from outside heading east.
    await teleport(page, -76, -30, 90);
    await holdKey(page, 'KeyW', 30);
    const p = await player(page);
    expect(p.x).toBeLessThan(-70.1);
    expect(p.x).toBeGreaterThan(-72);
    // Chain-link: sight passes through it.
    const hit = await page.evaluate(([x, y, z]) => window.__shadowIsland!.lineOfSight([x!, y! + 1.5, z!], [-64, y! + 1.5, -30]), [p.x, p.y, p.z]);
    expect(hit).toBeNull();
  });

  test('terrain collision holds away from the fortress', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // On the shore path below the north cliffs, heading north-east along it.
    await teleport(page, -110, -70, 34);
    await holdKey(page, 'KeyW', 25);
    const p = await player(page);
    expect(p.grounded).toBe(true);
    expect(Math.abs(p.y - p.ground)).toBeLessThan(0.4);
    expect(p.z).toBeLessThan(-71);
  });

  test('the inner wall blocks the player', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // In the strip between the fence and the west wall (wall face at x ≈ -60.2).
    await teleport(page, -65, -30, 90);
    await holdKey(page, 'KeyW', 30);
    const p = await player(page);
    expect(p.x).toBeGreaterThan(-61.3); // walked up to the wall
    expect(p.x).toBeLessThan(-60.2); // but not through it
  });

  for (const entry of [
    { name: 'west postern', from: [-74, -14, 90], check: (p: { x: number; z: number }) => p.x > -54 },
    { name: 'main gate', from: [12, 64, 0], check: (p: { x: number; z: number }) => p.z < 42 },
    { name: 'north wall breach', from: [32, -63, 180], check: (p: { x: number; z: number }) => p.z > -44 },
  ] as const) {
    test(`the ${entry.name} lets the player into the fortress`, async ({ page }) => {
      await bootGame(page);
      await startPlaying(page);
      await teleport(page, entry.from[0], entry.from[1], entry.from[2]);
      await holdKey(page, 'KeyW', 120);
      expect(entry.check(await player(page))).toBe(true);
    });
  }

  test('the fortress is visible from the vantage, high above the wall', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    await teleport(page, VANTAGE.x, VANTAGE.z, VANTAGE.facing);
    await frames(page, 4);
    const p = await player(page);
    const bodies = await page.evaluate(() => window.__shadowIsland!.guardBodies());
    // The postern sentry, the west wall patrol and the command-post sentry inside the wall.
    for (const id of ['g-postern', 'g-west-strip', 'g-cmd']) {
      const g = bodies.find((b) => b.id === id)!;
      const hit = await page.evaluate(([e, t]) => window.__shadowIsland!.lineOfSight(e, t), [[p.x, p.y + 1.5, p.z], [g.x, g.y + 1.25, g.z]]);
      expect(hit, id).toBeNull();
    }
    expect(p.ground).toBeGreaterThan(46); // the mesa is at 32 m, the wall tops at ~36 m
  });

  test('dense woods flank the valley approach but leave the sight lines open', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    const counts = await page.evaluate(() => {
      const a = window.__shadowIsland!;
      return {
        north: a.trees(-128, -50, 25).length,
        south: a.trees(-126, 58, 25).length,
        sightline: a.trees(-132, 2, 14).length,
        westRamp: a.trees(-110, -14, 6).length,
      };
    });
    // Dense stands (slopes and clearings thin them): dozens of trunks in a 25 m circle.
    expect(counts.north).toBeGreaterThan(25);
    expect(counts.south).toBeGreaterThan(25);
    expect(counts.sightline).toBe(0);
    expect(counts.westRamp).toBe(0);
  });

  test('the freezing sea blocks the player at the coast', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // On the north shore path; the sea lies to the north.
    await teleport(page, 0, -110, 0);
    await page.keyboard.down('ShiftLeft');
    await holdKey(page, 'KeyW', 40);
    await page.keyboard.up('ShiftLeft');
    const p = await player(page);
    expect(p.z).toBeLessThan(-112); // moved toward the sea
    expect(p.ground).toBeGreaterThan(-1.2); // but never into deep water
  });

  test('buildings and vehicles have collision', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // HQ at (-28, -32), 13 m deep: front face at z ≈ -25.5. Walk north into its
    // solid west wing (the centre of the front is the enterable lobby).
    await teleport(page, -36, -15, 0);
    await holdKey(page, 'KeyW', 35);
    const hq = await player(page);
    expect(hq.z).toBeGreaterThan(-25.6);
    expect(hq.z).toBeLessThan(-22);
    // Truck parked at (30, 18), lying along X. Walk north into its side.
    await teleport(page, 30, 25, 0);
    await holdKey(page, 'KeyW', 25);
    const truck = await player(page);
    expect(truck.z).toBeGreaterThan(19.4);
    expect(truck.z).toBeLessThan(22);
  });

  test('the HQ lobby is enterable through its doorway', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    // Lobby doorway at x = -28 on the HQ front (z ≈ -25.5); the lobby is 5 m deep.
    await teleport(page, -28, -19, 0);
    await holdKey(page, 'KeyW', 35);
    const p = await player(page);
    expect(p.z).toBeLessThan(-26.5); // through the doorway
    expect(p.z).toBeGreaterThan(-30.6); // stopped by the lobby back wall / desk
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

  test('get inside, cut the power, open the command post, take the orders and hold the room', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    await page.evaluate(() => window.__shadowIsland!.settings({ timeOfDay: 'night' }));
    await frames(page, 2);
    // The sniping objective is covered by the rifle tests: start at "get inside".
    await page.evaluate(() => window.__shadowIsland!.setObjective(1));
    await teleport(page, 0, 10, 0);
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.objectives().index)).toBe(2);

    // Sabotage: the breaker board beside the generator blacks out the base.
    const before = await page.evaluate(() => window.__shadowIsland!.power());
    expect(before.cut).toBe(false);
    expect(before.searchlightsOn).toBeGreaterThan(0);
    expect(before.festive).toBe(1);
    const [sx, , sz] = before.breakerStand!;
    // Face the board: try the four headings until the prompt appears.
    let prompt: string | null = null;
    for (const heading of [0, 90, 180, 270]) {
      await teleport(page, sx!, sz!, heading);
      await frames(page, 2);
      prompt = await page.evaluate(() => window.__shadowIsland!.interactionPrompt());
      if (prompt === 'Sabotage generator') break;
    }
    expect(prompt).toBe('Sabotage generator');
    await page.keyboard.press('KeyE');
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.objectives().index)).toBe(3);
    const after = await page.evaluate(() => window.__shadowIsland!.power());
    expect(after).toMatchObject({ cut: true, searchlightsOn: 0, festive: 0 });
    // The blackout is part of the checkpoint: a reload keeps it, quitting resets it.
    await teleport(page, 0, 10, 0);
    await page.evaluate(() => window.__shadowIsland!.restartCheckpoint());
    await frames(page, 2);
    expect(await page.evaluate(() => window.__shadowIsland!.power())).toMatchObject({ cut: true, searchlightsOn: 0 });
    expect((await page.evaluate(() => window.__shadowIsland!.objectives())).index).toBe(3);
    // Changing settings keeps the base dark.
    await page.evaluate(() => window.__shadowIsland!.settings({ weather: 'clear' }));
    await frames(page, 2);
    expect((await page.evaluate(() => window.__shadowIsland!.power())).searchlightsOn).toBe(0);

    // Command post at (16, -30), 9 m deep: door on its south face (z ≈ -25.5).
    await teleport(page, 16, -24.2, 0);
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.interactionPrompt())).toBe('Open door');
    await page.keyboard.press('KeyE');
    await frames(page, 4);
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.interactionPrompt())).toBe('Close door');
    await holdKey(page, 'KeyW', 20);
    const inside = await player(page);
    expect(inside.z).toBeLessThan(-26);
    // The garrison orders on the desk (optional intel).
    await teleport(page, 21.3, -31.6, 0);
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.interactionPrompt())).toBe('Take garrison orders');
    await page.keyboard.press('KeyE');
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.inventory())).toContain('garrison-orders');

    // Standing in the room fills the capture; it completes the mission.
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.objectives().capturing)).toBe(true);
    await page.evaluate(() => window.__shadowIsland!.step(300, 1 / 30)); // 10 s
    const half = await page.evaluate(() => window.__shadowIsland!.objectives());
    expect(half.capture).toBeGreaterThan(0.4);
    expect(half.complete).toBe(false);
    // Stepping out drains it (at half rate).
    await teleport(page, 0, 10, 0);
    await page.evaluate(() => window.__shadowIsland!.step(60, 1 / 30));
    const drained = await page.evaluate(() => window.__shadowIsland!.objectives().capture);
    expect(drained).toBeLessThan(half.capture);
    expect(drained).toBeGreaterThan(0.3);
    await teleport(page, 20, -31, 0);
    // Keep simulating in the room until the capture completes (well under 20 s of game time).
    await expect
      .poll(() => page.evaluate(() => {
        const a = window.__shadowIsland!;
        if (a.state === 'playing') a.step(60, 1 / 30);
        return a.objectives().complete;
      }), { timeout: 120_000 })
      .toBe(true);
    await expect(page.getByTestId('result-screen')).toBeVisible();
  });
});

test.describe('stealth', () => {
  // A guard pinned in the motor pool, facing north toward a 2.6 m container (x 43–49, z 2.8–5.2).
  const setup = async (page: import('@playwright/test').Page) => {
    await bootGame(page);
    await startPlaying(page, true);
    await page.evaluate(() => {
      const a = window.__shadowIsland!;
      a.settings({ timeOfDay: 'overcast', weather: 'clear' }); // no searchlights
      a.holdGuard('g-motorpool', 46, 14, 0);
    });
  };
  const suspicion = (page: import('@playwright/test').Page) =>
    page.evaluate(() => window.__shadowIsland!.guards().find((g) => g.id === 'g-motorpool')!.suspicion);

  test('hiding behind a container avoids detection', async ({ page }) => {
    await setup(page);
    await teleport(page, 46, 0.4, 0); // directly behind the container, in the guard's view line
    await frames(page, 40);
    const s = await page.evaluate(() => window.__shadowIsland!.stealth());
    expect(s.visibility).toBe('hidden');
    expect(await suspicion(page)).toBeLessThan(0.3);
    const g = (await page.evaluate(() => window.__shadowIsland!.guards())).find((x) => x.id === 'g-motorpool')!;
    expect(g.state).toBe('patrol');
  });

  test('stepping into the open gets the player seen and detected', async ({ page }) => {
    await setup(page);
    await teleport(page, 51.5, 6, 0); // beside the container, ~9 m from the guard, in its cone
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.stealth().visibility), { timeout: 120_000 }).toBe('visible');
    await expect
      .poll(async () => (await page.evaluate(() => window.__shadowIsland!.guards())).find((g) => g.id === 'g-motorpool')!.state, {
        timeout: 180_000,
      })
      .not.toBe('patrol');
  });

  test('crouching in the open builds suspicion more slowly than standing', async ({ page }) => {
    await setup(page);
    await teleport(page, 47, 8.5, 0); // open ground in front of the container
    await frames(page, 12);
    const standing = await suspicion(page);
    await page.evaluate(() => window.__shadowIsland!.holdGuard('g-motorpool', 46, 14, 0)); // reset suspicion
    await page.keyboard.down('KeyC');
    await frames(page, 4);
    await page.evaluate(() => window.__shadowIsland!.holdGuard('g-motorpool', 46, 14, 0));
    await frames(page, 12);
    const crouched = await suspicion(page);
    await page.keyboard.up('KeyC');
    expect(standing).toBeGreaterThan(0.05);
    expect(crouched).toBeLessThan(standing * 0.8);
  });

  test('walking leaves footprints in the snow', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    await teleport(page, STRIP.x, STRIP.z, STRIP.facing);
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
    await teleport(page, -150, 150, 0); // in the south-west lowland, far out of sight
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
    // Stationary gate guard at (15, 44) facing south; stand 7 m in front, in the gate lane.
    await teleport(page, 15, 51, 0);
    await expect
      .poll(async () => (await page.evaluate(() => window.__shadowIsland!.guards())).find((g) => g.id === 'g-motorpool')!.state, {
        timeout: 90_000,
      })
      .not.toBe('patrol');
    await frames(page, 30);
    const phase = await page.evaluate(() => window.__shadowIsland!.alertPhase());
    expect(['alert', 'evasion', 'caution']).toContain(phase);
  });
});

test.describe('rifle', () => {
  /** From the vantage: scope in, aim exactly at a guard's chest, click to fire, let the round land. */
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
    await teleport(page, VANTAGE.x, VANTAGE.z, VANTAGE.facing);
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

  test('a shot from the vantage kills the postern sentry; ammunition and reload work', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page, true);
    await teleport(page, VANTAGE.x, VANTAGE.z, VANTAGE.facing);
    const shot = await shoot(page, 'g-postern');
    expect(shot).toMatchObject({ hit: 'guard', guardId: 'g-postern' });
    const body = (await page.evaluate(() => window.__shadowIsland!.guardBodies())).find((g) => g.id === 'g-postern')!;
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
    await teleport(page, VANTAGE.x, VANTAGE.z, VANTAGE.facing);
    expect(await shoot(page, 'g-postern')).toMatchObject({ hit: 'guard' });
    // Post another guard 8 m from the body, looking at it.
    await page.evaluate(() => window.__shadowIsland!.holdGuard('g-west-strip', -66, -3, 0));
    await expect
      .poll(async () => (await page.evaluate(() => window.__shadowIsland!.guardBodies())).find((g) => g.id === 'g-postern')!.found, {
        timeout: 60_000,
      })
      .toBe(true);
    await frames(page, 4);
    expect(['alert', 'evasion', 'caution']).toContain(await page.evaluate(() => window.__shadowIsland!.alertPhase()));
  });

  test('mission: snipe both targets from the vantage, then get inside', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page, true);
    await teleport(page, VANTAGE.x, VANTAGE.z, VANTAGE.facing);
    expect((await page.evaluate(() => window.__shadowIsland!.objectives())).index).toBe(0);
    expect(await shoot(page, 'g-postern')).toMatchObject({ hit: 'guard' });
    expect((await page.evaluate(() => window.__shadowIsland!.objectives())).index).toBe(0);
    // Pin the west wall patrol in the strip, in clear view of the vantage.
    await page.evaluate(() => window.__shadowIsland!.holdGuard('g-west-strip', -66, -32, 270));
    await frames(page, 40);
    expect(await shoot(page, 'g-west-strip')).toMatchObject({ hit: 'guard', guardId: 'g-west-strip' });
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.objectives().index)).toBe(1);
    await page.evaluate(() => window.__shadowIsland!.scope(false));
    await teleport(page, 0, 10, 0);
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.objectives().index)).toBe(2);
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
    await teleport(page, VANTAGE.x, VANTAGE.z, VANTAGE.facing);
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
    expect(Math.hypot((await player(page)).x - VANTAGE.x, (await player(page)).z - VANTAGE.z)).toBeLessThan(2);
    await btn('Exit').tap();
    await expect.poll(() => page.evaluate(() => window.__shadowIsland!.rifle().scoped)).toBe(false);
    await expect(btn('Jump')).toBeVisible();
  });
});

test.describe('first person', () => {
  test('first person is the default: eye-height camera, rifle in hand, V switches view', async ({ page }) => {
    const errors = trackErrors(page);
    await bootGame(page);
    await startPlaying(page);
    await teleport(page, VANTAGE.x, VANTAGE.z, VANTAGE.facing);
    await frames(page, 4);
    expect(await page.evaluate(() => window.__shadowIsland!.view())).toEqual({ mode: 'first', viewModel: true });
    const p = await player(page);
    const c = await page.evaluate(() => window.__shadowIsland!.camera());
    expect(Math.hypot(c.x - p.x, c.z - p.z)).toBeLessThan(0.2);
    expect(c.y - p.y).toBeGreaterThan(1.4);
    expect(c.y - p.y).toBeLessThan(1.75);
    // Strafing keeps the view: the body turns with the camera, not the movement.
    await holdKey(page, 'KeyD', 20);
    const after = await page.evaluate(() => window.__shadowIsland!.camera());
    expect(after.yaw).toBeCloseTo(c.yaw, 3);
    // Scoping hides the rifle model; unscoping brings it back.
    await page.keyboard.press('KeyQ');
    await frames(page, 3);
    expect((await page.evaluate(() => window.__shadowIsland!.view())).viewModel).toBe(false);
    await page.keyboard.press('KeyQ');
    await frames(page, 3);
    expect((await page.evaluate(() => window.__shadowIsland!.view())).viewModel).toBe(true);
    // V: over-the-shoulder camera behind the operative.
    await page.keyboard.press('KeyV');
    await frames(page, 30);
    expect(await page.evaluate(() => window.__shadowIsland!.view())).toEqual({ mode: 'third', viewModel: false });
    const p2 = await player(page);
    const c2 = await page.evaluate(() => window.__shadowIsland!.camera());
    expect(Math.hypot(c2.x - p2.x, c2.z - p2.z)).toBeGreaterThan(1.5);
    await page.keyboard.press('KeyV');
    await frames(page, 3);
    expect((await page.evaluate(() => window.__shadowIsland!.view())).mode).toBe('first');
    expect(errors).toEqual([]);
  });

  test('hip fire works without the scope in first person', async ({ page }) => {
    await bootGame(page);
    await startPlaying(page);
    await teleport(page, VANTAGE.x, VANTAGE.z, VANTAGE.facing);
    const before = await page.evaluate(() => window.__shadowIsland!.rifle());
    await page.mouse.down({ button: 'left' });
    await frames(page, 2);
    await page.mouse.up({ button: 'left' });
    await frames(page, 20);
    const after = await page.evaluate(() => window.__shadowIsland!.rifle());
    expect(after.scoped).toBe(false);
    expect(after.ammo).toBe(before.ammo - 1);
    expect(after.shots).toBe(before.shots + 1);
  });
});

test('Christmas lights are strung on the command post and HQ', async ({ page }) => {
  const errors = trackErrors(page);
  await bootGame(page);
  expect(await page.evaluate(() => window.__shadowIsland!.festiveBulbs())).toBeGreaterThan(200);
  expect(await page.evaluate(() => window.__shadowIsland!.sceneStats())).toBeTruthy();
  expect(errors).toEqual([]);
});

test('a NaN pixel does not blank the screen (bloom input is sanitised)', async ({ page }) => {
  await bootGame(page, 'quality=high&test=1');
  await startPlaying(page);
  await teleport(page, -8, 20, 75);
  await page.evaluate(() => window.__shadowIsland!.injectNaN(true));
  await frames(page, 4);
  const shot = (await page.screenshot({ type: 'png' })).toString('base64');
  // Average brightness of the frame, decoded in the page.
  const mean = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 90;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0, 160, 90);
    const d = g.getImageData(0, 0, 160, 90).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i]! + d[i + 1]! + d[i + 2]!;
    return sum / (d.length / 4) / 3;
  }, shot);
  expect(mean).toBeGreaterThan(60);
  await page.evaluate(() => window.__shadowIsland!.injectNaN(false));
});
