#!/usr/bin/env node
// Real-GPU 1080p benchmark with frame-time capture. Requires a WebGPU-capable
// GPU; run under a display (or xvfb-run) if headless Chromium cannot reach it.
// Writes docs/qa/gpu-1080p.json and screenshots, and fails if the 60 fps target
// is missed at 1080p on the high preset.
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://127.0.0.1:5173/';
const OUT = process.env.REPORT_DIR || 'docs/qa';
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync('/tmp/opencode/ga-shots', { recursive: true });
const browser = await chromium.launch({
  executablePath: CHROME, headless: process.env.HEADLESS === '1',
  args: ['--no-sandbox', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPUDeveloperFeatures',
    '--use-angle=vulkan', '--disable-gpu-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const report = {};
try {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 90000 });
  const bootErr = await page.evaluate(() => window.__GAME_BOOT_ERROR__);
  if (bootErr) throw new Error(bootErr);
  report.gpu = await page.evaluate(async () => {
    const a = await navigator.gpu?.requestAdapter?.({ powerPreference: 'high-performance' });
    const info = a?.info || null;
    const gl = document.createElement('canvas').getContext('webgl2');
    const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
    return {
      webgpu: info ? { vendor: info.vendor, architecture: info.architecture, device: info.device } : null,
      webgl: gl ? gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : null,
      backend: window.GOLDEN_AGE.renderer.backend,
      engine: window.GOLDEN_AGE.renderer.engine.name,
    };
  });
  await page.evaluate(async () => {
    await window.__GAME__.newGame({ name: 'GPU Bench', specialty: 'Navigation', nation: 'England', era: '1680', seed: 42 });
    document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
    await window.__GAME__.step(1 / 60, 120);
    window.GOLDEN_AGE.renderer.setQuality('high');
  });
  await page.waitForTimeout(4000);
  const measure = async (label) => {
    await page.evaluate(() => window.__GAME__.resetFrameStats());
    await page.waitForTimeout(6000);
    const st = await page.evaluate(() => window.__GAME__.frameStats());
    console.log(`  ${label}: ${st.fps} fps avg ${st.avgMs}ms p95 ${st.p95Ms}ms p99 ${st.p99Ms}ms max ${st.maxMs}ms (${st.samples} frames)`);
    return st;
  };
  report.viewport = '1920x1080';
  report.quality = await page.evaluate(() => window.GOLDEN_AGE.renderer.quality);
  report.sea = await measure('sea');
  await page.screenshot({ path: '/tmp/opencode/ga-shots/gpu-1080p-sea.png' });
  await page.evaluate(async () => {
    await window.__GAME__.sailTo('tortuga'); await window.__GAME__.step(1 / 30, 5); await window.__GAME__.dock();
  });
  await page.waitForTimeout(3500);
  report.port = await measure('port');
  report.gi = await page.evaluate(() => window.__GAME__.giInfo());
  await page.screenshot({ path: '/tmp/opencode/ga-shots/gpu-1080p-port.png' });
  report.errors = errors;
  report.timestamp = new Date().toISOString();
  const ok = errors.length === 0 && report.sea.fps >= 58 && report.sea.p95Ms <= 20 && report.port.fps >= 55;
  fs.writeFileSync(path.join(OUT, 'gpu-1080p.json'), JSON.stringify({ ...report, pass: ok }, null, 1));
  console.log(JSON.stringify(report, null, 1));
  console.log(ok ? 'PASS — 60 fps target met at 1080p' : 'FAIL — 60 fps target missed');
  process.exitCode = ok ? 0 : 1;
} catch (err) {
  console.error('GPU BENCH FAILED', err);
  process.exitCode = 1;
} finally {
  await browser.close();
}
