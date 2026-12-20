# Golden Age — Graphical / Immersion Gauntlet report

Branch: `feat/gauntlet-1` (base `origin/testing` @ `13b485a`) · worktree
`/home/c/big/git/golden-age-wt/gauntlet-1` · no push, PR or merge performed.

This pass raises Golden Age's presentation from procedural tech-demo toward a
third-person open-world adventure look while keeping the Sid Meier's Pirates!
simulation, saves and modes intact. All visual additions are original or
Quaternius CC0 (see `CREDITS.md`); no Ubisoft or CC-BY assets are included.

Successive passes built on the first playable version:
1. **Content pass** — rigged Quaternius CC0 characters and UAL animation state
   machine, first/third-person captain on foot, 13-weapon period armoury with
   save persistence, living wealth/defence/war/allegiance towns, lush
   flora/fauna/topography, upgraded hero and AI ships.
2. **Blender-joined outfits + CommonTree pass** — **Blender 5.2.6 LTS**
   (`blender --background --python`) joined the multi-part Quaternius outfit
   meshes into single-mesh skinned GLBs; added leafy CommonTree assets; added
   town gear LOD/material merging; hardware benchmarking was introduced.
3. **60 fps lock pass** — profiled and removed the real 1080p town
   costs: animation-channel/keyframe bloat and offscreen animation ticking,
   per-frame GlowLayer scene re-rendering, GI-probe feedback/attach races,
   dynamic exposure grade churn, static-material draw calls, sky light churn,
   ocean texture cadence and per-frame HUD/minimap DOM churn. The final
   hardware benchmarks pass every sample on **WebGPU and WebGL2** at
   1920×1080 (60.0 / 59.6+ fps, p95 16.8 ms).
4. **Character body/clothing pass (current)** — fixed the hollow-clothes look
   visible in the gauntlet screenshots. The joined Quaternius outfits are
   clothing shells, so matching Quaternius **Universal Base Characters (CC0)**
   heads/necks, eyes, eyebrows, hair and (Male Peasant) forearms/hands were
   fitted to the 65-bone rigs in Blender; the rig facing was corrected (+Z
   forward); and the closed cylinder/sphere coat, robe and gown shells were
   replaced with open-front/cutaway arc panels, arm-bone sleeves/cuffs, curved
   draped sashes, shoulder-mounted epaulettes, snug headwear and a face-clearing
   periwig. A headless geometry regression test covers every role (male and
   female variants), plus fresh 1080p character close-ups and a town shot.

## Commits

