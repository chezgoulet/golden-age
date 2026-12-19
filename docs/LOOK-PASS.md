# Look pass — bounded visual upgrade

Branch: `feat/look-pass`. Rendering-only pass: no gameplay, simulation, save or
UI-flow changes, and zero new dependencies or binary assets. Every new texture
is generated at runtime on a canvas and cached per scene.

## What changed

- **Atmosphere and colour** (`src/render/sky.js`, `scene.js`, `materials.js`, `gi.js`)
  - Golden-hour solar model: lower, warmer key sun with time-of-day warmth,
    stronger cool-sky / warm-bounce hemisphere fill, ACES exposure/contrast
    grade and dithering. Grade updates are bucketed so the image-processing
    configuration is not dirtied every frame.
  - Reworked sky shader: three-stop zenith/horizon gradient, sun disc + tight
    halo + broad golden glow, warm horizon haze, twinkling stars + faint Milky
    Way, layered cumulus + stretched high cloud wisps with shaded bases and
    sunlit edges, storm darkening and lightning. Ocean and fog share the same
    horizon haze colour.
  - Procedural IBL cube warmed to match the golden-hour palette; port GI probe
    clear colour and god-ray warmth tuned.
  - Existing `GlowLayer` kept for emissive lanterns/muzzle flashes at a 0.4×
    target with a 10px kernel; enabled on `high` only, off on `medium`/`low`.
- **Ocean** (`src/render/ocean.js`)
  - Deeper teal/navy body with shallow-water and crest subsurface tint,
    Schlick fresnel capped toward the horizon haze, sparkle-modulated sharp
    sun glints plus soft broad lobe, whitecaps and shoreline surf.
  - Ship wake: churned trail/twin Kelvin arms rendered analytically from the
    ship position/speed, driven from simulation `dt` so the CPU and WebGPU
    compute paths share the same shader/texture field.
  - Horizon fog blends to the sky haze; storm/night dimming kept.
- **Materials, ships, ports, characters** (`materials.js`, `ship.js`, `port.js`, `character.js`)
  - Procedural canvas textures: plaster/stucco, stone blocks, roof tile,
    thatch, planked hull/dock/crate wood with faction stripe, sailcloth with
    seams/patches/nation trim, sand, grass/moss, foliage, warm window panes,
    irregular cobblestone, striped awnings and cloth flags. Shared cached
    textures survive scene/port rebuilds without disposal leaks.
  - Ships: raised sheer/deck silhouette, smooth 16×12 hull rings, faction hull
    palettes/stripes, planked trim, gun ports, wale rails, stays/shrouds,
    crow's nests, figureheads, flanking lanterns, curved billowing sails,
    bowsprit jib, improved flags/pennants; AI simple-ship hulls lifted and
    textured.
  - Ports: textured plaster/walls/roofs/thatch/cobble/stone, deterministic wall
    and roof variants, timber framing, trim bands, front/back/side windows
    with warm emissive panes, doors/lintels/steps, striped awnings, chimneys,
    striped market stalls with crates/barrels/lanterns, shop signs, dock
    bollards/crates/lantern posts, plaza lantern posts, thatch/tile detail,
    thin-instanced bushes and improved palms/foliage.
  - Characters: brighter period palettes for separation from the environment,
    collars, lapels, sashes, belts/buckles, epaulettes, cuffs, boots, buttons,
    moustaches and hat bands; PBR roughness/environment tuning. Set-piece
    materials (`ballWall`, `digSand`, `digGrass`, `ruinStone`, etc.) receive
    procedural detail through the shared `Mat` layer.
- **Quality / compatibility** (`scene.js`, `ocean.js`, `gi.js`)
  - Merged with the `origin/testing` gift-build base so `autoQualityFor`
    (WebGL2 `auto` → `medium`, WebGPU → `high`), shadow restore path and the
    WebGPU adapter probe remain intact; WebGL2 fallback (SwiftShader) used for
    all acceptance runs. Ocean compute path untouched.

