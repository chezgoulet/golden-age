// Headless browser smoke test: boots the game, starts a career and verifies the
// first frame, HUD and state without console errors.
import { chromium } from 'playwright-core';
import fs from 'node:fs';

fs.mkdirSync('screenshots', { recursive: true });
const url = process.env.GA_URL || 'http://127.0.0.1:5173/';
const exe = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome`;
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=vulkan', '--enable-features=Vulkan'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
try {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const title = await page.locator('.title-screen h1').innerText();
  console.log('title:', title);
  await page.screenshot({ path: 'screenshots/title.png' });
  await page.evaluate(() => window.__ga.startCareer({ name: 'Anne Vane', specialty: 'Navigation', nation: 'England', eraId: '1680' }));
  await page.waitForTimeout(6000);
  const state = await page.evaluate(() => window.__ga.state());
  console.log('state:', JSON.stringify(state));
  await page.screenshot({ path: 'screenshots/sea.png' });
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('SMOKE OK');
} catch (e) {
  console.error('SMOKE FAILED:', e.message);
  if (errors.length) console.error(errors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
}