| Commit | Contents |
| --- | --- |
| `0407208` | `feat(characters): rig Quaternius CC0 outfits and add period arms` — curated CC0 library, loader, rigged character/animation state machine, first-person rig, procedural weapon meshes, 13-weapon roster & armoury sim, duel/loadout integration, credits, unit tests |
| `5aa98f9` | `feat(world): add living towns, fauna and lush island dressing` — deterministic town director, systemic population/dress/guards/lights/stalls/bunting/barricades, enhanced topography, merged town geometry, Quaternius flora/rocks/props, land/air/sea fauna, ocean wildlife, town tests |
| `e8a6410` | `feat(ships): upgrade hero and AI ship models and set pieces` — detailed hero ship builder (hull, sail plans, guns, stern gallery, rigging/ratlines, flags, lanterns, props, rigged crew), upgraded AI ships, richer ballroom/ruin/dig scenes |
| `82c68cc` | `feat(on-foot): add first/third-person captain, combat and armory UI` — orbit/first-person camera with collision, movement/building/water collision, sword/firearm draw/use/reload, muzzle FX, armoury UI, HUD on-foot line, floating-gear/GI fixes, land-battle on-foot captain + rigged squads, README |
| `859ad15` | `test(gauntlet): verify on-foot, weapons, towns, fauna, ships with 1080p shots` — gauntlet browser check, screenshot/perf harnesses, e2e gauntlet section, QA JSON, 1080p screenshots + before/after sheets |
| `5046c34` | `docs(gauntlet): record architecture, verification, performance and remaining gaps` |
| `1d36cb5` | `chore(gauntlet): align screenshot harness default URL and report note` |
| `d2c33d4` | `perf(gauntlet): join outfits in Blender, add common trees and town LOD` — Blender-joined outfit GLBs, CommonTree assets + licence, initial caps/gear LOD/material cache, docked flagship hidden ashore, deterministic debug duel finish, hardware benchmark script |
| `30ca935` | `docs(gauntlet): refresh 1080p evidence, hardware benchmarks and report` — refreshed SwiftShader screenshots, first hardware benchmark evidence and docs |
| `52b1c58` | `perf(gauntlet): lock 60 fps hardware targets with render and animation LOD` — 67-channel animation retarget, animation LOD/pause, prewarm/duel/ship crew animation stop, vertex-coloured static batches (29 meshes) with idempotent colour bake, shared model-material dedup, emissive-only GlowLayer, GI probe detach/capture/attach, static IP grade + throttled sky lights, 20 Hz ocean texture, cached HUD + 10 Hz minimap, benchmark warmup + enforced 58 fps/p95 19 ms thresholds |
| `b3226f5` | `docs(gauntlet): record locked 60 fps hardware evidence` — report, architecture/completion updates, refreshed screenshots, GPU shots and QA JSON |
| `3e86efa` | `fix(characters): rework period garments and fit rigged heads and hands` — Universal Base Characters heads/hands/eyes/hair joined into all 4 outfit GLBs, non-cloth skin/eye/hair materials excluded from palette tint, corrected rig facing, open-front/cutaway coat/robe/gown panels, arm-bone sleeves/cuffs, draped sashes/baldrics, shoulder epaulettes, head-fitted hats/hoods/wig, 5-test geometry regression suite, 14 new 1080p character screenshots, credits/licence |
| this docs commit | `docs(gauntlet): record character clothing and head fixes` — this report and refreshed screenshot/asset notes |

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
- The docked flagship (and its rigged crew) is hidden/paused while exploring
  ashore, restored for duels/boarding and on leaving port.

### 2. Rigged characters and animation
- Quaternius CC0 outfits (`Male/Female Peasant`, `Male/Female Ranger`) and the
  Universal Animation Library 1 & 2 (85 in-place clips) are loaded once in
  `src/render/assets.js`. Both libraries share the 65-bone outfit skeleton;
  clips are retargeted per character by bone name.
- **Blender-joined outfits:** each outfit was imported into Blender 5.2.6 LTS,
  its 5/10 skinned parts joined into a single mesh object, and exported as one
  GLB preserving the 65-joint skin and the three embedded CC0 textures. Each
  character is one skinned mesh (one or two primitives) instead of 4–10.
- **67-channel animation retarget:** mastered UAL clips carry 195 tracks per rig
  (65 rotations + 65 positions + 65 scales). Scaling is constant and only
  root/pelvis translation carries body motion, so `retargetClip` keeps the 65
  bone rotations plus root/pelvis positions (67 tracks) and strips the other
  128 constant tracks from both the master groups and retargeted clips. The
  skeletal pose/motion is preserved; keyframe-object retention and per-frame
  interpolation garbage drop ~3×.
- `ANIM_STATES` covers idle, walk, run, sprint, talk, sit, crouch, sword draw,
  three-hit sword combo, heavy/combo strings, parry, block, feint, hit, death,
  pistol aim/idle/fire/reload, kick, dodge (roll), dance, cheer, pick-up, farm
  harvest/plant, chopping, fixing, carrying, lantern/torch, push, folded arms,
  rail lean, drink and swim.
- **Animation LOD / sleep:** `setAnimationActive(active)` stops dormant
  AnimationGroups (removing their animatables from the scene) and resumes via
  `play()`; paused/inactive rigs fire no keyframe interpolation. Prewarmed
  showcase characters, prewarmed duel bodies (while hidden), hidden ship crew
  and far/offscreen townsfolk are asleep. In towns the nearest **5 (high) / 3
  (medium)** rigged NPCs are animated at a time (plus the player); far crowd
  and guards freeze in place instead of sliding until the camera approaches.
  Low quality uses static merged procedural townsfolk; player/duel/boarding
  characters remain fully animated.
