#!/usr/bin/env node
// Long-duration stability soak. Defaults to a literal 10 wall-clock hours.
// Samples heap, entity count, frame rate and mode every minute, saves/loads
// every hour and fails on page errors, unbounded heap growth or unbounded AI
// population. Run: HOURS=10 node scripts/soak-10h.mjs
// A short validation run: HOURS=0.02 node scripts/soak-10h.mjs
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://127.0.0.1:5173/';
const HOURS = Number(process.env.HOURS || 10);
const SPEED = Number(process.env.SPEED || 10);
const SAMPLE_MS = Number(process.env.SAMPLE_MS || 60000);
const OUT = process.env.REPORT_DIR || 'docs/qa';
fs.mkdirSync(OUT, { recursive: true });
const report = { kind: 'soak', requestedHours: HOURS, started: new Date().toISOString(), samples: [], errors: [], saveLoads: 0 };
const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPUDeveloperFeatures', '--use-angle=vulkan', '--disable-gpu-sandbox', '--enable-precise-memory-info', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => report.errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/AudioContext|context lost/.test(m.text())) report.errors.push(m.text().slice(0, 300)); });
const start = Date.now();
const end = start + HOURS * 3600 * 1000;
let failed = false;
try {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 90000 });
  if (await page.evaluate(() => window.__GAME_BOOT_ERROR__)) throw new Error('boot failed');
  await page.evaluate(async (speed) => {
    await window.__GAME__.newGame({ name: 'Soak', specialty: 'Navigation', nation: 'England', era: '1680', seed: 91 });
    document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
    window.GOLDEN_AGE.world.time.speed = speed;
    window.GOLDEN_AGE._soakStart = Date.now();
    await window.__GAME__.step(1 / 30, 60);
  }, SPEED);
  report.backend = await page.evaluate(() => window.GOLDEN_AGE.renderer.backend);
  report.gpu = await page.evaluate(async () => {
    const a = await navigator.gpu?.requestAdapter?.({ powerPreference: 'high-performance' });
    const info = a?.info || null;
    const gl = document.createElement('canvas').getContext('webgl2');
    const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
    return { adapter: info ? { vendor: info.vendor, architecture: info.architecture } : null, renderer: gl ? gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : null };
  });
  let hour = 1;
  while (Date.now() < end) {
    await page.waitForTimeout(Math.min(SAMPLE_MS, Math.max(0, end - Date.now())));
    const s = await page.evaluate(() => {
      const g = window.GOLDEN_AGE;
      const st = window.__GAME__.state();
      if (g.world.time.speed !== 10 && g.world.time.speed !== 1) g.world.time.speed = 10;
      return {
        t: Math.round((Date.now() - (g._soakStart || Date.now())) / 1000),
        heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
        entities: st.entities, mode: st.mode, fps: Math.round(g._fps), quality: g.qualityController.level,
        day: g.world.time.totalDays, year: g.world.time.year, fame: st.fame, gold: st.gold,
      };
    });
    report.samples.push(s);
    fs.writeFileSync(path.join(OUT, 'soak-inprogress.json'), JSON.stringify(report, null, 1));
    console.log(`  ${s.t}s heap=${s.heapMB}MB entities=${s.entities} mode=${s.mode} day=${s.day.toFixed(1)} year=${s.year} fps=${s.fps}`);
    if (report.samples.length === 10) {
      report.loadOk = await page.evaluate(async () => {
        try { await window.__GAME__.save('soak'); await window.__GAME__.load('soak'); return true; } catch (e) { return false; }
      });
    }
    if (report.samples.length >= hour * 3600 / (SAMPLE_MS / 1000)) {
      hour++;
      report.saveLoads++;
      const ok = await page.evaluate(async () => {
        try { await window.__GAME__.save('soak'); await window.__GAME__.load('soak'); return true; } catch { return false; }
      });
      if (!ok) report.errors.push('save/load failed during soak');
      await page.screenshot({ path: `${OUT}/soak-hour-${hour - 1}.png` }).catch(() => {});
    }
    if (report.errors.length) break;
  }
  const heaps = report.samples.map((s) => s.heapMB).filter((x) => x != null);
  report.startHeapMB = heaps[0] ?? null;
  report.endHeapMB = heaps[heaps.length - 1] ?? null;
  report.heapGrowthMB = heaps.length ? +(heaps[heaps.length - 1] - heaps[0]).toFixed(1) : null;
  report.entitiesMax = Math.max(0, ...report.samples.map((s) => s.entities));
  report.completedHours = +((Date.now() - start) / 3600000).toFixed(3);
  report.finished = new Date().toISOString();
  failed = report.errors.length > 0 || (report.entitiesMax > 120) || (report.heapGrowthMB != null && report.heapGrowthMB > 120);
} catch (err) {
  report.errors.push(err.message);
  failed = true;
} finally {
  await browser.close();
  fs.writeFileSync(path.join(OUT, `soak-${report.completedHours || 0}h.json`), JSON.stringify(report, null, 1));
  fs.writeFileSync(path.join(OUT, 'soak-latest.json'), JSON.stringify(report, null, 1));
}
console.log(JSON.stringify({ requestedHours: HOURS, completedHours: report.completedHours, heap: [report.startHeapMB, report.endHeapMB], entitiesMax: report.entitiesMax, errors: report.errors.slice(0, 3) }));
console.log(failed ? 'FAIL' : 'PASS');
process.exit(failed ? 1 : 0);
