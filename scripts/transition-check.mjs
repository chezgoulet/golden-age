#!/usr/bin/env node
// Measures dock/boarding transition work directly (no frame-capture artifact
// from the test harness). Writes docs/qa/transitions.json and fails >50 ms.
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://127.0.0.1:5173/';
const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan,WebGPUDeveloperFeatures','--use-angle=vulkan','--disable-gpu-sandbox'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto(URL, { waitUntil: 'load' });
await p.waitForFunction(() => window.__GAME_BOOTED__, null, { timeout: 90000 });
const out = await p.evaluate(async () => {
  const G = window.__GAME__;
  await G.newGame({ name: 'Transitions', specialty: 'Navigation', nation: 'England', era: '1680', seed: 42 });
  document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
  await G.step(1 / 60, 120);
  await new Promise((r) => setTimeout(r, 1500));
  await G.sailTo('tortuga'); await G.step(1 / 30, 6); await G.dock();
  const port = { ...(await G.enterTimings()) };
  await new Promise((r) => setTimeout(r, 500));
  const id = await G.spawnEnemy('pirate'); await G.step(1 / 30, 3);
  const e = G.game.world.entities.find((x) => x.id === id);
  e.hull = e.hullMax * 0.2; e.crew = 6;
  G.game.enterBattle(e); G.game.startBoarding(e);
  await new Promise((r) => setTimeout(r, 400));
  const board = await G.enterTimings();
  return { port: { buildMs: port.buildMs, giMs: port.giMs, syncMs: port.syncMs }, boardingMs: board.boardingMs, mode: G.game.mode };
});
const ok = out.port.syncMs < 50 && out.boardingMs < 50;
fs.mkdirSync('docs/qa', { recursive: true });
fs.writeFileSync('docs/qa/transitions.json', JSON.stringify({ ...out, pass: ok, timestamp: new Date().toISOString() }, null, 1));
console.log(JSON.stringify(out));
console.log(ok ? 'PASS — transitions under 50 ms' : 'FAIL');
await b.close();
process.exitCode = ok ? 0 : 1;