- **Character body/clothing pass (`3e86efa`):** the Quaternius outfits are
  clothing shells (no head; Male Peasant also lacks forearms/hands), so the
  matching CC0 Universal Base Characters head/neck, eyes, eyebrows, hair and
  male hand/forearm geometry were fitted in Blender to the same 65-bone rig
  and joined into each outfit GLB. Skin/eye/hair materials are excluded from
  the role-coat tint; the imported rig is turned 180° so characters face +Z
  (matching `atan2(dx,dz)` heading and forward regalia). Layered period garments
  are original procedural geometry attached to bones: open-front/cutaway
  curved coat, cassock/robe and gown panels (no closed torso cylinders or
  shoulder spheres), coat sleeves/cuffs parented to the upper/lower arm bones,
  curved torso-hugging sashes/baldrics, shoulder-mounted epaulettes on the
  clavicles, front/back gown bodice panels with layered open overskirt and
  petticoat, aprons as curved front panels, fitted headwear (tricornes,
  bicornes, snug bandanas/wraps, flat caps, straw and fancy hats, feather
  headband, priest cap, open cowl) seated on the head, and a face-clearing
  powdered wig plus queue. They are merged per bone and material to reduce
  draw calls.
- **Regression guard:** `tests/character-geometry.test.js` builds the actual
  procedural regalia and headwear in a NullEngine scene for every role (and
  female variants), cross-sections the torso at chest/waist heights to reject
  closed wrapping shells (with a synthetic cylinder-shell self-test), checks
  ray-parity arm enclosure against idle arm joints, verifies sleeves are
  arm-bone-parented, checks hat widths/height/bandana torus fit, and validates
  that all four outfit GLBs contain skin/eye/hair primitives and head/hand
  geometry.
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
- **Static batching (60 fps pass):** model materials are deduplicated by PBR
  signature (three CommonTree glTFs now share one bark/leaf material). Town
  static geometry merges by shared material or into vertex-coloured batches
  whose albedo colour is baked into a colour buffer and rendered by a fresh
  shared white material (building walls/roofs, produce, rope, pennants, low
  props). Colour baking is written idempotently so cloned shared geometry
  reused across ports/rebuilds is not multiplied twice (verified rich vs poor
  Havana after Tortuga). Result: **29 merged static meshes** on high/medium
  (was 62 before material/vertex batching; 56 after dedup) and 18 on low;
  colour-only decorative materials are cached by colour. Original meshes are
  disposed after merging and generated materials are disposed with the town.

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
- **Draw-call/CPU budget:** visible rigged population caps scale by preset
  while the simulation roster/profile is unchanged: high **10 crowd + 4
  guards**, medium **8 + 3**, low **6 + 2** (proportional to town wealth/
  defence so rich > poor remains visible on every preset). Town NPCs use
  minimal gear; small non-skinned gear sub-meshes are hidden beyond 7 m (high)
  / 5 m (medium) on a 0.3 s LOD clock. Animated rigs are limited to the nearest
  5 / 3 (high/medium); others sleep/freeze until the player approaches.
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

### 7. Overall look/polish and frame-time work
- Golden-hour captures with high preset, glowing windows/lanterns, quays,
  bunting/banners, crowds in period dress, rigged fauna, lush palms/ferns and
  leafy broadleaf trees, hills/sea, refined ships and close-up cast.
- **GlowLayer:** instead of re-rendering the whole scene into its glow target
  every frame (~1.5 ms), it is `excludedByDefault` and only lit materials
  (lantern/window merged meshes, emissive banners, muzzle flashes, gallery
  glass) are added by a material-change observer. Bloom remains; the glow pass
  draws a handful of meshes.
- **GI probe:** during the probe's own six-face capture town materials detach
  from the probe cube (using their original IBL) and reattach after the cube
  completes. This removes the WebGPU usage-feedback loop and WebGL2 framebuffer
  feedback warnings deterministically, independent of first-frame pipeline
  compile speed. Nightly refreshes use the same detach/capture/attach path.
- **Sky/lighting:** sun/hemisphere colour/direction refresh at 0.2 s cadence
  (camera-tracked shadow position every frame), and `ImageProcessingConfiguration`
  exposure/contrast stay at the scene's golden-hour grade instead of marking
  every PBR sub-mesh dirty at each sun-angle bucket. Sky/ocean/fog/light
  intensities still darken at dusk/night.
