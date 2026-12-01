# Operation Shadow Island

A third-person stealth game for desktop web browsers, set on an isolated Arctic island that holds a fortified military installation. It is built with **Three.js**, **TypeScript**, **Rapier** physics and **Vite**.

> **Status: v0.1 (foundation build).** One playable sector, the **Military Heliport**, is implemented on a full-island terrain. It has collision, patrolling guards, searchlights, cameras and a short three-objective mission. The other seven zones exist as terrain pads, roads and, for two of them, distant landmark silhouettes. See [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md) for what is planned and [ARCHITECTURE.md](ARCHITECTURE.md) for how it is built.

This is an original intellectual property. All geometry, textures and sounds are generated procedurally at runtime, so the repository contains no third-party art.

---

## Requirements

- Node.js **20 or newer** (developed on Node 22) and npm.
- A desktop browser with **WebGL 2**: current Chrome, Edge, Firefox or Safari 15+. Hardware acceleration must be enabled.

## Install & run

```bash
npm install
npm run dev          # http://localhost:5173 with hot reload
```

Open the URL and click **Begin Infiltration**. The mouse is captured (pointer lock) while you play. Press **Esc** to release it and pause.

### Controls

| Input | Action |
| --- | --- |
| W A S D / arrows | Move |
| Mouse | Look (drag with a mouse button held if pointer lock is unavailable) |
| Shift | Run (louder footsteps) |
| Ctrl or C | Crouch (quieter, harder to see) |
| Space | Jump |
| E | Interact (doors, documents) |
| Esc or P | Pause |
| H | Toggle the on-screen control guide |
| ` (backquote) or F2 | Performance overlay |
| F4 | Debug: show guard vision cones |

Crouch is also bound to **C** because browsers reserve **Ctrl+W** to close the tab, and a web page cannot block it. Bindings are defined in [`src/config/controls.ts`](src/config/controls.ts).

### URL options

Useful for testing and support:

| Parameter | Values |
| --- | --- |
| `quality` | `low`, `medium`, `high`, `ultra` (overrides the saved setting) |
| `time` | `dawn`, `overcast`, `dusk`, `night` |
| `weather` | `clear`, `snow`, `blizzard` |
| `perf` | `1` shows the performance overlay |
| `test` | `1` is automation mode: no audio, no pause when pointer lock is lost |

Example: `http://localhost:5173/?quality=medium&time=night&perf=1`

## Build

```bash
npm run typecheck    # strict TypeScript check
npm run build        # type-check + production bundle in dist/
npm run preview      # serve dist/ at http://localhost:4173
```

The bundle is split into `three`, `rapier` and game chunks, so updating the game code does not invalidate the large engine chunks in caches. Rapier's "compat" build inlines its WebAssembly, which makes it about 1.7 MB gzipped. That keeps the build free of bundler plugins; see the roadmap for the planned change to a streamed `.wasm` file.

## Testing

End-to-end tests use **Playwright** against the production build:

```bash
npm test             # builds, then runs the Playwright suite
npm run test:e2e     # runs the suite against an existing build
```

The suite (`tests/e2e/`) covers:

- booting without console errors and a populated 3D scene
- switching quality, time of day and weather at runtime
- walking, running, crouching and jumping on terrain
- collision with a hangar wall and the perimeter fence
- mouse look
- pause and resume
- the perf overlay
- the full mission flow: door, intel pickup and the three objectives
- guard patrols, and a guard detecting a player standing in plain sight

The tests run Chromium with SwiftShader (software WebGL), so they work on CI machines without a GPU. Frame rates there are very low, so the tests wait on **rendered frames** rather than wall-clock time. If browsers are not installed on your machine, run `npx playwright install chromium` once.

Automation hooks are exposed on `window.__shadowIsland` (see [`src/core/DebugApi.ts`](src/core/DebugApi.ts)) and can also be used from the browser console.

## Deployment (Vercel)

The project deploys to Vercel without extra configuration. `vercel.json` sets:

- build command: `npm run build`
- output directory: `dist`
- long-lived immutable caching for the hashed files in `/assets/*`

To deploy from the Vercel dashboard, import the repository; the Vite framework preset is detected. From the CLI, run `npx vercel` and then `npx vercel --prod`. Any static host that serves `dist/` also works. Asset URLs are relative (`base: './'`), so a sub-path works too.

## Replacing placeholder art

Every visual asset is requested by an id from [`src/assets/manifest.ts`](src/assets/manifest.ts). To use an authored model:

1. Put the GLB in `public/models/`, for example `public/models/watchtower.glb`.
2. Set the entry's `url`: `'structure.watchtower': { url: 'models/watchtower.glb', description: '…' }`.

The structure keeps its procedural colliders, searchlight anchors and doors as the gameplay contract. If the file is missing or fails to load, the game logs a warning and falls back to the procedural model. Characters follow the same pattern through the `CharacterAnimator` interface; see ARCHITECTURE.md.

## Project layout

```
src/
  config/       all tunables: world layout, zones, roads, quality, environment, controls, gameplay
  core/         Game (composition root), renderer, physics, input, events, settings, assets, perf, debug API
  world/        terrain (sampler, chunks, LOD streaming, collider), vegetation, structures/prefabs, ocean, zones
  environment/  sky dome, snowfall, fog, sun and moon lighting, time-of-day and weather application
  player/       kinematic character controller, third-person camera, player composition
  characters/   procedural skinned soldier + animator interface
  ai/           guards, state machine, perception (vision/hearing), searchlights, cameras, alert system
  gameplay/     interaction, inventory, missions, checkpoints, doors, sector setup
  ui/           HTML/CSS menus, HUD, settings, loading, diagnostics
  rendering/    procedural textures, material library, static batching, geometry helpers
  audio/        procedural Web Audio (wind, footsteps, alert stingers)
tests/e2e/      Playwright tests
```

## Known limitations (v0.1)

- **Only the Heliport sector is playable.** Collision exists only inside its 608 m × 608 m section, which invisible walls bound. The other zones are visible but not playable yet.
- **Characters are procedural placeholders:** rigid skinned primitives with procedural animation. Authored rigged models are planned.
- **Guards steer straight at their target** and have no navmesh. They collide with the world through the character controller but can get stuck behind large obstacles; when that happens they give up and resume patrol after a few seconds.
- **No combat, takedowns or hiding mechanics yet.** If a guard on alert reaches you, you are captured and the mission restarts from the last checkpoint.
- **Checkpoints are kept in memory only** and do not persist across page reloads.
- **Time of day and weather are presets**, not a continuous cycle.
- **Texture resolution is fixed at first load.** Changing quality mid-session updates everything else; reload to change texture size.
- **WebGPU is not enabled.** The custom shaders would first need porting to TSL; see the roadmap.
- **Headless/software rendering is slow.** The automated tests pass on SwiftShader, but real performance needs a GPU. Targets and how to measure them are in ARCHITECTURE.md.
