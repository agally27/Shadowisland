# Development Roadmap

Status key: ✅ implemented in v0.1 · 🟡 placeholder or partial · ⬜ planned

## v0.1: Foundation

### Phase 1: Project foundation ✅
- ✅ Vite 8 + strict TypeScript 5.9, modular source tree, centralised config
- ✅ WebGL 2 renderer pipeline (ACES, sRGB, PCF shadows, quality-tiered post FX)
- ✅ Application lifecycle and state machine, loading screen with real progress, error screen
- ✅ Playwright e2e suite, Vercel config, documentation

### Phase 2: World foundation ✅ / 🟡
- ✅ Configurable procedural island: coastline, hills, four mountain ranges, eight zone pads, road network
- ✅ Chunked terrain with 3 LODs, budgeted streaming, eviction and merged far blocks
- ✅ Snow, rock, road, pad and shore surface painting; tri-planar rock on slopes
- ✅ Instanced boreal forest and boulders with wind sway and per-cell LOD and culling
- ✅ Arctic sea with sea ice
- 🟡 Military installation: hangar, control tower, barracks, enterable ops office, watchtowers, fences, containers, fuel tanks, helipads, helicopters, lamps and more. Procedural geometry is the placeholder art.
- 🟡 Landmark silhouettes for the Submarine Docks and the Radar Station
- ✅ Atmosphere: sky dome, fog, GPU snowfall, wind, four time-of-day and three weather presets, IBL

### Phase 3: Player ✅ / 🟡
- ✅ Rapier kinematic character: walk, run, crouch (with headroom check), jump, steps, slopes
- ✅ First-person view by default: eye camera with head bob, crouch and landing dip, rifle viewmodel, hip fire; V toggles to third person
- ✅ Third-person orbit camera with collision, shoulder offset, stance-dependent framing
- ✅ Pointer lock, drag-look fallback, configurable sensitivity, invert Y and FOV
- 🟡 Procedural skinned soldier with procedural animation (placeholder for an authored rig)

### Phase 4: Initial AI ✅ / 🟡
- ✅ Guard patrols (loop, ping-pong, stationary) with waypoint scanning
- ✅ Guard FSM: patrol, suspicious, investigating, alert, searching, returning
- ✅ Vision (cone + peripheral + line-of-sight raycasts) and hearing (noise radius) sensors
- ✅ Searchlights and security cameras with detection and alarms
- ✅ Compound alert phases (alert, evasion, caution) and capture leading to checkpoint restart
- 🟡 Steering is straight-line with stuck detection; there is no navmesh yet

### Phase 5: Optimisation ✅ (first pass)
- ✅ Static batching (Heliport about 2,765 meshes to about 37 draw calls)
- ✅ Skinned character merge (about 31 to about 6 draw calls per soldier)
- ✅ Far-terrain block merging (about 134 to about 44 visible terrain draws)
- ✅ Performance overlay with renderer and system counters
- 🟡 Profiling on real GPUs. The automated environment only has software rendering; see "Next".

## Build 0.2: Arctic island environment ✅ / 🟡
- ✅ Believable island: ridged, domain-warped mountain ranges with crags, carved valleys and inlets, cliff and beach coast stretches, rocky shore, sea stacks
- ✅ Winding roads: spline-smoothed, graded with cut and fill (max 11%), switchbacks to the radar station, coastal and service tracks
- ✅ Island-wide exploration: streamed heightfield collision tiles, the sea as the natural boundary, no square walls
- ✅ Spawn on a ridge overlooking the Heliport (sight line verified)
- ✅ Installation: 30 m heavy-lift pad, two security gates, HQ, three-bay garage, six trucks (cargo and fuel), four floodlight masts, satellite dish, plus the v0.1 buildings
- ✅ Snow accumulation shader on all exterior structures and vehicles
- ✅ Spruce forests with branch cards and per-tree LOD
- ✅ Cloud deck, distant layered mountain silhouettes, shore surf band, toned-down overcast preset
- 🟡 All art still procedural (see v0.3 art pass)
- 🟡 Real-GPU frame-rate profiling not yet done (no GPU in the development container)