- **Ocean/UI:** FFT texture updates at 20 Hz (was 30 Hz) and island uniforms are
  cached until `setIslands`; HUD DOM writes are cached by value signature and
  the minimap redraws at ~10 Hz when the player moves/turns.
- Screenshots: sea/island/town/duel/ship/armoury/poor-vs-rich/fauna/GPU shots
  are in `docs/screenshots/gauntlet-*.png` with before/after sheets from the
  previous `look-pass` baseline; the rich/poor Havana shots were regenerated
  after the idempotent colour-bake fix.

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
`chromium-1255` with Vulkan/WebGPU flags for hardware benchmarks), Playwright
Core, dev server `http://localhost:5173/` (Vite),
`PATH="$HOME/.local/bin:$PATH"`. All commands below were run from the worktree
root; the final GPU benchmark runs use the updated threshold checks and
warmup/discard windows (`fps >= 58 && p95 <= 19 ms` per sample; the process
exits non-zero if any sample fails).

| Command | Result |
| --- | --- |
| `npm test` | **PASS** — 12 test files, **97 tests** (92 existing + 5 new character-geometry regression tests in `tests/character-geometry.test.js`) |
| `npm run build` | **PASS** — Vite production build succeeded (existing chunk-size / dynamic-import warnings only) |
| `node scripts/character-shots.mjs` | **PASS** — 14 fixed 1920×1080 high-preset SwiftShader captures (captain/guard/sailor/gown front/back/side, cast lineup, live Tortuga town) + 0 page errors; files `docs/screenshots/gauntlet-char-*.png` |
| `SHOT_DIR=/tmp/opencode/final-opt-smoke npm run smoke` | **PASS** — 0 failures, 0 console errors, 25 checks; simulated step 11.21 ms, reported fps 21; screenshots in `/tmp/opencode/final-opt-smoke` |
| `SHOT_DIR=/tmp/opencode/final-opt-e2e npm run e2e` | **PASS** — 0 failures; 51 checks including all gauntlet browser checks (the gauntlet town check now waits for incremental people batches) |
| `GAUNTLET_JSON=docs/qa/gauntlet-check.json npm run gauntlet` | **PASS** — 0 failures, 0 console/page errors, 31 checks; evidence JSON in `docs/qa/gauntlet-check.json` |
| `GAME_URL=http://localhost:5173/ npm run gauntlet:shots` | **PASS** — 10 fixed 1920×1080 high-preset SwiftShader screenshots + 0 page errors; files in `docs/screenshots/gauntlet-01..10-*.png` |
| `GAME_URL=http://127.0.0.1:5173/ PERF_JSON=docs/qa/gauntlet-performance.json node scripts/perf-gauntlet.mjs` | Completed — SwiftShader numbers below |
| `BENCH_BACKEND=webgpu BENCH_JSON=docs/qa/gauntlet-gpu-webgpu-1080p.json node scripts/gpu-gauntlet-benchmark.mjs` | **PASS** — all 6 samples ≥58 fps and p95 ≤19 ms, 0 errors, `failedSamples: []` |
| `BENCH_BACKEND=webgl2 BENCH_JSON=docs/qa/gauntlet-gpu-webgl2-1080p.json node scripts/gpu-gauntlet-benchmark.mjs` | **PASS** — all 6 samples ≥58 fps and p95 ≤19 ms, 0 errors, `failedSamples: []` |

Browser checks in `npm run gauntlet` / `npm run e2e` cover: asset/clip/model
loading (4 outfits, 85 UAL clips, 43 catalog models); hero ship crew/sails/
pennants/wildlife; Tortuga rigged player and systemic crowd/guards/fauna/
dressing; clip frame + bone advance; WASD movement, building collision and
orbit-camera collision; real `V` toggle to first person and back with arms rig;
real `Q` cutlass draw, `Space` sword strike, `F` flintlock fire, empty dry-fire
and `R` reload timer; armoury overlay cards/families, UI buy/equip, loadout
change and save/load persistence; rigged/armed animated duelists and cleanup;
rich-vs-poor visible population/dress/stalls/lights; runtime GI probe binding;
and seven ship classes from war canoe to first rate.

