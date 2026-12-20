#!/usr/bin/env node
// Honest performance sample for the gauntlet build. Measures real painted
// frames (not the engine's smoothed _fps) at 1280x720 across quality presets in
// headless Chromium + SwiftShader WebGL2, plus simulation step cost. Writes JSON
// to PERF_JSON when provided. This is a software rasterizer; numbers are not
// representative of hardware GPU performance.
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://localhost:5173/';
const OUT = process.env.PERF_JSON || null;
const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--enable-webgl', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/WebGPU|Failed to load resource|AudioContext/i.test(m.text())) errors.push(m.text()); });
const result = { viewport: '1280x720', backend: null, gpu: null, samples: [], simulation: null, errors };
try {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 90000 });
  const bootErr = await page.evaluate(() => window.__GAME_BOOT_ERROR__);
  if (bootErr) throw new Error(bootErr);
  result.gpu = await page.evaluate(() => {
    const c = document.createElement('canvas'); const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return 'no-webgl';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  result.backend = await page.evaluate(() => window.__GAME__.game.renderer.backend);
  await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    await G.newGame({ name: 'Perf', specialty: 'Swordfighting', nation: 'England', era: '1680', seed: 77 });
    document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
    g.ui.hideDialogue(); g._tutorialStep = 99; g.ui.hideTutorial?.(); g.ui.toast = () => {};
    g.world.time.hour = 16.2; g.world.weather.storm = 0; g.world.weather.rain = 0; g.world.weather.cloud = 0.3;
    await G.sailTo('tortuga'); await G.step(1 / 30, 3); await G.dock(); await G.stepPort(1 / 30, 1);
    for (let i = 0; i < 40; i++) { if (g.portVisual?.peopleReady) break; await new Promise((r) => setTimeout(r, 150)); }
  });
  for (const q of ['low', 'medium', 'high']) {
    const sample = await page.evaluate(async (q) => {
      const G = window.__GAME__; const g = G.game;
      g.renderer.setQuality(q);
      g.qualityController.update = () => q;
      g.qualityController.level = q;
      // Rebuild the town at this preset so quality scaling (procedural vs rigged
      // people, flora density, people cap, shadows, resolution) is actually exercised.
      if (g.mode === 'port') g.leavePort();
      g.disposePortGI();
      for (const pv of g.portVisuals.values()) { pv.gi?.dispose(); pv.dispose(); }
      g.portVisuals.clear(); g.portVisual = null;
      g.enterPort('tortuga');
      for (let i = 0; i < 60; i++) { if (g.portVisual?.peopleReady) break; await new Promise((r) => setTimeout(r, 150)); }
      await new Promise((r) => setTimeout(r, 700));
      const f0 = g._frameCount; const t0 = performance.now();
      await new Promise((r) => setTimeout(r, 2800));
      const dt = (performance.now() - t0) / 1000; const frames = g._frameCount - f0;
      const ti = g.portVisual?.townInfo?.() || {};
      const visible = g.scene.meshes.filter((m) => m.isEnabled() && m.isVisible).length;
      return {
        quality: q, frames, seconds: +dt.toFixed(2), paintedFps: +(frames / dt).toFixed(2), paintedMs: frames ? +(dt * 1000 / frames).toFixed(0) : null,
        hardwareScale: +(1 / g.renderer.engine.getHardwareScalingLevel()).toFixed(2),
        renderWidth: g.renderer.engine.getRenderWidth(), renderHeight: g.renderer.engine.getRenderHeight(),
        visibleMeshes: visible, people: ti.people || null, crowdCap: ti.crowdCap || null, mergedMeshes: ti.mergedMeshes || 0,
        glow: !!g.renderer.glow?.isEnabled, shadows: !!g.renderer.shadows,
        crowds: g.portVisual?.crowd?.length || 0, guards: g.portVisual?.guards?.length || 0, fauna: g.portVisual?.fauna?.info || null,
      };
    }, q);
    result.samples.push(sample);
    console.log('sample', JSON.stringify(sample));
  }
  result.simulation = await page.evaluate(async () => {
    const G = window.__GAME__;
    const t0 = performance.now(); await G.step(1 / 60, 120); const ms = (performance.now() - t0) / 120;
    return { steps: 120, avgUpdateMs: +ms.toFixed(2) };
  });
  await page.evaluate(async () => { const g = window.__GAME__.game; g.leavePort(); g.renderer.setQuality('medium'); g.qualityController.update = () => 'medium'; await window.__GAME__.step(1 / 30, 8); });
  const sea = await page.evaluate(async () => {
    const g = window.__GAME__.game;
    await new Promise((r) => setTimeout(r, 700));
    const f0 = g._frameCount, t0 = performance.now(); await new Promise((r) => setTimeout(r, 3600));
    const dt = (performance.now() - t0) / 1000, frames = g._frameCount - f0;
    return { mode: g.mode, quality: g.renderer.quality, frames, seconds: +dt.toFixed(2), paintedFps: +(frames / dt).toFixed(2) };
  });
  result.seaMedium = sea;
  console.log('simulation', JSON.stringify(result.simulation), 'sea', JSON.stringify(sea));
} catch (err) {
  result.errors.push(String(err.stack || err));
  console.error('PERF-GAUNTLET FAILED', err);
} finally {
  await browser.close();
}
if (OUT) { fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(result, null, 2)); }
console.log(JSON.stringify(result, null, 2));
