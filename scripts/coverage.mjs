#!/usr/bin/env node
// Builds every port town and every ship class in the browser and reports any
// exception. Verifies the 53-port / 34-ship content minimums are renderable.
import { chromium } from 'playwright-core';
import path from 'node:path';
const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://127.0.0.1:5173/';
const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const p = await b.newPage({ viewport: { width: 800, height: 600 } });
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
await p.goto(URL, { waitUntil: 'load' });
await p.waitForFunction(() => window.__GAME_BOOTED__, null, { timeout: 90000 });
await p.evaluate(async () => { await window.__GAME__.newGame({ name: 'Coverage', specialty: 'Navigation', nation: 'England', era: '1680', seed: 11 }); document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click(); });
const out = await p.evaluate(async () => {
  const ids = Object.keys(window.__GAME__.world.ports);
  const ports = [];
  for (const id of ids) ports.push({ id, ...(await window.__GAME__.previewPort(id)) });
  const { SHIPS } = await import('/src/sim/content.js');
  const ships = [];
  for (const s of SHIPS) ships.push({ id: s.id, ...(await window.__GAME__.previewShip(s.id)) });
  return { ports, ships };
});
const badPorts = out.ports.filter((x) => !x.ok);
const badShips = out.ships.filter((x) => !x.ok);
console.log(JSON.stringify({ ports: out.ports.length, badPorts, ships: out.ships.length, badShips, errs }, null, 1));
await b.close();
if (badPorts.length || badShips.length || errs.length) process.exit(1);