QA helpers `Game.debugFinishDuel()` / `__GAME__.winDuel()` complete a duel
synchronously (normal play keeps the 1.2 s death-pose beat), removing
SwiftShader frame-starvation flakiness in the smoke/e2e/gauntlet harnesses.

### Unit tests (22 new)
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
`navigator.gpu` on the page. Each sample discards a 1.2 s warmup window after
entry/first-use setup, then measures 3.5–5 s; a sample passes only if
`fps >= 58 && p95Ms <= 19`, and the process exits non-zero if any sample fails.
JSON evidence: `docs/qa/gauntlet-gpu-webgpu-1080p.json` (PASS, 0 errors) and
`docs/qa/gauntlet-gpu-webgl2-1080p.json` (PASS, 0 errors). Hardware port
captures: `docs/screenshots/gauntlet-11-gpu-port-webgl2.png` and
`docs/screenshots/gauntlet-12-gpu-port-webgpu.png`.

| Sample (preset) | Backend | Render res | FPS | Avg / p50 / p95 / p99 / max ms |
| --- | --- | --- | --- | --- |
| Sea high | WebGPU | 1920×1080 | **59.7** | 16.75 / 16.7 / 16.8 / 17.4 / 30.6 |
| Port high, full town | WebGPU | 1920×1080 | **60.0** | 16.67 / 16.7 / 16.8 / 16.9 / 27.6 |
| First-person cutlass high | WebGPU | 1920×1080 | **59.6** | 16.79 / 16.7 / 16.8 / 17.0 / 48.6 |
| Port medium | WebGPU | 1536×864 | **60.0** | 16.67 / 16.7 / 16.8 / 16.9 / 25.6 |
| Port low | WebGPU | 1152×648 | **60.0** | 16.67 / 16.7 / 16.8 / 16.8 / 26.4 |
| Sea medium | WebGPU | 1536×864 | **60.0** | 16.67 / 16.7 / 16.8 / 16.9 / 30.6 |
| Sea high | WebGL2 | 1920×1080 | **60.0** | 16.67 / 16.7 / 16.8 / 16.8 / 23.2 |
| Port high, full town | WebGL2 | 1920×1080 | **60.0** | 16.67 / 16.7 / 16.8 / 16.9 / 22.0 |
| First-person cutlass high | WebGL2 | 1920×1080 | **60.0** | 16.67 / 16.7 / 16.8 / 16.9 / 26.6 |
| Port medium | WebGL2 | 1536×864 | **60.0** | 16.67 / 16.7 / 16.8 / 16.8 / 24.7 |
| Port low | WebGL2 | 1152×648 | **60.0** | 16.67 / 16.7 / 16.9 / 19.7 / 27.0 |
| Sea medium | WebGL2 | 1536×864 | **60.0** | 16.67 / 16.7 / 16.8 / 16.9 / 28.6 |

The frame averages are 16.67–16.79 ms (60 Hz vsync-capped; p50 16.7 ms, p95
16.8 ms on every sample); the few isolated long frames are ≤48.6 ms, so every
sample clears the 58 fps / p95 19 ms gate on both backends. Town state in the
high sample: 7 fixed NPCs, **10 crowd + 4 guards** visible (roster 7/10/4),
**29 merged static meshes**, gear LOD 7 m, fauna kinds
chicken/dog/cat/iguana/crab/gull/pigeon/dolphin/manta/shark/whale, runtime GI
probe bound to 96 (WebGPU) / 92 (WebGL2) town materials, god-rays on. Medium is
7/8/3 with 29 merged meshes; low is 7/6/2 with 18 merged meshes.

