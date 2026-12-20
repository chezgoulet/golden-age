# Golden Age — Graphical / Immersion Gauntlet report

Branch: `feat/gauntlet-1` (base `origin/testing` @ `13b485a`) · worktree
`/home/c/big/git/golden-age-wt/gauntlet-1` · no push, PR or merge performed.

This pass raises Golden Age's presentation from procedural tech-demo toward a
third-person open-world adventure look while keeping the Sid Meier's Pirates!
simulation, saves and modes intact. All visual additions are original or
Quaternius CC0 (see `CREDITS.md`); no Ubisoft or CC-BY assets are included.

A second pass used **Blender 5.2.6 LTS** (`blender --background --python`) to
join the multi-part Quaternius outfit meshes into single-mesh skinned GLBs,
added leafy **CommonTree** broadleaf trees, cut town draw calls with
per-preset caps / gear LOD / material caching / shared-material merging, and
finally **benchmarked the build on real GPU hardware** (AMD Radeon RX 590,
1920×1080, WebGPU + WebGL2) instead of leaving performance at SwiftShader-only
estimates.

## Commits

| Commit | Contents |
| --- | --- |
| `0407208` | `feat(characters): rig Quaternius CC0 outfits and add period arms` — curated CC0 library, loader, rigged character/animation state machine, first-person rig, procedural weapon meshes, 13-weapon roster & armoury sim, duel/loadout integration, credits, unit tests |
| `5aa98f9` | `feat(world): add living towns, fauna and lush island dressing` — deterministic town director, systemic population/dress/guards/lights/stalls/bunting/barricades, enhanced topography, merged town geometry, Quaternius flora/rocks/props, land/air/sea fauna, ocean wildlife, town tests |
| `e8a6410` | `feat(ships): upgrade hero and AI ship models and set pieces` — detailed hero ship builder (hull, sail plans, guns, stern gallery, rigging/ratlines, flags, lanterns, props, rigged crew), upgraded AI ships, richer ballroom/ruin/dig scenes |
| `82c68cc` | `feat(on-foot): add first/third-person captain, combat and armory UI` — orbit/first-person camera with collision, movement/building/water collision, sword/firearm draw/use/reload, muzzle FX, armoury UI, HUD on-foot line, floating-gear/GI fixes, land-battle on-foot captain + rigged squads, README |
| `859ad15` | `test(gauntlet): verify on-foot, weapons, towns, fauna, ships with 1080p shots` — gauntlet browser check, screenshot/perf harnesses, e2e gauntlet section, QA JSON, 1080p screenshots + before/after sheets |
| `5046c34` | `docs(gauntlet): record architecture, verification, performance and remaining gaps` — first-pass architecture/completion/report write-up |
| `1d36cb5` | `chore(gauntlet): align screenshot harness default URL and report note` |
| `d2c33d4` | `perf(gauntlet): join outfits in Blender, add common trees and town LOD` — Blender-joined outfit GLBs, CommonTree assets + licence, town caps / gear LOD / material cache / merge-by-material, docked flagship hidden ashore, debug duel-finish helper, hardware WebGPU/WebGL2 benchmark script, credits/tests updated |
| final docs commit | `docs(gauntlet): refresh 1080p evidence, hardware benchmarks and report` — this report, architecture/completion updates, refreshed SwiftShader screenshots, hardware port captures, QA JSON including hardware benchmarks |

## What changed against the brief

### 1. Player captain — first and third person on foot
- `src/render/character.js` adds `createFirstPersonRig` (camera-parented
  sleeves, cuffs, gloved hands and the active weapon) and a rigged third-person
  captain with visible body, coat, hat, scabbard, holster and hand-held weapon.
- `src/game/game.js`: `V` toggles third-person orbit / first-person eye camera;
  `WASD`/arrows move camera-relative with walk/sprint speeds, `Shift` runs;
  `Q` draws/holsters the sword; `F` draws/fires the firearm; `Space` strikes or
  shoots with the drawn weapon; `R` reloads on the item's reload timer.
