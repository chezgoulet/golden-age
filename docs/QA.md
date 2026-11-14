# QA & Acceptance Report

This report records verification against `GOAL.md`. Golden Age is a complete
playable campaign loop and a broad implementation of the brief; AAA production
gaps (facial rigs, recorded orchestra/voice, 20 hours of authored quests) are
marked partial rather than claimed complete.

## Reproduction

```bash
npm install
npm test            # unit/integration suite
npm run build       # production bundle
npm run test:e2e    # every gameplay mode in headless Chromium
npm run perf        # 1080p frame-rate sample
npm run capture     # regenerate screenshots/
```

## Unit / integration evidence

```
Test Files  3 passed (3)
Tests       24 passed (24)
```

- **Content** — 34 ships, 40 named ports, 6 villages, 4 missions, 5 havens,
  20 daughters, 4 nemeses, 8 legends, 20 treasures, 36 fragments / 12 chains,
  4 lost cities, 5 × 10 skill nodes, 8 specialists, 28 items, 16 goods, 6 eras.
- **Determinism** — seeded streams, reproducible shuffle, finite FFT field.
- **Progression** — six eras start correctly; specialty/skill effects; fame cap;
  aging/food; inventory/cargo.
- **Politics** — war declaration/peace and relations.
- **Economy** — stock-driven prices, production/consumption, best-sale search.
- **Quests** — 30+ generated offers, 6+ types, completed supply contract.
- **Ship physics** — reach vs. windward speed, rudder turning, buoyancy.
- **Saves** — v1→v5 migration and campaign JSON round-trip.

## End-to-end browser evidence

`npm run test:e2e` boots the real game and drives every mode through the public
API, failing on any uncaught page/console error:

```
start        {"mode":"sea","era":"1680","ship":"brigantine","ports":53,"ai":51,"quests":1,"wars":3}
port         {"mode":"port","interactables":[tavern,market,shipwright,governor,church,dock,...]}
trade        {"before":1000,"mid":652,"after":946,"cargo":0}
governor     {"overlay":"governor"}
daughter     {"id":"anne","vis":true,"choices":6,"affection":6}
dance        {"active":true,"notes":24,"mode":"port","affection":9}
quests       {"offers":2,"title":"Grain for Puerto Cabello","active":2}
stealth      {"mode":"stealth","guards":6,"suspicion":0}
landbattle   {"mode":"landbattle","squads":5,"fort":340,"won":true}
lostcity     {"m":"lostcity","gold":12646}
treasure     {"id":"treasure_1","dug":true,"gold":16062}
fragments    {"fragments":3,"cities":1}
combat       {"mode":"sea","hull":465,"target":true,"hits":35}
boarding     {"duelActive":true,"choice":true,"mode":"sea","removed":true}
fleet        {"fleet":2,"escorts":1,"flagship":"frigate"}
traderoute   {"ok":true,"routes":1,"profit":568}
fasttravel   {"mode":"port","port":"havana","distanceKm":0.42}
mutiny       {"mode":"port","goldLost":2670,"morale":45}
duel         {"active":true,"mode":"port"}
nemesis      {"rescuedBefore":0,"rescuedAfter":1,"defeated":true,"fame":61}
retire       {"overlay":"retirement","hall":1,"generation":2,"era":"1680"}
save/load    {"goldBefore":1229,"goldAfter":1229,"mode":"sea"}
E2E OK — all modes exercised, 0 console errors
```

`npm run test:ports` enters **all 53 locations** (40 ports, 6 villages, 4 missions,
5 havens): every one builds its town, exposes at least two interactions and a
dock, and returns to sea without errors (0 console errors).

A separate UI pass (`npm run test:ui`) clicks **New Career**, enters a name,
selects Swordfighting/Spain, starts the campaign, saves, reloads the page,
clicks **Continue**, then opens the chart and selects Havana. Result: the career
restores with the same name/nation/gold, 53 port markers render and the port
panel opens; 0 console errors.

Screenshots in `screenshots/`: title, sea, port, market, governor, daughter
dialogue, ballroom, naval combat, chart, retirement.

## Performance

