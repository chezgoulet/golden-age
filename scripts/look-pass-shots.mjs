#!/usr/bin/env node
// Fixed-viewpoint 1920x1080 screenshots for the look pass. Uses only the
// public __GAME__ debug surface, fixed seed/time/weather and a deterministic
// camera per scene so before/after captures line up pixel for pixel.
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://localhost:5173/';
const OUT = process.env.SHOT_DIR || '/tmp/opencode/ga-shots/look-pass';
const PREFIX = process.env.SHOT_PREFIX || 'look-pass';
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage', '--enable-webgl', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await page.addInitScript(() => {
  try { localStorage.setItem('golden-age:settings:v1', JSON.stringify({ quality: 'high' })); } catch { /* ignore */ }
});
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message); });
page.on('console', (m) => { if (m.type() === 'error' && !/WebGPU|Failed to load resource|AudioContext/i.test(m.text())) console.log('[console]', m.text().slice(0, 220)); });

const shot = async (name) => {
  // Software WebGL at 1920x1080 can take >250 ms per frame; wait for two
  // animation frames so the new camera/material state is actually composited.
  await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
  await page.waitForTimeout(250);
  const file = path.join(OUT, `${PREFIX}-${name}.png`);
  await page.screenshot({ path: file });
  console.log('shot', file);
};

const initGame = async (hour = 17.2) => {
  await page.evaluate(async (hour) => {
    await window.__GAME__.newGame({ name: 'Look Pass', specialty: 'Swordfighting', nation: 'England', era: '1680', seed: 77 });
    document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
    const g = window.__GAME__.game;
    g.paused = false;
    g.freeCamera = false;
    g.ui.hideDialogue();
    g.world.time.hour = hour;
    g.world.weather.windDir = 0.9;
    g.world.weather.windSpeed = 14;
    g.world.weather.cloud = 0.32;
    g.world.weather.storm = 0; g.world.weather.rain = 0; g.world.weather.lightning = 0;
    await window.__GAME__.step(1 / 30, 3);
  }, hour);
};

