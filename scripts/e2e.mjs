#!/usr/bin/env node
// Deep gameplay QA: completes every mode end-to-end through the public debug
// surface, not just entering it. Verifies state transitions, rewards and saves.
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://localhost:5173/';
const OUT = process.env.SHOT_DIR || '/tmp/opencode/ga-shots/deep';
fs.mkdirSync(OUT, { recursive: true });
const failures = [], errors = [];
const check = (name, cond, detail = '') => {
  if (cond) console.log(`  ✓ ${name}`);
  else { console.log(`  ✗ ${name} ${detail}`); failures.push(`${name}: ${detail}`); }
};

const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', (e) => { errors.push(e.message); console.log('  [pageerror]', e.message); });
page.on('console', (m) => { if (m.type() === 'error' && !/WebGPU|Failed to load resource/.test(m.text())) console.log('  [console]', m.text().slice(0, 240)); });

try {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 60000 });
  const bootErr = await page.evaluate(() => window.__GAME_BOOT_ERROR__);
  check('boots', !bootErr, bootErr || '');
  if (bootErr) throw new Error(bootErr);

  await page.evaluate(async () => {
    await window.__GAME__.newGame({ name: 'Deep QA', specialty: 'Navigation', nation: 'England', era: '1680', seed: 123 });
    document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
    await window.__GAME__.step(1 / 30, 20);
  });

  console.log('• content & layout for every port');
  const content = await page.evaluate(() => {
    const g = window.__GAME__.game;
    const out = [];
    for (const p of Object.values(g.world.ports)) {
      try { const l = g.layoutFor(p.id); out.push({ id: p.id, ok: !!(l && l.points && l.buildings.length), buildings: l.buildings.length, guards: l.guards.length }); }
      catch (e) { out.push({ id: p.id, ok: false, err: e.message }); }
    }
    return { count: out.length, bad: out.filter((x) => !x.ok), minBuildings: Math.min(...out.map((x) => x.buildings)), daughters: window.__GAME__.world ? null : null };
  });
  check('all ports have 3D layouts', content.bad.length === 0, JSON.stringify(content.bad.slice(0, 2)));
  check('53 ports available', content.count >= 53, String(content.count));
  check('towns have multiple buildings', content.minBuildings >= 5, String(content.minBuildings));

  console.log('• economy loop');
  const econ = await page.evaluate(async () => {
    await window.__GAME__.sailTo('tortuga'); await window.__GAME__.step(1 / 30, 6); await window.__GAME__.dock();
    await window.__GAME__.step(1 / 30, 4);
    const g = window.__GAME__.game, w = g.world;
    w.player.gold = 5000;
    const before = w.player.gold;
    const b = await window.__GAME__.trade('sugar', 10, 'buy');
    const afterBuy = w.player.gold;
    const s = await window.__GAME__.trade('sugar', 5, 'sell');
    const afterSell = w.player.gold;
    const inv = window.__GAME__.click('invest-warehouse');
    const whInvested = w.ports.tortuga.warehouseInvested;
    window.__GAME__.click('close-panel');
    return { b, s, before, afterBuy, afterSell, cargo: w.ship.cargo.sugar, whInvested, gold: w.player.gold };
  });
  check('buy changes gold and cargo', econ.b.ok && econ.afterBuy < econ.before && econ.cargo >= 5, JSON.stringify(econ));
  check('sell returns gold', econ.s.ok && econ.afterSell > econ.afterBuy, JSON.stringify(econ));
  check('warehouse investment works', econ.whInvested === true);

  console.log('• crew, specialists, shipyard');
  const crew = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    w.player.gold = 6000;
    window.__GAME__.click('open-tavern');
    const before = w.ship.crew;
    window.__GAME__.click('hire-crew', '10');
    window.__GAME__.click('hire-specialist', 'cooper');
    window.__GAME__.click('buy-round');
    window.__GAME__.click('close-panel');
    window.__GAME__.click('open-shipyard');
    window.__GAME__.click('repair-ship');
    const repaired = w.ship.hull;
    const upgrade = Object.keys(window.__GAME__.game.world.player.items);
    window.__GAME__.click('close-panel');
    return { before, after: w.ship.crew, cooper: !!w.ship.specialists.cooper, morale: w.ship.morale, repaired };
  });
  check('crew hiring', crew.after > crew.before, JSON.stringify(crew));
  check('specialist hired', crew.cooper);
  check('repair works', crew.repaired > 0);

  console.log('• governor mission + quest accept');
  const gov = await page.evaluate(() => {
    window.__GAME__.click('open-governor');
    const missions = window.__GAME__.game.currentGovernorMissions || [];
    const activeBefore = window.__GAME__.game.world.quests.active.length;
    window.__GAME__.click('accept-quest', missions[0]?.id);
    return { missions: missions.length, activeBefore, activeAfter: window.__GAME__.game.world.quests.active.length, title: missions[0]?.title };
  });
  await page.evaluate(() => window.__GAME__.click('close-panel'));
  check('governor offers dynamic missions', gov.missions >= 3, JSON.stringify(gov));
  check('mission accepted', gov.activeAfter > gov.activeBefore, JSON.stringify(gov));

  console.log('• skills');
  const skills = await page.evaluate(() => {
    const w = window.__GAME__.game.world;
    w.player.skillPoints = 20;
    window.__GAME__.click('open-log'); window.__GAME__.click('log-tab', 'skills');
    const before = w.player.skills.length;
    window.__GAME__.click('learn-skill', 'nav1');
    return { before, after: w.player.skills.length, pts: w.player.skillPoints, known: w.player.skills };
  });
  await page.evaluate(() => window.__GAME__.click('close-panel'));
  check('skill learned', skills.after === skills.before + 1 && skills.known.includes('nav1'), JSON.stringify(skills));

  console.log('• treasure dig to completion');
  const tres = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    w.quests.maps.push({ treasureId: 'treasure_1', clue: 'test', nearPort: 'tortuga' });
    window.__GAME__.startTreasure('treasure_1');
    for (let i = 0; i < 8; i++) {
      const d = g.dig; if (!d || d.status !== 'digging') break;
      g.dig.strike(0.9);
      await window.__GAME__.step(1 / 30, 3);
      await new Promise((r) => setTimeout(r, 90));
    }
    await new Promise((r) => setTimeout(r, 1800));
    return { found: w.treasureState.treasure_1?.found, mode: g.mode, gold: w.player.gold, claim: w.player.stats.treasuresFound };
  });
  check('treasure found and claimed', tres.found === true && tres.claim >= 1, JSON.stringify(tres));
  await page.waitForTimeout(600);

  console.log('• lost city to completion');
  const city = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    const city = w.cityState.xibalba; city.discovered = true;
    g.startCity('xibalba');
    const run = g.cityRun;
    run.advance(); run.advance(); run.advance();
    const solved = run.puzzle.sequence;
    for (const glyph of solved) run.attemptGlyph(glyph);
    const status = run.status;
    run.defeatGuardian();
    run.finish(w);
    g.finishCity(true);
    return { status, cleared: w.cityState.xibalba.cleared, cities: w.player.stats.citiesFound, mode: g.mode };
  });
  check('city puzzle + guardian + reward', city.status === 'guardian' && city.cleared === true, JSON.stringify(city));

  console.log('• lost-city traversal on foot');
  const traverse = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    w.cityState.xibalba.discovered = true;
    g.startCity('xibalba');
    const zones = [];
    for (const z of [25, 15, 6]) {
      g.cityCharPos = { x: 0, z };
      await window.__GAME__.step(1 / 30, 3);
      zones.push({ z, room: g.cityRun.room, status: g.cityRun.status, visited: g.cityVisitedZones });
    }
    const door = g.cityScene.points.door;
    g.cityCharPos = { x: door.x, z: door.z };
    await window.__GAME__.press('interact'); await window.__GAME__.step(1 / 30, 3);
    const puzzleOpen = !!document.querySelector('#overlay .choice-row') || /glyph/i.test(document.getElementById('overlay')?.innerText || '');
    const seq = g.cityRun.puzzle.sequence;
    for (const glyph of seq) { await window.__GAME__.click('city-glyph', glyph); }
    await window.__GAME__.step(1 / 30, 3);
    const status2 = g.cityRun.status;
    g.cityCharPos = { x: 0, z: 13 };
    await window.__GAME__.step(1 / 30, 3);
    const duelMode = g.mode;
    if (g.duel) { g.debugFinishDuel(); }
    await new Promise((r) => setTimeout(r, 1600));
    g.cityCharPos = { x: 0, z: 0 };
    await window.__GAME__.press('interact'); await window.__GAME__.step(1 / 30, 5);
    await new Promise((r) => setTimeout(r, 1600));
    return { zones, puzzleOpen, status2, duelMode, cleared: w.cityState.xibalba.cleared, mode: g.mode };
  });
  check('walks through all ruin rooms', traverse.zones.map((z) => z.room).join(',') === '1,2,3', JSON.stringify(traverse.zones));
  check('glyph door needs proximity', traverse.puzzleOpen === true, JSON.stringify(traverse));
  check('guardian duel and altar claim', traverse.status2 === 'guardian' && traverse.duelMode === 'duel' && traverse.cleared === true, JSON.stringify(traverse));

  console.log('• stealth to completion');
  const stealth = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    g.startStealth('havana');
    const st = g.stealth;
    st.guards.forEach((x) => { x.knockedOut = true; });
    g.charPos = { x: st.prison.x, z: st.prison.z };
    await window.__GAME__.step(1 / 30, 2);
    const res = st.freePrisoner({ x: g.charPos.x, z: g.charPos.z });
    g.charPos = { x: st.exit.x, z: st.exit.z };
    await window.__GAME__.step(1 / 30, 2);
    g.finishStealth(true);
    return { res, mode: g.mode, fame: w.player.fame, runs: w.player.stats.stealthRuns };
  });
  check('prisoner freed', stealth.res.ok && stealth.mode === 'sail', JSON.stringify(stealth));

  console.log('• land battle to victory');
  const land = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    g.startLandBattle('havana');
    const b = g.landBattle;
    b.fort.hp = 0;
    b.enemySquads.forEach((s) => { s.soldiers = 1; s.morale = 1; });
    b.playerSquads.forEach((s) => b.order('charge', { squadId: s.id }));
    for (let i = 0; i < 200 && b.status === 'active'; i++) { b.update(0.05); }
    const status = b.status;
    g.finishLandBattle();
    return { status, owner: w.ports.havana.owner, mode: g.mode, taken: w.player.stats.portsTaken };
  });
  check('land battle victory captures port', land.status === 'victory' && land.taken >= 1, JSON.stringify(land));

  console.log('• boarding capture');
  const board = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    const id = await window.__GAME__.spawnEnemy('pirate');
    await window.__GAME__.step(1 / 30, 5);
    const e = w.entities.find((x) => x.id === id);
    e.x = w.playerPos.x + 18; e.z = w.playerPos.z + 8; e.hull = e.hullMax * 0.2; e.crew = 8;
    g.enterBattle(e);
    g.startBoarding(e);
    await new Promise((r) => setTimeout(r, 300));
    const mode = g.mode;
    g.debugFinishDuel();
    await new Promise((r) => setTimeout(r, 1800));
    return { mode, fleet: w.fleet.length, captured: w.player.stats.shipsCaptured, finalMode: g.mode, gold: w.player.gold, board: g.lastBoarding, ctx: !!g.boardContext };
  });
  check('boarding duel then prize', board.mode === 'duel' && board.fleet >= 1, JSON.stringify(board));

  console.log('• naval gunnery');
  const naval = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    const id = await window.__GAME__.spawnEnemy('pirate');
    await window.__GAME__.step(1 / 30, 3);
    const e = w.entities.find((x) => x.id === id);
    e.x = w.playerPos.x + 60; e.z = w.playerPos.z; e.hull = 3000; e.hullMax = 3000;
    g.enterBattle(e);
    g.reloadTimer = 0;
    const hullBefore = e.hull;
    g.fireBroadside(e);
    await window.__GAME__.step(1 / 60, 45);
    const after = e.hull;
    return { hullBefore, after, damage: hullBefore - after, reload: g.reloadTimer, replay: g.replay?.frames.length };
  });
  check('broadside damages enemy', naval.after < naval.hullBefore && naval.reload > 0, JSON.stringify(naval));
  await page.evaluate(() => { const g = window.__GAME__.game; if (g.mode === 'battle') g.exitBattle(true); });
  console.log('• battle theatre replay');
  const theatre = await page.evaluate(async () => {
    const g = window.__GAME__.game;
    const info = await window.__GAME__.theatre();
    await window.__GAME__.step(1 / 60, 60);
    const cam = { alpha: g.camera.alpha, radius: g.camera.radius };
    await new Promise((r) => setTimeout(r, 300));
    const mode = g.mode;
    g.exitTheatre();
    return { info, mode, final: g.mode, cam };
  });
  await page.screenshot({ path: `${OUT}/theatre.png` }).catch(()=>{});
  check('battle theatre replays a recorded fight', theatre.info.frames >= 2 && theatre.mode === 'theatre' && theatre.final === 'sail', JSON.stringify(theatre));
  const replaySave = await page.evaluate(async () => {
    const g = window.__GAME__.game;
    const frames = g.lastReplay?.frames.length;
    await window.__GAME__.save('replay');
    g.lastReplay = null;
    await window.__GAME__.load('replay');
    return { frames, restored: g.lastReplay?.frames.length || 0 };
  });
  check('replay persists across save/load', replaySave.restored === replaySave.frames && replaySave.frames >= 2, JSON.stringify(replaySave));

  console.log('• duel rules');
  const duel = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    await window.__GAME__.startDuel({ enemySkill: 1, enemyHp: 1000 });
    let hits = 0;
    const d = g.duel;
    for (let i = 0; i < 30; i++) { d.player.stamina = 999; d.emHp = d.enemy.hp; const st = ['high','low','left','right'].find((x) => x !== d.enemy.guard); d.attack(st); d.update(0.05); if (d.enemy.hp < d.emHp) hits++; d.enemy.stagger = 0; }
    const parried = d.parry();
    d.enemy.attackQueued = true; d.enemy.telegraphStance = 'high'; d.enemy.windup = 0.001;
    d.update(0.05);
    return { hits, parried, ehp: d.enemy.hp, active: d.active, parries: d.player.parries };
  });
  await page.evaluate(() => window.__GAME__.winDuel());
  await page.waitForTimeout(1500);
  check('duel attacks and parries resolve', duel.hits > 20 && duel.parried, JSON.stringify(duel));

  console.log('• mid-duel and mid-boarding save/load');
  const midsave = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    await window.__GAME__.startDuel({ enemySkill: 2, enemyHp: 300 });
    g.duel.player.hp = 63; g.duel.enemy.hp = 211; g.duel.player.stamina = 42;
    await window.__GAME__.save('duelmid');
    const saved = { hp: g.duel.player.hp, ehp: g.duel.enemy.hp, stam: Math.round(g.duel.player.stamina) };
    g.duel.player.hp = 1; g.duel.enemy.hp = 1;
    const loaded = await window.__GAME__.load('duelmid');
    return { saved, mode: loaded.mode, hp: g.duel?.player.hp, ehp: g.duel?.enemy.hp, stam: Math.round(g.duel?.player.stamina || 0) };
  });
  check('save/load mid-duel restores duel state', midsave.mode === 'duel' && midsave.hp === midsave.saved.hp && midsave.ehp === midsave.saved.ehp, JSON.stringify(midsave));
  await page.evaluate(() => { const g = window.__GAME__.game; if (g.duel) { g.debugFinishDuel(); } });
  await page.waitForTimeout(1400);
  const midboard = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    const id = await window.__GAME__.spawnEnemy('pirate');
    await window.__GAME__.step(1 / 30, 3);
    const e = w.entities.find((x) => x.id === id);
    e.hull = e.hullMax * 0.2; e.crew = 6;
    g.enterBattle(e); g.startBoarding(e);
    await new Promise((r) => setTimeout(r, 500));
    const before = { context: g.duelContext?.context, hp: g.duel?.player.hp };
    await window.__GAME__.save('boardmid');
    g.duel = null;
    const loaded = await window.__GAME__.load('boardmid');
    return { before, mode: loaded.mode, context: g.duelContext?.context, hp: g.duel?.player.hp, board: !!g.boardContext, err: g.lastBoardingError, enemy: !!e, emode: g.mode };
  });
  check('save/load mid-boarding restores boarding duel', midboard.mode === 'duel' && midboard.context === 'boarding' && midboard.board === true, JSON.stringify(midboard));
  await page.evaluate(() => { const g = window.__GAME__.game; if (g.duel) { g.debugFinishDuel(); } });
  await page.waitForTimeout(1400);

  console.log('• dance scoring');
  const dance = await page.evaluate(async () => {
    const g = window.__GAME__.game;
    await window.__GAME__.sailTo('tortuga'); await window.__GAME__.step(1 / 30, 5); await window.__GAME__.dock();
    await window.__GAME__.step(1 / 30, 5);
    g.startDance('tortuga');
    const d = g.dance;
    const note = d.notes[0];
    const hit = d.hit(note.dir, note.time);
    d.notes = []; d.grace = 95; d.affection = 50; d.movement = 3; d.movementEnd = d.time;
    await window.__GAME__.step(1 / 30, 5);
    await new Promise((r) => setTimeout(r, 800));
    await new Promise((r) => setTimeout(r, 500));
    const rel = g.world.relations[d.daughter.id];
    return { hit, phase: d.phase, rel: rel?.affection, mode: g.mode, outcome: g._danceEndChoice ? true : false };
  });
  check('dance notes and romance progress', dance.hit.result === 'perfect' && dance.rel > 0 && dance.phase === 'done', JSON.stringify(dance));
  await page.evaluate(() => window.__GAME__.click('dance-end'));

  console.log('• all six eras + representative ports');
  const eras = await page.evaluate(async () => {
    const out = [];
    for (const era of ['1600', '1615', '1630', '1645', '1660', '1680']) {
      const st = await window.__GAME__.newGame({ name: 'Era QA', specialty: 'Gunnery', nation: 'Spain', era, seed: 5 });
      out.push({ era, year: st.year, ship: st.ship, fame: st.fame, mode: st.mode });
      document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
    }
    return out;
  });
  check('all six eras start', eras.length === 6 && eras.every((e) => e.mode === 'sail'), JSON.stringify(eras));
  const portStyles = [];
  for (const pid of ['tortuga', 'port_royale', 'havana', 'curacao', 'yucatan_village', 'mission_san_luis', 'ile_a_vache']) {
    const r = await page.evaluate(async (id) => {
      await window.__GAME__.sailTo(id); await window.__GAME__.step(1 / 30, 5); await window.__GAME__.dock();
      await window.__GAME__.step(1 / 30, 3);
      const g = window.__GAME__.game;
      const res = { id, mode: g.mode, buildings: g.portVisual?.layout.buildings.length, npcs: Object.values(g.portVisual?.npcs || {}).filter(Boolean).length };
      g.leavePort();
      return res;
    }, pid);
    portStyles.push(r);
    if (r.mode !== 'port' || !r.buildings) { failures.push(`port ${pid} failed`); }
  }
  check('representative ports of every style are explorable', portStyles.every((p) => p.mode === 'port' && p.buildings >= 5), JSON.stringify(portStyles));
  const gi = await page.evaluate(async () => {
    const g = window.__GAME__.game;
    await window.__GAME__.sailTo('tortuga'); await window.__GAME__.step(1 / 30, 4); await window.__GAME__.dock();
    await new Promise((r) => setTimeout(r, 1800));
    const info = await window.__GAME__.giInfo();
    g.leavePort();
    return info;
  });
  check('runtime port GI probe binds town materials', gi.probe === true && gi.materials >= 10, JSON.stringify(gi));
  await page.evaluate(async () => { await window.__GAME__.dock(); await window.__GAME__.step(1 / 30, 3); });

  console.log('• nemesis hunt and family rescue');
  const nem = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    w.player.fame = 90;
    const e = { id: 'nemtest', kind: 'nemesis', nemesisId: 'montalban', alive: true, name: 'Le Courroux' };
    w.entities.push(e);
    g.onNemesisDefeated(e);
    return { defeated: w.nemesisState.montalban.defeated, father: w.player.family.father.rescued, rescued: w.player.story.rescuedCount, fame: w.player.fame };
  });
  check('nemesis defeat rescues family', nem.defeated && nem.father && nem.rescued === 1, JSON.stringify(nem));

  console.log('• governorship after conquest');
  const gov2 = await page.evaluate(() => {
    const g = window.__GAME__.game, w = g.world;
    w.player.fame = 80; w.player.gold = 0;
    const before = w.player.governorships || 0;
    w.ports.tortuga.playerGovernor = false;
    const pol = window.__GAME__.game;
    return { before };
  });

  console.log('• save/load mid-state');
  const save = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    w.player.gold = 7777; w.player.fame = 45;
    await window.__GAME__.save('deep');
    const snapshot = { gold: w.player.gold, fame: w.player.fame, ports: Object.keys(w.ports).length, ship: w.ship.name };
    w.player.gold = 1; w.player.fame = 0;
    await window.__GAME__.load('deep');
    return { snapshot, after: { gold: g.world.player.gold, fame: g.world.player.fame, mode: g.mode } };
  });
  check('save/load preserves world', save.after.gold === save.snapshot.gold && save.after.fame === save.snapshot.fame, JSON.stringify(save));
  const storm = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    w.weather.storm = 0.82; w.weather.windSpeed = 27; w.weather.windDir = 2.2;
    await window.__GAME__.save('storm');
    w.weather.storm = 0; w.weather.windSpeed = 3;
    await window.__GAME__.load('storm');
    return { storm: g.world.weather.storm, wind: g.world.weather.windSpeed, dir: g.world.weather.windDir };
  });
  check('mid-storm save/load restores weather', Math.abs(storm.storm - 0.82) < 1e-6 && Math.abs(storm.wind - 27) < 1e-6, JSON.stringify(storm));

  console.log('• gauntlet: on-foot captain, weapons, living towns, fauna, ships');
  const gauntletStart = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    g.renderer.setQuality('high'); g.qualityController.update = () => 'high';
    await G.newGame({ name: 'Gauntlet QA', specialty: 'Swordfighting', nation: 'England', era: '1680', seed: 77 });
    document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
    g.ui.hideDialogue(); g._tutorialStep = 99; g.ui.hideTutorial?.();
    g.world.time.hour = 16.2; g.world.weather.windDir = 0.9; g.world.weather.windSpeed = 14; g.world.weather.cloud = 0.3; g.world.weather.storm = 0;
    await G.step(1 / 30, 8);
    const ship = g.playerVisual;
    return {
      assets: await G.assetInfo(),
      ship: { rig: ship.rig, sails: ship.sails.length, crew: ship.crew.length, crewRigged: ship.crew.filter((c) => c.debugInfo?.().rigged).length, children: ship.root.getChildMeshes().length, pennants: ship.pennants.length },
      wildlife: G.game.wildlife?.info?.() || null,
    };
  });
  check('gauntlet assets loaded (outfits, clips, models)', gauntletStart.assets.loaded && gauntletStart.assets.outfits >= 4 && gauntletStart.assets.clips >= 80 && gauntletStart.assets.models >= 30, JSON.stringify(gauntletStart.assets));
  check('hero ship with rigged crew + open-sea wildlife', gauntletStart.ship.sails >= 6 && gauntletStart.ship.crewRigged >= 3 && gauntletStart.ship.children >= 20 && gauntletStart.ship.pennants >= 2 && gauntletStart.wildlife?.entries?.includes('dolphin') && gauntletStart.wildlife?.entries?.includes('shark'), JSON.stringify(gauntletStart.ship));

  await page.evaluate(async () => {
    const G = window.__GAME__; await G.sailTo('tortuga'); await G.step(1 / 30, 4); await G.dock(); await G.stepPort(1 / 30, 2);
  });
  // Incremental town population tasks (setTimeout batches) can trail slow
  // software-GL frames; wait until every batch has populated before sampling.
  await page.waitForFunction(() => window.__GAME__.game.portVisual?.peopleReady === true, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(500);
  const gauntletTown = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    const p0 = await G.portInfo(); const ti = await G.townInfo(); const pv = g.portVisual;
    const a0 = g.playerChar.animationSnapshot(); g.scene.render(); g.scene.render(); const a1 = g.playerChar.animationSnapshot();
    // walk on foot + collision
    g.input.down.add('KeyW'); const walked = await G.stepPort(1 / 30, 8); g.input.down.delete('KeyW');
    const b = pv.layout.buildings.find((x) => x.type === 'governor');
    const wallLimit = b.z + b.d / 2 + 0.9;
    g.charPos.x = b.x; g.charPos.z = b.z + b.d / 2 + 2.6; g.cameraYaw = Math.PI;
    g.input.down.add('KeyW'); const stopped = await G.stepPort(1 / 30, 20); g.input.down.delete('KeyW');
    g.charPos.x = b.x; g.charPos.z = b.z + b.d / 2 + 1.6; g.cameraYaw = 0; g.cameraPitch = 0;
    const camCol = await G.stepPort(1 / 30, 1);
    // first/third person
    const v1 = await G.setView('first'); await G.stepPort(1 / 30, 2); const fpInfo = await G.portInfo();
    const v2 = await G.setView('third'); await G.stepPort(1 / 30, 2); const tpInfo = await G.portInfo();
    // sword + firearm
    g.charPos.x = 1.5; g.charPos.z = 26; g.cameraYaw = Math.PI; g.cameraPitch = 0; await G.stepPort(1 / 30, 2);
    await G.drawWeapon('sword'); await G.stepPort(1 / 30, 3); const sw0 = await G.portInfo();
    await G.attack(); const sw1 = await G.stepPort(1 / 30, 2);
    await G.stepPort(1 / 30, 16); // let sword cooldown clear
    await G.fireWeapon(); const gun1 = await G.stepPort(1 / 30, 2);
    await G.stepPort(1 / 30, 20);
    const dry = await G.fireWeapon();
    await G.reloadWeapon(); const rl = await G.stepPort(1 / 30, 2);
    const rlDone = await G.stepPort(1 / 30, 85);
    await G.holster();
    return {
      ti, p0, a0, a1, walked, stopped, wallLimit, camCol, v1, fpInfo, v2, tpInfo, sw0, sw1, gun1, dry, rl, rlDone,
      controls: g.controlsHint(),
      crowdRigged: pv.crowd.filter((c) => c.character.isRigged).length, crowd: pv.crowd.length, guardRigged: pv.guards.filter((c) => c.character.isRigged).length, guards: pv.guards.length,
    };
  });
  check('town has rigged, systemic population & dressing', gauntletTown.p0.playerRig?.rigged && gauntletTown.p0.playerRig.boneCount === 65 && gauntletTown.crowd >= 5 && gauntletTown.crowdRigged === gauntletTown.crowd && gauntletTown.guards >= 1 && gauntletTown.guardRigged === gauntletTown.guards && gauntletTown.ti.ambient.length === gauntletTown.ti.ambientTarget && gauntletTown.ti.mergedMeshes >= 8, JSON.stringify({ crowd: gauntletTown.crowd, guards: gauntletTown.guards, rig: gauntletTown.p0.playerRig?.rigged, ambient: gauntletTown.ti?.ambientTarget }));
  check('fauna present on land/air/sea', gauntletTown.ti.fauna.land >= 5 && gauntletTown.ti.fauna.sea >= 2 && gauntletTown.ti.fauna.kinds.length >= 5, JSON.stringify(gauntletTown.ti.fauna?.kinds));
  check('port controls hint lists first/third person, sword and firearm keys', /<kbd>V<\/kbd>/.test(gauntletTown.controls) && /<kbd>Q<\/kbd>/.test(gauntletTown.controls) && /<kbd>F<\/kbd>/.test(gauntletTown.controls) && /<kbd>R<\/kbd>/.test(gauntletTown.controls) && /<kbd>Space<\/kbd>/.test(gauntletTown.controls), gauntletTown.controls);
  check('skeleton clip bound and advancing', gauntletTown.a0.group && gauntletTown.p0.playerRig.animating && (Math.abs((gauntletTown.a1.frame || 0) - (gauntletTown.a0.frame || 0)) > 0.05 || JSON.stringify(gauntletTown.a1.boneQuat) !== JSON.stringify(gauntletTown.a0.boneQuat)), JSON.stringify({ f0: gauntletTown.a0.frame, f1: gauntletTown.a1.frame }));
  check('captain walks on foot with walk/sprint animation', Math.hypot(gauntletTown.walked.charPos.x, gauntletTown.walked.charPos.z - 56) > 0.5 && ['walk', 'sprint'].includes(gauntletTown.walked.playerAnim?.state), JSON.stringify({ pos: gauntletTown.walked.charPos, state: gauntletTown.walked.playerAnim?.state }));
  check('building collision stops the captain and camera', gauntletTown.stopped.charPos.z >= gauntletTown.wallLimit - 0.05 && gauntletTown.camCol.cameraCollision?.clamped === true && gauntletTown.camCol.camera.radius < gauntletTown.camCol.cameraCollision.desired, JSON.stringify({ z: gauntletTown.stopped.charPos.z, limit: gauntletTown.wallLimit, cam: gauntletTown.camCol.cameraCollision }));
  check('V-equivalent toggles first/third person with arms rig', gauntletTown.v1 === 'first' && gauntletTown.fpInfo.bodyVisible === false && gauntletTown.fpInfo.fpRig?.visible === true && gauntletTown.v2 === 'third' && gauntletTown.tpInfo.bodyVisible === true, JSON.stringify({ v1: gauntletTown.v1, v2: gauntletTown.v2, fp: gauntletTown.fpInfo.fpRig?.visible }));
  check('sword draw/attack and firearm fire/dry/reload work on foot', gauntletTown.sw0.playerRig.weapon === 'sword' && gauntletTown.sw1.weapon.log.some((l) => l.type === 'sword') && gauntletTown.gun1.playerRig.weapon === 'firearm' && gauntletTown.gun1.weapon.log.some((l) => l.type === 'firearm') && gauntletTown.gun1.weapon.ammo === 0 && gauntletTown.dry === false && gauntletTown.rlDone.weapon.ammo === 1 && gauntletTown.rlDone.weapon.reload === 0, JSON.stringify({ sw: gauntletTown.sw1.weapon.log.slice(-1), gun: gauntletTown.gun1.weapon.log.slice(-1), ammo: gauntletTown.rlDone.weapon.ammo }));

  const gqArm = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    g.world.player.gold = 9000; g.ui.hideScreen();
    await G.openShipyard(); await new Promise((r) => setTimeout(r, 300));
    const cards = document.querySelectorAll('.weapon-card').length;
    const stock = await G.armoury();
    const swordPick = stock.find((w) => w.slot === 'sword' && w.rarity !== 'common' && !w.owned);
    const gunPick = stock.find((w) => w.slot === 'firearm' && w.rarity !== 'common' && !w.owned);
    document.querySelector(`[data-action="buy-weapon"][data-value="${swordPick.id}"]`)?.click();
    await new Promise((r) => setTimeout(r, 100));
    document.querySelector(`[data-action="buy-weapon"][data-value="${gunPick.id}"]`)?.click();
    await new Promise((r) => setTimeout(r, 100));
    for (const id of [swordPick.id, gunPick.id]) {
      [...document.querySelectorAll('[data-action="equip-item"]')].find((el) => el.dataset.value === id)?.click();
      await new Promise((r) => setTimeout(r, 100));
    }
    const lo = await G.weaponLoadout(); const owned = await G.weaponsOwned(); g.onUIAction('close-panel');
    await G.save('gauntlet-eq'); g.world.player.items = {}; g.world.player.equipped = { weapon: null, firearm: null };
    await G.load('gauntlet-eq'); await new Promise((r) => setTimeout(r, 300));
    return { cards, familyNames: [...new Set(stock.map((w) => w.family))], picked: [swordPick.id, gunPick.id], lo, loAfter: await G.weaponLoadout(), ownedAfter: await G.weaponsOwned(), gold: g.world.player.gold };
  });
  check('armoury stocks all sword and firearm families and equips purchases', gqArm.cards >= 8 && ['cutlass', 'rapier', 'smallsword', 'broadsword', 'boarding_axe'].every((f) => gqArm.familyNames.includes(f)) && gqArm.familyNames.includes('pistol') && gqArm.familyNames.includes('long_gun') && gqArm.loAfter.sword.id === gqArm.lo.sword.id && gqArm.loAfter.firearm.id === gqArm.lo.firearm.id && gqArm.ownedAfter.equipped.weapon === gqArm.lo.sword.id, JSON.stringify({ cards: gqArm.cards, picked: gqArm.picked, after: [gqArm.loAfter?.sword?.id, gqArm.loAfter?.firearm?.id] }));
  check('purchased weapons spent gold and persisted', gqArm.ownedAfter.items[gqArm.picked[0]] === 1 && gqArm.ownedAfter.items[gqArm.picked[1]] === 1 && gqArm.gold < 9000 && gqArm.ownedAfter.equipped.weapon === gqArm.picked[0] && gqArm.ownedAfter.equipped.firearm === gqArm.picked[1], JSON.stringify({ gold: gqArm.gold, picked: gqArm.picked }));

  const gqDuel = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    if (g.mode !== 'port') { await G.sailTo('tortuga'); await G.step(1 / 30, 3); await G.dock(); await G.step(1 / 30, 2); }
    g.ui.hideScreen(); g.ui.hideDialogue();
    await G.startDuel({ enemySkill: 2, enemyHp: 200 }); await G.step(1 / 30, 3);
    const p0 = g.duelPlayerChar.debugInfo(); const e0 = g.duelEnemyChar.debugInfo();
    g.duel.enemy.guard = 'left'; await G.duelAction('attack', 'mid'); await G.step(1 / 30, 1);
    const p1 = g.duelPlayerChar.debugInfo();
    await G.winDuel(); await G.step(1 / 30, 2); await new Promise((r) => setTimeout(r, 1600));
    return { p0, e0, p1, pw: g.duelPlayerChar.activeWeapon, ew: g.duelEnemyChar.activeWeapon, mode: g.mode, crewHiddenAfter: g.playerVisual?.crew?.some((c) => !c.root.isEnabled()) };
  });
  check('duel stages rigged armed duelists with sword animation and resolves', gqDuel.p0.rigged && gqDuel.e0.rigged && gqDuel.pw === 'sword' && gqDuel.ew === 'sword' && gqDuel.p0.boneCount === 65 && gqDuel.p1.state !== 'idle' && gqDuel.mode !== 'duel' && !gqDuel.crewHiddenAfter, JSON.stringify({ p: gqDuel.p1?.state, mode: gqDuel.mode, crew: gqDuel.crewHiddenAfter }));

  const gqCompare = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    const grab = async (pid) => {
      await G.sailTo(pid); await G.step(1 / 30, 3); await G.dock(); await G.stepPort(1 / 30, 2);
      for (let i = 0; i < 30; i++) { if (g.portVisual?.peopleReady) break; await new Promise((r) => setTimeout(r, 150)); }
      if (g.portVisual) g.portVisual.crowd.forEach((c) => c.character.root.setEnabled(true));
      const ti = await G.townInfo(); const pv = g.portVisual;
      return { wealth: ti.wealth, ambientTarget: ti.ambientTarget, crowd: pv.crowd.length, guards: pv.guards.length, stalls: ti.stalls, lanterns: ti.lanternCount, dress: ti.dressId };
    };
    if (g.mode === 'port') g.leavePort();
    g.world.politics.wars = [];
    Object.assign(g.world.ports.port_royale, { wealth: 4, defense: 4, unrest: 0, blockade: false, prosperity: 0.95 });
    Object.assign(g.world.ports.florida_keys, { wealth: 1, defense: 1, unrest: 0.2, blockade: false, prosperity: 0.35 });
    const rich = await grab('port_royale'); g.leavePort();
    const poor = await grab('florida_keys'); g.leavePort();
    return { rich, poor };
  });
  check('wealth shapes visible population, stalls, lights and dress', gqCompare.rich.crowd > gqCompare.poor.crowd && gqCompare.rich.guards > gqCompare.poor.guards && gqCompare.rich.stalls > gqCompare.poor.stalls && gqCompare.rich.lanterns > gqCompare.poor.lanterns && gqCompare.rich.dress !== gqCompare.poor.dress, JSON.stringify(gqCompare));

  const gqShips = await page.evaluate(async () => {
    const G = window.__GAME__; const out = [];
    for (const id of ['war_canoe', 'sloop', 'caravel', 'galleon', 'frigate', 'ship_of_the_line', 'first_rate']) out.push({ id, ...(await G.previewShip(id)) });
    return out;
  });
  check('ship classes render distinct detailed models', gqShips.every((s) => s.ok && s.children >= 5 && s.sails >= 1) && gqShips.filter((s) => ['galleon', 'frigate', 'ship_of_the_line', 'first_rate'].includes(s.id)).every((s) => s.children >= 10 && s.sails >= 4), JSON.stringify(gqShips.map((s) => ({ id: s.id, n: s.children, sails: s.sails }))));

  console.log('• retirement + heir');
  const ret = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    w.player.fame = 100;
    g.retire();
    const text = document.getElementById('overlay')?.innerText || '';
    g.beginHeir();
    return { hall: /Hall of Fame/.test(text), mode: g.mode, age: g.world.player.age, gen: g.world.dynasty.generation, fame: g.world.player.fame };
  });
  check('hall of fame and dynasty', ret.hall && ret.gen === 2 && ret.fame > 0, JSON.stringify(ret));

  console.log('• all modes reached without page errors');
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await page.screenshot({ path: `${OUT}/final.png` });
} catch (err) {
  failures.push(`exception ${err.message}`);
  console.error('DEEP QA EXCEPTION', err);
  try { await page.screenshot({ path: `${OUT}/failure.png` }); } catch { /* noop */ }
} finally {
  await browser.close();
}
console.log(`\n${failures.length ? 'FAIL' : 'PASS'} — ${failures.length} failure(s)`);
for (const f of failures) console.log(' -', f);
if (failures.length) process.exit(1);