- Movement resolves against building footprints, shoreline/water and map
  bounds. The orbit camera sweeps building AABBs and terrain height and pulls
  in before clipping. First-person hides the body, shows arms/weapon, and uses
  eye-height look pitch.
- The same captain/soldier rigs are used in duels, boarding, the land-battle
  landing party (walkable captain + rigged squads), ballroom, dig site and lost
  city. Controls are shown in the help screen, HUD hint and README; bindings
  are remappable and unit-tested.
- Persistence: first/third-person view, camera yaw/position and drawn weapon
  are saved/restored in `state.view`.
- The docked flagship model is hidden while exploring ashore (restored for
  duels/boarding and on leaving port), so it no longer overlaps the town view
  or spends draw calls at the quay.

### 2. Rigged characters and animation
- Quaternius CC0 outfits (`Male/Female Peasant`, `Male/Female Ranger`) and the
  Universal Animation Library 1 & 2 (85 in-place clips) are loaded once in
  `src/render/assets.js`. Both libraries share the 65-bone outfit skeleton;
  clips are retargeted per character by bone name (unit test verifies every
  clip used exists in the shipped GLBs and all 65 bones match).
- **Blender-joined outfits (second pass):** each outfit was imported into
  Blender 5.2.6 LTS, its 5/10 skinned parts joined into a single mesh object,
  and exported as one GLB preserving the 65-joint skin and the three embedded
  CC0 textures. Each character is now one skinned mesh (one or two primitives)
  instead of 4–10 skinned parts. `tests/immersion.test.js` asserts the one-skin,
  65-joint, single-mesh, ≥3-image structure for every outfit.
- `ANIM_STATES` covers idle, walk, run, sprint, talk, sit, crouch, sword draw,
  three-hit sword combo, heavy/combo strings, parry, block, feint, hit, death,
  pistol aim/idle/fire/reload, kick, dodge (roll), dance, cheer, pick-up, farm
  harvest/plant, chopping, fixing, carrying, lantern/torch, push, folded arms,
  rail lean, drink and swim.
- Hero characters use UAL `AnimationGroup`s cloned with retargeting; crowd
  characters run the same state machine with minimal period gear on medium/low
  for performance. Quality `low` falls back to static procedural characters
  for town NPCs (the player captain on foot keeps the rigged body).
- Layered period garments are original procedural geometry attached to bones:
  tricornes/bicornes/bandanas/straw/caps/feathered hats, coats with skirt,
  lapels, cuffs and brass buttons, gowns with stomacher/flounce/bows, sashes,
  belts, buckles, epaulettes, wigs, aprons, robes, necklaces, scabbards,
  holsters, pouches, tools and native regalia. They are merged per bone and
  material to reduce draw calls.
- Browser QA verifies skeletons are bound and advancing (frame and bone
  quaternion change across renders) and that posed duelists/animations play in
  the real game.

### 3. Swords and firearms
- `src/data/items.json` + `src/sim/weapons.js` add 13 period weapons:
  - **Swords:** Sailor's Cutlass (cutlass), Fine Rapier (rapier), Gentleman's
    Smallsword (smallsword), Highland Broadsword (broadsword), Boarding Axe
    (boarding_axe), Balanced Sword (swept-hilt).
  - **Firearms:** Sea Service Flintlock, Matchlock Pistol, Duelling Pistol,
    Brace of Pistols (pistol family), Blunderbuss, Sea Musket, Dragoon Carbine
    (long-gun family).
- Each has distinct procedural mesh geometry/materials
  (`src/render/weapons.js`), price, rarity, description and stats: damage,
  speed, parry window, stagger, reach; shots, reload, range, spread/stagger.
- Every captain starts with a cutlass + sea-service flintlock. Port
  shipwright/armouries stock arms by wealth/defence/haven (poor ports sell only
  common pieces, native villages none; rich/defended ports stock rares).
  Buying spends gold, records discovery and auto-equips an empty slot;
  `equip-item` in the armoury and logbook handles separate sword/firearm slots.