## Build 0.3: Environment detail, character quality, stealth foundation ✅ / 🟡
- ✅ Snow-surface detail: de-tiled normals, wind ripples, glints, mid-scale drifts
- ✅ Footprints (player and guards) as fading instanced decals
- ✅ Snow banks around structures; debris and boulder scatter; road tyre tracks and ploughed berms
- ✅ Building dressing (lights, vents, ducts, pipes, roof plant, ladders); enterable HQ lobby
- ✅ More equipment: sandbags, snowmobiles, light tower, tents, ammo crates, fence warning signs
- ✅ Rebuilt operative and guard model with walk, run and crouch gait animation, turn leaning, head-look, and camera auto-follow
- ✅ Configurable lighting: industrial spotlights per quality, readable night, two-layer snowfall
- ✅ Natural guard patrols (acceleration, turn in place, smooth corners, random pauses, look-around) with per-guard configuration
- ✅ Stealth foundation: vision occluders (foliage, snow), cover, crouch, Visible/Hidden/Unseen read-out and detection meter
- 🟡 Light and shadow-based visibility is still a simple range factor (planned through `concealmentProvider`)

## Visual-direction pass (reference images) ✅ / 🟡
- ✅ Arctic Day default preset, cool split-tone grade, aerial blue haze
- ✅ Exposed rock with ledge snow, crag outcrops; aurora; ground mist
- ✅ Floodlight and lamp light shafts; guard torch beams after dark
- ✅ Operative: brush winter camo, quad NVG, rifle held at low ready
- ✅ Industrial interiors (pipes, cable trays, fluorescent fittings, stencils, epoxy floor), steam and smoke
- ✅ APCs, log cabins, yellow tarp accents
- 🟡 Still procedural art: true parity with the reference images needs authored, scanned or PBR assets (see v0.4 art pass)

## Blacksite geography & art-direction correction ✅ / 🟡
- ✅ Coastline from an outline polygon (headlands, bays, a dock inlet, the SW landing cove), cliffs, a rocky shore and sparse sea stacks
- ✅ Moderate rim hills and a flat upper plateau for the facility; a concave gully that opens the beach-to-facility sight line
- ✅ Layered perimeter: a contour-following concrete wall with razor wire, an outer fence, 7 towers, 4 tower searchlights, 6 CCTV posts, a reinforced gatehouse and a SW gate
- ✅ Directorate Research Block, warehouses, vehicle sheds, power house, comms array, pier and patrol boat, insertion craft, and concrete stairs on the cove path
- ✅ Service road switchbacks from the dock; cove footpath (max grade 22%)
- ✅ Arctic Dusk with wind-driven snow as the default; no trees inside the fence; sea ice ring centred on the island
- 🟡 The research block, warehouses and power house are exterior-only (interiors planned for v0.6)

## Build 0.4.1: footage review & environment refinement ✅ / 🟡
- ✅ Cove-to-plateau climb: authored rock outcrops (config `outcrops`) with exposed rock in the terrain shader, stepped benches and a winding axis in the gully, medium-scale undulation off the plateau, boulder clusters on the gully sides (walking line kept clear)
- ✅ Perimeter: pedestrian turnstile beside the main gate (locked), cast-concrete tower variant on three corners, barrier chicane, sandbagged post and CCTV on the main-gate approach
- ✅ Heliport & motor pool: fuel point with canopy and pumps, fuel bowser, marked parking bays with vehicles, containerised generator set, equipment store (racking, gas cage, drums), proper helipad edge-light fittings, CCTV on both compound gates
- ✅ Lighting: faked ground light pools toned down (stacked pools were blowing out to beige)
- ✅ Fixes: SW gate prefab was rotated 90° to the wall (a pillar blocked the opening); outer-fence gap at gates near a corner produced a reversed piece across the opening; the cove footpath ended in a 2 m cut at the gate (now runs through to the south link)
- 🟡 Rock outcrops reuse the crag mesh (faceted); bespoke sculpted rock assets would read better up close

## Build 0.6: the fortress ✅ / 🟡
- ✅ Compact map: a ~400 m island, with the fortress on a steep mesa (about 20 m above the lowland) and the sniper vantage on a ridge crown across the valley, about 18 m above the mesa
- ✅ Defences: inner wall with five towers and searchlights, a chain-link outer fence (blocks movement, not sight or rounds), a security strip, gatehouse, postern, cameras and an 11-guard garrison
- ✅ Three ways in (main gate, west postern, north wall breach), each walked end to end by an automated walker and covered by an e2e test
- ✅ Start on the rifle at the vantage; the `capture` objective (hold the command post for 20 s, drains when you leave)
- ✅ Data for two sides: `SPAWNS.attacker` / `SPAWNS.defender`, `ENTRY_POINTS`, `CAPTURE_POINT`
- 🟡 No guards on the tower platforms yet (searchlights only); guards still steer without a navmesh
- 🟡 Wall walkways, ladders and climbable sections are not built

