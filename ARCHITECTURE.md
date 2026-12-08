# Architecture

This document describes how Operation Shadow Island is structured, the main decisions behind it, and where to extend it. Status labels used throughout:

- **Implemented**: works in v0.1.
- **Placeholder**: works, but is meant to be replaced, usually by authored art.
- **Planned**: an interface or hook exists, but there is no behaviour yet.

---

## 1. Principles

1. **Configuration drives content.** World size, terrain shape, zones, roads, structure placement, patrol routes, sensors, tuning values, quality presets, environment presets and key bindings all live in `src/config/`. Systems contain no layout data.
2. **One source of truth for the ground.** `TerrainHeightSampler.heightAt(x, z)` defines the island. Render meshes, the physics heightfield, vegetation, structures, AI spawn points and the camera's ground clamp all sample it, so they cannot drift apart.
3. **Systems communicate through events.** A typed `EventBus<GameEvents>` carries noise, objectives, alert phases, interaction prompts and similar signals. For example, the HUD never queries the AI.
4. **Composition root.** `core/Game.ts` creates every system, injects dependencies through constructors, owns the state machine and fixes the per-frame update order. No system reaches into another through the `Game`.
5. **Procedural now, authored later.** Every placeholder sits behind an interface or registry: prefab builders with the asset manifest, `CharacterAnimator`, and the height-sampler contract. Authored assets slot in without changes to gameplay code.
6. **Performance by construction.** The design uses instancing, static batching, merged far terrain, shared materials, a GPU-side snow simulation, time-sliced streaming, and no per-lamp real-time lights.

## 2. Runtime overview

```
main.ts ── Game.init()
            ├─ RenderPipeline (WebGL2 renderer, tone mapping, shadows, post FX)
            ├─ PhysicsWorld (Rapier WASM)
            ├─ MaterialLibrary (procedural PBR textures, shared materials)
            ├─ World
            │    ├─ TerrainHeightSampler ← island / zones / roads config
            │    ├─ TerrainSystem (chunks · 3 LODs · far super-chunks · streaming queue)
            │    ├─ Section collider (Rapier heightfield + boundary walls)
            │    ├─ VegetationSystem (instanced cells, LOD, trunk colliders)
            │    ├─ Ocean (+ instanced sea ice)
            │    └─ ZoneManager → StructureZoneProviders → StructureBuilder → prefabs → StaticBatcher
            ├─ AtmosphereSystem (sky dome, fog, sun/moon, hemisphere, PMREM env, Snowfall)
            ├─ Player (PlayerController [Rapier KCC] + skinned soldier + FirstPersonCamera / ThirdPersonCamera + WeaponViewModel)
            ├─ AISystem (Guards [FSM + sensors + KCC], Searchlights, SecurityCameras, alert phase)
            ├─ Gameplay (InteractionSystem, Inventory, MissionSystem, CheckpointSystem, FortressSector)
            ├─ AudioManager (procedural Web Audio)
            └─ UIManager (loading, menu, pause, settings, HUD, result, perf overlay)
```

### Game states

`boot → loading → menu ⇄ playing ⇄ paused`, plus `failed` (captured), `complete` (mission done) and `error`. While in the menu, the world keeps simulating behind a slow cinematic orbit camera, and guards patrol with no visible target.

### Per-frame order (`Game.frame`, while playing)