## Screenshots (fixed viewpoints, 1920×1080)

Script: `scripts/look-pass-shots.mjs` (uses Playwright Chromium + SwiftShader
WebGL2, fixed 1920×1080 viewport, localStorage quality `high` to match the
baseline high capture).

Fixed setup: seed `77`, England, era `1680`, career `Look Pass`, clear weather
(cloud `0.32`, storm/rain/lightning `0`, wind `14`), golden-hour hours
`17.10–17.35`. Camera per scene:

| Pair | Scene / fixed camera |
| --- | --- |
| `look-pass-before-sea.png` → `look-pass-sea.png` | Open sea at world `(3400, 400)`, heading `0.65` (broad reach), target ship `+7y`, `alpha = -heading - π/2 + 0.95`, `beta 1.26`, `radius 60` |
| `look-pass-before-battle.png` → `look-pass-battle.png` | Broadside at `(3400, 400)` vs pirate at `+42/+5`, midpoint target, `alpha -π/2 + 0.18`, `beta 1.16`, `radius 82`, immediately after player broadside |
| `look-pass-before-port.png` → `look-pass-port.png` | Tortuga dock, free camera from harbour side: target local `(-4, 5.5, 14)`, `alpha π/2 - 0.3`, `beta 1.16`, `radius 54` |
| `look-pass-before-duel.png` → `look-pass-duel.png` | Player-deck duel (`startDuel`, enemy skill 2 / hp 120), target `duelCenter`, `alpha -π/2 + 0.62`, `beta 1.25`, `radius 10.5` |
| `look-pass-before-dance.png` → `look-pass-dance.png` | Ballroom dance at Tortuga, default orbit (`alpha -π/2`, clock reset so sway = 0), `beta 1.14`, `radius 9.2` |
| `look-pass-before-treasure.png` → `look-pass-treasure.png` | “The Widow’s Dowry” dig site, target origin `+2y`, `alpha -π/2 + 0.45`, `beta 1.22`, `radius 19` |
| `look-pass-before-land.png` → `look-pass-land.png` | Havana landing, target `(portOrigin.x, 8, portOrigin.z - 8)`, `alpha -π/2 + 0.15`, `beta 0.98`, `radius 82` (port population finished) |

Before images were recaptured from the baseline `origin/testing` tree with the
same script, fixed setup and cameras; each `look-pass-after`-equivalent file is
saved as `docs/screenshots/look-pass-*.png`, with the matching baseline as
`docs/screenshots/look-pass-before-*.png`. The script waits two animation
frames + 250 ms before each capture because software WebGL at 1920×1080 can
take >250 ms per frame.

## Checks and timing

Ran from the worktree root with `export PATH="$HOME/.local/bin:$PATH"` and our
dev server (`GAME_URL=http://localhost:5180/`; the host already had another
worktree’s dev server occupying 5173). Added `"e2e": "node scripts/e2e.mjs"` to
`package.json` and aligned its default URL with smoke on 5173.

| Command | Result |
| --- | --- |
| `npm ci --no-audit --no-fund` | pass |
| `npm test` | pass — 8 files / 70 tests (includes `origin/testing` gift-fix tests) |
| `npm run build` | pass |
| `npm run smoke` | pass — 0 failures, 0 console errors, 57.0 s wall (baseline 51.9 s), simulated step **10.38 ms** (baseline 10.44 ms), software reported fps 18 (baseline 23) |
| `npm run e2e` | pass — 0 failures, 47.2 s wall (baseline 40.6 s) |

Acceptance runs use headless Chromium SwiftShader WebGL2 (no WebGPU), where
`auto` resolves to `medium` via `autoQualityFor`; a separate check confirmed
`renderer.quality === 'medium'`, `backend === 'webgl2'`, glow disabled and
shadow generator present with no page errors. High preset was also exercised
by the 1920×1080 screenshot captures. No third-party assets or dependencies
were added (no NOTICE update required).
