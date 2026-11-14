# Golden Age — A Pirate's Tale of the Spanish Main

A browser-native, open-world pirate simulation in the spirit of *Sid Meier's Pirates! (2004)*: a living Caribbean of 40 named ports, four warring empires, dynamic trade, real-time naval combat, seamless boarding and swordfights, ballroom courtship, stealth, land battles, buried treasure and lost cities — in one continuous **three.js** world.

Everything is generated at runtime: ocean, ships, towns, characters, textures, music and sound effects. No binary assets, no game engine — just WebGL2, WebAudio and ES modules.

![The Caribbean](screenshots/sea.png)

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
# or
npm run build && npm run preview
```

Chrome, Edge, Firefox or Safari with WebGL2. Click **New Career**.

## Feature summary

| Area | Implementation |
|---|---|
| World | 40 named ports (English, French, Spanish, Dutch) + 6 native villages, 4 Jesuit missions, 5 pirate havens, at real Caribbean coordinates compressed into one seamless 3D sea. |
| Ocean | GPU FFT ocean (Phillips spectrum, 64² complex IFFT, 12 passes), multi-LOD meshes, sun glitter, foam, caustics, fresnel sky reflection, fog, storm roughness. CPU FFT mirror drives buoyancy. |
| Ship physics | 34 sailable classes with momentum, inertia, rudder response, sail trim, points of sail, wind shadow, storm damage, heeling and four-point spring-damper buoyancy. |
| Combat | Real-time broadsides with round/chain/grape shot, ballistic projectiles, reload, AI gunnery, prizes, loot, fleet escorts, seamless deck boarding, For Honor-style directional duels. |
| Ports | Third-person walking, taverns, markets, shipwrights/chandlers, governors, churches, forts, docks; interiors staged in the same scene with no loading screens. |
| Dance | 3D ballroom rhythm minigame, 24 notes, combos, gifts, dialogue choices, romance and marriage. |
| Stealth | Guard vision cones, crouching, disguises, suspicion, silent takedowns, prison rescue, caught→duel/bribe/surrender. |
| Land battles | Real-time marine squads, morale, siege fire, fort HP, port capture. |
| Economy 2.0 | Per-port/good stock and demand, production/consumption, war/blockade/famine prices, warehouses with storage, hireable trade captains, AI merchants. |
| Simulation | Four-empire politics, wars/peace, shifting borders, port capture, AI merchants/navies/pirates/nemeses, special ships (immigrants, troops, governors, raiders, declarations of war). |
| Progression | Fame 0–126 wired to every deed, 5 × 10-node skill trees, 8 specialists, equipment with real effects, aging, retirement, hall of fame, heir dynasty. |
| Content | 20 governors' daughters, 4 nemeses, 8 legends, 20 treasure maps, 36 fragments / 12 chains, 4 lost cities, 28 items, 16 goods, 30+ generated quests. |
| Presentation | Procedural materials/textures, shadows, day/night, stars, clouds, rain, lightning, flags and rigging, adaptive synth score, camera shake, photo mode (F2). |
| Platform | Remappable KBM + gamepad, three difficulties, colour-blind palette, subtitles, codex, versioned IndexedDB saves, JSON mods. |

## Controls

**At sea:** `W/S` trim sails · `A/D` rudder · `R` all sail · `F` furl · `Space` broadside · `1/2/3` round/chain/grape · `E` board/dock/dig · `M` chart · `L` logbook · `T` time ×4 · `Esc` pause.

**On foot:** `WASD` move · `Shift` run · `E` interact · `C` crouch · `M` map · `Esc` pause.

**Swordfight:** `U/I/O/K` attack left/high/right/low · press the matching stance to parry · `H` parry · `N` feint · `B` kick · `P` pistol · `V` dodge.

**Dance:** `WASD` on the beat. **Land battle:** `1–3` squads · click to move/attack · `Space` siege gun.

All bindings are remappable in Settings.

## Project layout

```
index.html                 DOM shell (canvas, HUD, overlay, dialogue)
src/main.js                entry point, mod loading, QA hooks
src/game/orchestrator.js   game loop, mode machine, transitions, economy actions
src/game/state.js          career creation, fame, aging, crew, derived stats
src/game/data.js           content library + mod loader
src/core/                  RNG, events, lightweight ECS, input, localization
src/world/                 calendar/climate, politics+AI simulation, markets, quests
src/ship/ship.js           ship physics and fleet instances
src/ocean/                 GPU/CPU FFT ocean, sky, weather
src/scenes/                sea (islands, ships, projectiles), port walking/stealth/land/lost city
src/gameplay/              naval, duel, boarding, dance
src/render/                procedural models and textures
src/ui/                    HUD, menus, chart, dialogue
src/audio/audio.js         adaptive procedural score and SFX
src/save/save.js           IndexedDB saves and migrations
src/data/*.json            data-driven content (moddable)
tools/generate-content.mjs deterministic content pipeline
tests/                     vitest content/simulation/save tests
scripts/                   smoke, e2e, perf and screenshot harnesses
docs/                      architecture, modding, content inventory, QA
```

## Tests and evidence

```bash
npm test          # 24 unit/integration tests
npm run build     # production bundle
npm run test:e2e  # every gameplay mode, save/load, retirement and heir
npm run perf      # 1080p frame-rate sample
npm run capture   # regenerate screenshots/
```

Measured on an AMD RX 590 at 1920×1080: **60 FPS at sea and in port**, 0 console errors, every mode exercised. See [docs/QA.md](docs/QA.md).

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — modules, data flow, FFT ocean, physics, AI, saves, performance.
- [Modding](docs/MODDING.md) — JSON ship/port/item schemas and content packs.
- [Content inventory](docs/CONTENT.md) — every port, ship, daughter, nemesis, legend, item, treasure and city.
- [QA report](docs/QA.md) — evidence, acceptance matrix and honest limitations.

## Honest limitations

This is a complete playable campaign loop and a broad implementation of the brief, not a 20-hour AAA production. Characters are stylised procedural figures without facial rigs/lip-sync; ES/FR localisation is stubbed; the score is synthesised rather than recorded orchestral audio; and the ocean uses a WebGL2 FFT rather than WebGPU compute. Details in the QA report.