- Stats flow into `DuelState`: damage, stamina cost, stagger/guard chip, parry
  window, shot count, pistol damage/stagger and reload. Boarding/duels use the
  effective loadout (weapon + skills); equipped smallsword grants charm.
- Discovery: boarding captures, buried treasure and lost-city clears can yield
  unowned weapons (no duplicates); log entries and toasts announce finds.
  Items, equipped slots and `discoveredWeapons` persist through saves/loads and
  old saves are normalised in `World.deserialize`.
- UI: `#armoury-grid` weapon cards show slot, rarity, summary stats, price and
  owned/equipped state; logbook Hold lists both slots and lets the player equip.
  HUD objective shows current view, drawn weapon/ammo/reload state and town
  mood. Tests cover every family and live stat differences; browser QA buys and
  equips through the real overlay and saves/loads.

### 4. World filling — flora, fauna, topography, geology
- `src/render/port.js`: new height field with a flat town plateau, carved
  harbour inlet, quays, ramp, rolling hill ring, dunes, wide beaches, shelving
  seabed, rock/cliff coloring, sea stacks, scenic landmark paths and islands
  built from 44×88-ring terrain meshes.
- Dressing per town: Quaternius palm variants, **CommonTree_1..3 leafy
  broadleaf trees** around the town green and in the island's inland belt,
  bamboo clusters, ferns, flower bushes, bushes, grass tufts, rocks/sea stacks,
  driftwood, flotsam (boats, barrels, crates, anchors), harbour cargo, quay
  rails/bollards, lantern posts, market stalls with produce, well, town walls,
  fountains, benches/planters, bunting, heraldic cloth banners and war
  barricades. Town trees are rejected near doors/lanes/the central plaza and
  placed on the plateau so they frame the town without blocking interactions.
- `src/render/fauna.js`: rigged Quaternius chickens, pigs, dogs, cats, horses,
  crabs, pigeons, dolphins, shark, manta and whale plus procedural goats,
  iguanas and gulls. Town animals wander/idle on pasture, streets, beach and
  shore; gulls circle overhead; sea life patrols and leaps beyond the harbour;
  an open-sea pod escorts the flagship with leaping dolphins, shark/manta,
  whale and gulls. Species counts follow the town profile.
- Performance: static town geometry is merged by the actual material object
  (`material.uniqueId`), so palms/ferns/town props from the same source
  container collapse into shared-material merged meshes (44–62 merged meshes
  depending on preset/visibility). Untextured decorative materials are cached
  by colour. Quaternius static instances are converted to shared-geometry
  clones before merging; the current town is enabled alone and cached until its
  profile signature changes.

### 5. Living towns and cities
- `src/sim/towns.js` deterministically converts live port state into a profile:
  - **Wealth 1–4**: visible ambient budget, role mix (merchants, vendors,
    dockworkers, sailors, children, beggars, drunks, smugglers, scoundrels,
    pickpockets, patricians, courtiers, musicians, refugees, blacksmiths,
    carpenters, guards, soldiers, natives, priests), dress tier/colours, stalls,
    lanterns/lit windows/intensity, bunting, banners, cleanliness, flower boxes
    vs boarded windows/puddles/rubble/broken cart, fountain, animals.
  - **Defence 1–4**: guards/patrols, coastal guns, stronger town type.
  - **Owner/nation**: uniforms/coat colours for guards/soldiers, heraldic
    banners, flags, architecture palette; conquest flips them immediately.
  - **War**: soldiers, patrols, checkpoints, barricades, refugees, bunting,
    higher tension and ambient population.
  - **Blockade/unrest**: fewer stalls/people/lanterns, shuttered look.
  - **Havens / villages / missions**: smugglers/scoundrels/contraband in havens;
    native and mission roles/animals elsewhere.
