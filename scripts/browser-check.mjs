#!/usr/bin/env node
// Cross-browser smoke: boots the game in Chromium (WebGPU), Chromium (WebGL2),
// Firefox and WebKit where the Playwright builds are available, creates a
// career, advances the simulation and verifies the canvas renders.
import { chromium, firefox, webkit } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
const home = process.env.HOME;
const URL = process.env.GAME_URL || 'http://127.0.0.1:5182/';
const OUT = process.env.SHOT_DIR || '/tmp/opencode/ga-shots';
fs.mkdirSync(OUT, { recursive: true });
const failures = [];
const exe = (rel) => path.join(home, '.cache/ms-playwright', rel);
const targets = [
  { name: 'chromium-webgl2', type: chromium, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] },
  { name: 'chromium-webgpu', type: chromium, args: ['--no-sandbox', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--use-vulkan=swiftshader'] },
  { name: 'firefox', type: firefox, args: [] },
  { name: 'webkit', type: webkit, args: [] },
];
for (const t of targets) {
  let browser, page;
  try {
    const opts = { headless: true, args: t.args };
    if (t.executablePath) opts.executablePath = t.executablePath;
    browser = await t.type.launch(opts);
    page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 90000 });
    const boot = await page.evaluate(() => ({ err: window.__GAME_BOOT_ERROR__, backend: window.GOLDEN_AGE?.renderer?.backend, gpu: !!navigator.gpu }));
    if (boot.err) throw new Error(boot.err);
    const st = await page.evaluate(async () => {
      await window.__GAME__.newGame({ name: 'Browser QA', specialty: 'Navigation', nation: 'England', era: '1680', seed: 5 });
      document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
      await window.__GAME__.step(1 / 30, 500);
      return window.__GAME__.state();
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/browser-${t.name}.png` });
    const ok = ['sail', 'battle'].includes(st.mode) && st.gold > 0 && errors.length === 0;
    console.log(`  ${ok ? '✓' : '✗'} ${t.name} backend=${boot.backend} gpu=${boot.gpu} mode=${st.mode} entities=${st.entities} errors=${errors.length}`);
    if (!ok) failures.push(`${t.name}: ${errors[0] || JSON.stringify(st)}`);
    await browser.close();
  } catch (err) {
    console.log(`  ✗ ${t.name}: ${err.message.split('\n')[0].slice(0, 200)}`);
    failures.push(`${t.name}: ${err.message.split('\n')[0]}`);
    try { await browser?.close(); } catch { /* noop */ }
  }
}
console.log(`\n${failures.length ? 'FAIL' : 'PASS'} — ${failures.length} failure(s)`);
if (failures.length) process.exit(1);