try {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 60000 });
  const bootErr = await page.evaluate(() => window.__GAME_BOOT_ERROR__);
  if (bootErr) throw new Error(bootErr);

  // 1. Open sea under full sail, golden-hour light.
  await initGame(17.25);
  await page.evaluate(async () => {
    const g = window.__GAME__.game;
    g.body.x = 3400; g.body.z = 400; g.body.heading = 0.65; g.body.speed = 9; g.body.sailState = 2;
    g.world.weather.windDir = 0.65 - 2.3;
    g.world.playerPos = { x: g.body.x, z: g.body.z };
    await window.__GAME__.step(1 / 30, 40);
  });
  // Let the real-time loop run so the shader wake builds behind the hull.
  await page.waitForTimeout(1400);
  await page.evaluate(() => {
    const g = window.__GAME__.game;
    g.freeCamera = true;
    g.camera.target = g.body ? g.camera.target.clone().set(g.body.x, g.body.y + 7, g.body.z) : g.camera.target;
    g.camera.alpha = -g.body.heading - Math.PI / 2 + 0.95;
    g.camera.beta = 1.26;
    g.camera.radius = 60;
  });
  await page.waitForTimeout(200);
  await shot('sea');

  // 2. Broadside battle, guns fired.
  await initGame(17.35);
  await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    g.body.x = 3400; g.body.z = 400; g.body.heading = 0; g.body.speed = 7.5; g.body.sailState = 2;
    w.playerPos = { x: g.body.x, z: g.body.z };
    const id = await window.__GAME__.spawnEnemy('pirate');
    await window.__GAME__.step(1 / 30, 4);
    const e = w.entities.find((x) => x.id === id);
    e.x = g.body.x + 42; e.z = g.body.z + 5; e.heading = Math.PI; e.hull = 2600; e.hullMax = 2600; e.fireTimer = 99;
    await window.__GAME__.step(1 / 30, 2);
    e.x = g.body.x + 42; e.z = g.body.z + 5; e.heading = Math.PI; e.fireTimer = 99;
    g.enterBattle(e);
    g.reloadTimer = 0;
    g.freeCamera = true;
    g.camera.target = g.camera.target.clone().set(g.body.x + 22, g.body.y + 6, g.body.z + 3);
    g.camera.alpha = -Math.PI / 2 + 0.18;
    g.camera.beta = 1.16;
    g.camera.radius = 82;
    g.fireBroadside(e);
  });
  await page.waitForTimeout(130);
  await shot('battle');

  // 3. Port market / dock at Tortuga.
  await initGame(17.15);
  await page.evaluate(async () => {
    await window.__GAME__.sailTo('tortuga');
    await window.__GAME__.step(1 / 30, 8);
    await window.__GAME__.step(1 / 30, 3);
    await window.__GAME__.dock();
    await window.__GAME__.step(1 / 30, 4);
    const g = window.__GAME__.game;
    g.freeCamera = true;
    const o = g.portOrigin;
    g.camera.target = g.camera.target.clone().set(o.x - 4, 5.5, o.z + 14);
    g.camera.alpha = Math.PI / 2 - 0.3;
    g.camera.beta = 1.16;
    g.camera.radius = 54;
  });
  await page.waitForTimeout(2000);
  await page.evaluate(() => { window.__GAME__.game.paused = true; });
  await page.waitForTimeout(120);
  await shot('port');

  // 4. Deck duel on the player's ship.
  await initGame(17.2);
  await page.waitForTimeout(900);
  await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    g.body.x = 3400; g.body.z = 400; g.body.heading = 0.35;
    w.playerPos = { x: g.body.x, z: g.body.z };
    await window.__GAME__.step(1 / 30, 10);
    await window.__GAME__.startDuel({ enemySkill: 2, enemyHp: 120 });
    await window.__GAME__.step(1 / 30, 24);
    g.duelPlayerChar?.root.setEnabled(true);
    g.duelEnemyChar?.root.setEnabled(true);
    g.paused = true;
    g.camera.target = g.duelCenter.clone();
    g.camera.alpha = -Math.PI / 2 + 0.62;
    g.camera.beta = 1.25;
    g.camera.radius = 10.5;
  });
  await shot('duel');

  // 5. Dancing in the governor's ballroom.
  await initGame(17.3);
  await page.evaluate(async () => {
    await window.__GAME__.sailTo('tortuga');
    await window.__GAME__.step(1 / 30, 6);
    await window.__GAME__.step(1 / 30, 3);
    await window.__GAME__.dock();
    await window.__GAME__.step(1 / 30, 3);
    window.__GAME__.startDance('tortuga');
    await window.__GAME__.step(1 / 30, 12);
    const g = window.__GAME__.game;
    g.danceStart = performance.now() / 1000;
  });
  await shot('dance');

  // 6. Treasure dig site.
  await initGame(17.1);
  await page.evaluate(async () => {
    window.__GAME__.startTreasure('treasure_1');
    await window.__GAME__.step(1 / 30, 8);
    const g = window.__GAME__.game;
    g.paused = true;
    const o = g.digScene.origin;
    g.camera.target = g.camera.target.clone().set(o.x, 2, o.z);
    g.camera.alpha = -Math.PI / 2 + 0.45;
    g.camera.beta = 1.22;
    g.camera.radius = 19;
  });
  await shot('treasure');

  // 7. Land battle / landing at Havana.
  await initGame(17.2);
  await page.evaluate(async () => {
    await window.__GAME__.startLand('havana');
    await window.__GAME__.step(1 / 30, 6);
    window.__GAME__.game.portVisual?.populatePeople?.();
  });
  await page.waitForTimeout(5600);
  await page.evaluate(async () => {
    const g = window.__GAME__.game;
    await window.__GAME__.step(1 / 30, 6);
    g.paused = true;
    const o = g.portOrigin;
    g.camera.target = g.camera.target.clone().set(o.x, 8, o.z - 8);
    g.camera.alpha = -Math.PI / 2 + 0.15;
    g.camera.beta = 0.98;
    g.camera.radius = 82;
  });
  await shot('land');

  console.log(`done — ${errors.length} page error(s)`);
  if (errors.length) process.exitCode = 1;
} catch (err) {
  console.error('LOOK-PASS SHOT ERROR', err);
  try { await page.screenshot({ path: path.join(OUT, `${PREFIX}-failure.png`) }); } catch { /* ignore */ }
  process.exitCode = 1;
} finally {
  await browser.close();
}