- `buildPortVisuals` consumes the profile for materials, stalls, lights,
  populations, fauna and props. `Game.getPortVisual` compares profile
  signatures and rebuilds the town when simulation state changes.
- **Draw-call budget (second pass):** visible rigged population caps scale by
  preset while the simulation roster/profile is unchanged: high 13 crowd + 5
  guards, medium 9 + 4, low 6 + 2 (proportional to town wealth/defence so rich
  > poor remains visible on every preset). Town NPCs use minimal gear; small
  non-skinned gear sub-meshes on rigged townsfolk are hidden beyond 12 m (high)
  / 10 m (medium) on a 0.3 s LOD clock, keeping bodies, dress colour and
  animation. Low uses static merged procedural characters for townsfolk.
- QA verifies rich vs poor visible differences in the browser (crowd, guards,
  stalls, lanterns, dress, fauna, traits) and unit tests cover all 53
  settlements plus each driver.

### 6. Ships
- `src/render/ship.js` hero builder: lofted textured hull, nation accent gun
  stripe/wales, class-aware rigs (war canoe with carved prow/feathers/paddles;
  lateen triangular sails; sloop/ketch/schooner gaff sails + jibs/booms; square
  rigs with 2–3 tiers, reef bands, spanker, bowsprit/jibboom), billowing sail
  animation, gun ports with hinged lids/frames/muzzles, stern castle/forecastle,
  glowing stern gallery windows + gilded trim + quarter galleries, gilded
  winged figurehead, ship's wheel/capstan/hatches, shrouds + ratlines + stays,
  three stern lanterns, enhanced nation flags, masthead pennants, signal flags,
  Quaternius deck props and 3–5 rigged UAL deck crew.
- AI traffic (`buildSimpleShip`) now has a textured lofted hull with national
  stripe/castle/stern windows, gun ports, curved sails, masts/yards, rigging,
  lanterns, flags, cargo and animated billow/flag updates.
- Duel staging places the pair on the deck centreline, clears the stage of
  crew/hatches for the fight and restores crew after. All seven representative
  classes (war canoe → first rate) are built in QA.

### 7. Overall look/polish
- Golden-hour captures with high preset, glowing windows/lanterns, quays,
  bunting/banners, crowds in period dress, rigged fauna, lush palms/ferns and
  now leafy broadleaf trees, hills/sea, refined ships and close-up cast.
- Runtime GI probe was fixed to avoid sampling its own cube target during
  capture (no feedback-loop warnings; binds ~136–140 town materials after
  capture in the final benchmark runs).
- Sea/island/town/duel/ship/armoury/poor-vs-rich/fauna/GPU screenshots are in
  `docs/screenshots/gauntlet-*.png` with before/after sheets from the previous
  `look-pass` baseline.

## Blender / asset-authoring notes

Blender 5.2.6 LTS was invoked headless at `/home/c/.local/bin/blender`:

```bash
/home/c/.local/bin/blender --background --python /tmp/opencode/join_outfits.py -- \
  public/assets/quaternius/characters/outfits /tmp/opencode/joined
```

The script imported each Quaternius outfit glTF, selected its mesh parts
(5 each for Peasant, 10 each for Ranger), ran `bpy.ops.object.join()`, and
exported a GLB with the armature/skin intact (`export_animations=False`,
`export_yup=True`). Resulting GLBs (each: 1 mesh, 2 primitives max, 1 skin,
65 joints, 3 embedded 1024 px JPEG maps):

| Outfit | Joined parts | Verts | Materials | GLB size |
| --- | --- | --- | --- | --- |
| `Male_Peasant.glb` | 5 → 1 | 5,803 | 1 | 1.07 MB |
| `Female_Peasant.glb` | 5 → 1 | 9,748 | 2 | 1.42 MB |
| `Male_Ranger.glb` | 10 → 1 | 25,108 | 2 | 3.05 MB |
| `Female_Ranger.glb` | 10 → 1 | 21,435 | 2 | 3.11 MB |

