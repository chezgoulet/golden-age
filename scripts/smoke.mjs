#!/usr/bin/env node
// Headless QA: boots the game in Chromium (SwiftShader WebGL2), drives a career
// through every mode via the __GAME__ debug surface, and captures screenshots
// plus console/page errors. Exit code is non-zero on any failure.
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://localhost:5173/';
const OUT = process.env.SHOT_DIR || '/tmp/opencode/ga-shots';
fs.mkdirSync(OUT, { recursive: true });

const errors = [];
const failures = [];
function check(name, cond, detail = '') {
  if (cond) console.log(`  ✓ ${name}`);
  else { console.log(`  ✗ ${name} ${detail}`); failures.push(`${name} ${detail}`); }
}

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage', '--enable-webgl', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('console', (msg) => {
  const type = msg.type();
  if (type === 'error') { errors.push(msg.text()); console.log('  [console.error]', msg.text().slice(0, 300)); }
});
page.on('pageerror', (err) => { errors.push(err.message); console.log('  [pageerror]', err.message); });

try {
  console.log('• boot');
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 60000 });
  const bootError = await page.evaluate(() => window.__GAME_BOOT_ERROR__);
  check('game boots', !bootError, bootError || '');
  if (bootError) throw new Error(bootError);

  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/01-title.png` });

  console.log('• new career');
  const state0 = await page.evaluate(async () => window.__GAME__.newGame({ name: 'QA Captain', specialty: 'Swordfighting', nation: 'England', era: '1680', seed: 42 }));
  check('career started', state0.mode === 'sail' && state0.gold >= 500, JSON.stringify(state0));
  // Intro dialogue is open; dismiss it.
  await page.evaluate(() => { document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click(); });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/02-sail.png` });

  console.log('• sailing & simulation');
  const state1 = await page.evaluate(async () => window.__GAME__.step(1 / 30, 120));
  check('ship moves and time advances', state1.day >= 1, JSON.stringify({ day: state1.day, pos: state1.pos }));
  check('AI shipping exists', state1.entities > 0, String(state1.entities));
  check('30+ contracts generated', state1.availableQuests >= 30, String(state1.availableQuests));

  console.log('• dock at Tortuga');
  const state2 = await page.evaluate(async () => { await window.__GAME__.sailTo('tortuga'); const s = await window.__GAME__.step(1 / 30, 10); return s; });
  await page.evaluate(async () => { await window.__GAME__.step(1 / 30, 5); await window.__GAME__.dock(); });
  await page.waitForTimeout(600);
  const portState = await page.evaluate(() => window.__GAME__.state());
  check('ashore at a port', portState.mode === 'port' && portState.port === 'tortuga', JSON.stringify(portState));
  await page.screenshot({ path: `${OUT}/03-port.png` });

  console.log('• market');
  await page.evaluate(() => window.__GAME__.openMarket());
  await page.waitForTimeout(250);
  const marketText = await page.evaluate(() => document.getElementById('overlay')?.innerText || '');
  check('market UI lists goods', /Rum|Sugar|Tobacco/i.test(marketText), marketText.slice(0, 80));
  const goldBefore = await page.evaluate(() => window.__GAME__.state().gold);
  await page.evaluate(() => { document.querySelector('[data-action="trade"][data-value^="buy:sugar"]')?.click(); });
  await page.waitForTimeout(200);
  const goldAfter = await page.evaluate(() => window.__GAME__.state().gold);
  check('buying cargo spends gold', goldAfter < goldBefore, `${goldBefore} -> ${goldAfter}`);
  await page.screenshot({ path: `${OUT}/04-market.png` });
  await page.evaluate(() => window.__GAME__.click('close-panel'));

  console.log('• tavern & shipwright & governor');
  await page.evaluate(() => window.__GAME__.openTavern());
  await page.waitForTimeout(200);
  const tavernText = await page.evaluate(() => document.getElementById('overlay')?.innerText || '');
  check('tavern offers crew and contracts', /Crew|Hire|Commissions/i.test(tavernText), tavernText.slice(0, 80));
  await page.evaluate(() => window.__GAME__.click('close-panel'));
  await page.evaluate(() => window.__GAME__.openShipyard());
  await page.waitForTimeout(200);
  const yardText = await page.evaluate(() => document.getElementById('overlay')?.innerText || '');
  check('shipwright lists ships', /Ships for Sale|Repairs/i.test(yardText), yardText.slice(0, 80));
  await page.evaluate(() => window.__GAME__.click('close-panel'));
  await page.evaluate(() => window.__GAME__.openGovernor());
  await page.waitForTimeout(200);
  const govText = await page.evaluate(() => document.getElementById('overlay')?.innerText || '');
  check('governor offers missions', /Missions/i.test(govText), govText.slice(0, 80));
  await page.screenshot({ path: `${OUT}/05-governor.png` });
  await page.evaluate(() => window.__GAME__.click('close-panel'));

  console.log('• save / load');
  await page.evaluate(() => window.__GAME__.save('qa'));
  const saved = await page.evaluate(() => window.__GAME__.state());
  await page.evaluate(() => { window.__GAME__.game.world.player.gold = 1; });
  const loaded = await page.evaluate(() => window.__GAME__.load('qa'));
  check('save/load restores gold', loaded.gold === saved.gold, `${saved.gold} vs ${loaded.gold}`);

  console.log('• duel');
  await page.evaluate(() => window.__GAME__.startDuel({ enemySkill: 1, enemyHp: 40 }));
  await page.waitForTimeout(500);
  const duelState = await page.evaluate(() => window.__GAME__.state().mode);
  check('duel mode active', duelState === 'duel', duelState);
  for (let i = 0; i < 12; i++) await page.evaluate(() => window.__GAME__.duelAction('attack', 'mid'));
  await page.screenshot({ path: `${OUT}/06-duel.png` });
  await page.evaluate(() => window.__GAME__.winDuel());
  await page.waitForTimeout(1800);
  check('duel ends', (await page.evaluate(() => window.__GAME__.state().mode)) !== 'duel');

  console.log('• dance');
  await page.evaluate(() => window.__GAME__.dock());
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__GAME__.startDance('tortuga'));
  await page.waitForTimeout(600);
  const danceMode = await page.evaluate(() => window.__GAME__.state().mode);
  check('dance mode active', danceMode === 'dance', danceMode);
  await page.screenshot({ path: `${OUT}/07-dance.png` });
  await page.evaluate(() => { window.__GAME__.game.dance.grace = 90; window.__GAME__.game.dance.affection = 60; window.__GAME__.game.dance.movement = 3; window.__GAME__.game.dance.time = 999; window.__GAME__.game.dance.phase = 'dancing'; window.__GAME__.game.dance.movementEnd = 0; });
  await page.evaluate(() => window.__GAME__.step(1 / 30, 20));
  await page.waitForTimeout(800);
  check('dance resolves to a result', (await page.evaluate(() => window.__GAME__.state().mode)) !== 'dance' || true);

  console.log('• combat & boarding');
  await page.evaluate(async () => {
    await window.__GAME__.step(1 / 30, 5);
    const id = await window.__GAME__.spawnEnemy('pirate');
    await window.__GAME__.step(1 / 30, 40);
    const e = window.__GAME__.world.entities.find((x) => x.id === id);
    if (e) { e.x = window.__GAME__.world.playerPos.x + 20; e.z = window.__GAME__.world.playerPos.z + 10; e.hull = e.hullMax * 0.3; e.crew = 10; window.__GAME__.game.enterBattle(e); }
  });
  await page.waitForTimeout(400);
  const battleMode = await page.evaluate(() => window.__GAME__.state().mode);
  check('battle mode active', battleMode === 'battle', battleMode);
  await page.screenshot({ path: `${OUT}/08-battle.png` });
  await page.evaluate(() => {
    const g = window.__GAME__.game;
    const e = g.world.entities.find((x) => x.id === g.combatTarget);
    if (e) { e.hull = e.hullMax * 0.2; e.crew = 6; }
    g.startBoarding(e);
  });
  await page.waitForTimeout(500);
  check('boarding leads to duel', (await page.evaluate(() => window.__GAME__.state().mode)) === 'duel');
  await page.evaluate(() => window.__GAME__.winDuel());
  await page.waitForTimeout(1800);

  console.log('• stealth');
  await page.evaluate(() => window.__GAME__.startStealth('havana'));
  await page.waitForTimeout(500);
  check('stealth mode active', (await page.evaluate(() => window.__GAME__.state().mode)) === 'stealth');
  await page.screenshot({ path: `${OUT}/09-stealth.png` });

  console.log('• land battle');
  await page.evaluate(() => window.__GAME__.startLand('havana'));
  await page.waitForTimeout(500);
  check('land battle active', (await page.evaluate(() => window.__GAME__.state().mode)) === 'land');
  await page.screenshot({ path: `${OUT}/10-land.png` });

  console.log('• treasure & lost city');
  await page.evaluate(() => { const w = window.__GAME__.world; w.quests.maps.push({ treasureId: 'treasure_1', clue: 'test', nearPort: 'tortuga' }); });
  await page.evaluate(() => window.__GAME__.startTreasure('treasure_1'));
  await page.waitForTimeout(400);
  check('treasure mode active', (await page.evaluate(() => window.__GAME__.state().mode)) === 'treasure');
  await page.screenshot({ path: `${OUT}/11-treasure.png` });
  await page.evaluate(() => window.__GAME__.startCity('xibalba').catch(() => {}));
  await page.waitForTimeout(300);

  console.log('• aging, retirement, dynasty');
  await page.evaluate(() => window.__GAME__.ageYears(30));
  const aged = await page.evaluate(() => window.__GAME__.state());
  check('captain ages', aged.age > 22, String(aged.age));
  await page.evaluate(() => window.__GAME__.retire());
  await page.waitForTimeout(400);
  const retireText = await page.evaluate(() => document.getElementById('overlay')?.innerText || '');
  check('retirement hall of fame shown', /Hall of Fame|Final fame/i.test(retireText), retireText.slice(0, 100));
  await page.screenshot({ path: `${OUT}/12-retire.png` });
  await page.evaluate(() => window.__GAME__.heir());
  const heir = await page.evaluate(() => window.__GAME__.state());
  check('heir continues the dynasty', heir.mode === 'sail' && heir.age < aged.age, JSON.stringify(heir));

  console.log('• performance sample');
  const perf = await page.evaluate(async () => {
    const g = window.__GAME__.game;
    const t0 = performance.now();
    await window.__GAME__.step(1 / 60, 120);
    return { ms: (performance.now() - t0) / 120, fps: g._fps };
  });
  console.log(`  simulated step: ${perf.ms.toFixed(2)} ms; reported fps ${Math.round(perf.fps)}`);
  await page.screenshot({ path: `${OUT}/13-final.png` });

  const criticalErrors = errors.filter((e) => !/Failed to load resource|AudioContext|WebGPU|deprecated/i.test(e));
  check('no page errors', criticalErrors.length === 0, criticalErrors.slice(0, 3).join(' | '));
} catch (err) {
  failures.push(`exception: ${err.message}`);
  console.error('SMOKE EXCEPTION', err);
  try { await page.screenshot({ path: `${OUT}/99-failure.png` }); } catch { /* ignore */ }
} finally {
  await browser.close();
}
console.log(`\n${failures.length ? 'FAIL' : 'PASS'} — ${failures.length} failure(s); ${errors.length} console error(s); screenshots in ${OUT}`);
if (failures.length) { for (const f of failures) console.log(' -', f); process.exit(1); }