What made the difference over the earlier 51.6 fps WebGPU high-port result
(see commits above): passing from 195 to 67 animation channels and sleeping
inactive rigs cut animation GC churn ~3×; limiting animated townsfolk to the
nearest 5 high / 3 medium (plus player) and stopping hidden prewarm/duel/ship
crew removed most remaining keyframe allocations; static material dedup +
vertex-coloured batches cut 62 → 29 town draw calls; the GlowLayer now draws
only emissive meshes; the GI probe detaches materials during its own capture
(eliminating the WebGPU usage-feedback loop and WebGL2 feedback warnings);
sky light refresh and exposure grading no longer mark every PBR material dirty
per frame; ocean texture updates dropped to 20 Hz; and HUD/minimap DOM work is
cached/throttled. The benchmark's earlier single-frame GC hitches (~180–400 ms)
are gone in the final recorded windows. These are single-run hardware
measurements after warmup on one RX 590, not a guarantee for every GPU/driver.

### SwiftShader headless (software rasterizer — correctness/scaling only)

`docs/qa/gauntlet-performance.json` (1280×720 viewport, headless Chromium 1234,
ANGLE Vulkan 1.3 SwiftShader; 2–4 painted frames per sample — treat only as
software smoke data, not a hardware FPS target):

| Preset | Render res | Visible meshes | Crowd / guards | Merged meshes | Fauna land / sea | Glow / shadows | Painted fps |
| --- | --- | --- | --- | --- | --- | --- | --- |
| low | 768×432 | 148 | 6 / 2 | 18 | 11 / 4 | off / off | 1.43 (700 ms) |
| medium | 1024×576 | 431 | 8 / 3 | 29 | 13 / 5 | off / on | 0.71 (1400 ms) |
| high | 1280×720 | 461 | 10 / 4 | 29 | 17 / 6 | on / on | 0.46 (2179 ms) |

- Simulation step (120 updates): **0.67 ms/update**.
- Open sea at medium: 1.11 painted fps in SwiftShader (4 frames / 3.62 s).
- Quality scaling is real and verified structurally (resolution, shadows,
  glow, visible meshes, rigged-vs-static crowd, people caps, animated-rig LOD,
  fauna count, flora density; proportional caps keep rich>poor population on
  every preset). Painted fps in SwiftShader is dominated by the software
  rasterizer and frame-sampling noise; use the real-GPU table above for
  performance conclusions.

## Screenshots (1920×1080, `docs/screenshots/`)

| File | Scene |
| --- | --- |
| `gauntlet-01-town-third-person.png` | Third-person captain in Tortuga plaza: crowd, guards, bunting, banners, barricades, fountain, stalls, leafy trees |
| `gauntlet-02-first-person.png` | First-person view: sleeve/cuff/hand + cutlass, HUD view/weapon line, town ahead |
| `gauntlet-03-character-closeup.png` | Close cast shot: pirate with duelling pistol, daughter in ballgown, red guard and blue captain with swords |
| `gauntlet-04-armoury.png` | Shipwright & Armoury overlay with all 13 weapon cards, rarity, stats, prices |
| `gauntlet-05-island-fauna.png` | Lush Tortuga island: broadleaf trees, palms, bamboo, ferns, plaza, town, hills and sea |
| `gauntlet-06-fauna-closeup.png` | Procedural iguana on the hillside with palms/foliage and town chicken |
| `gauntlet-07-port-wealthy.png` | Havana forced wealth 4/defence 4, peace: fountain, stalls, bunting, guards/crowd, fine-silk dress |
| `gauntlet-08-port-poor.png` | Same Havana/camera forced wealth 1/defence 1, unrest: boarded windows, puddles, fewer stalls, raggedly dressed people, no bunting |
| `gauntlet-09-ship.png` | Hero brigantine at golden hour: sails/rigging, gun ports, stern gallery/lanterns, deck crew, gulls, dolphins/shark fins, wake |
| `gauntlet-10-duel.png` | Deck duel: animated captain and pirate mid-swing, crew cleared, HUD bars |
| `gauntlet-11-gpu-port-webgl2.png` | Real-GPU WebGL2 capture of the full high-preset Tortuga port (RX 590, 1920×1080) |
| `gauntlet-12-gpu-port-webgpu.png` | Real-GPU WebGPU capture of the full high-preset Tortuga port (RX 590, 1920×1080) |
| `gauntlet-char-{captain,guard,sailor,gown}-{front,back,side}.png` | 12 character close-ups (1920×1080): visible face/head, open-front coats and gown panels, arm-bone sleeves/cuffs, draped sashes, hats seated on the head (front/back/side each) |
| `gauntlet-char-cast.png` | 8-role lineup: captain, guard, sailor, daughter/gown, governor/wig, priest/robe, merchant, native |
| `gauntlet-char-town.png` | Live Tortuga town shot with the third-person captain, NPC and HUD after the character pass |
| `gauntlet-compare-town.png`, `gauntlet-compare-duel.png`, `gauntlet-compare-ship.png` | Before (`origin/testing` look-pass baseline) vs after side-by-side sheets |