The CommonTree models were taken from the pack's provided glTF form; their
3.8–4.2 MB bark PNGs were resized to 1024/512 px JPEG and the alpha-masked leaf
texture kept PNG, with the licence copied to
`public/assets/quaternius/licenses/`.

## Verification (final runs, this worktree)

Environment: headless Chromium (`chromium-1234` for SwiftShader harnesses;
`chromium-1255` with Vulkan/WebGPU flags for hardware benchmark), Playwright
Core, dev server `http://localhost:5173/` (Vite), `PATH="$HOME/.local/bin:$PATH"`.
All commands below were run from the worktree root.

| Command | Result |
| --- | --- |
| `npm test` | **PASS** — 11 test files, **92 tests** (70 existing + 22 new in `tests/weapons.test.js`, `tests/towns.test.js`, `tests/immersion.test.js`) |
| `npm run build` | **PASS** — Vite production build succeeded (existing chunk-size / dynamic-import warnings only) |
| `SHOT_DIR=/tmp/opencode/final2-smoke npm run smoke` | **PASS** — 0 failures, 0 console errors, 25 checks; simulated step 10.97 ms, reported fps 20; screenshots in `/tmp/opencode/final2-smoke` |
| `SHOT_DIR=/tmp/opencode/final2-e2e npm run e2e` | **PASS** — 0 failures; 51 checks including 15 new `gauntlet:` browser checks |
| `GAUNTLET_JSON=docs/qa/gauntlet-check.json npm run gauntlet` | **PASS** — 0 failures, 0 console/page errors, 31 checks; evidence JSON in `docs/qa/gauntlet-check.json` |
| `GAME_URL=http://localhost:5173/ npm run gauntlet:shots` | **PASS** — 10 fixed 1920×1080 high-preset SwiftShader screenshots + 0 page errors; files in `docs/screenshots/gauntlet-01..10-*.png` |
| `GAME_URL=http://127.0.0.1:5173/ PERF_JSON=docs/qa/gauntlet-performance.json node scripts/perf-gauntlet.mjs` | Completed — updated SwiftShader numbers below |
| `BENCH_BACKEND=webgpu BENCH_JSON=docs/qa/gauntlet-gpu-webgpu-1080p.json node scripts/gpu-gauntlet-benchmark.mjs` | **PASS** — hardware WebGPU benchmark complete, 0 errors |
| `BENCH_BACKEND=webgl2 BENCH_JSON=docs/qa/gauntlet-gpu-webgl2-1080p.json node scripts/gpu-gauntlet-benchmark.mjs` | **PASS** — hardware WebGL2 benchmark complete, 0 errors |

New browser checks in `npm run gauntlet` and `npm run e2e` cover: asset/clip/
model loading; hero ship crew/sails/pennants/wildlife; Tortuga rigged player
and systemic crowd/guards/fauna/dressing; clip frame + bone advance; WASD
movement, building collision and orbit-camera collision; real `V` toggle to
first person and back with arms rig; real `Q` cutlass draw, `Space` sword
strike, `F` flintlock fire, empty dry-fire and `R` reload timer; armoury
overlay cards/families, UI buy/equip, loadout change and save/load
persistence; rigged/armed animated duelists and cleanup; rich-vs-poor visible
population/dress/stalls/lights; and seven ship classes from war canoe to first
rate.

QA helpers `Game.debugFinishDuel()` / `__GAME__.winDuel()` now complete a duel
synchronously (normal play keeps the 1.2 s death-pose beat), removing
SwiftShader frame-starvation flakiness in the smoke/e2e/gauntlet harnesses.

### New unit tests (22)
- `tests/weapons.test.js` (10): family coverage & period-only roster, starting
  gear, port stock by wealth/defence/haven/native, buying/auto-equip/gold,
  separate slots, save/migrate persistence, discovery without duplicates, duel
  damage/stamina/parry/stagger differences, firearm shot/damage/stagger/reload
  differences, smallsword charm + effective loadout.
