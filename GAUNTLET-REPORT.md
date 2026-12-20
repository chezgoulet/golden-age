# Golden Age — Graphical / Immersion Gauntlet report

Branch: `feat/gauntlet-1` (base `origin/testing` @ `13b485a`) · worktree
`/home/c/big/git/golden-age-wt/gauntlet-1` · no push, PR or merge performed.

This pass raises Golden Age's presentation from procedural tech-demo toward a
third-person open-world adventure look while keeping the Sid Meier's Pirates!
simulation, saves and modes intact. All visual additions are original or
Quaternius CC0 (see `CREDITS.md`); no Ubisoft or CC-BY assets are included.

## Commits

| Commit | Contents |
| --- | --- |
| `0407208` | `feat(characters): rig Quaternius CC0 outfits and add period arms` — curated CC0 library, loader, rigged character/animation state machine, first-person rig, procedural weapon meshes, 13-weapon roster & armoury sim, duel/loadout integration, credits, unit tests |
| `5aa98f9` | `feat(world): add living towns, fauna and lush island dressing` — deterministic town director, systemic population/dress/guards/lights/stalls/bunting/barricades, enhanced topography, merged town geometry, Quaternius flora/rocks/props, land/air/sea fauna, ocean wildlife, town tests |
| `e8a6410` | `feat(ships): upgrade hero and AI ship models and set pieces` — detailed hero ship builder (hull, sail plans, guns, stern gallery, rigging/ratlines, flags, lanterns, props, rigged crew), upgraded AI ships, richer ballroom/ruin/dig scenes |
| `82c68cc` | `feat(on-foot): add first/third-person captain, combat and armory UI` — orbit/first-person camera with collision, movement/building/water collision, sword/firearm draw/use/reload, muzzle FX, armoury UI, HUD on-foot line, floating-gear/GI fixes, land-battle on-foot captain + rigged squads, README |
| `859ad15` | `test(gauntlet): verify on-foot, weapons, towns, fauna, ships with 1080p shots` — gauntlet browser check, screenshot/perf harnesses, e2e gauntlet section, QA JSON, 1080p screenshots + before/after sheets |
| final docs commit | `docs(gauntlet): architecture, completion notes and gauntlet report` |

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

### 2. Rigged characters and animation
- Quaternius CC0 outfits (`Male/Female Peasant`, `Male/Female Ranger`) and the
  Universal Animation Library 1 & 2 (85 in-place clips) are loaded once in
  `src/render/assets.js`. Both libraries share the 65-bone outfit skeleton;
  clips are retargeted per character by bone name (unit test verifies every
  clip used exists in the shipped GLBs and all 65 bones match).
- `ANIM_STATES` covers idle, walk, run, sprint, talk, sit, crouch, sword draw,
  three-hit sword combo, heavy/combo strings, parry, block, feint, hit, death,
  pistol aim/idle/fire/reload, kick, dodge (roll), dance, cheer, pick-up, farm
  harvest/plant, chopping, fixing, carrying, lantern/torch, push, folded arms,
  rail lean, drink and swim.
- Hero characters use UAL `AnimationGroup`s cloned with retargeting; crowd
  characters run the same state machine, with minimal period gear on
  medium/low for performance. A procedural primitive fallback remains when the
  asset library is unavailable or quality is `low`.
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
- Dressing per town: Quaternius palm variants, bamboo clusters, ferns,
  flower bushes, bushes, grass tufts, rocks/sea stacks, driftwood, flotsam
  (boats, barrels, crates, anchors), harbour cargo, quay rails/bollards,
  lantern posts, market stalls with produce, well, town walls, fountains,
  benches/planters, bunting, heraldic cloth banners and war barricades.
- `src/render/fauna.js`: rigged Quaternius chickens, pigs, dogs, cats, horses,
  crabs, pigeons, dolphins, shark, manta and whale plus procedural goats,
  iguanas and gulls. Town animals wander/idle on pasture, streets, beach and
  shore; gulls circle overhead; sea life patrols and leaps beyond the harbour;
  an open-sea pod escorts the flagship with leaping dolphins, shark/manta,
  whale and gulls. Species counts follow the town profile.
- Performance: static town geometry is merged by material (characters, fauna
  and waving banners opt out); Quaternius static instances are converted to
  shared-geometry clones before merging; the current town is enabled alone and
  cached until its profile signature changes.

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
  bunting/banners, crowds in period dress, rigged fauna, lush palms/ferns,
  hills/sea, refined ships and close-up cast.
