# Architecture

Golden Age is a browser-native simulation with a Babylon.js presentation layer.
The simulation is pure JavaScript with no Babylon imports, so it runs headless
in Vitest and can be saved, replayed and tested deterministically. The renderer
reads simulation state and never owns it.

## Frame loop

```
requestAnimationFrame
  └─ Game.update(dt)
       ├─ Input.update()                      (keyboard/mouse/gamepad)
       ├─ World.advance(dt × speed)           (only in live modes, not while UI is open)
       │    ├─ clock / day / year
       │    ├─ weather front / wind / storm
       │    ├─ politicsTick (every 2 sim days)
       │    ├─ port markets (supply, demand, price, unrest)
       │    ├─ AIDirector.update (spawn, utility decisions, movement)
       │    ├─ questTick + contract board refresh
       │    ├─ special ships (immigrants, troops, governors, raiders, dispatches)
       │    ├─ crewTick (food, spoilage, wages, morale, mutiny)
       │    ├─ tradeRouteTick (player-owned AI routes)
       │    └─ aging / retirement flags
       ├─ mode.update(dt)                     (sail/battle/port/duel/dance/stealth/land/treasure/city)
       ├─ ocean.update(dt) + sky.update(dt)   (visual simulation; buoyancy source)
       ├─ AI visual sync / projectiles / set pieces
       └─ UI.updateHUD(world)
  └─ renderer.render()
```

`dt` is clamped to 100 ms. UI panels and modal dialogue pause simulation, but
the ocean/sky continue to render so menus sit over a living world.

## Simulation modules

| Module | Responsibility |
| --- | --- |
| `sim/world.js` | World state, clock, weather, port registry, entities, serialization |
| `sim/economy.js` | Per-port supply/demand, prices, trade, warehouses, trade routes |
| `sim/politics.js` | Wars/peace, port capture, reputations, special ships, nemeses |
| `sim/ai.js` | Utility scoring and movement for every AI captain; encounters |
| `sim/crew.js` | Hiring, food/spoilage, wages, morale, specialists, mutiny |
| `sim/combat.js` | Broadside resolution, damage model, boarding, prizes, repairs |
| `sim/duel.js` | Directional duel state machine (stances, parry, stamina, AI) |
| `sim/dance.js` | Rhythm scoring, dialogue, gifts, romance outcomes |
| `sim/stealth.js` | Guard patrols, vision cones, line of sight, sound, takedowns |
| `sim/landbattle.js` | Real-time squads, orders, morale, fort bombardment |
| `sim/treasure.js` | Map clues, digging, fragment chains, lost-city runs |
| `sim/quests.js` | 40-contract board, governor mission generation, progress hooks |
| `sim/player.js` | Character, fame, skills, aging, retirement, dynasty |
| `sim/content.js` | Authoritative JSON registry + validation + mod registration |
| `sim/weapons.js` | Period sword/firearm roster, armoury stock, buy/equip/discovery, duel loadouts |
| `sim/towns.js` | Deterministic wealth/defence/nation/war-driven town population & dressing profile |

The entity model is component-style: a world entity is a plain record
(`kind,nation,shipClass,x,z,heading,hull,crew,ai,...`). `core/ecs.js` provides a
sparse-set ECS for mods and future systems that need thousands of entities; the
core simulation uses explicit arrays for predictable save/load.

## Rendering

* **`render/scene.js`** — tries `WebGPUEngine`, falls back to `Engine` (WebGL2),
  sets clear/depth state explicitly, hemi + directional sun, shadow generator,
  glow layer, adaptive quality (high/medium/low) and an FPS-driven controller.