- `tests/towns.test.js` (6): wealth→population/dress/lights/stalls/animals;
  defence/war→guards/soldiers/refugees/barricades/tension; allegiance/conquest
  uniforms/signature; haven/village/mission/blockade/unrest; determinism &
  change; all 53 settlements valid.
- `tests/immersion.test.js` (6): shipped CC0 files/licenses/credits/size limit
  (including joined GLB structure and the Stylized Nature MegaKit CC0 licence);
  every catalog model and every `ANIM_STATES` clip exists (and required
  coverage); 65-bone rig compatibility between outfits and UAL; role palettes /
  town wiring; generated mesh hierarchy for every weapon in the roster via
  NullEngine; on-foot bindings and docs/controls copy.

## Performance — honest measurement

### Real GPU (AMD Radeon RX 590 via Vulkan/radv, 1920×1080)

`scripts/gpu-gauntlet-benchmark.mjs` (also `npm run bench:gpu`) pins the quality
controller per sample, uses Chromium 1255 with Vulkan/WebGPU flags
(`--enable-unsafe-webgpu --enable-features=Vulkan,WebGPU,WebGPUDeveloperFeatures
--use-angle=vulkan`) and disables background throttling. WebGL2 disables
`navigator.gpu` on the page. JSON evidence:
`docs/qa/gauntlet-gpu-webgpu-1080p.json`,
`docs/qa/gauntlet-gpu-webgl2-1080p.json`. Hardware Port captures:
`docs/screenshots/gauntlet-11-gpu-port-webgl2.png` (WebGL2) and
`docs/screenshots/gauntlet-12-gpu-port-webgpu.png` (WebGPU).

| Sample (preset) | Backend | Render res | FPS | Avg / p50 / p95 / p99 ms |
| --- | --- | --- | --- | --- |
| Sea high | WebGPU | 1920×1080 | **59.5** | 16.8 / 16.7 / 16.8 / 18.6 |
| Port high, full town | WebGPU | 1920×1080 | **51.6** | 19.36 / 18.3 / 20.7 / 44.6 |
| First-person cutlass high | WebGPU | 1920×1080 | **49.7** | 20.12 / 18.3 / 19.8 / 103.8 |
| Port medium | WebGPU | 1536×864 | **56.7** | 17.63 / 16.6 / 17.6 / 34.6 |
| Port low | WebGPU | 1152×648 | **55.4** | 18.04 / 16.7 / 16.8 / 16.9 |
| Sea medium | WebGPU | 1536×864 | **59.8** | 16.71 / 16.7 / 16.8 / 27.7 |
| Sea high | WebGL2 | 1920×1080 | **59.7** | 16.75 / 16.7 / 16.8 / 17.1 |
| Port high, full town | WebGL2 | 1920×1080 | **58.5** | 17.09 / 16.7 / 18.0 / 20.3 |
| First-person cutlass high | WebGL2 | 1920×1080 | **56.6** | 17.66 / 16.6 / 18.2 / 39.9 |
| Port medium | WebGL2 | 1536×864 | **56.9** | 17.59 / 16.7 / 16.8 / 45.5 |
| Port low | WebGL2 | 1152×648 | **60.0** | 16.67 / 16.7 / 16.8 / 16.9 |
| Sea medium | WebGL2 | 1536×864 | **60.0** | 16.67 / 16.7 / 16.8 / 16.8 |

Town state in the high sample: 7 fixed NPCs, **13 crowd + 5 guards** visible
(roster 7/13/5), **62 merged static meshes**, fauna kinds
chicken/dog/cat/iguana/crab/gull/pigeon/dolphin/manta/shark/whale, runtime GI
probe bound (~140 WebGPU / ~136 WebGL2 town materials), god-rays on. Medium is
7/9/4, low is 7/6/2 with 44 merged meshes.