- Runtime GI probe was fixed to avoid sampling its own cube target during
  capture (no feedback-loop warnings; binds 122+ materials after capture).
- Sea/island/town/duel/ship/armoury/poor-vs-rich/fauna screenshots are in
  `docs/screenshots/gauntlet-*.png` with before/after sheets from the previous
  `look-pass` baseline.

## Verification (final runs, this worktree)

Environment: headless Chromium (`chromium-1234`, Playwright Core), SwiftShader
ANGLE/Vulkan WebGL2, dev server `npx vite --host 0.0.0.0 --port 5173`
(all scripts default to `http://localhost:5173/`; the final screenshot/perf
runs used `GAME_URL=http://localhost:5180/` / `127.0.0.1:5180` while both local
dev servers were running). `PATH="$HOME/.local/bin:$PATH"`.

| Command | Result |
| --- | --- |
| `npm test` | **PASS** — 11 test files, **92 tests** (70 existing + 22 new in `tests/weapons.test.js`, `tests/towns.test.js`, `tests/immersion.test.js`) |
| `npm run build` | **PASS** — Vite production build succeeded (existing chunk-size / dynamic-import warnings only) |
| `SHOT_DIR=/tmp/opencode/final-smoke npm run smoke` | **PASS** — 0 failures, 0 console errors, 25 checks; simulated step 10.08 ms, reported fps 14; screenshots in `/tmp/opencode/final-smoke` |
| `SHOT_DIR=/tmp/opencode/final-e2e npm run e2e` | **PASS** — 0 failures; 51 checks including 15 new `gauntlet:` browser checks |
| `GAUNTLET_JSON=docs/qa/gauntlet-check.json npm run gauntlet` | **PASS** — 0 failures, 0 console/page errors, 31 checks; evidence JSON in `docs/qa/gauntlet-check.json` |
| `GAME_URL=http://localhost:5180/ npm run gauntlet:shots` | **PASS** — 10 fixed 1920×1080 high-preset screenshots + 0 page errors; files in `docs/screenshots/gauntlet-*.png` |
| `GAME_URL=http://127.0.0.1:5180/ PERF_JSON=docs/qa/gauntlet-performance.json node scripts/perf-gauntlet.mjs` | Completed — results below (software rasterizer, not a hardware benchmark) |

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
- `tests/immersion.test.js` (6): shipped CC0 files/licenses/credits/size limit;
  every catalog model and every `ANIM_STATES` clip exists (and required
  coverage); 65-bone rig compatibility between outfits and UAL; role palettes /
town wiring; generated mesh hierarchy for every weapon in the roster via
  NullEngine; on-foot bindings and docs/controls copy.

## Performance — honest measurement (SwiftShader headless)

`docs/qa/gauntlet-performance.json` (1280×720, headless Chromium, ANGLE
Vulkan 1.3 SwiftShader, 3–5 painted frames per sample — treat as smoke-level
software data, not a hardware FPS target):

| Preset | Render res | Visible meshes | Crowd / guards | Fauna land / sea | Glow / shadows | Painted fps |
| --- | --- | --- | --- | --- | --- | --- |
| low | 768×432 | 587 | 6 / 2 | 11 / 4 | off / off | 0.79 (1269 ms) |
| medium | 1024×576 | 901 | 11 / 4 | 13 / 5 | off / on | 1.07 (933 ms) |
| high | 1280×720 | 1190 | 19 / 11 | 17 / 6 | on / on | 0.71 (1400 ms) |

- Simulation step (120 updates): **1.83 ms/update**.
- Open sea at medium: 1.39 painted fps in SwiftShader.
- Quality scaling is real and verified structurally (resolution, shadows,
  glow, visible meshes, rigged-vs-procedural crowd, people caps, fauna count,
  flora density; proportional caps keep rich>poor population on every preset).
  Painted fps in SwiftShader is ~1 fps at all presets and is dominated by the
  software rasterizer; it is **not** representative of hardware GPUs.
- **Not verified in this pass:** post-gauntlet 60/30 fps targets on real GPU
  hardware. The baseline repo recorded 60 fps at 1080p high on an AMD Radeon
  RX 590 before this content pass; this environment exposed only SwiftShader.
  The new content adds skinned meshes, merged town material groups and UAL
  clips, so hardware re-benchmarking is a real remaining validation item.

