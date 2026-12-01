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
            ├─ Player (PlayerController [Rapier KCC] + skinned soldier + ThirdPersonCamera)
            ├─ AISystem (Guards [FSM + sensors + KCC], Searchlights, SecurityCameras, alert phase)
            ├─ Gameplay (InteractionSystem, Inventory, MissionSystem, CheckpointSystem, HeliportSector)
            ├─ AudioManager (procedural Web Audio)
            └─ UIManager (loading, menu, pause, settings, HUD, result, perf overlay)
```

### Game states

`boot → loading → menu ⇄ playing ⇄ paused`, plus `failed` (captured), `complete` (mission done) and `error`. While in the menu, the world keeps simulating behind a slow cinematic orbit camera, and guards patrol with no visible target.

### Per-frame order (`Game.frame`, while playing)

1. Global input: pause, overlays, debug toggles.
2. Mouse → camera yaw/pitch.
3. `Player.update` turns input into a move intent, runs Rapier's character controller, emits footstep noise and animates.
4. `AISystem.update` updates searchlights, cameras, guard perception, the guard FSMs and the alert phase.
5. `PhysicsWorld.step`, which commits the kinematic bodies and refreshes scene queries.
6. Interactions, mission checks, sector (doors and pickups).
7. Third-person camera, with collision against the world.
8. World streaming (terrain LOD queue, vegetation cells, ocean, zone tracking).
9. Atmosphere (sky, shadow frustum follow, snow).
10. Audio, HUD, render, performance sample.

The frame delta is clamped to 120 ms. Everything simulated is kinematic, so a variable time step is stable. A fixed step with interpolation would be needed once dynamic rigid bodies are added; that is on the roadmap.

## 3. Coordinate system & world configuration

- Units are metres. **+X is east, −Z is north, +Y is up.** Sea level is `y = 0`, and the origin is the island centre.
- Compass headings in config (`rotation`, `facing`) are in degrees clockwise from north. In code they become `rotation.y = −heading`, and an object's forward direction is local −Z.
- `config/world/island.ts` sets the seed, a 1,408 m half-extent (the generated area), the coast radius and noise, the sea floor, hill parameters and the mountain ranges (position, radius, height, stretch). It also sets the terrain chunk size (128 m), LOD segments (64/16/8, i.e. 2 m/8 m/16 m) and LOD distances. `PLAYABLE_SECTION` is the collision area. It must align to the 2 m LOD0 grid so collision and visuals coincide.
- `config/world/zones.ts` defines the eight zones: centre, flattened pad (radius, height, falloff), boundary radius and **status** (`playable`, `landmark` or `planned`).
- `config/world/roads.ts` holds road polylines (width, kind). The terrain flattens across each road to its centre-line height and paints the surface.
- `config/world/heliportLayout.ts` holds the authored Heliport content in zone-local coordinates: structures, guard routes, searchlights, cameras, spawn point and landmark silhouettes for other zones.

Changing any of these reshapes the world with no system changes. For example, moving a zone's `x/z` moves its pad, which changes the roads leading to it, the vegetation clearing and its content.

## 4. Systems

### Core (`src/core`)

| Module | Responsibility |
| --- | --- |
| `Game` | Composition root, loading sequence with progress, state machine, frame order, settings application, checkpoint save/restore. |
| `RenderPipeline` | Creates the WebGL2 context, with a friendly error if it is unavailable. Handles sRGB output, ACES tone mapping, PCF shadows, the quality-dependent composer (MSAA render target, optional GTAO, bloom, output, cinematic grade/vignette/grain), resize, and shader pre-compilation (`compileAsync`). `backend` is reserved for WebGPU. |
| `PhysicsWorld` | Rapier init and stepping. Registers static boxes, cylinders and the heightfield. Raycasts and line-of-sight checks. Collision groups (STATIC, PLAYER, GUARD, TRIGGER). |
| `InputManager` | Maps keys to actions using `KeyboardEvent.code`, so it is layout independent. Tracks held keys and edge presses, accumulates mouse deltas, handles pointer lock with `unadjustedMovement`, and falls back to drag-look. Supports injected input for tests. |
| `EventBus` / `GameEvents` | Typed pub/sub plus the shared event contracts. |
| `Settings` | Validated, persisted (localStorage) player settings with device-based default quality. |
| `AssetManager` + `assets/manifest.ts` | Resolves an asset id to a GLB, cached and with error handling, or to a registered procedural fallback. |
| `PerformanceMonitor` | FPS, frame time, worst frame, draw calls, triangles, memory, plus custom counters (chunks, trees, colliders, AI). |
| `DebugApi` | `window.__shadowIsland` automation and diagnostics hooks. |

### World (`src/world`)

- **TerrainHeightSampler (implemented).** A domain-warped coastline over a radial island mask. Hills are fBm and mountains are ridged multifractal noise under per-range masks. Zone pads blend to a target height with organic edges, and roads flatten to their centre-line height. Small snow-drift detail is suppressed on built surfaces. `surfaceAt()` classifies the ground as snow, road, pad, rock or shore for audio and future gameplay. To replace it with an authored heightmap, implement `heightAt` and `sample` from image data.
- **TerrainSystem (implemented).** Square chunks, each with up to three LOD meshes built lazily from the sampler in world space, with borders sampled for seamless normals and skirts hiding LOD cracks. A priority queue builds the nearest chunks first under a per-frame time budget of 3 ms, and evicts high-detail meshes far out of range. When every chunk in a 4 × 4 block wants the lowest LOD, the block renders as one merged mesh, which cut about 90 visible far draw calls to about 10. This "desired state by distance + budgeted queue" pattern is the **world streaming** foundation.
- **TerrainMaterial.** A `MeshStandardMaterial` extended through `onBeforeCompile`. Vertex colours paint snow, roads, pads and shore. World-space snow detail and normal maps are applied, and tri-planar rock is blended in by a per-vertex slope weight (`aRock`).
- **TerrainCollider.** A Rapier heightfield over `PLAYABLE_SECTION`, sampled on the same 2 m grid as LOD0, with boundary walls. Rapier's heightfield layout was verified empirically as column-major, `index = zIndex + xIndex·(rows+1)`.
- **VegetationSystem (implemented).** The island is split into 256 m cells, populated deterministically on demand with jittered-grid scattering filtered by forest-density noise, altitude, slope, roads, pads and clearings. Each cell has one `InstancedMesh` per tree variant and LOD, with per-instance tint and a wind-sway vertex shader. Cells cull by frustum and by quality draw distance. Trunk and boulder colliders are created only inside the playable section.
- **Structures (implemented, placeholder art).** `StructureBuilder` places prefabs from config at terrain height and registers colliders, anchors and doors. `PrefabKit` provides stacking helpers, world-scaled UVs, collider specs, anchors and dynamic flags. `prefabs/*` hold the procedural builders, and `PREFAB_REGISTRY` maps each structure type to a builder plus an optional authored asset id. After a zone is built, **`StaticBatcher`** merges every non-dynamic mesh by material, shadow flags and attribute layout. The Heliport goes from about 2,765 meshes to about 37 draw calls.
- **ZoneManager.** Tracks the player's zone (the HUD announces it) and owns the `ZoneContentProvider`s. v0.1 loads the playable zone and the landmark zones at start-up. Load and unload by distance is a policy change inside `ZoneManager`; providers already expose `load` and optional `unload`.
- **Ocean.** A PBR plane with two scrolling normal layers that reflects the sky environment, plus instanced sea-ice floes.

### Environment (`src/environment`)

`AtmosphereSystem` applies a **time-of-day preset** (sun elevation and azimuth, colours, intensities, sky gradient, fog, exposure, whether artificial lights are on, a perception multiplier) and a **weather preset** (snow amount, fall speed, wind, fog multiplier, perception multiplier). It owns:

- `SkyDome`: a gradient shader with sun glow, horizon banding and stars. It also serves as the PMREM source for image-based lighting.
- Directional sun or moon with a shadow frustum that follows the player, snapped to texels, plus hemisphere fill and `FogExp2`.
- `Snowfall`: up to 16k GPU-animated points that wrap around the camera. The CPU only updates uniforms.
- Wind, which feeds tree sway, snow drift and the audio gusts.

**Day/night architecture:** the presets are the keyframes, so a continuous cycle only needs to interpolate preset values over a clock and call the same apply path (planned). Toggling artificial lights switches emissive windows and lamps, lamp light pools and searchlights.

### Player (`src/player`, `src/characters`)

- `PlayerController`: Rapier `KinematicCharacterController` on a capsule. It handles the slope climb and slide limits, auto-step (0.42 m), snap-to-ground, sliding along walls, a jump, and crouching that resizes the capsule and checks headroom before standing. Velocity into walls is cancelled so the player does not stick.
- `ThirdPersonCamera`: orbit camera with yaw and pitch, a shoulder offset, stance- and run-dependent distance and FOV, and two physics raycasts (pivot to shoulder, shoulder to camera). Pull-in is instant and ease-out is smooth, and the camera is clamped above terrain.
- `Player`: composes the above with input, footstep timing per gait and surface, noise events, and landing noise.
- `ProceduralSoldier` (**placeholder**): a primitive-built soldier converted into a real **`SkinnedMesh`**. The joints become bones, and the parts are merged per material with rigid weights, giving about 6 draw calls per character. The procedural animator drives the gait cycle, run lean, crouch, breathing, airborne pose and a rifle-carry posture for guards. An authored rigged GLB would implement the same `CharacterAnimator` interface with an `AnimationMixer`.

### AI (`src/ai`) — implemented foundation

- **Perception.** `VisionSensor` checks a main cone plus close peripheral awareness, then raycasts line of sight to three silhouette points (head, chest, feet). Strength depends on distance, exposure, stance (crouching halves it, running raises it) and whether the target is in peripheral view. `HearingSensor` compares distance with the noise radius, scaled by weather.
- **Guard.** A kinematic capsule moved by a shared Rapier character controller, with patrol routes (`loop`, `pingpong`, `stationary`), wait-and-scan at waypoints, stuck detection, a `?`/`!` indicator and an optional vision-cone debug mesh (F4).
- **Guard FSM** (`StateMachine` + `GuardStates`): `patrol → suspicious → investigating → alert → searching → returning → patrol`. Suspicion builds from sight; noise and alarms inject stimuli.
- **Searchlight.** Sweeps its arc and renders an additive beam cone plus a ground spot. It uses a narrow `VisionSensor`, tracks the player once acquired and raises the alarm. A real `SpotLight` is used only on medium quality and above. **SecurityCamera** sweeps, fills a detection meter and raises the alarm, with an LED state.
- **AISystem.** Distributes noise and broadcasts alarms to nearby guards. Searchlight and lamp light boost the guards' sight. It runs the compound-wide **alert phase** (`infiltration → alert → evasion (30 s) → caution (40 s) → infiltration`) and detects capture.

### Gameplay (`src/gameplay`)

- `InteractionSystem`: register `Interactable`s; it picks the best target by range and facing, publishes the prompt and triggers it on E.
- `DoorController`: hinged door animation that swaps its collider in and out, and refuses to close on an occupant.
- `Inventory`: item list with change events.
- `MissionSystem`: ordered objective definitions (`reach` an area, `collect` an item, `interact` with a target), data-driven from `missions/*.ts`. Each completed objective requests a checkpoint.
- `CheckpointSystem`: in-memory snapshot of player transform, objective index, inventory and consumed pickups. Restore resets the AI.
- `HeliportSector`: instantiates guards, searchlights, cameras, doors and the intel pickup from layout config.

### UI (`src/ui`)

Plain DOM and CSS, with no framework. It includes the loading screen with real progress, a main menu over the live 3D scene, pause (with objectives, inventory and controls), settings (quality, time of day, weather, FOV, sensitivity, invert Y, volume, overlays), and a HUD (objectives, compass, alert banner and timer, interaction prompt, stance, noise meter, zone title, boundary warning, toasts, control guide). There are also result screens (captured or sector cleared) and the performance overlay.

### Audio (`src/audio`)

Procedural Web Audio covers gusting brown-noise wind, surface-dependent footsteps and alert stingers. Audio starts on the first user gesture, as browsers require.

## 5. Performance design

| Technique | Where |
| --- | --- |
| Instanced rendering | Trees (per cell × variant × LOD), boulders, sea ice |
| Static batching (merge by material) | Every zone's structures after building |
| Skinned characters (merge per material) | ~6 draw calls per soldier instead of ~31 |
| Terrain LOD + merged far blocks | `TerrainSystem` |
| Frustum culling | Per terrain chunk or block, per vegetation cell, per batch |
| Distance culling | Vegetation draw distance per quality |
| Time-sliced streaming | Terrain build queue (3 ms per frame), vegetation cells (4 ms per frame) |
| GPU particles | Snowfall computed in the vertex shader |
| Few real lights | Sun, hemisphere, and at most two searchlight spots plus one interior point light (medium and above). Lamps use emissive materials, bloom and additive light-pool decals. |
| Shared materials and procedural textures | `MaterialLibrary`, with texture size per quality |
| Shader pre-compilation | `renderer.compileAsync` during loading |

Measured in the automated environment (SwiftShader software rendering, so the frame rate is not meaningful): about 190–230 draw calls and about 0.4 M triangles at the spawn point on `low`. Before batching, skinning and block merging it was about 540. **Measure on real hardware** with the overlay (`` ` `` or `?perf=1`). The target is 60 FPS on `high` on a reasonably capable desktop GPU, with `medium` and `low` for mid-range hardware.

## 6. Extending the game

- **New structure type:** add a builder in `world/structures/prefabs/`, register it in `prefabs/index.ts`, add the type to `StructureType`, then place it in a layout.
- **New zone content:** create a layout file like `heliportLayout.ts` and register a `StructureZoneProvider` in `World`. Set the zone's `status` to `playable` and extend `PLAYABLE_SECTION`, or add per-zone collision sections, which is planned.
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
