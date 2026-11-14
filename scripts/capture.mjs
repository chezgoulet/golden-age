// Regenerate the documentation screenshots from the real game.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
fs.mkdirSync('screenshots', { recursive: true });
const url = process.env.GA_URL || 'http://127.0.0.1:5173/';
const exe = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome`;
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=vulkan', '--enable-features=Vulkan'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
const wait = (ms) => page.waitForTimeout(ms);
try {
  await page.goto(url, { waitUntil: 'networkidle' });
  await wait(1600);
  await page.screenshot({ path: 'screenshots/title.png' });
  await page.evaluate(() => window.__ga.startCareer({ name: 'Anne Vane', specialty: 'Wit & Charm', nation: 'England', eraId: '1680' }));
  await wait(7000);
  await page.screenshot({ path: 'screenshots/sea.png' });
  await page.evaluate(() => window.GOLDEN_AGE.enterPort('port_royale', { ignoreStealth: true }));
  await wait(2800);
  await page.screenshot({ path: 'screenshots/port.png' });
  await page.evaluate(() => window.GOLDEN_AGE.ui.openMarket('port_royale'));
  await wait(500);
  await page.screenshot({ path: 'screenshots/market.png' });
  await page.evaluate(() => { const g = window.GOLDEN_AGE; g.ui.close(); g.ui.openGovernor('port_royale'); });
  await wait(500);
  await page.screenshot({ path: 'screenshots/governor.png' });
  await page.evaluate(() => { const g = window.GOLDEN_AGE; g.ui.close(); g.talkToDaughter('anne'); });
  await wait(900);
  await page.screenshot({ path: 'screenshots/dialogue.png' });
  await page.evaluate(() => { const g = window.GOLDEN_AGE; g.dialogue.close(); g.startDance('anne'); });
  await wait(1800);
  await page.screenshot({ path: 'screenshots/ballroom.png' });
  await page.evaluate(() => { const g = window.GOLDEN_AGE; g.dance.finish(true); });
  await wait(500);
  await page.evaluate(() => { const g = window.GOLDEN_AGE; g.leavePort(); const s = g.sim.spawnShip('pirate', { x: g.playerShip.x + 0.12, z: g.playerShip.z, shipId: 'brig', nation: 'Pirate' }); s.state = 'hunt'; g.naval.target = s; g.playerShip.reload.port = 0; g.naval.fireBroadside(); });
  await wait(1200);
  await page.screenshot({ path: 'screenshots/combat.png' });
  await page.evaluate(() => window.GOLDEN_AGE.ui.openMap());
  await wait(500);
  await page.screenshot({ path: 'screenshots/map.png' });
  await page.evaluate(() => { const g = window.GOLDEN_AGE; g.ui.close(); g.world.player.fame = 92; g.retire(); });
  await wait(700);
  await page.screenshot({ path: 'screenshots/retirement.png' });
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('CAPTURE OK — screenshots regenerated');
} catch (e) {
  console.error('CAPTURE FAILED:', e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
