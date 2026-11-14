#!/usr/bin/env node
// Verifies the WebGPU compute ocean: engine backend, WGSL dispatch, readback and
// parity against the CPU FFT reference. Requires Chrome with WebGPU enabled.
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://127.0.0.1:5182/';
const OUT = process.env.SHOT_DIR || '/tmp/opencode/ga-shots';
fs.mkdirSync(OUT, { recursive: true });
const failures = [];
const check = (name, cond, detail) => { console.log(`${cond ? '  ✓' : '  ✗'} ${name}${detail ? ' ' + detail : ''}`); if (!cond) failures.push(name); };

const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--use-vulkan=swiftshader', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/AudioContext|WebGPU context/.test(m.text())) console.log('  [console]', m.text().slice(0, 200)); });
try {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 90000 });
  const bootErr = await page.evaluate(() => window.__GAME_BOOT_ERROR__);
  check('boots under WebGPU', !bootErr, bootErr || '');
  const info0 = await page.evaluate(() => ({ gpu: !!navigator.gpu, backend: window.GOLDEN_AGE?.renderer?.backend, engine: window.GOLDEN_AGE?.renderer?.engine?.name }));
  check('WebGPU backend selected', info0.backend === 'webgpu', JSON.stringify(info0));

  await page.evaluate(async () => {
    await window.__GAME__.newGame({ name: 'Compute', specialty: 'Navigation', nation: 'England', era: '1680', seed: 42 });
    document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
    await window.__GAME__.step(1 / 60, 30);
    await new Promise((r) => setTimeout(r, 2500));
  });
  const info = await page.evaluate(() => window.__GAME__.oceanInfo());
  check('compute pipeline active', info.status === 'webgpu' || info.status === 'webgpu-degraded', JSON.stringify(info));
  check('WGSL frames dispatched', info.frames >= 1, `frames=${info.frames}`);
  check('no WGSL compile errors', (info.errors || []).length === 0, JSON.stringify(info.errors));
  check('GPU height field populated', info.maxHeight > 0.01, `max=${info.maxHeight}`);

  const parity = await page.evaluate(() => window.__GAME__.oceanParity());
  check('GPU FFT matches CPU reference (corr > 0.9)', parity.ok, JSON.stringify(parity));
  check('parity stats sane', Number.isFinite(parity.correlation) && parity.meanAbsDiff < 0.5, JSON.stringify(parity));

  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/webgpu-compute.png` });
  check('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '));
} catch (err) {
  failures.push(`exception: ${err.message}`);
  console.error(err);
} finally {
  await browser.close();
}
console.log(`\n${failures.length ? 'FAIL' : 'PASS'} — ${failures.length} failure(s)`);
if (failures.length) process.exit(1);