Interpretation, honestly: the open sea holds ~60 fps on both backends at 1080p
high; the full high-preset town is **58.5 fps / p99 20.3 ms on WebGL2** but
**51.6 fps / p99 44.6 ms on WebGPU** on this RX 590 (the WebGPU high preset
also shows occasional 100–180 ms spikes in the first-person sample). That is a
large improvement over an unoptimized full rigged crowd (the baseline breakdown
had 37 rigged people with 542 gear meshes and dropped into the low-30s fps),
but it is **not a locked 60 fps everywhere**; the medium preset holds ~57 fps
on both backends and low holds 55–60 fps. The residual gap is recorded under
"Remaining gaps" rather than claimed as complete.

### SwiftShader headless (software rasterizer — correctness/scaling only)

`docs/qa/gauntlet-performance.json` (1280×720 viewport, headless Chromium 1234,
ANGLE Vulkan 1.3 SwiftShader; 3 painted frames per sample — treat only as
software smoke data, not a hardware FPS target):

| Preset | Render res | Visible meshes | Crowd / guards | Fauna land / sea | Glow / shadows | Painted fps |
| --- | --- | --- | --- | --- | --- | --- |
| low | 768×432 | 173 | 6 / 2 | 11 / 4 | off / off | 1.03 (971 ms) |
| medium | 1024×576 | 477 | 9 / 4 | 13 / 5 | off / on | 1.07 (933 ms) |
| high | 1280×720 | 512 | 13 / 5 | 17 / 6 | on / on | 0.71 (1400 ms) |

- Simulation step (120 updates): **1.34 ms/update**.
- Open sea at medium: 1.67 painted fps in SwiftShader.
- Quality scaling is real and verified structurally (resolution, shadows,
  glow, visible meshes, rigged-vs-static crowd, people caps, fauna count, flora
  density; proportional caps keep rich>poor population on every preset).
  Painted fps in SwiftShader is ~1 fps and is dominated by the software
  rasterizer; use the real-GPU table above for performance conclusions.

## Screenshots (1920×1080, `docs/screenshots/`)

| File | Scene |
| --- | --- |
| `gauntlet-01-town-third-person.png` | Third-person captain in Tortuga plaza: crowd, guards, bunting, banners, barricades, fountain, stalls, leafy trees |
| `gauntlet-02-first-person.png` | First-person view: sleeve/cuff/hand + cutlass, HUD view/weapon line, town ahead |
| `gauntlet-03-character-closeup.png` | Close cast shot: pirate with duelling pistol, daughter in ballgown, red guard and blue captain with swords |
| `gauntlet-04-armoury.png` | Shipwright & Armoury overlay with all 13 weapon cards, rarity, stats, prices |
| `gauntlet-05-island-fauna.png` | Lush Tortuga island: broadleaf trees, palms, bamboo, ferns, plaza, town, hills and sea |
| `gauntlet-06-fauna-closeup.png` | Procedural iguana on the hillside with palms/foliage and town chicken |
| `gauntlet-07-port-wealthy.png` | Havana forced wealth 4/defence 4, peace: fountain, 6 stalls, bunting, guards/crowd, fine-silk dress |
| `gauntlet-08-port-poor.png` | Same Havana/camera forced wealth 1/defence 1, unrest: boarded windows, puddles, 2 stalls, fewer/raggedly dressed people, no bunting |
| `gauntlet-09-ship.png` | Hero brigantine at golden hour: sails/rigging, gun ports, stern gallery/lanterns, deck crew, gulls, dolphins/shark fins, wake |
| `gauntlet-10-duel.png` | Deck duel: animated captain and pirate mid-swing, crew cleared, HUD bars |
| `gauntlet-11-gpu-port-webgl2.png` | Real-GPU WebGL2 capture of the full high-preset Tortuga port (RX 590, 1920×1080) |
| `gauntlet-12-gpu-port-webgpu.png` | Real-GPU WebGPU capture of the full high-preset Tortuga port (RX 590, 1920×1080) |
| `gauntlet-compare-town.png`, `gauntlet-compare-duel.png`, `gauntlet-compare-ship.png` | Before (`origin/testing` look-pass baseline) vs after side-by-side sheets |

