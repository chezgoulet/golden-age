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
* **`render/character.js`** — procedural period characters with coats, hats,
  wigs, skirts, swords, blinking and talk animation; crowds for towns.
* **`game/scenes.js`** — ballroom, lost-city ruin, dig site, simple AI ship and
  boarding deck set pieces, all inside the same Babylon scene. Lost cities are
  walked on foot with proximity-gated rooms, the glyph door, the guardian and
  the altar, rather than menu-driven room advancement.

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
romance, skills, deeds, log), flagship and fleet, AI entities, quests, nemeses,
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
render resolution, fog, bloom/sharpen and shadow use. Distant islands are simple
meshes; only the current town is built at full detail and all other distant
islands are hidden while ashore. Ocean FFT runs at 30 Hz, not every frame.
Textures are generated once and cached. The headless test environment uses
SwiftShader (software GL) and reports 16–25 FPS; hardware WebGL2/WebGPU is
expected to be substantially faster. `docs/COMPLETION.md` records the exact
performance evidence and what has not been hardware-verified.

## Extending

See `docs/MODDING.md`. In short: add a JSON entry, add it to the data file, and
it appears in ports/ships/items/quests. Runtime `registerContent(kind, entries)`
allows packs without rebuilding. Quest and ship definitions are pure data; new
modes hook into `Game` and the `EventBus`.