## Screenshots (1920×1080, `docs/screenshots/`)

| File | Scene |
| --- | --- |
| `gauntlet-01-town-third-person.png` | Third-person captain in Tortuga plaza: crowd, guards, bunting, banners, barricades, fountain, stalls |
| `gauntlet-02-first-person.png` | First-person view: sleeve/cuff/hand + cutlass, HUD view/weapon line, town ahead |
| `gauntlet-03-character-closeup.png` | Close cast shot: pirate with duelling pistol, daughter in ballgown, red guard and blue captain with swords |
| `gauntlet-04-armoury.png` | Shipwright & Armoury overlay with all 13 weapon cards, rarity, stats, prices |
| `gauntlet-05-island-fauna.png` | Lush Tortuga island: palms, bamboo, ferns, plaza, town, hills and sea |
| `gauntlet-06-fauna-closeup.png` | Procedural iguana on the hillside with palms/bamboo and town chicken |
| `gauntlet-07-port-wealthy.png` | Havana forced wealth 4/defence 4, peace: fountain, 6 stalls, bunting, guards/crowd, fine-silk dress |
| `gauntlet-08-port-poor.png` | Same Havana/camera forced wealth 1/defence 1, unrest: boarded windows, puddles, 2 stalls, fewer/raggedly dressed people, no bunting |
| `gauntlet-09-ship.png` | Hero brigantine at golden hour: sails/rigging, gun ports, stern gallery/lanterns, deck crew, gulls, dolphins/shark fins, wake |
| `gauntlet-10-duel.png` | Deck duel: animated captain and pirate mid-swing, crew cleared, HUD bars |
| `gauntlet-compare-town.png`, `gauntlet-compare-duel.png`, `gauntlet-compare-ship.png` | Before (`origin/testing` look-pass baseline) vs after side-by-side sheets |

## Assets and credits

Curated Quaternius CC0 1.0 files only — 65 files, ~29 MB under
`public/assets/quaternius/` (4 outfits with optimised 1024 px JPEG maps; UAL1 +
UAL2 = 85 clips; 14 nature, 14 animal and 11 prop GLBs + 3 licence texts).
The full source/licence/asset list is in `CREDITS.md`. No QAL or CC-BY/Poly
Pizza CC-BY assets are included. `@babylonjs/loaders@9.36.0` (Apache-2.0) was
added as the only new dependency to load glTF/GLB.

## Remaining gaps / honest notes

- **Hardware performance not re-verified** after the gauntlet additions (see
  above); SwiftShader headless runs at ~1 fps and only verifies correctness and
  quality scaling structure. Baseline 60 fps hardware data predates this pass.
- **Character fidelity:** Quaternius outfits are stylised, low-poly rigs layered
  with procedural period garments — not AAA facial rigs, lip-sync, cloth/hair
  physics or bespoke sculpts. First-person arms are procedural sleeves/gloves.
  Animation transitions switch clips rather than a full blend tree; attack
  timing is state-timer based.
- **On-foot combat** is a port/land exploration layer: sword strikes and
  firearm shots raycast/stagger nearby townsfolk/guards (non-lethal) and log
  for QA; there is no full on-foot enemy health/duel encounter outside the
  existing duel/boarding modes. Land battle squad orders remain top-down/click
  with the captain now walkable; stealth retains its existing camera rather
  than first-person.
- **Towns** use deterministic zone-based crowd roaming (no navmesh); some
  decorative props/quay rails/fountain are not all colliders. Every town uses
  one of seven national/type layout archetypes plus seeded variation rather
  than 53 unique floorplans. Medium/low presets intentionally cap rigged
  crowd/guards and low falls back to procedural characters.
- **Fauna** is a bounded local system (town + escort pod), not a full island
  ecology; procedural iguana/goat/gull models are simple stylised shapes.
- **Ships:** AI traffic uses the lighter `buildSimpleShip` builder rather than
  the full hero builder; hero classes share the procedural hull/sail generator
  with class-driven sail plans/details. Sail billow is transform/scaling
  animation, not GPU vertex cloth.
- **Audio:** no new recorded weapon/footstep/crowd samples; existing
  synthesised score/SFX are reused. Not part of the gauntlet asset library.
- **Screenshots** are fixed-camera, high-preset SwiftShader captures with the
  adaptive quality controller pinned; real-time frame pacing differs on GPU.
