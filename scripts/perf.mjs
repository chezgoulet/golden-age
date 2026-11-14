#!/usr/bin/env node
// Performance + soak evidence. Boots the WebGPU build at 1080p, measures frame
// rate and heap, then runs a compressed 10-game-hour soak (100x clock) with
// memory sampling. Reports JSON and writes a screenshot.
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://127.0.0.1:5182/';
const OUT = process.env.SHOT_DIR || '/tmp/opencode/ga-shots';
const SOAK_SECONDS = Number(process.env.SOAK_SECONDS || 60); // 60 s at 600x = 10 game hours
const SAMPLE_EVERY = Number(process.env.SAMPLE_EVERY || 20);
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: CHROME, headless: process.env.HEADLESS !== '0',
  args: ['--no-sandbox', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--use-vulkan=swiftshader',
    '--disable-dev-shm-usage', '--enable-precise-memory-info', '--js-flags=--expose-gc',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/AudioContext|context lost/.test(m.text())) errors.push(m.text()); });
const result = { backend: null, fps: null, quality: null, drawCalls: null, heap: [], errors, soakSeconds: SOAK_SECONDS };
try {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 90000 });
  const bootErr = await page.evaluate(() => window.__GAME_BOOT_ERROR__);
  if (bootErr) throw new Error(bootErr);
  await page.evaluate(async () => {
    await window.__GAME__.newGame({ name: 'Perf', specialty: 'Navigation', nation: 'England', era: '1680', seed: 77 });
    document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
    await window.__GAME__.step(1 / 60, 30);
  });
  result.backend = await page.evaluate(() => window.GOLDEN_AGE.renderer.backend);
  // The renderer's own frame-time average is the only reliable signal in
  // headless Chromium (rAF callbacks are throttled when the page is not visible).
  const fpsSamples = [];
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(500);
    fpsSamples.push(await page.evaluate(() => window.GOLDEN_AGE._fps));
  }
  result.fps = fpsSamples.reduce((a, b) => a + b, 0) / fpsSamples.length;
  const info = await page.evaluate(() => ({
    quality: window.GOLDEN_AGE.qualityController.level,
    drawCalls: window.GOLDEN_AGE.renderer.engine._drawCalls?.current ?? null,
    mem: performance.memory ? performance.memory.usedJSHeapSize : null,
    entities: window.__GAME__.state().entities,
    mode: window.__GAME__.state().mode,
  }));
  result.quality = info.quality;
  result.drawCalls = info.drawCalls;
  result.startHeapMB = info.mem ? +(info.mem / 1048576).toFixed(1) : null;
  result.startEntities = info.entities;
  result.startMode = info.mode;
  await page.screenshot({ path: `${OUT}/perf-1080p.png` });

  // Compressed soak: 600x clock => 60 real seconds == 10 game hours.
  await page.evaluate((speed) => { window.__GAME__.game.world.time.speed = speed; }, 600);
  const start = Date.now();
  let lastDay = 0;
  for (let elapsed = 0; elapsed < SOAK_SECONDS; elapsed += SAMPLE_EVERY) {
    await page.waitForTimeout(SAMPLE_EVERY * 1000);
    const s = await page.evaluate(() => {
      const g = window.GOLDEN_AGE;
      const st = window.__GAME__.state();
      if (g.world.time.speed !== 600) g.world.time.speed = 600;
      return {
        mem: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
        day: g.world.time.totalDays, year: g.world.time.year, entities: st.entities, mode: st.mode,
        fps: Math.round(g._fps), quality: g.qualityController.level,
      };
    });
    result.heap.push(s);
    lastDay = s.day;
    console.log(`  t=${elapsed + SAMPLE_EVERY}s heap=${s.mem}MB entities=${s.entities} day=${s.day.toFixed(1)} year=${s.year} fps=${s.fps} q=${s.quality}`);
  }
  result.endHeapMB = result.heap[result.heap.length - 1]?.mem ?? null;
  result.gameDays = lastDay;
  result.gameHours = +(lastDay * 24).toFixed(1);
  result.wallSeconds = +((Date.now() - start) / 1000).toFixed(1);
  result.heapGrowthMB = result.startHeapMB != null && result.endHeapMB != null ? +(result.endHeapMB - result.startHeapMB).toFixed(1) : null;
  await page.screenshot({ path: `${OUT}/perf-soak.png` });
  const ok = !bootErr && errors.length === 0 && result.gameHours >= 9.5;
  console.log(JSON.stringify(result, null, 1));
  console.log(`\n${ok ? 'PASS' : 'FAIL'} — ${result.gameHours} game hours, heap ${result.startHeapMB}→${result.endHeapMB} MB, ${result.fps.toFixed(1)} fps @1080p`);
  process.exitCode = ok ? 0 : 1;
} catch (err) {
  console.error('PERF FAILED', err);
  process.exitCode = 1;
} finally {
  await browser.close();
}