## Build 0.6.1: cinematic Arctic blizzard ✅ / 🟡
- ✅ Wind with gusts (build-up, hold, fade, veer); gust-driven snow density and fog
- ✅ Four snow layers including ground blowing snow; motion streaks; eddies in the lee of structures
- ✅ Snow lit by searchlight beams (forward scatter) and lamps; beam snow texture, fog extinction and heavy-snow halo; searchlight pauses and varied sweeps
- ✅ Lamp, lens and beacon halos; quality tiers for every new effect; automatic quality fallback
- 🟡 Beams and lamp light are not occluded (a flake behind a wall can still be lit); no shadowed volumetrics
- 🟡 Snow passes through roofs and walls (no per-flake collision); eddies are a fixed swirl field, not a fluid solve
- 🟡 Window light spill is still emissive glass plus existing light pools, with no new spill

## Deep woods and blackout ✅ / 🟡
- ✅ Far more spruce: tighter dense stands, valley-flank woods as a covered approach, lowland woods south of the mesa; sight-line clearings kept
- ✅ Sabotage objective: breaker board on the generator cuts all electric light (searchlights, floods, lamps, windows, Christmas lights), generators spin down, the noise draws guards; saved in checkpoints
- 🟡 Guards do not yet react to the blackout itself (no torches drawn, no repair party); only the noise draws them
- 🟡 Tree count roughly doubles the triangle load on Medium; tree impostors for far LOD would win it back

## Next: two-player capture the fortress
The goal is a match where one player attacks (as in single player) and the other defends the fortress with its AI garrison.

1. **Netcode.** An authoritative server simulation (Node + the same Rapier/TypeScript game code, run headless) with WebSocket transport. Clients send input, and the server sends snapshots of the players, guards and objective state. A peer-to-peer WebRTC host is the cheaper first step for private matches.
2. **The defender's role.** A commander view (top-down tactical map of the mesa) for posting and re-routing guards, moving searchlights, locking the postern and gate, and setting the alert level. The defender can also drop into first person as an extra guard.
3. **Match rules.** Capture timer and contested capture (a defender in the room pauses it), attacker respawns or a single life, a round time limit, side swap, and scoring.
4. **Visibility.** Server-side line of sight so neither client receives positions it should not see.
5. **Lobby.** Create and join by code, choose sides, and a ready check.


- ✅ Island reshaped: ~650 m, base on a cliff-ringed plateau; cove → gorge A → cliff ledge → gorge B → Spruce Ridge forest → overlook → south-west postern (walkable route verified end to end with an automated walker before the gorge rocks and denser forest went in)
- ✅ Config: dense `forests`, configurable road `shoulder`, sight-line clearings below the overlook (`SIGHTLINE_CLEARINGS`)
- ✅ Sniper rifle (`gameplay/SniperRifle.ts`): scope with FOV-true mil-dot reticle, simulated rounds (gravity, wind, flight time), sway, breath hold, recoil, bolt cycle, magazine and reload, procedural rifle sounds
- ✅ Guard deaths (fall animation, collider disabled), body discovery → alarm, `eliminate` objectives, kills and ammo saved in checkpoints
- ✅ Touch: Scope / Zoom / Reload / Fire buttons
- ✅ Operative rebuilt as an original scarred veteran (sculpted head, painted face map, cap, scarf, slung bolt-action rifle) with weary posture, free arm swing, a favoured leg and idle weight shifts and glances
- ✅ Human gait: stride derived from speed, heel-strike → flat → toe-off roll, swing-knee flexion, pelvic drop, sway and rotation, counter-rotating shoulders, a stabilised head and soft-skinned joints (walk, run and crouch checked in side-view filmstrips)
- ✅ Blizzard by default; extra close-in snow layer and bigger flakes in heavy weather
- 🟡 No muzzle flash or impact puffs yet; there is no first-person rifle model in the scope view
- 🟡 Guards don't react to near misses beyond the impact noise, and there's no suppressed-shot direction finding
- 🟡 The face is a painted texture on a sculpted sphere, not an authored head; a rigged, scanned or sculpted GLB would be the next step