The first twelve are fixed-camera, high-preset SwiftShader captures (adaptive
quality controller pinned) from `scripts/gauntlet-shots.mjs`; 11–12 are
hardware GPU captures from `scripts/gpu-gauntlet-benchmark.mjs`. The
`gauntlet-char-*` set is generated by `scripts/character-shots.mjs` and is the
current character/body evidence after `3e86efa` (the earlier 60 fps-pass
captures above were kept for regression comparison).

## Assets and credits

Curated Quaternius CC0 1.0 files only — **60 files, ~35 MB** under
`public/assets/quaternius/`: 4 Blender-joined outfit GLBs (65-bone rigs;
clothing + fitted Universal Base Characters skin/eye/hair maps embedded at
512–1024 px JPEG); UAL1 + UAL2 = 85 clips; 15 nature, 14 animal and 11 prop
models plus 3 CommonTree glTF trees and their shared textures; 5 licence texts
(Modular Character Outfits, Universal Base Characters, UAL1/2, Stylized Nature
MegaKit). The full source/licence/asset list is in `CREDITS.md`. No QAL or
CC-BY/Poly Pizza CC-BY assets are included. `@babylonjs/loaders@9.36.0`
(Apache-2.0) was added as the only new dependency to load glTF/GLB.

## Remaining gaps / honest notes

- **Performance scope:** the recorded steady-state benchmarks now pass every
  sample on both WebGPU and WebGL2 at 1080p on the RX 590 (60 fps target met at
  high/medium/low, sea and town and first-person; p95 16.8 ms). This is a
  single-machine/single-GPU measurement after warmup, not a thermal soak or a
  guarantee across all GPUs/drivers. SwiftShader remains ~0.5–1.4 fps and is
  useful only for correctness, scaling and fixed-camera captures.
- **LOD trade-offs:** only the nearest 5 (high) / 3 (medium) rigged townsfolk
  animate; far/offscreen rigs sleep and freeze in place until approached
  (prewarmed/duel/ship-crew rigs also sleep while hidden). Small non-skinned
  town gear is hidden beyond 7 m/5 m at high/medium; low uses static procedural
  townsfolk. The underlying town profile, visible rigged bodies and simulation
  population still reflect wealth/defence/war/nation on every preset. The
  original 195-channel UAL clips are reduced to 67 active channels (rotations +
  root/pelvis translation), omitting constant scale/secondary translation.
- **Character fidelity:** Quaternius outfits are stylised, low-poly clothing
  shells now fitted with the matching CC0 Universal Base Characters head,
  hands, eyes, eyebrows and hair meshes, then layered with procedural period
  panels, sleeves/cuffs, sashes and headwear — not AAA facial rigs, lip-sync,
  cloth/hair physics or bespoke sculpts. First-person arms are procedural
  sleeves/gloves. Animation transitions switch clips rather than a full blend
  tree; attack timing is state-timer based. Outfits are single-mesh joined in
  Blender but still use the original 65-bone skeleton.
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
  animation, not GPU vertex cloth. AI deck crew are not added to simple ships.
- **Audio:** no new recorded weapon/footstep/crowd samples; existing
  synthesised score/SFX are reused. Not part of the gauntlet asset library.
- **Long runs:** the full 10-hour soak / 20-hour campaign runs are not part of
  this benchmark pass; the existing `docs/qa/` short-run evidence and scripts
  remain as previously documented.
- **Screenshots** are fixed-camera (SwiftShader for 01–10, hardware GPU for
  11–12) with the adaptive quality controller pinned; real-time frame pacing
  differs on GPU.
