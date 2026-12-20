#!/usr/bin/env node
// Real-GPU benchmark for the gauntlet build at 1920x1080. Defaults to WebGPU
// (headless Chromium 1255 with Vulkan hardware flags + background throttling
// disabled); set BENCH_BACKEND=webgl2 to force hardware WebGL2 instead.
// Writes JSON to BENCH_JSON when provided. Quality is pinned per sample so the
// adaptive controller cannot mask a preset's real cost.
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://localhost:5173/';
const BACKEND = (process.env.BENCH_BACKEND || 'webgpu').toLowerCase();
const OUT = process.env.BENCH_JSON || null;
const SHOTS = process.env.BENCH_SHOTS || '/tmp/opencode/gauntlet-gpu';
fs.mkdirSync(SHOTS, { recursive: true });
const args = ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=vulkan', '--enable-features=Vulkan', '--disable-gpu-sandbox', '--ignore-gpu-blocklist', '--enable-gpu',
  '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'];
if (BACKEND === 'webgpu') args.push('--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU,WebGPUDeveloperFeatures');
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
if (BACKEND === 'webgl2') await page.addInitScript(() => { try { Object.defineProperty(navigator, 'gpu', { value: undefined, configurable: true }); } catch { /* ignore */ } });
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message); });
page.on('console', (m) => { if (m.type() === 'error' && !/AudioContext|Failed to load resource/i.test(m.text())) { errors.push(m.text()); console.log('[console]', m.text().slice(0, 300)); } });
const report = { requestedBackend: BACKEND, viewport: '1920x1080', timestamp: new Date().toISOString(), samples: {}, errors };
try {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 90000 });
  const bootErr = await page.evaluate(() => window.__GAME_BOOT_ERROR__);
  if (bootErr) throw new Error(bootErr);
  report.gpu = await page.evaluate(async () => {
    const g = window.GOLDEN_AGE;
    let adapter = null;
    try { const a = await navigator.gpu?.requestAdapter?.({ powerPreference: 'high-performance' }); adapter = a?.info ? { vendor: a.info.vendor, architecture: a.info.architecture, device: a.info.device, description: a.info.description } : null; } catch { /* ignore */ }
    const gl = document.createElement('canvas').getContext('webgl2');
    const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
    return { backend: g.renderer.backend, engine: g.renderer.engine.name, webgpuAdapter: adapter, webglRenderer: gl ? gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : null };
  });
  report.backend = report.gpu.backend;
  console.log('gpu', JSON.stringify(report.gpu));
  await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    await G.newGame({ name: 'GPU Gauntlet', specialty: 'Swordfighting', nation: 'England', era: '1680', seed: 77 });
    document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
    g.ui.hideDialogue(); g._tutorialStep = 99; g.ui.hideTutorial?.(); g.ui.toast = () => {}; document.getElementById('toasts').innerHTML = '';
    g.world.time.hour = 16.2; g.world.weather.storm = 0; g.world.weather.rain = 0; g.world.weather.cloud = 0.3; g.world.weather.windDir = 0.9; g.world.weather.windSpeed = 14;
    g.renderer.setQuality('high'); g.qualityController.update = () => 'high'; g.qualityController.level = 'high';
    await G.step(1 / 60, 90);
  });
  // Let prewarm characters (out of sight, disabled after 700–800 ms) finish
  // compiling pipelines before sampling steady-state frame pacing.
  await page.waitForTimeout(2800);
  // Discard a short warmup window (first-use shader/pipeline/GC settling)
  // before every steady-state sample; fresh samples start clean.
  const measure = async (label, ms = 3500, warmupMs = 1200) => {
    if (warmupMs > 0) {
      await page.evaluate(() => window.__GAME__.resetFrameStats());
      await page.waitForTimeout(warmupMs);
    }
    await page.evaluate(() => window.__GAME__.resetFrameStats());
    await page.waitForTimeout(ms);
    const st = await page.evaluate(async () => {
      const G = window.__GAME__; const g = G.game;
      return { ...(await G.frameStats()), rq: g.renderer.quality, controller: g.qualityController.level, scale: +(1 / g.renderer.engine.getHardwareScalingLevel()).toFixed(2), rw: g.renderer.engine.getRenderWidth(), rh: g.renderer.engine.getRenderHeight() };
    });
    st.passed = st.fps >= 58 && st.p95Ms <= 19;
    console.log(' ', label, `fps=${st.fps} avg=${st.avgMs}ms p50=${st.p50Ms} p95=${st.p95Ms} p99=${st.p99Ms} max=${st.maxMs} (${st.samples} frames, ${st.rw}x${st.rh})`);
    return st;
  };
  report.samples.seaHigh = await measure('sea high', 3500);
  await page.screenshot({ path: path.join(SHOTS, `gpu-sea-${report.backend}.png`) });
  await page.evaluate(async () => {
    const G = window.__GAME__; await G.sailTo('tortuga'); await G.step(1 / 30, 4); await G.dock(); await G.stepPort(1 / 30, 2);
  });
  for (let i = 0; i < 80; i++) { if (await page.evaluate(() => !!window.__GAME__.game.portVisual?.peopleReady)) break; await page.waitForTimeout(150); }
  // Let first-entry GI probe render & material pipelines finish before steady-state sample.
  await page.waitForTimeout(6200);
  report.samples.portHigh = await measure('port high (steady, full town)', 5000);
  report.portInfo = await page.evaluate(async () => { const G = window.__GAME__; const ti = await G.townInfo(); return { people: ti.people, crowdCap: ti.crowdCap, guardCap: ti.guardCap, merged: ti.mergedMeshes, fauna: ti.fauna?.kinds, gi: await G.giInfo(), lodDist: ti.lodDist, crowdRoles: ti.crowdRoles }; });
  await page.screenshot({ path: path.join(SHOTS, `gpu-port-high-${report.backend}.png`) });
  await page.evaluate(async () => { const G = window.__GAME__; await G.setView('first'); await G.drawWeapon('sword'); await G.stepPort(1 / 30, 8); });
  // Warm up the first-person rig/cutlass pipelines before sampling steady state.
  await page.waitForTimeout(2800);
  report.samples.firstPersonHigh = await measure('first-person cutlass high', 4500);
  await page.evaluate(async () => { const G = window.__GAME__; await G.holster(); await G.setView('third'); await G.stepPort(1 / 30, 2); });
  // Rebuild the town at medium and low presets for quality-scaling evidence.
  for (const q of ['medium', 'low']) {
    await page.evaluate(async (q) => {
      const G = window.__GAME__; const g = G.game;
      g.ui.hideScreen(); g.ui.hideDialogue();
      if (g.mode === 'port') g.leavePort();
      g.qualityController.update = () => q; g.qualityController.level = q; g.renderer.setQuality(q);
      g.disposePortGI();
      for (const pv of g.portVisuals.values()) { pv.gi?.dispose(); pv.dispose(); }
      g.portVisuals.clear(); g.portVisual = null; g.freeCamera = false;
      g.enterPort('tortuga'); await G.stepPort(1 / 30, 2);
    }, q);
    for (let i = 0; i < 80; i++) { if (await page.evaluate(() => !!window.__GAME__.game.portVisual?.peopleReady)) break; await page.waitForTimeout(150); }
    await page.waitForTimeout(6400);
    report.samples[`port${q[0].toUpperCase() + q.slice(1)}`] = await measure(`port ${q}`, 5000);
    report[`portInfo_${q}`] = await page.evaluate(async () => { const G = window.__GAME__; const ti = await G.townInfo(); return { people: ti.people, crowdCap: ti.crowdCap, guardCap: ti.guardCap, merged: ti.mergedMeshes, fauna: ti.fauna?.kinds?.length, rq: window.GOLDEN_AGE.renderer.quality }; });
    await page.screenshot({ path: path.join(SHOTS, `gpu-port-${q}-${report.backend}.png`) });
  }
  // Sea at medium on the same run.
  await page.evaluate(async () => { const G = window.__GAME__; const g = G.game; if (g.mode === 'port') g.leavePort(); g.qualityController.update = () => 'medium'; g.qualityController.level = 'medium'; g.renderer.setQuality('medium'); await G.step(1 / 30, 4); });
  await page.waitForTimeout(1800);
  report.samples.seaMedium = await measure('sea medium', 3500);
  report.errors = errors;
  const failedSamples = Object.entries(report.samples).filter(([, st]) => !st.passed).map(([k]) => k);
  report.failedSamples = failedSamples;
  report.pass = errors.length === 0 && report.backend === BACKEND && failedSamples.length === 0;
  console.log(report.pass ? `PASS — ${report.backend} benchmark complete` : `FAIL — ${failedSamples.length ? 'samples below 58 fps / p95 19 ms: ' + failedSamples.join(', ') : 'see errors'}`);
} catch (err) {
  report.errors.push(String(err.stack || err));
  console.error('GPU GAUNTLET BENCH FAILED', err);
}
await browser.close();
if (OUT) { fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify({ ...report, errors }, null, 2)); }
if (errors.length || report.errors?.length || report.failedSamples?.length) process.exitCode = 1;