## Next: v0.4 Vertical-slice quality

1. **Real-hardware performance pass.** Profile on mid-range and high-end GPUs. Tune shadow distance and cascades, vegetation density per quality, and LOD distances. Add per-instance tree LOD (impostors or billboards beyond about 300 m) and move vegetation cell building to a Web Worker.
2. **Authored character.** A rigged GLB operative and guard with idle, walk, run, crouch and alert clips through `AnimationMixer` behind `CharacterAnimator`, plus foot IK on slopes.
3. **Authored art pass for the Heliport.** Replace prefabs through `assets/manifest.ts`: KTX2 textures, Draco or Meshopt geometry, LODs and baked AO.
4. **Navigation.** A navmesh for the playable section (for example recast-navigation-js) so guards path around buildings; also door use and cover-aware search patterns.
5. **Stealth mechanics.** A light and shadow visibility term from the light pools and searchlights, hiding spots, distraction (throwing objects), footprints in snow, and a radar or soliton-style minimap (original design).
6. **Fixed-step simulation** with interpolation, ready for dynamic props.
7. **Checkpoint persistence** to localStorage and a "Continue" option in the main menu.
8. **Settings:** key rebinding UI built on `InputBindings`, and a gamepad.

## v0.5: Expanding the island

1. **Streaming zones.** Load and unload `ZoneContentProvider`s by distance in `ZoneManager`. Collision tiles already stream island-wide (build 0.2); extend pinning per zone.
2. **Main Military Hangar** (playable): interior hangar floor, vehicles, motor pool.
3. **Northern Perimeter & Forest:** outposts, patrol tracks, dense cover gameplay.
4. **Submarine Docks:** quays, cranes, pens and water edges, promoted from landmark.
5. **Communications & Radar Station:** switchback road and rooftop routes, promoted from landmark.
6. **Tunnel network:** use the `tunnel` road kind for portals and terrain holes, linking the hangar, the underground facility and research.

## v0.6: Interiors & narrative

1. **Underground Facility:** an interior streaming cell system using portals and occlusion.
2. **Prison Complex** and **Weapons Research Facility.**
3. **Mission scripting:** multi-sector missions, codec-style radio briefings (original), cutscene camera rails and environmental storytelling documents.
4. **Inventory expansion:** equipment, keycards, a gadget framework.

## Rendering & platform

- ⬜ **WebGPU.** Port the custom GLSL (sky dome, snowfall, searchlight beam, terrain and tree `onBeforeCompile` patches, ocean normal blend) to TSL node materials. Then enable `WebGPURenderer` behind the existing `RenderPipeline.backend` switch, with a WebGL 2 fallback.
- ⬜ Continuous day/night cycle that interpolates the existing presets, plus dynamic weather transitions.
- ⬜ Cascaded or virtual shadow maps for long low-sun shadows.
- ⬜ Volumetric fog and light shafts (froxel or raymarched) on Ultra.
- ⬜ Snow deformation trails (render-target height map) and accumulation on props.
- ⬜ Stream the Rapier `.wasm` as a file (non-compat package with a Vite WASM plugin) to cut the JS chunk by about 1.7 MB.

## Audio

- ✅ Procedural suspense score reacting to the alert phase, detection, scope and capture (`audio/SuspenseScore.ts`), with a music volume setting.
- ✅ Gust-driven wind bed, positional generators, radio chatter and guard footsteps (`audio/Ambience.ts`).
- ✅ Sound effects: snow crunch, scope and zoom, breath, shot echo, body fall, doors, papers, chime and stingers.
- ⬜ Searchlight motor whine; interior and exterior acoustics (muffle wind indoors).
- ⬜ Authored sound banks behind the same `AudioManager` methods, if wanted.

## Quality & tooling

- ⬜ GPU CI runner for visual regression screenshots and frame-time budgets.
- ⬜ Unit tests for terrain sampling, mission logic and the AI state machine (e.g. Vitest), to complement e2e.
- ⬜ In-game level-editing overlay that writes layout config (structure placement, patrol routes).