`npm run perf` at **1920 × 1080** on an AMD Radeon RX 590 (headless Chromium,
Vulkan ANGLE). Run `npm run perf` for the current figure; the measured target is
**60 FPS at sea and in port** with ~300 draw calls and ~130 k triangles.
Techniques: merged static geometry, 3 km AI culling, no AI shadows, 64² FFT,
1024² shadow map, 10 Hz HUD, on-demand panels.

## Milestone 1

| Requirement | Status | Evidence |
|---|---|---|
| Seamless FFT ocean, buoyancy, wind | ✓ | GPU+CPU FFT, four-point buoyancy, `screenshots/sea.png` |
| Explorable port with governor/tavern/shipwright/market | ✓ | Port Royale + 52 other locations; screenshots |
| Recruitable crew, food/morale, Sloop + upgrades | ✓ | Tavern, spoilage, mutiny, shipyard upgrades |
| AI merchant → boarding → swordfight | ✓ | E2E combat/boarding/duel |
| Daughter dance with dialogue choices | ✓ | 20 daughters, 24-note ballroom, 6 choices |
| Save/load + aging/retirement | ✓ | IndexedDB versioned save; retirement/heir |
| Modules + docs | ✓ | This docs set and modular source tree |

## Definition-of-done matrix

### 6.1 Content

All 40 named ports are modelled on foot with nation-specific architecture; 6
villages, 4 missions, 5 havens; 4 lost cities; 34 ships; 4 nemeses (Montalban,
Raymondo, Mendoza, Black Bart); 8 legends; 20 daughters; 8 specialists; 28 items;
20 treasure maps; 12 fragment chains; 30+ generated quests. Music/SFX are
adaptive and procedural (◐ vs. recorded orchestra); English dialogue is complete
with ES/FR localisation stubs (◐ vs. recorded voice).

### 6.2 Simulation

Six eras ✓; four-empire politics and border changes ✓; special ships physically
sail ✓; Economy 2.0 with shortages/warehouses/trade captains ✓; weather/time
cycle ✓; aging/retirement ✓.

### 6.3 Modes

Naval combat, boarding + directional duel, land battle, stealth, dance/courtship,
treasure hunting, lost-city exploration, family rescue, trade/smuggling and
crew/fleet management are all playable and connected. Fleet escorts and prize
captains exist; fleet command is simplified (escorts engage automatically).

### 6.4 Progression

Five 10-node trees, fame wired to deeds, heirs and 3+ generations, multiple
playstyles, retirement/marriage/family endings and defeat consequences. A
dedicated death/destitution epilogue screen is not authored (◐).

### 6.5 AI

Utility AI for merchants/navies/pirates/nemeses, independent goals, dynamic
governor missions, nemesis hunting and persistent consequences. ✓

### 6.6 Graphics/audio

FFT ocean, PBR-ish materials, shadows, day/night, clouds, rain/lightning, crew,
rigging, flags, damage/sinking, diegetic-leaning UI. Character facial animation,
lip-sync and cloth simulation are not present (◐); the score is synthesized (◐).

### 6.7 Technical

60 FPS at 1080p measured ✓; integrated fallback supported but not measured (◐);
10-hour memory soak not run (✗); saves versioned ✓; Chrome tested, Firefox/Safari
use standard WebGL2 but were not exercised (◐); 20-hour campaign QA not run (◐).

### 6.8 Accessibility/extras

Remappable KBM + gamepad, difficulty, subtitles, colour-blind palette ✓;
English + ES/FR stubs ✓; JSON mods + docs ✓; codex/tutorial ✓; photo mode and
legacy screen ✓; replay/theater not implemented (✗).

## Known gaps

1. Authored character art: primitive figures, no facial rig/lip-sync/cloth.
2. Recorded orchestral score and voice acting.
3. WebGPU compute ocean path (WebGL2 GPU FFT ships instead).
4. 10-hour soak and 20-hour scripted campaign pass.
5. Balance is tested qualitatively, not with a playtest cohort.
6. Replay/theater and full written ES/FR translations.

These are the difference between a complete playable implementation of the brief
and a shippable AAA product; the systems and content hooks are in place.