1. Global input: pause, overlays, debug toggles.
2. Mouse → camera yaw/pitch (scaled by the scope's field of view while scoped).
3. `Player.update` turns input into a move intent, runs Rapier's character controller, emits footstep noise and animates. Movement is locked while scoped.
4. `AISystem.update` updates searchlights, cameras, guard perception, the guard FSMs and the alert phase.
5. `PhysicsWorld.step`, which commits the kinematic bodies and refreshes scene queries.
5b. Rifle input (scope, zoom, reload, fire) and `SniperRifle.update`: breath, sway and cycle timers, and the flight of in-air rounds, ray-tested in 5 ms steps against `GROUPS.shotQuery` (static and guards).
6. Interactions, mission checks, sector (doors and pickups).
7. First-person camera (default) or third-person camera with collision against the world, or the scope camera at the operative's eye along the swaying sight line.
8. World streaming (terrain LOD queue, vegetation cells, ocean, zone tracking).
9. Atmosphere (sky, shadow frustum follow, snow).
10. Audio, HUD, render, performance sample.

The frame delta is clamped to 120 ms. Everything simulated is kinematic, so a variable time step is stable. A fixed step with interpolation would be needed once dynamic rigid bodies are added; that is on the roadmap.

## 3. Coordinate system & world configuration

- Units are metres. **+X is east, −Z is north, +Y is up.** Sea level is `y = 0`, and the origin is the island centre.
- Compass headings in config (`rotation`, `facing`) are in degrees clockwise from north. In code they become `rotation.y = −heading`, and an object's forward direction is local −Z.
- `config/world/island.ts` sets the seed, a 1,408 m half-extent (the generated area), the coast radius and noise, the sea floor, hill, valley, coast, sea-stack and mountain parameters. It also sets the terrain chunk size (128 m), LOD segments (64/16/8, i.e. 2 m/8 m/16 m) and LOD distances. `COLLISION_STREAMING` sets the tile size (aligned to the 2 m LOD0 grid), load and unload radii, the wade depth and the pinned areas.
- `config/world/island.ts` describes the island. In **outline mode** (the Blacksite layout) the coastline is a polygon. `TerrainHeightSampler.coastDistance` gives a warped signed distance to it, which drives the cliff, beach and shallows profile and the sea stacks. The config also holds rim `mountains`, a `plateau` polygon blended to a fixed height, `beaches`, concave `gullies` (beach to plateau, eased so the sight line stays open), `forestDensity` and the island `centre` used for the sea-ice ring.
- Build 0.6 adds `crowns` to the island config: small raised tops that guarantee a height (the sniper vantage). Road and path grading keeps each endpoint at its natural height, so a trail can start on a crown.
- `config/world/zones.ts` defines the zones: `fortress` (at the world origin, so its layout coordinates are world coordinates) and `vantage`. Each has a centre, a flattened pad (radius, height, falloff), a boundary radius and a **status**.
- `config/world/fortressLayout.ts` holds the whole battlefield. It defines the `WALL` polygon, the derived `OUTER_FENCE`, `TOWERS`, and `ENTRY_POINTS` (gaps in both the wall and the fence). It also defines the `VANTAGE`, the sight-line clearings, the `COMMAND_POST` and `CAPTURE_POINT`, the attacker and defender `SPAWNS`, every structure, the garrison (`FORTRESS_GUARDS`), searchlights and cameras. Segment prefabs (`perimeterWall`, `fence`) take `toX/toZ` endpoints and follow the ground. Fence colliders are in the `BARRIER` collision group: they block bodies but not AI sight, rifle rounds or the camera.
- `config/world/layoutTypes.ts` holds the layout data types (structure, guard, searchlight and camera placements).
- `config/world/roads.ts` holds road polylines (width, kind). The terrain flattens across each road to its centre-line height and paints the surface.

Changing any of these reshapes the world with no system changes. For example, moving a zone's `x/z` moves its pad, which changes the roads leading to it, the vegetation clearing and its content.

## 4. Systems

### Core (`src/core`)

| Module | Responsibility |
| --- | --- |
| `Game` | Composition root, loading sequence with progress, state machine, frame order, settings application, checkpoint save/restore. |
| `RenderPipeline` (sanitize pass) | Some GPUs return NaN or infinity from undefined shader maths (`pow` of a negative number, `smoothstep` with reversed edges, `normalize` of zero). Bloom's blur spreads even one such pixel over the whole screen, which blanks the view whenever the source is on screen. The sanitize pass zeroes non-finite pixels and caps HDR values right after the scene render. `probeHdr()` (debug) scans a float render of the scene for bad values, and `injectNaN()` is the regression test hook. Custom shaders avoid those undefined operations: `pow` bases are clamped, and reversed `smoothstep` calls are written as `1 - smoothstep(lo, hi, x)`. |
| `RenderPipeline` | Creates the WebGL2 context, with a friendly error if it is unavailable. Handles sRGB output, ACES tone mapping, PCF shadows, the quality-dependent composer (MSAA render target, a sanitize pass, optional GTAO, bloom, output, cinematic grade/vignette/grain), resize, and shader pre-compilation (`compileAsync`). `backend` is reserved for WebGPU. |
| `PhysicsWorld` | Rapier init and stepping. Registers static boxes, cylinders and the heightfield. Raycasts and line-of-sight checks. Collision groups (STATIC, PLAYER, GUARD, TRIGGER). |
| `InputManager` | Maps keys to actions using `KeyboardEvent.code`, so it is layout independent. Tracks held keys and edge presses, accumulates mouse deltas, handles pointer lock with `unadjustedMovement`, and falls back to drag-look. Supports injected input for tests. |
| `EventBus` / `GameEvents` | Typed pub/sub plus the shared event contracts. |
| `Settings` | Validated, persisted (localStorage) player settings with device-based default quality. |
| `AssetManager` + `assets/manifest.ts` | Resolves an asset id to a GLB, cached and with error handling, or to a registered procedural fallback. |
| `PerformanceMonitor` | FPS, frame time, worst frame, draw calls, triangles, memory, plus custom counters (chunks, trees, colliders, AI). |
| `DebugApi` | `window.__shadowIsland` automation and diagnostics hooks. |

### World (`src/world`)

- **TerrainHeightSampler (implemented).** The island is built in layers, each controlled by `island.ts`:
  1. A domain-warped coastline over a radial island mask.
  2. Coast character that varies along the shore between beaches and **cliffs** (a sharper land-to-sea transition), with ridged **rocky shore** detail and offshore **sea stacks**.
  3. A base plateau with fBm hills.
  4. **Ridged, domain-warped mountain ranges** with mid-frequency **crag** detail.
  5. Meandering carved **valleys** that open into inlets where they reach the coast.
  6. Zone pads, and **graded roads**: control points become Catmull-Rom splines sampled every 6 m, the longitudinal profile is smoothed (cut and fill) and limited to an 11% grade in both directions, and the result is indexed in a 64 m spatial hash for fast queries.
  7. Snow-drift detail, suppressed on built surfaces.

  `surfaceAt()` classifies the ground as snow, road, pad, rock or shore. To replace the sampler with an authored heightmap, implement `sample` from image data.
- **TerrainSystem (implemented).** Square chunks, each with up to three LOD meshes built lazily from the sampler in world space, with borders sampled for seamless normals and skirts hiding LOD cracks. A priority queue builds the nearest chunks first under a per-frame time budget of 3 ms, and evicts high-detail meshes far out of range. When every chunk in a 4 × 4 block wants the lowest LOD, the block renders as one merged mesh, which cut about 90 visible far draw calls to about 10. This "desired state by distance + budgeted queue" pattern is the **world streaming** foundation.
- **TerrainMaterial.** A `MeshStandardMaterial` extended through `onBeforeCompile`. Vertex colours paint snow, roads, pads and shore. World-space snow detail and normal maps are applied, and tri-planar rock is blended in by a per-vertex slope weight (`aRock`).
- **TerrainColliderStreamer.** Rapier heightfield tiles (128 m, 2 m cells, which is the LOD0 grid, so collision equals the visuals) are built around the player within 230 m and released beyond 400 m, under a time budget per frame. `ensureAround` builds synchronously for teleports and checkpoint restores. Areas with AI are **pinned** (the Heliport). There are **no square boundary walls**: the sea is the boundary, and the player cannot move into water deeper than 1.1 m (`World.isImpassable`). Rapier's heightfield layout was verified empirically as column-major, `index = zIndex + xIndex·(rows+1)`.
- **VegetationSystem (implemented).** The island is split into 256 m cells, populated deterministically on demand with jittered-grid scattering filtered by forest-density noise, altitude, slope, roads, pads and clearings. Each cell has a far-LOD `InstancedMesh` per variant. **Per-tree LOD**: trees within the quality's detail radius are promoted into shared full-detail instanced meshes and zero-scaled in their cell's far mesh. `TreeFactory.createPineGeometry` builds four Arctic-spruce variants (classic, full, narrow spire, wind-thinned) from a per-variant shape: crown radius profile, crown base, whorl count, gaps and droop. **Full detail** is whorls of branch sprays: each branch is a pair of crossed, drooping alpha cards (one flat, one rolled about the branch), so it has volume from any angle. Some branches get an extra inner spray, and a small near-black inner mass stops you seeing through the crown. The needle texture has no snow: `patchSpruceCards` lays a separate snow-clump texture only on upward-facing card sides, scaled by the global snow cover, so undersides stay dark. **Far LOD** is a jagged "sawtooth" spindle (each whorl flares out and down, with angular noise and snow on the ledges). Instances get a slight random lean. The near set is rebuilt every 6 m of movement. Wind sway and per-instance tint are shared by both LODs. Trunk and boulder colliders are created for every built cell.
- **Installation detail (build 0.3).**
  - `SnowBanks.ts` generates wind-blown banks around each structure's footprint, on configurable sides per type so entrances stay clear. Taller banks are also occluders.
  - `Debris.ts` scatters tyres, drums, pallets, cable reels, tarps, rocks and plowed snow piles inside the fence, and snow-capped boulder fields outside it. Every candidate is validated against existing colliders (Rapier shape overlap), guard routes, pads and gate lanes.
  - `prefabs/details.ts` (`dressBuilding`) adds wall-pack lights with light pools, louvres, a duct run to a rooftop air handler, vent stacks, down-pipes and a bracketed pipe run, an electrical cabinet with conduit, and a roof ladder.
  - The HQ has an enterable glazed **lobby** (reception desk, bench, notice board, interior door).
  - New `prefabs/equipment.ts`: sandbag emplacements, snowmobiles, a light-tower trailer, arctic tents and ammunition crates. The fence has warning signs.
- **Terrain surface (build 0.3).**
  - **Roads:** chunks carry a per-vertex `aRoad` (distance from the centre line, half-width), so the fragment shader draws icy, compacted tyre tracks per lane and bright ploughed berms. The berms also exist in the height function, so collision matches.
  - **Snow:** a second rotated normal sample de-tiles the snow, wind-aligned sastrugi ripples cover open snow, and sparse ice glints twinkle as the camera moves (dimmed at night).
  - **Ground:** a mid-scale drift term makes open ground uneven.
- **Snow cover (`rendering/SnowCover.ts`).** A shared shader patch on all exterior structure and vehicle materials. Upward-facing surfaces (world-space geometric normal) accumulate patchy snow, with a light frost on vertical faces, driven by a global amount set from the weather. Interior furniture uses unpatched materials.
- **Structures (implemented, placeholder art).** `StructureBuilder` places prefabs from config at terrain height and registers colliders, anchors and doors. `PrefabKit` provides stacking helpers, world-scaled UVs, collider specs, anchors and dynamic flags. `prefabs/*` hold the procedural builders, and `PREFAB_REGISTRY` maps each structure type to a builder plus an optional authored asset id. After a zone is built, **`StaticBatcher`** merges every non-dynamic mesh by material, shadow flags and attribute layout. The Heliport goes from about 2,765 meshes to about 37 draw calls.
- **ZoneManager.** Tracks the player's zone (the HUD announces it) and owns the `ZoneContentProvider`s. All zones (heliport, island-wide perimeter, research, comms, dock, cove) are built with physics at start-up. Load and unload by distance is a policy change inside `ZoneManager`; providers already expose `load` and optional `unload`.
- **Ocean.** A PBR plane with two scrolling normal layers that reflects the sky environment, plus instanced sea-ice floes. The terrain shader adds an animated surf and shore-ice band at the waterline.
- **Heliport installation prefabs** (`prefabs/installation.ts`): 6×6 trucks (cargo with canvas tilt, or fuel tanker), security gates with pillar floodlights, a gantry sign and a parked sliding gate, 14 m floodlight masts, a two-storey HQ (stair tower, parapet, roof plant, canopy), a three-bay garage with an open bay, a 30 m heavy-lift pad, and a satellite dish. They use bevelled `RoundedBoxGeometry` from three's addons, so no new dependency.

### Environment (`src/environment`)

`AtmosphereSystem` applies a **time-of-day preset** (sun elevation and azimuth, colours, intensities, sky gradient, fog, exposure, whether artificial lights are on, a perception multiplier) and a **weather preset** (snow amount, fall speed, wind, fog multiplier, perception multiplier). It owns:

- `SkyDome`: a gradient shader with sun glow, a procedural **cloud deck** (cover set by weather) and stars. It also serves as the PMREM source for image-based lighting.
- `DistantLandscape`: two rings of jagged, snow-capped mountain silhouettes at 3.3 km and 5.2 km, with aerial-perspective haze matched to the horizon. This gives layered depth beyond the island for a few hundred triangles.
- Directional sun or moon with a shadow frustum that follows the player, snapped to texels, plus hemisphere fill and `FogExp2`.
- `Snowfall`: up to 16k GPU-animated points that wrap around the camera. The CPU only updates uniforms.
- Wind, which feeds tree sway, snow drift and the audio gusts.

**Visual-direction pass.**
- **Arctic Day:** the new default preset.
- **Per-preset parameters:** `aurora` (a sky-shader curtain layer), `mist` (`environment/GroundMist.ts`: terrain-hugging cylindrical billboards around the camera with soft bases, near and far fades and wind drift) and a split-tone `gradeHighlight`/`gradeShadow` applied in the cinematic grade pass.
- **Terrain rock:** exposed on steep faces, wind-scoured patches, ridges and alpine ground, with tri-planar weighting, a cold granite tone, rock-normal relief and snow held on upward ledges. `createCragGeometry` adds faceted outcrops scattered per vegetation cell, with collision.
- **Light shafts:** `MaterialLibrary.lightCone()` is a shared additive shaft for floodlights, lamps, gate lights and the light tower, toggled with the artificial lights. Guards carry rifle-mounted torch beams on the new `CharacterVisual.muzzle` anchor.
- **Interiors and steam:** `industrialInterior()` adds epoxy floors, a flanged pipe run with a valve, a cable tray, fluorescent fittings and `MaterialLibrary.stencil()` signage. `environment/Steam.ts` runs steam and smoke emitters from `steam*`/`smoke*` prefab anchors, fully on the GPU.
- **New prefabs:** an 8×8 APC (`buildApc`) and a log cabin (`buildCabin`).

**Configurable lighting (build 0.3).** Each time-of-day preset also sets `industrialLight` (floodlight intensity) and `snowBrightness`. `QualityPreset.industrialLights` sets how many floodlight masts and light towers get real shadowless spotlights (Low 0, Medium 2, High 4, Ultra 6); the rest use emissive heads plus light-pool decals. The night preset is brighter and more readable. Snowfall uses two GPU layers: a dense near layer, and a large, sparse far layer with bigger flakes that fade into the fog, so snow reads at different distances.

**Day/night architecture:** the presets are the keyframes, so a continuous cycle only needs to interpolate preset values over a clock and call the same apply path (planned). Toggling artificial lights switches emissive windows and lamps, lamp light pools and searchlights.

**Blizzard and weather (build 0.6.1).**
- `WindSystem` (owned by `AtmosphereSystem`): prevailing wind (wandering direction, lulls) plus gust events with attack, hold and decay envelopes, using a seeded PRNG. `windNow` (with gusts) drives snow, mist, steam and beams. `windVector` (steady) drives rifle drift and the scope readout. The base fog density is scaled by gust strength each frame.
- `Snowfall` layers: wind and fall displacement are integrated on the CPU into one offset uniform, so changing wind never makes flakes jump. Per-flake speed multipliers are multiples of 1/8, so the offset wraps at 8× the box without a seam. The vertex shader adds flutter, gust turbulence, up to 6 eddies (nearest `World.windObstacles`, centred downwind), screen-space motion streaks (point sprite stretched along projected velocity) and zoom-aware sizing. The ground layer (`ground: true`) follows terrain heights from a 24×24 float texture resampled around the camera.
- `SnowLighting`: shared uniforms (up to 6 beams and 10 lamps) for every snow layer; per flake, lighting from beam cones (with a forward-scatter phase) and nearest lamps.
- `Searchlight`: a sweep state machine (targets, eased speed, pauses, pitch shifts). Beam shaders share uniforms (fog, heaviness, snow drift) via `Searchlight.updateAtmosphere`, with value-noise snow texture and a wide halo cone when `quality.beamDetail` is on.
- `LightGlows`: one instanced additive billboard per lamp bulb, red beacon (both collected by `World` before static batching) and searchlight lens. Halos spread with fog, lenses flare with view angle, beacons blink.
- `Game.updateAutoQuality`: steps quality down one level after 5 s below 28 fps (setting `autoQuality`, off in test mode).

### Player (`src/player`, `src/characters`)

- `PlayerController`: Rapier `KinematicCharacterController` on a capsule. It handles the slope climb and slide limits, auto-step (0.42 m), snap-to-ground, sliding along walls, a jump, and crouching that resizes the capsule and checks headroom before standing. Velocity into walls is cancelled so the player does not stick.
- Power (`Game.applyLights` / `setPowerCut`, `BreakerBoard` in `SectorSetup`): electric lighting is `artificialLights && !powerCut`. It drives the material emissives, searchlights, light glows, industrial spotlights, snow lamps, Christmas lights and the guards' lamp sight boost. Torches only follow the time of day. The breaker board (anchors `breaker` / `breakerStand` on the genset prefab) is a one-shot interactable and the target of the mission's `cut-power` objective. Its state goes into checkpoints through `FortressSector.consumed()`. Throwing it plays `AudioManager.powerDown`, spins the generator voices down (`Ambience.setGenerators`) and emits a 26 m noise event.
- Forest density: `VegetationSystem` places trees on a 4.6 m grid. Its acceptance odds are scaled by `(4.6 / 6.5)²`, so `forestDensity` keeps its old meaning per area while dense `forests` (config in `island.ts`) can pack about twice as tight.
- `FestiveLights` (`src/environment`): Christmas light strings defined per building in local space (`FESTIVE_BUILDINGS`: command post and HQ), placed through each structure's root transform. Bulbs are spaced about 0.42 m apart, droop between hooks, and use one `InstancedMesh` whose HDR instance colours twinkle and chase (bloom picks them up). A `LineSegments` wire links them. Every bulb is a `LightGlows` source with `dynamicColor` so its halo breathes with it, and the long runs add coloured snow lamps. The level follows `artificialLights`.
- `FirstPersonCamera` (default view, setting `cameraMode`, key V): the camera sits at eye height (1.6 m standing, 1.12 m crouched, the same as the rifle's sight line, so scoping in does not jump). It shares yaw, pitch, sensitivity and invert-Y with the orbit camera, and adds a gait-synced head bob and roll, a landing dip, a crouch blend, vertical smoothing over steps and a running FOV kick. In first person the player body is hidden, movement strafes, and `MoveIntent.faceYaw` keeps the body facing the view (so AI and footprints stay consistent).
- `WeaponViewModel`: a procedural suppressed bolt-action rifle in gloved hands, parented to the camera (the camera is added to the scene for this). It shows look lag, step bob, a sprint-lowered pose, shot kick with a brief muzzle flash, a bolt-cycle roll and a reload dip. It is hidden while scoped and in third person. Left mouse fires from the hip in first person (spread `HIP_SPREAD`, 0.012 rad); the scope still gives the precise, steadied shot.
- `ThirdPersonCamera`: orbit camera with yaw and pitch, a shoulder offset, stance- and run-dependent distance and FOV, and two physics raycasts (pivot to shoulder, shoulder to camera). Pull-in is instant and ease-out is smooth, and the camera is clamped above terrain.
- `Player`: composes the above with input, footstep timing per gait and surface, noise events, and landing noise.
- `ProceduralSoldier` (**placeholder, build 0.3 quality**).
  - **Skeleton:** 15 bones (hips, lower and upper spine, neck, head, shoulders, elbows, thighs, knees, feet).
  - **Body and kit:** tapered lathe limbs, a parka with a flared hem and collar, a covered helmet, goggles, a chest rig and pouches, knee pads, shaped boots, a patrol pack with a sleeping mat and a slung carbine (operative) or a held rifle (guard).
  - **Rendering:** collapsed into a `SkinnedMesh` per material with rigid weights, about 9 draw calls per soldier.
  - **Animation:** distance-driven walk, run and crouch cycles (no foot sliding), with swing-phase knee flex, ankle roll and toe-off, pelvis bob, sway and twist, counter-rotating shoulders, leaning into turns (from `turnRate`), breathing and weight shift, and head-look (`lookYaw`, toward the camera view for the player and the scan direction for guards).
  - **Operative (build 0.5):** an original weathered veteran rather than a helmeted soldier. `VeteranHead.ts` sculpts the head from a displaced sphere (brow, sockets, crooked nose, cheekbones, square jaw) and paints a procedural skin map (weathered skin, grey stubble, heavy brows, crow's feet, stitched scars). He wears a watch cap, a scarf, a faded smock and fingerless gloves, and carries a bolt-action scoped rifle slung muzzle-up. The animator's `veteran` profile gives him a rounded posture, deeper breathing, a free arm swing, a shortened right stride with a hitch, and idle weight shifts and glances.
  - **Replacement:** an authored rigged GLB implements the same `CharacterAnimator` interface with an `AnimationMixer`.
- Natural rotation: `PLAYER_CONFIG.maxTurnRate` caps body turn speed. While running with an idle mouse, the camera eases in behind the operative (`CAMERA_CONFIG.autoFollow*`).

### AI (`src/ai`) — implemented foundation

- **Perception.** `VisionSensor` checks a main cone, close peripheral awareness and an all-round `detectionRadius`, then raycasts line of sight to three silhouette points (head, chest, feet) against static geometry **and vision occluders**. The result reports `inCone` (in view, whether or not covered) so cover can be shown to the player. `VisionSensor.concealmentProvider` is the extension point for light and shadow, camouflage and similar factors. Strength depends on distance, exposure, stance (crouching halves it, running raises it) and whether the target is in peripheral view. `HearingSensor` compares distance with the noise radius, scaled by weather.
- **Guard.** A kinematic capsule moved by a shared Rapier character controller, with patrol routes (`loop`, `pingpong`, `stationary`). Build 0.3 makes the movement natural: speed ramps (`AI_CONFIG.patrol.acceleration`), guards turn on the spot before setting off on a sharply different heading, round off waypoints that have no scripted wait (`cornerLookAhead`), pause at random at waypoints and mid-route, turn their body to look over a shoulder, and glance around while walking. Each guard can be tuned in the layout with `walkSpeed`, `pauseChance` and `perception` (`range`, `fovDeg`, `detectionRadius`). Guards also have stuck detection, a `?`/`!` indicator and an optional vision-cone debug mesh (F4).
- **Guard FSM** (`StateMachine` + `GuardStates`): `patrol → suspicious → investigating → alert → searching → returning → patrol`. Suspicion builds from sight; noise and alarms inject stimuli.
- **Searchlight.** Sweeps its arc and renders an additive beam cone plus a ground spot. It uses a narrow `VisionSensor`, tracks the player once acquired and raises the alarm. A real `SpotLight` is used only on medium quality and above. **SecurityCamera** sweeps, fills a detection meter and raises the alarm, with an LED state.
- **AISystem.** Distributes noise and broadcasts alarms to nearby guards. Searchlight and lamp light boost the guards' sight. It runs the compound-wide **alert phase** (`infiltration → alert → evasion (30 s) → caution (40 s) → infiltration`) and detects capture.

### Stealth foundation (build 0.3)

- **Vision occluders**: the `COLLISION_GROUPS.OCCLUDER` group holds sensor colliders that block AI line-of-sight rays but nothing physical; the player, guards and camera all pass through. They come from spruce canopies (one per tree), larger snow banks, and plowed snow piles (which are also solid). Line of sight steps out of an occluder that contains the ray origin, so a guard brushing past a tree isn't blinded.
- **Cover** is anything static: buildings, containers, vehicles, crates, piles, boulders and fences. Crouching lowers the silhouette points and halves visibility strength.
- **Feedback**: `AISystem.stealthStatus()` returns `visible`, `hidden` or `unseen` plus the highest guard suspicion. The HUD shows a coloured status and a detection meter.
- **Footprints** (`environment/Footprints.ts`): one instanced decal mesh with a 900-print ring buffer. Prints align to the terrain slope and fade out in the shader by age. The player stamps a print on each footstep; guards stamp them by distance walked (`AISystem.onGuardStep`).

### Gameplay (`src/gameplay`)

- `InteractionSystem`: register `Interactable`s; it picks the best target by range and facing, publishes the prompt and triggers it on E.
- `DoorController`: hinged door animation that swaps its collider in and out, and refuses to close on an occupant.
- `Inventory`: item list with change events.
- `SniperRifle`: scope state, zoom levels, sway, breath hold and recoil, magazine and reload, and simulated rounds (gravity, crosswind from the atmosphere's wind vector, flight time). A hit on a guard's capsule calls `Guard.kill`, which plays the fall and disables the collider, and emits `guard:killed`; a miss emits `noise` at the impact. `AISystem` skips dead guards and has living guards spot bodies (range, cone and line of sight), which emits `guard:bodyFound` and raises the alarm.
- `MissionSystem`: ordered objective definitions (`reach` an area, `collect` an item, `interact` with a target, `eliminate` a set of guards), data-driven from `missions/*.ts`. Each completed objective requests a checkpoint.
- `CheckpointSystem`: in-memory snapshot of player transform, objective index, inventory, consumed pickups, kills (bodies are laid back down on reload) and ammunition. Restore resets the AI.
- `FortressSector`: instantiates guards, searchlights, cameras, doors and the intel pickup from layout config.
- `MissionSystem` objective kinds: `reach`, `collect`, `interact`, `eliminate` and `capture`. A `capture` objective fills while the player is in its area and drains at half rate outside it.

### UI (`src/ui`)

Plain DOM and CSS, with no framework. It includes the loading screen with real progress, a main menu over the live 3D scene, pause (with objectives, inventory and controls), settings (quality, time of day, weather, FOV, sensitivity, invert Y, master and music volume, overlays), and a HUD (objectives, compass, alert banner and timer, interaction prompt, stance, noise meter, zone title, boundary warning, toasts, control guide). There are also result screens (captured or sector cleared) and the performance overlay.

### Audio (`src/audio`)

Everything is synthesised with Web Audio; there are no audio files. Audio starts on the first user gesture, as browsers require, is suspended while the tab is hidden, and is disabled in test mode (`?audio=1` keeps it on for automated checks).

- `AudioManager` is the facade the game calls. Routing: music, SFX and ambience buses feed the master, then a bus compressor, make-up gain and limiter. A shared convolution reverb (generated impulse) takes sends. Positional sounds use PannerNodes, and the listener follows the camera.
- `SuspenseScore` is the procedural music. A 66 BPM D-minor progression (i – bVI – iv – Vsus4) is scheduled ahead on the audio clock. Its layers come in with intensity: pads and a sub drone, sparse delayed bells, a heartbeat, a ticking clock, a low ostinato, string-cluster swells and toms. Game sets intensity each frame from the alert phase, detection, the scope and the capture. The score smooths it (fast to rise, slow to settle). A detection whine follows the stealth meter. The score resolves to D major on mission complete and cuts out on capture.
- `Ambience` is the wind bed (rumble, whoosh and gust whistle) driven by `WindSystem` speed and gust. It also holds the positional generators and radios (from `genset`, `generator`, `commsMast` and the command post).
- `SoundKit` holds the shared synthesis blocks: noise buffers, the reverb impulse, bursts, tones, clicks and snow crunch.
- Sound effects are triggered by game events: `guard:killed` (body fall), `interaction:performed` (door or pickup), `mission:objectives` (chime), `checkpoint:saved` and `alert:phase` (stingers). Direct calls cover the rifle, scope, zoom, breath, player steps and `AISystem.onGuardStep`.

## 5. Performance design

| Technique | Where |
| --- | --- |
| Instanced rendering | Trees (per cell × variant × LOD), boulders, sea ice |
| Static batching (merge by material) | Every zone's structures after building |
| Skinned characters (merge per material) | ~6 draw calls per soldier instead of ~31 |
| Terrain LOD + merged far blocks | `TerrainSystem` |
| Per-tree LOD (shared near-detail instancing) | `VegetationSystem.updateNearTrees` |
| Streamed collision tiles | `TerrainColliderStreamer` |
| Frustum culling | Per terrain chunk or block, per vegetation cell, per batch |
| Distance culling | Vegetation draw distance per quality |
| Time-sliced streaming | Terrain build queue (3 ms per frame), vegetation cells (4 ms per frame) |
| GPU particles | Snowfall computed in the vertex shader |
| Few real lights | Sun, hemisphere, and at most two searchlight spots plus one interior point light (medium and above). Lamps use emissive materials, bloom and additive light-pool decals. |
| Shared materials and procedural textures | `MaterialLibrary`, with texture size per quality |
| Shader pre-compilation | `renderer.compileAsync` during loading |

**Build 0.2 measurements.** These were taken in a container with no GPU, so rendering ran on SwiftShader and frame rates there (about 0.3–2 FPS) are not meaningful:

| Metric | Value |
| --- | --- |
| Draw calls, `high` | ~80–340 depending on view (spawn overlook ~334) |
| Triangles, `high` | ~0.35–0.8 M |
| Triangles, `low` | ~0.34–0.42 M |
| Simulation CPU (rendering disabled, walking) | ~3.1–3.4 ms per frame, loop holds 60 FPS |
| Main-thread JS in a CPU profile | small; the profile is dominated by native GL / software rasteriser time |

Per-tree LOD cut triangles at the coast from 0.86 M to 0.34 M on `low`. The streaming budgets per frame are 3 ms for terrain meshes, 4 ms for vegetation cells and 6 ms for collision tiles, and they only run while something is missing. The new shaders add per-pixel work: terrain foam and rock, sky clouds and snow cover. That is cheap on a GPU but should be profiled on real hardware.

**Build 0.3 measurements** (same software-rendered environment; spawn / inside the compound):

| Quality | Draw calls | Triangles |
| --- | --- | --- |
| Low | ~320–330 | ~0.58–0.62 M |
| High | ~400–410 | ~0.88–0.98 M |
| Ultra (before tessellation trim; the AO pass re-renders the scene) | ~940–960 | ~2.9–3.4 M |

Simulation CPU with rendering disabled is about 4.5–5.0 ms per frame (up from 3.1–3.4 ms in 0.2, because of more colliders and occluders, footprints and patrol logic), and the loop holds 60 FPS. A per-subsystem triangle breakdown (`__shadowIsland.sceneStats()`) found that guards were the biggest new cost. Trimming soldier and bevel tessellation cut each guard from about 14 k to about 5.7 k triangles, with no visible loss.

**Visual-direction pass measurements** (same environment): Low ~380–450 draw calls / ~0.64–0.71 M triangles; High ~480–540 / ~0.94–1.12 M. Simulation CPU is ~5.2–6.2 ms per frame (more collision from crags, plus mist and steam updates), and the loop still holds 60 FPS with rendering disabled. The draw-call increase comes mainly from light shafts, interior dressing and crag instances per cell; batching keeps most of it to one call per material.

**Measure on real hardware** with the overlay (`` ` `` or `?perf=1`); it shows FPS, draw calls, triangles, full-detail tree count, loaded collision tiles and simulation CPU. The target is 60 FPS on `high` on a reasonably capable desktop GPU, with `medium` and `low` for mid-range hardware.

## 6. Extending the game

- **New structure type:** add a builder in `world/structures/prefabs/`, register it in `prefabs/index.ts`, add the type to `StructureType`, then place it in a layout.
- **New zone content:** create a layout file like `fortressLayout.ts`, register a `StructureZoneProvider` in `World`, and pin collision for the zone in `COLLISION_STREAMING.pinned` if it contains AI.
- **New mission:** add a `MissionDef` in `gameplay/missions/` and pass it to `MissionSystem`.
- **New guard behaviour:** add a state to `GuardStates.ts` and the transition from an existing state.
- **Authored character:** implement `CharacterAnimator` with an `AnimationMixer`, return a `CharacterVisual`, and set the manifest `url`.

## 7. Key decisions

| Decision | Rationale |
| --- | --- |
| Three.js + Rapier, no engine | As specified. Rapier gives a robust character controller, heightfields and scene queries in WASM. |
| `@dimforge/rapier3d-compat` | Inlined WASM works with Vite without extra plugins. The cost is a larger chunk, cached separately. |
| Kinematic characters | Predictable, game-like movement. Rapier's KCC handles steps, slopes and sliding. |
| Procedural assets behind registries | Shows the visual direction immediately with no licensing risk, and is swappable per asset id. |
| Variable time step | Everything simulated is kinematic. Revisit when dynamic bodies are added. |
| Shared analytic height function | Guarantees render and physics parity and makes the world fully configurable. |
| Plain DOM UI | Light, accessible, and easy to style and test. |
| WebGL 2 baseline, WebGPU later | Custom GLSL (sky, snow, beams, terrain and tree patches) must move to TSL first. |
