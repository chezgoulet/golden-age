# Golden Age — A Pirate's Tale

A browser-native, open-world pirate simulation and spiritual successor to *Sid Meier's Pirates!* (2004), built with **Babylon.js** (WebGPU with WebGL2 fallback). Everything — ocean, ships, towns, characters, music — is generated at runtime from data files; there are no binary assets.

![sailing](docs/screenshots/sail.png)

## Run it

```bash
npm install
npm run dev          # http://localhost:5173
```

Production:

```bash
npm run build
npm run preview
```

Tests:

```bash
npm test             # 56 unit tests (simulation, content, saves, replay, playstyles)
npm run smoke        # headless Chromium: boot + every mode + save/load
node scripts/e2e.mjs # deep playthrough: 40 assertions across every system
```

The smoke/e2e scripts need a running dev server. Set `GAME_URL` if it is not
`http://localhost:5173/`, and `CHROME_PATH` if Playwright's Chromium lives
elsewhere. Screenshots are written to `/tmp/opencode/ga-shots`.

## What is in the box

**Rendering.** A real WebGPU compute ocean — WGSL evolves the Phillips spectrum and performs the 2D inverse FFT on the GPU, with CPU FFT fallback when WebGPU is absent (or when a software adapter's readback is too slow). All surfaces use Babylon PBRMaterial with an image-based lighting cube; tone-mapped ACES, shadows, glow, storm/rain/lightning and procedural clouds.

**World.** 53 named Caribbean settlements (41 ports, 6 native villages, 4 Jesuit
missions, 3 pirate havens) across the Spanish Main, Yucatán, Florida, the Gulf and
Bermuda. All are explorable on foot in seamless 3D with nation-specific
architecture, NPCs, interactive buildings and night lighting. Day/night, trade
winds, storms, rain, lightning and a 64² FFT ocean with buoyancy, foam, caustics
and shoreline surf.

**Ships.** 34 sailable classes from War Canoe to First Rate, each with masts,
sails, guns, crew, cargo, speed and handling. Rigid-body sailing with point of
sail, wind strength, inertia, rudder response, heel, pitch and genuine buoyancy
sampling the same FFT height field as the visuals.

**Combat.** Manual sail management, round/chain/grape shot, reload times,
broadside arcs, projectile tracers, fleet support, prizes, sinking, boarding
transitions and a For Honor-style directional duel (five stances, feints,
parries, stamina, pistols, kicks, crates, taunts) fought on the deck in 3D.

**Ports.** Governor's house with dynamically generated missions and a
governor's daughter, tavern with crew/specialists/legends/gossip, market with
buy/sell supply and demand, warehouse investment, shipwright (repair, upgrades,
ships, prizes), church, prison and a real dock.

**Living simulation.** Four empires declare war and make peace, capture ports
and shift wealth/defence. Immigrant ships, troop transports, pirate raiders,
new governors and war dispatches physically cross the map and can be
intercepted. Utility AI captains trade, patrol, raid, hunt and flee. Economy
2.0 reacts to blockades, wars and player trades; AI captains run player-owned
trade routes.

**Modes.** Naval combat, boarding and deck duels, land battles (real-time squad
commands, siege guns, morale), stealth (vision cones, line of sight, sound,
disguises, takedowns, prison rescues), dancing and courtship (rhythm + dialogue
+ gifts + proposals), treasure maps and digging, lost cities (navigation, traps,
glyph puzzles, guardians), family rescue, trading/smuggling, crew and fleet
management.

**Progression.** Fame 0–126 wired to every deed, five 10-node skill trees,
specialist crew with mechanical effects, 20 governors' daughters with
personalities and preferences, 4 nemesis captains, 8 legendary pirates,
retirement hall of fame, and a dynasty system that passes fame, gold and skills
to an heir.

**Performance.** Locked 60 fps at 1920×1080 on the high preset on an AMD Radeon RX 590 (WebGPU/Vulkan), p99 16.9 ms, no transition hitch >50 ms. Software fallbacks and integrated GPUs scale through the quality controller.

**Technical.** WebGPU compute + WebGL2 fallback, PBR/IBL materials with runtime port GI probes, full battle replay theatre with save persistence, mid-duel/boarding/storm saves, IndexedDB saves with localStorage fallback and versioned
migrations, deterministic seeded RNG, externalised English/Spanish/French
strings, remappable keyboard/gamepad controls, colourblind palettes, subtitles,
reduced motion, difficulty settings, quality scaling, photo mode, codex and
tutorial overlays.

## Controls

| Action | Keys |
| --- | --- |
| Sail / walk | `W` `A` `S` `D` or arrows |
| More / less sail | `R` / `F` |
| Interact / dock / board | `E` |
| Fire broadside | `Space` |
| Shot type | `1` round · `2` chain · `3` grape |
| Chart / log / pause | `M` / `L` / `Esc` |
| Radial menu | `G` |
| Duel | `I` `J` `K` `U` `O` strike · `H` parry · `N` feint · `B` kick · `V` dodge · `P` pistol |
| Dance | arrow keys / `WASD` in time |
| Stealth | `Ctrl` crouch, `E` takedown/free prisoner |
| Land battle | `1`–`4` squad, click to move, `C` charge, `H` hold, `B` bombard |
| Photo mode | `F2` |
| Battle theatre | Pause menu / radial → Battle Theatre |

Gamepad is mapped for movement, camera, sailing, combat, duelling and menus.
All bindings are remappable in Settings.

## Project layout

```
src/
  core/      rng, events, ECS, input, settings, saves, audio, i18n
  sim/       world, economy, politics, AI, crew, combat, duel, dance,
             stealth, land battle, treasure, quests, player
  render/    Babylon engine, FFT ocean, sky/weather, ships, ports, characters
  game/      orchestration, modes, set-piece scenes
  ui/        HUD, panels, dialogue, map, logbook, dance/duel HUDs
  data/      ports, ships, items/goods, skills, eras, nemeses, daughters,
             treasure, quests, codex (all JSON)
tests/       vitest suites
scripts/     headless smoke and deep playthrough QA
docs/        architecture, modding, completion report, screenshots
```

## Documentation

* [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — engine, simulation, ocean, save format.
* [`docs/MODDING.md`](docs/MODDING.md) — data schemas, runtime registry, events, save migrations.
* [`docs/COMPLETION.md`](docs/COMPLETION.md) — requirement-by-requirement status against GOAL.md, with evidence and known gaps.
* [`docs/QA.md`](docs/QA.md) — how the game is tested and what the test output means.

## Licence

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 Chez Goulet LLC (chezgoulet.org).

## Credits

Design, code and procedural content by the Golden Age team. Inspired by
*Sid Meier's Pirates!* (MicroProse, 1987; Firaxis, 2004). Built with
[Babylon.js](https://www.babylonjs.com/). All art, geometry and audio are
generated; no third-party game assets are included.

*The Marquis de Montalban remains entirely fictional, and entirely guilty.*
