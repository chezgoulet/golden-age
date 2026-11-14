#!/usr/bin/env node
// Endurance campaign QA. Cycles a full career through every gameplay mode,
// including mid-boarding and mid-duel saves, port capture, treasure, city,
// retirement and heir, for the requested wall-clock duration. Defaults to a
// literal 20 hours; use HOURS=0.02 CYCLES=1 for a smoke validation.
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://127.0.0.1:5173/';
const HOURS = Number(process.env.HOURS || 20);
const CYCLES = Number(process.env.CYCLES || 0); // 0 = run for HOURS
const OUT = process.env.REPORT_DIR || 'docs/qa';
fs.mkdirSync(OUT, { recursive: true });
const report = { kind: 'campaign', requestedHours: HOURS, started: new Date().toISOString(), cycles: [], errors: [] };
const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPUDeveloperFeatures', '--use-angle=vulkan', '--disable-gpu-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => report.errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/AudioContext|context lost/.test(m.text())) report.errors.push(m.text().slice(0, 200)); });
const start = Date.now();
const deadline = start + HOURS * 3600000;
let n = 0;
try {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 90000 });
  while (Date.now() < deadline && (CYCLES === 0 || n < CYCLES)) {
    n++;
    const cycle = await page.evaluate(async (seed) => {
      const G = window.__GAME__, g = G.game;
      const step = (frames = 6) => G.step(1 / 30, frames);
      await G.newGame({ name: `Campaign ${seed}`, specialty: ['Navigation', 'Gunnery', 'Swordfighting', 'Wit & Charm', 'Medicine'][seed % 5], nation: 'England', era: ['1600', '1615', '1630', '1645', '1660', '1680'][seed % 6], seed });
      document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
      await step(20);
      let w = g.world; w.player.gold = 6000;
      await G.sailTo('tortuga'); await step(4); await G.dock(); await step(3);
      G.openMarket(); await G.trade('sugar', 5, 'buy'); G.click('close-panel');
      G.openTavern(); G.click('hire-crew', '5'); G.click('close-panel');
      G.openGovernor(); const missions = g.currentGovernorMissions || []; G.click('accept-quest', missions[0]?.id); G.click('close-panel');
      // Naval battle, boarding and a mid-boarding save/load.
      const id = await G.spawnEnemy('pirate'); await step(4);
      let boardOk = false;
      const e = w.entities.find((x) => x.id === id);
      if (e) {
        e.x = w.playerPos.x + 25; e.z = w.playerPos.z + 10; e.hull = e.hullMax * 0.2; e.crew = 6;
        g.enterBattle(e); g.startBoarding(e); await new Promise((r) => setTimeout(r, 250));
        await G.save('campaign-board');
        const before = g.duel?.player.hp;
        await G.load('campaign-board');
        w = g.world;
        const restored = g.duel?.player.hp;
        if (g.duel) { g.duel.enemy.hp = 0; g.duel.finish('win'); }
        await new Promise((r) => setTimeout(r, 1400));
        boardOk = restored === before;
      }
      // Dance.
      await G.sailTo('tortuga'); await step(4); await G.dock(); await step(3);
      G.startDance('tortuga'); await new Promise((r) => setTimeout(r, 400));
      const danceMode = g.mode;
      if (g.dance) { g.dance.notes = []; g.dance.grace = 95; g.dance.affection = 55; g.dance.movement = 3; g.dance.movementEnd = g.dance.time; }
      await step(4); await new Promise((r) => setTimeout(r, 500));
      G.click('dance-end');
      // Stealth.
      G.startStealth('havana'); await step(3);
      const stealthMode = g.mode;
      const stealthOk = !!g.stealth;
      if (g.stealth) {
        g.stealth.guards.forEach((x) => { x.knockedOut = true; });
        g.charPos = { x: g.stealth.prison.x, z: g.stealth.prison.z }; await step(2);
        g.stealth.freePrisoner({ x: g.charPos.x, z: g.charPos.z }); g.finishStealth(true);
      }
      // Land battle and capture.
      G.startLand('havana');
      const landOk = !!g.landBattle && g.mode === 'land';
      if (landOk) { g.landBattle.fort.hp = 0; g.landBattle.enemySquads.forEach((s) => { s.status = 'routed'; s.soldiers = 0; }); g.landBattle.update(0.1); g.finishLandBattle(); }
      // Treasure and lost city.
      w.quests.maps.push({ treasureId: 'treasure_1', clue: 'qa', nearPort: 'tortuga' });
      G.startTreasure('treasure_1'); const treasureOk = !!g.dig;
      if (g.dig) { g.dig.strike(0.9); g.dig.strike(0.9); await step(4); await new Promise((r) => setTimeout(r, 1400)); }
      w = g.world;
      w.cityState.xibalba.discovered = true;
      let cityErr = null;
      try { g.startCity('xibalba'); } catch (e) { cityErr = e.message; }
      if (!g.cityRun) { await step(4); await new Promise((r) => setTimeout(r, 300)); try { g.startCity('xibalba'); } catch (e) { cityErr = e.message; } }
      const cityOk = !!g.cityRun;
      if (g.cityRun) { g.cityRun.status = 'cleared'; g.cityCharPos = { x: 0, z: 0 }; await G.press('interact'); await step(4); await new Promise((r) => setTimeout(r, 1200)); }
      // Retire and continue as heir.
      w.player.fame = Math.max(w.player.fame, 60); g.retire(); await new Promise((r) => setTimeout(r, 300)); g.beginHeir(); await step(6);
      return { seed, mode: g.mode, age: g.world.player.age, gen: g.world.dynasty?.generation, fame: g.world.player.fame, boardOk: !!boardOk, danceOk: danceMode === 'dance', stealthOk, landOk, treasureOk, cityOk, cityErr, danceMode, stealthMode, port: g.world.flags.atPort };
    }, n);
    report.cycles.push(cycle);
    if (report.cycles.length > 200) report.cycles.shift();
    fs.writeFileSync(path.join(OUT, 'campaign-inprogress.json'), JSON.stringify(report, null, 1));
    console.log(`  cycle ${n}: mode=${cycle.mode} gen=${cycle.gen} fame=${cycle.fame} boardSave=${cycle.boardOk} dance=${cycle.danceMode} stealth=${cycle.stealthMode}`);
    if (cycle.mode !== 'sail') report.errors.push(`cycle ${n} ended in ${cycle.mode}${cycle.cityErr ? ' err=' + cycle.cityErr : ''}`);
    for (const k of ['boardOk', 'danceOk', 'stealthOk', 'landOk', 'treasureOk', 'cityOk']) if (!cycle[k]) report.errors.push(`cycle ${n} failed ${k}`);
    if (report.errors.length) break;
  }
  report.completedCycles = report.cycles.length;
  report.completedHours = +((Date.now() - start) / 3600000).toFixed(3);
  report.finished = new Date().toISOString();
} catch (err) {
  report.errors.push(err.message);
} finally {
  await browser.close();
  fs.writeFileSync(path.join(OUT, `campaign-${report.completedHours || 0}h.json`), JSON.stringify(report, null, 1));
  fs.writeFileSync(path.join(OUT, 'campaign-latest.json'), JSON.stringify(report, null, 1));
}
console.log(JSON.stringify({ requestedHours: HOURS, completedHours: report.completedHours, cycles: report.completedCycles, errors: report.errors.slice(0, 3) }));
console.log(report.errors.length ? 'FAIL' : 'PASS');
process.exit(report.errors.length ? 1 : 0);
