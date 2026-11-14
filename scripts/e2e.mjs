// End-to-end gameplay verification through the public debug surface. Exercises
// every major mode, transitions and persistence, and fails on console errors.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
fs.mkdirSync('screenshots', { recursive: true });
const url = process.env.GA_URL || 'http://127.0.0.1:5173/';
const exe = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome`;
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=vulkan', '--enable-features=Vulkan'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 300)}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
const log = (k, v) => console.log(k.padEnd(12), JSON.stringify(v));
const wait = (ms) => page.waitForTimeout(ms);
let failed = 0;
try {
  await page.goto(url, { waitUntil: 'networkidle' });
  await wait(1200);
  await page.evaluate(() => window.__ga.startCareer({ name: 'Anne Vane', specialty: 'Swordfighting', nation: 'England', eraId: '1680' }));
  await wait(2000);
  log('start', await page.evaluate(() => { const g = window.GOLDEN_AGE; return { mode: g.mode, era: g.world.eraId, ship: g.playerShip.def.id, ports: Object.keys(g.world.ports).length, ai: g.world.aiShips.length, quests: g.world.quests.active.length, wars: g.world.politics.wars.length }; }));

  await page.evaluate(() => window.GOLDEN_AGE.enterPort('port_royale', { ignoreStealth: true }));
  await wait(1500);
  log('port', await page.evaluate(() => { const g = window.GOLDEN_AGE; return { mode: g.mode, interactables: g.portScene.townData.interactables.map((i) => i.type) }; }));
  await page.screenshot({ path: 'screenshots/port.png' });

  log('trade', await page.evaluate(() => { const g = window.GOLDEN_AGE; g.ui.openMarket('port_royale'); const before = g.world.player.gold; g.marketBuy('port_royale', 'sugar', 3); const mid = g.world.player.gold; g.marketSell('port_royale', 'sugar', 3); g.ui.close(); return { before, mid, after: g.world.player.gold, cargo: g.cargoCount('sugar') }; }));
  await page.evaluate(() => window.GOLDEN_AGE.ui.openMarket('port_royale'));
  await wait(300);
  await page.screenshot({ path: 'screenshots/market.png' });
  await page.evaluate(() => window.GOLDEN_AGE.ui.close());

  log('governor', await page.evaluate(() => { const g = window.GOLDEN_AGE; g.ui.openGovernor('port_royale'); const overlay = g.ui.activeOverlay; g.ui.close(); return { overlay }; }));
  log('daughter', await page.evaluate(() => { const g = window.GOLDEN_AGE; const id = g.world.ports.port_royale.daughterId; g.talkToDaughter(id); const vis = g.dialogue.visible; const choices = g.dialogue.choices.length; g.dialogue.close(); return { id, vis, choices, affection: g.world.player.romances[id].affection }; }));
  log('dance', await page.evaluate(async () => { const g = window.GOLDEN_AGE; const id = g.world.ports.port_royale.daughterId; g.startDance(id); await new Promise((r) => setTimeout(r, 500)); const active = g.dance.active; const notes = g.dance.notes.length; g.dance.finish(true); await new Promise((r) => setTimeout(r, 400)); return { active, notes, mode: g.mode, affection: g.world.player.romances[id].affection }; }));

  log('quests', await page.evaluate(() => { const g = window.GOLDEN_AGE; const offers = g.quests.offersFor('port_royale'); if (offers[0]) g.quests.accept(offers[0]); return { offers: offers.length, title: offers[0]?.title, active: g.world.quests.active.length }; }));

  log('stealth', await page.evaluate(async () => { const g = window.GOLDEN_AGE; g.enterStealth('port_royale'); await new Promise((r) => setTimeout(r, 700)); return { mode: g.mode, guards: g.portScene.stealth?.guards.length, suspicion: Math.round(g.portScene.stealth?.suspicion || 0) }; }));
  log('landbattle', await page.evaluate(async () => { const g = window.GOLDEN_AGE; g.portScene.stealth = null; g.portScene.startLandBattle('port_royale'); g.mode = 'landbattle'; await new Promise((r) => setTimeout(r, 800)); const b = g.portScene.battle; const out = { mode: g.mode, squads: b?.squads.length, fort: b?.fortHp }; if (b) b.fortHp = 0; await new Promise((r) => setTimeout(r, 1200)); return { ...out, won: g.mode === 'sea' }; }));

  log('lostcity', await page.evaluate(async () => { const g = window.GOLDEN_AGE; g.mode = 'sea'; g.portScene.enterLostCity('xibalba'); await new Promise((r) => setTimeout(r, 500)); const m = g.mode; g.openLostCityChest(g.data.LOST_CITIES.find((c) => c.id === 'xibalba')); const gold = g.world.player.gold; g.leaveLostCity(); return { m, gold }; }));
  log('treasure', await page.evaluate(async () => { const g = window.GOLDEN_AGE; const id = g.world.treasure.mapsForSale[0]; g.world.treasure.ownedMaps.push(id); const t = g.world.treasureDefs[id]; g.mode = 'sea'; g.playerShip.x = t.coords.x; g.playerShip.z = t.coords.z; g.playerShip.sail = 0; g.playerShip.sailTarget = 0; g.startDigging(id); await new Promise((r) => setTimeout(r, 3500)); return { id, dug: g.world.treasure.dug.includes(id), gold: g.world.player.gold }; }));
  log('fragments', await page.evaluate(() => { const g = window.GOLDEN_AGE; g.awardFragment(2); g.awardFragment(2); g.awardFragment(2); return { fragments: g.world.treasure.fragments.length, cities: g.world.treasure.citiesFound.length }; }));

  log('combat', await page.evaluate(async () => { const g = window.GOLDEN_AGE; g.mode = 'sea'; g.leavePort(); const ship = g.sim.spawnShip('pirate', { x: g.playerShip.x + 0.1, z: g.playerShip.z, shipId: 'brig', nation: 'Pirate' }); ship.state = 'hunt'; g.naval.target = ship; g.playerShip.reload.port = 0; g.playerShip.reload.starboard = 0; g.naval.fireBroadside(); await new Promise((r) => setTimeout(r, 3000)); return { mode: g.mode, hull: Math.round(ship.hull), target: !!g.naval.target, hits: g.naval.damageDealt }; }));
  await page.screenshot({ path: 'screenshots/combat.png' });

  log('boarding', await page.evaluate(async () => { const g = window.GOLDEN_AGE; const enemy = g.sim.spawnShip('pirate', { x: g.playerShip.x + 0.03, z: g.playerShip.z + 0.03, shipId: 'brig', nation: 'Pirate' }); enemy.crew = 5; g.startBoarding(enemy); g.boarding.enemyCrew = 1; await new Promise((r) => setTimeout(r, 6500)); const duelActive = g.duel.active; if (duelActive) { g.duel.enemy.hp = 0; g.duel.endDuel(true); } await new Promise((r) => setTimeout(r, 2500)); const choice = g.dialogue.visible; if (choice) { g.dialogue.close(); g.resolveBoarding(enemy, 'loot'); } await new Promise((r) => setTimeout(r, 400)); return { duelActive, choice, mode: g.mode, removed: !g.world.aiShips.includes(enemy) }; }));

  log('fleet', await page.evaluate(async () => { const g = window.GOLDEN_AGE; g.world.player.gold = 30000; g.buyShip('frigate'); g.syncFleetEscorts(); await new Promise((r) => setTimeout(r, 400)); const escorts = g.world.aiShips.filter((s) => s.kind === 'escort' && s.alive).length; g.setFlagship(1); return { fleet: g.world.fleet.length, escorts, flagship: g.playerShip.def.id }; }));
  log('traderoute', await page.evaluate(() => { const g = window.GOLDEN_AGE; g.world.player.gold = 5000; const ok = g.createTradeRoute('port_royale'); const before = g.world.player.gold; g.world.clock.t += 5 * 86400; g.tickTradeRoutes(); return { ok, routes: g.world.tradeRoutes.length, profit: g.world.player.gold - before }; }));
  log('fasttravel', await page.evaluate(async () => { const g = window.GOLDEN_AGE; g.mode = 'sea'; g.combatNear = false; g.fastTravel('havana'); await new Promise((r) => setTimeout(r, 800)); return { mode: g.mode, port: g.world.player.lastPort, distanceKm: +Math.hypot(g.playerShip.x - g.world.ports.havana.coords.x, g.playerShip.z - g.world.ports.havana.coords.z).toFixed(2) }; }));
  log('mutiny', await page.evaluate(async () => { const g = window.GOLDEN_AGE; const gold = g.world.player.gold; g.world.crew.morale = 0; g.world.crew.mutiny = 1; g.finishMutiny(); await new Promise((r) => setTimeout(r, 400)); return { mode: g.mode, goldLost: gold - g.world.player.gold, morale: g.world.crew.morale }; }));

  log('duel', await page.evaluate(async () => { const g = window.GOLDEN_AGE; g.startTownDuel(); await new Promise((r) => setTimeout(r, 1300)); const active = g.duel.active; if (active) { g.duel.enemy.hp = 0; g.duel.endDuel(true); } await new Promise((r) => setTimeout(r, 2500)); return { active, mode: g.mode }; }));
  await page.evaluate(() => window.GOLDEN_AGE.ui.openMap());
  await wait(400);
  await page.screenshot({ path: 'screenshots/map.png' });
  await page.evaluate(() => window.GOLDEN_AGE.ui.close());

  log('nemesis', await page.evaluate(() => { const g = window.GOLDEN_AGE; const before = g.world.player.family.filter((f) => f.rescued).length; g.onNemesisDefeated('montalban'); return { rescuedBefore: before, rescuedAfter: g.world.player.family.filter((f) => f.rescued).length, defeated: g.world.nemeses.find((n) => n.id === 'montalban').defeated, fame: g.world.player.fame }; }));
  log('retire', await page.evaluate(async () => { const g = window.GOLDEN_AGE; g.world.player.fame = 92; g.retire(); await new Promise((r) => setTimeout(r, 500)); const overlay = g.ui.activeOverlay; const hall = g.ui.hallOfFame().length; g.ui.close(); g.startHeir(); await new Promise((r) => setTimeout(r, 800)); return { overlay, hall, generation: g.world.player.generation, era: g.world.eraId }; }));
  log('save/load', await page.evaluate(async () => { const g = window.GOLDEN_AGE; await g.saveGame(true); const gold = g.world.player.gold; g.world.player.gold = 1; await g.loadGame(); await new Promise((r) => setTimeout(r, 500)); return { goldBefore: gold, goldAfter: g.world.player.gold, mode: g.mode }; }));

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('E2E OK — all modes exercised, 0 console errors');
} catch (e) {
  failed = 1;
  console.error('E2E FAILED:', e.message);
  if (errors.length) console.error(errors.slice(0, 10).join('\n'));
} finally {
  await browser.close();
  if (failed) process.exit(1);
}