* **`render/ocean.js` + `render/oceanCompute.js`** — Phillips-spectrum FFT on a
  64×64 grid. Under WebGPU the spectrum evolution, row/column FFT and foam
  encoding run in WGSL compute shaders (shared-memory radix-2 FFT, 64 workgroups
  per axis); the 64 KB result is read back for the render texture and buoyancy.
  Under WebGL2 (or when a software adapter's mapAsync latency exceeds 250 ms)
  the identical CPU FFT runs instead. `scripts/compute-check.mjs` verifies GPU
  output against the CPU reference (correlation 0.9999999). Two meshes (near
  2400 m, far 16 km) sample the same texture with Fresnel, sun glitter, crest
  foam, shoreline surf and caustics. `sampleHeight` uses the same height field,
  so buoyancy matches visuals exactly.
* **`render/sky.js`** — dome shader with sun, stars, fBm clouds, storm darkening,
  lightning flashes; rain and spray particles; drives the directional light and
  fog colour from the same solar model.
* **`render/ship.js`** — lofts hull rings from each class's length/beam/draft,
  adds masts, yards, sails, rigging, guns, castle, lantern, flag and crew; plus
  `ShipBody` buoyancy/wind/rudder physics and `pointOfSail` scoring.
* **`render/materials.js`** — `Mat`, a PBRMaterial subclass with
  StandardMaterial-compatible property aliases, and a procedurally generated
  six-face sky cube for image-based lighting. All ships, buildings, terrain,
  characters and set pieces use the PBR pipeline with ACES tone mapping.
* **`render/port.js`** — deterministic island and town generation: 53 layouts,
  national architectural styles, docks, forts, churches, prisons, governor's
  houses, markets, signs, palms, props, NPCs and night lights. The same layout
  powers stealth obstacles and interaction points.
* **`render/assets.js`** — loads the selected Quaternius CC0 library
  (`public/assets/quaternius`: 14 native-part role recipe glTFs + 3 skinned
  foundry garment GLBs authored from the Universal Base Characters mannequin by
  `tools/build-foundry-garments.py` with Blender 5.2.6 LTS, UAL1/UAL2 = 85
  clips, 15 nature + 3 CommonTree glTF + 14 animal + 11 prop models) once into
  Babylon asset containers. Foundry garments (`MI_Foundry_*`) use generated
  `T_Foundry_*` BaseColor/Normal/ORM maps through the same texture pool. `loadModel` handles both `.glb` and `.gltf`; identical PBR
  model materials are deduplicated by signature (e.g. the three CommonTree
  glTFs share one bark/leaf material). Static instances are converted to
  shared-geometry clones so the town merger can collapse them. UAL master clips
  drop their 65 constant scale + 63 non-root translation tracks on load, and
  `retargetClip` keeps only the 65 bone rotations + root/pelvis positions (67
  tracks/rig) by bone name (all 65 bones match).
* **`render/character.js`** — rigged Quaternius characters with layered
  procedural period gear (tricornes, coats, gowns, sashes, scabbards, belts),
  an animation state machine (idle/walk/run/sprint/talk, sword draw & combos,
  parry/block/hit/death, pistol aim/fire/reload, roll/kick, dance, work loops),
  plus a procedural primitive fallback for low quality / missing assets.
  `createFirstPersonRig` builds the camera-parented sleeves, gloved hands and
  weapon view. `consolidateGear` merges bone-attached gear per material.
  `setAnimationActive(false/true)` stops dormant groups (removing their
  animatables from the scene) and resumes with `play()`, used for prewarm/duel
  placeholders, hidden ship crew and town animation LOD (nearest 5 rigged NPCs
  on high / 3 on medium plus the player; inactive crowd freezes in place).
* **`render/weapons.js`** — distinct procedural meshes for every sword family
  (cutlass, rapier, smallsword, broadsword, boarding axe, swept-hilt) and
  firearm family (flintlock/matchlock/duelling/brace pistols, blunderbuss,
  musket, carbine). Held weapons orient to the live hand pose and follow the
  hand's UAL animation.
* **`render/fauna.js`** — Quaternius rigged animals plus procedural goats,
  iguanas and gulls for town pasture/streets/shore/harbour, and an open-sea
  escort pod (dolphins, shark, manta, whale, gulls) that follows the flagship.
* **`render/port.js`** — enhanced topography (town plateau, carved harbour
  inlet, rolling hill ring, dunes, beaches, seabed), harbour quays/ramps,
  lush Quaternius palms, CommonTree broadleaf trees, bamboo, ferns, bushes and
  rocks; merged static geometry grouped by shared material object or into
  vertex-coloured batches whose albedo is baked idempotently into a colour
  buffer and drawn with a fresh shared white material (walls/roofs, produce,
  rope, pennants, low props) — **29 merged static meshes** on high/medium, 18
  on low; cached colour-only decorative materials; and a living town built from
  `sim/towns.js`: ambient roles, nation uniforms, dress tiers, stalls,
  lanterns, bunting/banners, barricades, boarded windows, puddles, rubble and
  key NPCs. Town profile signature changes (conquest, wealth, war, blockade,
  unrest) rebuild the town on the next landing.
* **`render/ship.js`** — hero ship builder: lofted textured hull with national
  wale stripes, bowsprit/jib, class-specific sail plans (square tiers, gaff,
  lateen, war canoe), billowing sail animation, gun ports with lids/frames and
  cannon barrels, stern gallery with glowing windows, figurehead, deck furniture,
  shrouds/ratlines/stays, flags/pennants/signal flags, stern lanterns, Quaternius
  deck props and rigged UAL deck crew. `buildSimpleShip` gives AI traffic a
  lighter lofted hull, striped sides, curved sails, rigging, lanterns and flags.
* **`game/scenes.js`** — richer ballroom (parquet medallion, pilasters, drapes,
  chandeliers, refreshment table, musicians' dais, rigged dancing guests),
  lost-city ruin and dig site with Quaternius vegetation/props/chests, plus
  detailed AI ships and boarding set pieces, all inside the same Babylon scene.
* **`sim/towns.js`** — pure deterministic town director. Converts wealth,
  defence, owner, war, blockade, unrest and haven status into visible ambient
  population, role mix, dress tier, guards, stalls, lights, animals, war
  checkpoints/barricades and mood lines.
* **`sim/weapons.js`** — period arms roster, armoury stock rules by port
  wealth/defence/haven, buying/equipping into sword/firearm slots, discovery
  rewards from boarding/treasure/lost cities, loadout stats and duel modifiers.

### On-foot captain

In port/stealth-capable town scenes `V` toggles a third-person orbit camera
(collides against building footprints and terrain) and a first-person eye
camera with arms/weapon rig. `WASD`/arrows move camera-relative with building,
waterline and obstacle collision; `Shift` runs. `Q` draws/holsters the sword,
`F` draws/fires the firearm, `Space` performs the active strike/shot, `R`
reloads on the item's reload timer. Movement slows slightly with weapons drawn.
Each use is logged for QA (`__GAME__.portInfo()`). The same captain/soldier
rigs appear in duels, boarding, the land-battle landing party (WASD on foot +
top-down squad orders), ballroom, dig site and lost city.

No loading screen separates sea and land: docking swaps camera/mode, not
scenes.

## Ocean and buoyancy

Spectral components are precomputed from wind speed/direction. Every update:

1. `h(k,t) = h0(k)e^{iωt} + conj(h0(−k))e^{−iωt}`, ω = √(g|k|)
2. inverse 2D FFT (Cooley–Tukey, rows then columns)
3. height/choppy/foam encode into RGBA8
4. ships sample the height array at bow/stern/port/starboard and spring heave,
   pitch and roll; heel also responds to wind and rudder.

The CPU FFT is the reference implementation. The shader path is GPU-accelerated
for displacement/shading; a WebGPU compute spectrum backend is noted in
`docs/COMPLETION.md` as a remaining optimisation, not a correctness gap.

## Replay theatre

`sim/replay.js` records 4 Hz ship transforms, hull/sail/crew values and a
timestamped event log during every naval battle. The pause menu opens a 3D
theatre that interpolates those frames on the actual ocean, with speed controls,
pause, and an event caption. Replays are in-memory per session.

## Save format

`World.serialize()` returns the complete simulation: clock, weather, all 53
port states and markets, politics and reputations, player (including family,
romance, skills, deeds, log, weapons/items, sword & firearm slots and
discoveredWeapons), flagship and fleet, AI entities, quests, nemeses,
treasure/city/fragment state, relations, dynasty, trade routes and RNG seed.
`SaveManager` writes that object to IndexedDB (localStorage fallback) with a
version number and migration chain (`core/save.js`). Loading rehydrates static
content references (so data-file changes do not corrupt old saves), rebuilds the
AIDirector and restores the ship's position/mode.

## AI

Every non-player ship scores goals each few seconds: trade, patrol, raid, hunt,
flee. Scores use relative strength, player fame, war state, weather and hull.
Captains physically sail, change port prices by arriving with cargo, raid
defences, and flee when outmatched. Nemeses spawn hunters once the player is
famous enough and can be defeated for family rescues. Governors build missions
from live war/wealth/pirate state rather than a static list.

## Performance

Quality is chosen from the measured frame time (48/58 FPS thresholds) and scales
render resolution, fog, glow and shadow use, and the gauntlet content load.
The gauntlet was tuned against a real **AMD Radeon RX 590** at 1920×1080
(`scripts/gpu-gauntlet-benchmark.mjs`, WebGPU + WebGL2, `docs/qa/`):
- Each outfit is a Blender-joined single skinned mesh (4–10 skinned parts → 1).
- Animation cost: UAL clips keep 67 channels/rig (65 rotations + root/pelvis
  translation); prewarmed, hidden-duel and docked-ship crew rigs stop their
  animatables; only the nearest 5 (high) / 3 (medium) townsfolk animate (far
  crowd/guards freeze in place). Low uses static merged procedural townsfolk.
- Rendering: static town merging by material object or vertex-coloured batches
  yields 29 merged meshes at high/medium (18 at low); colour-only materials are
  cached; GlowLayer is excluded by default and includes only emissive meshes
  (lanterns/windows/banners/muzzle flashes/gallery glass); town gear sub-meshes
  LOD at 7 m (high) / 5 m (medium); visible rigged caps are high 10 crowd + 4
  guards, medium 8 + 3, low 6 + 2 (proportional to wealth/defence).
- Runtime: the GI probe detaches town materials while rendering its six cube
  faces and reattaches after capture (no feedback loop/races on WebGL2 or
  WebGPU); sun/hemisphere light updates run on a 0.2 s cadence while shadow
  position tracks the camera; ImageProcessing exposure/contrast stay at the
  scene's golden-hour grade; ocean FFT textures update at 20 Hz with cached
  island uniforms; HUD DOM writes are cached by signature and the minimap
  redraws at ~10 Hz; only the current town is enabled and cached until its
  profile signature changes; the docked flagship/crew is hidden/paused ashore.
- Benchmarks pin the quality controller per sample, discard a 1.2 s warmup
  window, sample 3.5–5 s, require `fps >= 58 && p95 <= 19 ms` on every sample,
  and exit non-zero on failure.

Measured RX 590 results (both backends PASS, `failedSamples: []`, 0 errors):
- WebGPU: sea high 59.7 fps; high town 60.0 fps (avg 16.67 ms, p95 16.8 ms,
  max 27.6 ms); first-person cutlass high 59.6 fps (p95 16.8, max 48.6);
  medium town 60.0 fps; low town 60.0 fps; sea medium 60.0 fps.
- WebGL2: sea high 60.0 fps; high town 60.0 fps (avg 16.67 ms, p95 16.8 ms,
  max 22.0 ms); first-person cutlass high 60.0 fps (p95 16.8, max 26.6);
  medium town 60.0 fps; low town 60.0 fps; sea medium 60.0 fps.
The town high sample has 7 fixed NPCs, 10 crowd, 4 guards, 29 merged static
meshes, 7 m gear LOD, 11 fauna kinds, and a GI probe bound to 96 (WebGPU) / 92
(WebGL2) materials. Headless SwiftShader is ~0.5–1.4 fps and is used only for
correctness, scaling and fixed-camera screenshots. Exact tables, warmup method
and residual qualitative gaps are in `GAUNTLET-REPORT.md` and
`docs/COMPLETION.md`.

## Extending

See `docs/MODDING.md`. In short: add a JSON entry, add it to the data file, and
it appears in ports/ships/items/quests. Runtime `registerContent(kind, entries)`
allows packs without rebuilding. Quest and ship definitions are pure data; new
modes hook into `Game` and the `EventBus`.
