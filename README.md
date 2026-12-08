# Operation Shadow Island

A first-person stealth shooter for desktop web browsers (a third-person view is one key away), set on an isolated Arctic island that holds a fortified military installation. It is built with **Three.js**, **TypeScript**, **Rapier** physics and **Vite**.

> **Blackout and deep woods.** In the spirit of a snowy night infiltration (an original take on the genre, not a copy of any game's level), there is now far more forest. Spruce stands are about twice as tight, the island-wide density is up, and new woods run along both flanks of the valley between the ridge and the mesa, south of the mesa and down to the shore. You can cross from the ridge to the escarpment under the trees, while the sniper sight lines and the west ramp stay clear. The mission gains a sabotage step: once inside the walls, **throw the breakers on the generator by the comms mast** (prompt: *Sabotage generator*). Base power dies: searchlights, floodlights, lamps, lit windows and the Christmas lights go dark, and the generators spin down. Torches keep burning. The clunk carries, so nearby guards come to look. The blackout is saved with checkpoints. Trees roughly triple the triangle count on Medium (about 1.3 M to 2.5 M at the worst spots). Low stays near 1 M.
>
> **Christmas.** Strings of multicoloured lights (red, green, blue, amber and warm white) droop between hooks along the command post's eaves and gables, and outline the HQ's roofline, front corners and lobby canopy. They twinkle, with a slow chase running along each string. Each bulb has a soft halo in the snow, a few colour the falling flakes nearby, and they glow from dusk to dawn.
>
> **First person (default).** The game now plays as a first-person shooter. You see from the operative's eyes, with head bob, a crouch, a landing dip and a gentle FOV kick when running. A procedural suppressed rifle is held in gloved hands. It lags behind your look, bobs with your stride, drops while you sprint, kicks on each shot, works its bolt and dips for a reload. **Left mouse fires from the hip** (a little spread); right mouse or Q still raises the scope for precise shots. Movement strafes, and the body turns with the view. **V** switches to the old over-the-shoulder camera; the choice is also under Settings → Controls → View.
>
> **Sound and music (after 0.6.1).** Everything is synthesised at runtime with Web Audio, with no audio files. A light suspense score (dark D-minor pads, sparse echoing bells, a heartbeat, a ticking clock, a low ostinato and toms) leans in as the alert phase, guard detection, the scope and the capture rise, then resolves when the fortress falls. A thin whine tracks how close a guard is to spotting you. Wind follows the real gusts (rumble, whoosh and a whistle in gusts). Generators hum and radios crackle positionally. New effects: snow-crunch footsteps, positional guard footsteps, scope and zoom clicks, breath hold, a valley echo on the shot, body falls, steel doors, papers, an objective chime and new alert stingers. Settings gain a **Music volume** slider.
>
> **Trees (after 0.6.1).** The spruce forest has been rebuilt: four variants (classic, full, narrow Arctic spire and wind-thinned) with a narrow, irregular silhouette and drooping branch sprays made of crossed cards, so trees have volume from every angle. Snow lies on top of the branches only, undersides stay dark, and the far version is a jagged layered spindle instead of stacked cones.
>
> **Build 0.6.1 (cinematic Arctic blizzard).** Weather and lighting upgrade on top of the fortress map; gameplay is unchanged.
> - **Wind and gusts:** a prevailing wind wanders slowly (about ±20°). Gusts build up, hold and fade, veering the wind and nearly doubling its speed. While a gust passes, snow density rises and fog thickens by up to ~50%, then clears again. Ballistics and the scope's wind reading still use the steady weather wind, so shots stay predictable.
> - **Snow in four layers:** main falling snow, a far layer for depth, a near layer of larger soft flakes crossing the lens, and new **blowing snow** that skims and bounces along the ground. Fast flakes smear into diagonal or horizontal streaks, snow curls and lifts in the lee of buildings and towers, and turbulence grows in gusts.
> - **Searchlights light the snow:** flakes inside a beam brighten, flaring when you look up the beam, and lamps and floodlight masts light the snow around them. Beams fade with distance and fog, carry drifting snow texture rather than a solid cone, and get softer with a wider scatter halo in heavy snow. Each light sweeps at its own speed, often pauses, and sometimes checks the middle of its arc.
> - **Base lights:** soft halos on lamps and searchlight lenses spread with fog, and red tower and mast beacons blink. Halos are depth-tested and kept to a sensible size in the scope.
> - **Quality:** Low, Medium, High and Ultra scale blowing-snow particles (800 / 1600 / 2600 / 4000), motion streaks (off on Low), how many lamps light the snow (3 / 6 / 10 / 10) and beam detail (off on Low). A new **Lower quality automatically if slow** setting (on by default) drops one level if the frame rate stays below 28 fps for five seconds.
>
> **Build 0.6 (the fortress).** The game is now one small, detailed battlefield built around a single goal: break into the fortress and take it.
> - **Map:** a ~400 m island. The fortress stands on a steep-sided mesa about 20 m above the lowland. It has a concrete inner wall (120 × 100 m) with five towers and searchlights, and a chain-link outer fence 10 m beyond the wall with a security strip between them. Inside are a headquarters, the command post, barracks, a motor pool, a helipad, signals and container cover. Fences stop you but not sight or rounds.
> - **Start on the rifle:** you begin on the vantage, a rock crown on the wooded ridge across the valley, about 18 m above the mesa and 100–230 m from the walls. From there the postern sentry, the west wall patrol and several guards inside the walls are in sight.
> - **Ways in:** the **main gate** at the top of the supply road (held by two sentries); the **west postern**, reached by the ridge trail across the valley and up a ramp; and a **breach in the north wall**, reached by the shore path below the cliffs and up a ravine. All three routes were walked end to end by an automated walker.
> - **Objective:** snipe the postern sentry and the west wall patrol, get inside, **cut the power at the generator**, then **seize the command post by holding the room for 20 s**. Progress drains if you leave. The garrison is 11 guards, 4 cameras and 5 searchlights.
> - **Towards two players:** the layout defines attacker and defender spawns, the entry points and the capture point as data, and the mission uses a general `capture` objective, so a planned two-player mode (one player attacks, the other commands the fortress and its AI garrison) can reuse it. Networking is not built yet; see the roadmap.
>
> **Build 0.5 (the final mission).** A smaller, harder island built around one route, and a sniper rifle:
> - **Island:** a ~650 m sheer-sided rock. The walled base sits on a high plateau ringed by sea cliffs. The only way up is from a tiny shingle cove in the south-west: a narrow stepped gorge, a ledge path along the cliff face, and a second gorge out into dense spruce forest on Spruce Ridge, west of the base.
> - **Overlook and rifle:** from a rock shelf at the ridge's east edge (about 15–20 m above the compound) a bolt-action, suppressed rifle reaches the south-west postern and the barracks yard. It has a variable-power scope (about 5×, 10× and 17×) with a mil-dot reticle scaled to the true field of view, plus range, wind, ammunition and breath read-outs. Rounds are simulated (830 m/s, gravity, crosswind drift, travel time) and hit-tested against the world. Hold Shift to steady your breath for about 5 s, after which you shake. The magazine holds 5 rounds, with 10 in reserve, and the bolt cycles between shots.
> - **Takedowns:** a hit kills the guard, who crumples away from the shot. A miss strikes the ground or a wall and makes noise there, and the body falling makes a little more. A living guard who sees a body raises the alarm around it. Kills and ammunition persist through checkpoints.
> - **Mission:** reach the overlook → eliminate the postern sentry and the barracks patrol → enter through the postern → take the flight manifest → move north.
> - **The operative:** no longer a helmeted, goggled soldier. He is an original weathered veteran with a sculpted face, grey stubble, old scars (a stitched slash from the right brow down the cheek, a split lip, shrapnel pocks), a watch cap, a wool scarf and a faded smock. The rifle is slung on his shoulder, his arms swing free, and he walks with a slight hitch from an old leg wound. Standing still, he shifts his weight and glances around.
> - **Movement:** walking, running and crouching now follow a human gait. The heel strikes, the foot rolls flat, and the toes push off. The knee bends to clear the ground on the swing, and the hips drop and sway over the standing leg. The shoulders counter-rotate against the pelvis, and the head stays level. Joints are soft-skinned, so knees, hips, elbows and shoulders bend smoothly instead of hinging like separate blocks. Guards share the gait.
> - **Atmosphere:** the default is now a driving **Blizzard** at dusk, with a dense close-in snow layer and the base's lights glowing through it.
>
> **Build 0.4.1 (footage review and environment refinement).**
> - **The climb inland:** the cove gully now rises in stepped benches along a winding line, between knolls of exposed rock and boulder clusters, over uneven ground rather than a smooth snow ramp.
> - **Perimeter:** a locked pedestrian turnstile beside the main gate, cast-concrete towers alternating with the steel lattice towers, and a barrier chicane, sandbagged post and CCTV on the gate approach.
> - **Heliport & motor pool:** a fuel point with pumps and canopy, a fuel bowser, marked parking bays, a containerised generator, an equipment store and proper helipad edge lights.
> - **Fixes:** the south-west gate is passable again (its frame was rotated across the opening), and the footpath no longer ends in a pit at the gate.
>
> **Blacksite geography and art-direction correction.** The island has been reshaped and the installation rebuilt around a contemporary research facility:
> - **Island:** a compact, irregular rocky island ringed by cliffs, headlands and sea stacks. Moderate hills sit on the outer edges, and a broad, flat upper plateau carries the facility. There are no giant mountains.
> - **Facility:** a layered perimeter that follows the plateau contours: a reinforced concrete wall with razor wire, an outer security fence, seven guard towers with searchlights, CCTV posts and a reinforced main gatehouse. Inside are the Directorate Research Block (a large concrete government research building), the heliport compound, warehouses, vehicle sheds, a power house with stacks, a comms array, and a service road climbing from a pier with a patrol boat.
> - **Start:** you land on the shingle of a south-west cove beside your insertion craft, with the facility visible on the plateau above. A gully, a footpath and a concrete stair flight lead up to the wall.
> - **Atmosphere:** the default is now late-afternoon **Arctic Dusk** (cold blue-grey) with heavy **wind-driven snow**.
>
> **Visual-direction pass (after build 0.3).** The art direction now follows a set of reference images:
> - **Arctic Day** is the default look: pale blue haze, a cool colour grade, dark exposed rock with snow on the ledges, and crag outcrops.
> - **Night:** an aurora borealis, visible floodlight shafts, guard torch beams and ground mist.
> - **Operative:** white brush-stroke camo, quad night-vision, and a rifle held at the ready.
> - **Interiors:** pipes, cable trays, fluorescent fittings, stencilled signage, epoxy floors and steam.
> - **New set pieces:** armoured vehicles, log cabins on the insertion ridge, and yellow tarps.
>
> The references were used only as mood and quality targets; everything is built from geometry, materials and shaders.
>
> **Build 0.3 (environment detail, character quality and stealth foundation).** On top of build 0.2:
> - **Operative:** a rebuilt winter soldier with proper walk, run and crouch animation, natural turning, and head-look toward the camera.
> - **Guard patrols:** guards pause, look around and walk more naturally, and each can be configured individually.
> - **Basic stealth:** hide behind objects, in spruce branches or behind snow banks. A HUD read-out (Visible / Hidden / Unseen) and a detection meter show whether it's working.
> - **Footprints** for both the operative and the guards.
> - **Installation detail:** snow banks around structures, debris and boulders, road tyre tracks and berms, exterior building dressing, an enterable HQ lobby, more equipment and fence warning signs.
> - **Lighting:** industrial floodlights, a brighter, more readable night, and layered snowfall.
>
> **Build 0.2 (Arctic island environment).** The whole island can be explored on foot. Collision streams in around you, and the freezing sea is the only boundary. The island has mountain ranges with crags, carved valleys, a rocky coastline with cliffs and sea stacks, graded winding roads and snow-laden spruce forests. The detailed **Military Heliport** installation includes a large helipad, security gates, an HQ, a garage, trucks, floodlights, watchtowers and perimeter fencing, plus guards, searchlights, cameras and a short mission. You start on a ridge overlooking it. The other seven zones exist as terrain pads, roads and, for two of them, landmark silhouettes. See [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md) for what is planned and [ARCHITECTURE.md](ARCHITECTURE.md) for how it is built.

This is an original intellectual property. All geometry, textures and sounds are generated procedurally at runtime, so the repository contains no third-party art.

---

## Requirements

- Node.js **20 or newer** (developed on Node 22) and npm.
- A browser with **WebGL 2**: current Chrome, Edge, Firefox or Safari 15+, with hardware acceleration enabled. Desktop gives the best experience; phones and tablets get touch controls and Low quality.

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
| Right mouse or Q | Rifle scope (toggle) |
| Left mouse or F | Fire (while scoped) |
| Mouse wheel or Z | Scope magnification |
| Shift (scoped) | Hold breath (steadies the sight) |
| R | Reload |
| F4 | Debug: show guard vision cones |

**Phones and tablets.** Touch devices get on-screen controls automatically:
- **Move:** drag anywhere on the left side; a stick appears under your thumb.
- **Look:** drag on the right side.
- **Buttons:** **Run** and **Crouch** are toggles; **Jump**, **Use** (interact) and **II** (pause) are taps. **Scope** and **Reload** drive the rifle. While scoped, **Zoom −** / **Zoom +** and **Fire** appear (Jump and Use hide), a two-finger pinch on the look side also zooms out / in, a drag on either side of the screen aims, **Run** holds your breath, and **Exit** leaves the scope.

Landscape works best. Phones and tablets default to **Low** quality, which has no shadow pass. Add `?touch=1` to the URL to force the touch controls on any device.

**Stealth basics.** Guards see in a cone, and notice you in any direction within a few metres. Crouching halves how visible you are and keeps you quieter. Containers, buildings, vehicles, snow piles and banks, and spruce branches all block line of sight. The HUD at the bottom left shows **Unseen** (no guard is looking your way), **Hidden** (a guard is looking your way but cover blocks the view) or **Visible**, plus a detection meter. Guards leave footprints you can read; so do you.

Crouch is also bound to **C** because browsers reserve **Ctrl+W** to close the tab, and a web page cannot block it. Bindings are defined in [`src/config/controls.ts`](src/config/controls.ts).

### URL options

Useful for testing and support:

| Parameter | Values |
| --- | --- |
| `quality` | `low`, `medium`, `high`, `ultra` (overrides the saved setting) |
| `time` | `dusk` (Arctic Dusk, default), `day`, `dawn`, `overcast`, `night` |
| `weather` | `clear`, `snow`, `gale` (wind-driven snow, default), `blizzard` |
| `perf` | `1` shows the performance overlay |
| `test` | `1` is automation mode: no audio, no pause when pointer lock is lost |
| `audio` | `1` keeps audio on in test mode (automated audio checks) |
| `touch` | `1` forces the on-screen touch controls |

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
- collision with a barracks wall, the outer fence (which blocks movement but not sight) and the inner wall
- each way in (west postern, main gate, north wall breach) lets the player into the fortress
- clear sight lines from the vantage to the postern sentry, the west wall patrol and a guard inside the walls
- mouse look
- pause and resume
- the perf overlay
- the mission flow: getting inside, the command-post door, the optional orders pickup, and holding the room (capture fills, drains when you leave, completes the mission)
- the rifle: scope UI, a kill from the vantage with ammunition and reload, body discovery raising the alarm, and the sniping objective
- guard patrols, and a guard detecting a player standing in plain sight
- terrain collision away from the fortress, the sea boundary, collision with the HQ and a parked truck, and the enterable HQ lobby
- stealth: hiding behind a container avoids detection, stepping into the open gets you seen and detected, crouching slows detection, and footprints appear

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
  player/       kinematic character controller, first- and third-person cameras, weapon viewmodel, player composition
  characters/   procedural skinned soldier + animator interface
  ai/           guards, state machine, perception (vision/hearing), searchlights, cameras, alert system
  gameplay/     interaction, inventory, missions, checkpoints, doors, sector setup
  ui/           HTML/CSS menus, HUD, settings, loading, diagnostics
  rendering/    procedural textures, material library, static batching, geometry helpers
  audio/        procedural Web Audio: suspense score, wind and positional ambience, sound effects
tests/e2e/      Playwright tests
```

## Known limitations (v0.1)

- **Mission content covers the heliport compound.** The wider facility (perimeter, gates, research block, warehouses, dock, cove) is built with collision, and its tower searchlights, CCTV and three extra guards are active. The research block has no interior yet, and guards still steer without a navmesh.
- **Buildings, vehicles and trees are still procedural placeholders.** They use bevelled panels, layered detail, branch cards and snow-cover shading, but they are not authored art. They can be replaced per asset through the manifest.
- **Characters are procedural.** The build 0.3 soldier is far more detailed, with organic limbs, winter kit and full gait animation, Joints are soft-skinned (build 0.5.1), but there is no deforming cloth. Authored rigged models plug in through the `CharacterAnimator` interface.
- **Guards steer straight at their target** and have no navmesh. They collide with the world through the character controller but can get stuck behind large obstacles; when that happens they give up and resume patrol after a few seconds.
- **Stealth is a foundation, not the full system.** Light and shadow only affect detection through simple range factors, and there's no lean or peek, no body-hiding, no distractions, no combat and no takedowns. If a guard on alert reaches you, you're captured and restart from the last checkpoint.
- **Checkpoints are kept in memory only** and do not persist across page reloads.
- **Time of day and weather are presets**, not a continuous cycle.
- **Texture resolution is fixed at first load.** Changing quality mid-session updates everything else; reload to change texture size.
- **WebGPU is not enabled.** The custom shaders would first need porting to TSL; see the roadmap.
- **GPU frame rate has not been measured.** This build was developed and tested without a GPU, on SwiftShader software rendering at about 0.3–2 FPS, which is not representative. Measured with rendering disabled, the simulation itself (physics, AI, streaming) costs about 3.1–3.4 ms per frame while walking. Check real performance with the overlay (`` ` `` or `?perf=1`); see ARCHITECTURE.md §5.
