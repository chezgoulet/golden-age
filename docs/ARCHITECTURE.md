# Architecture

Golden Age is a single-page three.js application. There is no runtime asset
pipeline: geometry, textures, materials, ocean fields, music and SFX are
generated from code and deterministic seeds. Content is JSON so it can be
modded without touching the engine.

## 1. Execution model

```
index.html → src/main.js → loadMods() → new Game(canvas)
  ├─ WebGLRenderer, Scene, Camera
  ├─ Sky, Ocean, WeatherFX
  ├─ Seascape, PortScene
  ├─ NavalCombat, Duel, Boarding, Dance
  ├─ UI, DialogueUI, AudioEngine, SaveSystem
  └─ requestAnimationFrame loop
```

`Game` owns the only mutable campaign state (`game.world`). Gameplay modules
read/write that state; renderers read state and build three.js objects. The UI
never mutates state directly — it calls `Game` methods (`marketBuy`, `buySkill`,
`startDance`, `fastTravel`, …).

### Modes

`menu`, `sea` (sailing/combat/docking/digging), `port` (walking), `interior`
(tavern/study, staged at y = −400), `stealth`, `landbattle`, `lostcity`, `dance`,
`boarding`, `duel`. All modes share one scene, so sea→port→deck transitions are
seamless.

## 2. Simulation clock

`world.time` is game seconds. The loop advances it by
`dt × 240 × timeAccel`: one game day is six real minutes at normal speed. The
`Calendar` derives date, season, day/night and phase; `Climate` derives wind,
gusts, storms, rain, fog, lightning and hurricane risk from season and seeded
noise. `Simulation` consumes game seconds in 20-second steps and runs
hourly/daily events (AI shipping, politics, port recovery, special ships, upkeep,
aging). AI ships move at the player's real-world speed, scaled by game time, so
the visual world remains consistent.

Aging uses 24 game days per year so a multi-decade career is playable in a long
session while day/night stays readable.

## 3. State and persistence

`src/game/state.js` creates the campaign: player (fame, reputation, skills,
equipment, inventory, family, romances, log, stats), crew (morale, food,
specialists, mutiny), fleet, ports (nation/wealth/defense/warehouse/blockade/
famine), markets, politics, AI ships, nemeses, quests, treasure, trade routes,
calendar and climate.

Port definitions in `src/data/ports.json` are immutable content; runtime ports
are copies. `ShipRuntime` wraps the flagship's ship instance and integrates
physics; its position/heading/sail are written back on save.

Saves are JSON snapshots (`Game.serialize`) in IndexedDB
(`golden_age/saves/current`), with a localStorage fallback and a metadata record
for the title screen. `src/save/save.js` has versioned `migrate()`; add a step
and bump `SAVE_VERSION` when the schema changes.

## 4. Rendering

### Ocean

`src/ocean/ocean.js`:

1. A 64×64 RGBA16F texture stores the Phillips spectrum `h0(k)` and `h0(-k)`.
2. Each frame a shader evaluates `h(k,t) = h0(k)e^{iωt} + conj(h0(-k))e^{-iωt}`
   with deep-water dispersion `ω = sqrt(g|k|)`.
3. Two 6-pass inverse FFTs (horizontal + vertical DIF butterflies) ping-pong
   through 64² float targets. The ocean vertex shader samples the result with a
   bit-reversed UV and derives normals by finite differences. Three LODs: 900 m
   detail patch, 4 km mid patch, 24 km horizon.
4. The fragment shader blends deep/shallow water, fresnel sky reflection, sun
   glitter, ripple detail, foam, caustic shimmer and exponential fog.

`src/ocean/fft.js` runs the same spectrum on the CPU at 10 Hz into a 64² height
field. Buoyancy samples bow/stern/port/starboard and integrates heave with a
spring-damper plus damped pitch/roll. Hulls lean into waves and heel under sail;
nothing is scripted bobbing.

### Sky / weather

`Sky` renders a shader dome (sun, moon, stars, cloud layers, lightning wash, rain
haze) and owns the sun/hemisphere/ambient lights. `WeatherFX` draws rain and a
reusable lightning light. Ocean and sky receive the same climate/sun objects.

### Models / textures

`src/render/textures.js` generates wood, deck, sail, stone, plaster, roof, thatch,
cobble, sand, flag and parchment canvases. `models.js` lofts hulls from
cross-sections, builds decks, masts, yards, sails, rigging, guns, crew instances,
flags, islands with harbour shelves, nation-specific towns, ballrooms, decks and
ruins. Static geometry is merged by material (`mergeStaticMeshes`) after
construction, cutting the port from ~2,400 to ~300 draw calls.

## 5. Physics and combat

`src/ship/ship.js` integrates speed, yaw and position. Drive is
`def.speed × sail × pointOfSail × wind × hull × rigging × crew × navigation`.
Rudder authority scales with speed and drops in storms. A compression factor of
3.4 makes passages take minutes rather than hours while displayed speeds stay in
knots.

`gameplay/naval.js` fires from the correct side, spawns ballistic projectiles
with gravity and resolves hits by distance/height. Round damages hull, chain
tears sails, grape kills crew. Escorts and AI ships use the same system. Sinking
drops loot, changes reputation/fame and can trigger family/nemesis consequences.

`gameplay/boarding.js` stages a deck at the player's position, resolves crew
melee with a rally action, then hands to `Duel`. Victory offers loot, a prize, a
release or freeing family. `duel.js` is a four-stance directional system with
telegraphs, parries, feints, kicks, pistols, dodges, stamina and stagger windows.

## 6. AI

`Simulation` runs ~46 ships independent of the player. Merchants choose cargo and
destinations, navies patrol and capture ports, pirates hunt, damaged ships flee.
Utility decisions combine nationality, war state, hull, crew, cargo, player
distance and aggro. Special ships physically sail and apply effects on arrival
(wealth, defence, governor, raid, war declaration). Nemesis flagships hunt the
player and free family on defeat. Governor quests are generated from live state
by `QuestLog` instead of a static list.

## 7. UI and audio

`UI` owns the HUD, minimap, banners, toasts and every panel. The chart is SVG
(clickable, crisp and exportable); markets, shipyard, tavern, governor, skills,
logbook, map, codex, settings and retirement are DOM sheets. `DialogueUI`
provides typewriter text and numbered choices.

`AudioEngine` schedules a 32-step minor-key motif whose pattern, tempo and drums
change with mood (menu/sea/port/combat/dance/storm). SFX are synthesized from
oscillators/noise (cannons, steel, hits, coins, fanfares, dance notes); the
ambient bed is storm-driven filtered noise. No audio files are loaded.

## 8. Performance

- 60 FPS at 1920×1080 on a mid-range GPU (AMD RX 590 measured).
- Static geometry merged by material; AI ships beyond 3 km culled; AI shadows
  disabled; 64² FFT; 1024² shadow map; HUD DOM writes at 10 Hz; panels draw only
  when open; projectiles/effects removed on death; asynchronous saves.

## 9. Extending the world

Add rows to `src/data/ports.json` / `ships.json` / `items.json` or ship a mod in
`public/mods`. The town generator, markets, AI, chart and shipyard pick new
content up automatically. The systems and hooks for 30+ ports and 27+ ship
classes are already exercised; the remaining AAA gap is authored art, voice,
recorded score and long-form level design, not engine capability.