The first ten are fixed-camera, high-preset SwiftShader captures (adaptive
quality controller pinned) from `scripts/gauntlet-shots.mjs`; 11–12 are
hardware GPU captures from `scripts/gpu-gauntlet-benchmark.mjs`. All were
regenerated on the current tree after the second-pass optimizations.

## Assets and credits

Curated Quaternius CC0 1.0 files only — **59 files, ~32 MB** under
`public/assets/quaternius/`: 4 Blender-joined outfit GLBs (65-bone rigs,
embedded 1024 px maps); UAL1 + UAL2 = 85 clips; 15 nature, 14 animal and 11
prop models plus 3 CommonTree glTF trees and their shared textures; 4 licence
texts. The full source/licence/asset list is in `CREDITS.md`. No QAL or
CC-BY/Poly Pizza CC-BY assets are included. `@babylonjs/loaders@9.36.0`
(Apache-2.0) was added as the only new dependency to load glTF/GLB.

## Remaining gaps / honest notes

- **Hardware 60 fps is not locked in the high-preset town on WebGPU:** measured
  51.6 fps avg (p99 44.6 ms) on RX 590 at 1920×1080; WebGL2 high measured
  58.5 fps (p99 20.3 ms). Sea high is ~59.5–59.7 fps, medium/low towns ~55–60
  fps. First-person high shows rare p99 spikes (WebGPU 103.8 ms / WebGL2
  39.9 ms). More town draw-call/lighting work (or a slightly lower high-preset
  crowd/shadow budget) would be needed for a strict 60 fps floor on WebGPU.
- **SwiftShader** remains ~1 fps and is useful only for correctness, scaling
  and fixed-camera captures — never cite its painted fps as hardware data.
- **Quality scaling trades population for speed:** high/medium/low show 13/9/6
  crowd and 5/4/2 guards (proportional to town profile); town NPCs use minimal
  gear, small non-skinned gear is culled beyond 12 m/10 m at high/medium, and
  low uses static merged procedural townsfolk. The underlying town profile and
  simulation population still reflect wealth/defence/war/nation on every
  preset.
- **Character fidelity:** Quaternius outfits are stylised, low-poly rigs layered
  with procedural period garments — not AAA facial rigs, lip-sync, cloth/hair
  physics or bespoke sculpts. First-person arms are procedural sleeves/gloves.
  Animation transitions switch clips rather than a full blend tree; attack
  timing is state-timer based. Outfits are single-mesh joined in Blender but
  still use the original 65-bone skeleton.
- **On-foot combat** is a port/land exploration layer: sword strikes and
  firearm shots raycast/stagger nearby townsfolk/guards (non-lethal) and log
  for QA; there is no full on-foot enemy health/duel encounter outside the
  existing duel/boarding modes. Land battle squad orders remain top-down/click
  with the captain now walkable; stealth retains its existing camera rather
  than first-person.
- **Towns** use deterministic zone-based crowd roaming (no navmesh); some
  decorative props/quay rails/fountain are not all colliders. Every town uses
  one of seven national/type layout archetypes plus seeded variation rather
  than 53 unique floorplans.
- **Fauna** is a bounded local system (town + escort pod), not a full island
  ecology; procedural iguana/goat/gull models are simple stylised shapes.
- **Ships:** AI traffic uses the lighter `buildSimpleShip` builder rather than
  the full hero builder; hero classes share the procedural hull/sail generator
  with class-driven sail plans/details. Sail billow is transform/scaling
  animation, not GPU vertex cloth.
- **Audio:** no new recorded weapon/footstep/crowd samples; existing
  synthesised score/SFX are reused. Not part of the gauntlet asset library.
- **Screenshots** are fixed-camera (SwiftShader for 01–10, hardware GPU for
  11–12) with the adaptive quality controller pinned; real-time frame pacing
  differs on GPU.
