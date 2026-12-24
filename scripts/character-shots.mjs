#!/usr/bin/env node
// 1920x1080 character close-up evidence: front/back/side of the captain, guard,
// sailor, daughter and representative governor/priest roles, two typed cast
// lineups (status/wealth and trades), and a live Tortuga town shot.
// Uses the public debug surface against the Vite dev server on high quality.
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://localhost:5173/';
const OUT = process.env.SHOT_DIR || path.join(process.cwd(), 'docs/screenshots');
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--enable-webgl', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.setDefaultTimeout(180000);
await page.addInitScript(() => {
  try { localStorage.setItem('golden-age:settings:v1', JSON.stringify({ quality: 'high' })); } catch { /* ignore */ }
});
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message); });
page.on('console', (m) => { if (m.type() === 'error' && !/WebGPU|Failed to load resource|AudioContext/i.test(m.text())) console.log('[console]', m.text().slice(0, 240)); });

async function renderShot(file, { renders = 2, wait = 120 } = {}) {
  await page.evaluate((renders) => {
    const g = window.__GAME__.game;
    for (let i = 0; i < renders; i++) g.scene.render();
  }, renders);
  await page.waitForTimeout(wait);
  await page.screenshot({ path: file, timeout: 180000 });
  console.log('shot', path.relative(process.cwd(), file));
}

try {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 120000 });
  const bootErr = await page.evaluate(() => window.__GAME_BOOT_ERROR__);
  if (bootErr) throw new Error(bootErr);
  await page.evaluate(() => {
    const s = document.createElement('style');
    s.id = 'charShotsHideUI';
    s.textContent = '.screen,.sheet,#hud,#toasts{display:none!important}';
    document.head.appendChild(s);
  });

  // ---- Studio close-ups on a clean sky/ground stage ----
  await page.evaluate(async () => {
    const M = await import('/src/render/character.js');
    const B = window.BABYLON;
    const g = window.__GAME__.game;
    g.paused = true;
    try { g.ui.hideDialogue(); g.ui.hideScreen(); g.ui.setHudVisible(false); } catch { /* ignore */ }
    const scene = g.scene;
    const base = new B.Vector3(0, 800, 2000);
    const origCam = scene.activeCamera;
    const cam = new B.ArcRotateCamera('charShotsCam', Math.PI / 2, 1.38, 3.25, new B.Vector3(base.x, base.y + 0.93, base.z), scene);
    cam.fov = 0.62;
    scene.activeCamera = cam;
    scene.clearColor = new B.Color4(0.48, 0.64, 0.80, 1);
    const disc = B.MeshBuilder.CreateDisc('charShotsFloor', { radius: 16, tessellation: 40 }, scene);
    disc.rotation.x = Math.PI / 2; disc.position.set(base.x, base.y - 0.01, base.z);
    const fm = new B.StandardMaterial('charShotsFloorMat', scene);
    fm.diffuseColor = new B.Color3(0.44, 0.43, 0.40);
    fm.specularColor = new B.Color3(0.05, 0.05, 0.05);
    disc.material = fm;
    const key = new B.PointLight('charShotsKey', new B.Vector3(base.x + 2.2, base.y + 3.2, base.z + 3.6), scene);
    key.intensity = 2.1; key.range = 18; key.diffuse = new B.Color3(1.0, 0.90, 0.76);
    const fill = new B.PointLight('charShotsFill', new B.Vector3(base.x - 2.6, base.y + 2.4, base.z + 2.8), scene);
    fill.intensity = 0.9; fill.range = 18; fill.diffuse = new B.Color3(0.72, 0.82, 1.0);
    const hemi = new B.HemisphericLight('charShotsHemi', new B.Vector3(0, 1, 0), scene);
    hemi.intensity = 0.45; hemi.diffuse = new B.Color3(0.78, 0.84, 1.0);
    window.__CHAR_SHOTS__ = { M, B, g, scene, base, cam, origCam, stage: [disc, key, fill, hemi], cast: [] };
  });

  const subjects = [
    { key: 'captain', opts: { kind: 'captain', name: 'shot_captain' } },
    { key: 'guard', opts: { kind: 'guard', name: 'shot_guard' } },
    { key: 'sailor', opts: { kind: 'sailor', name: 'shot_sailor' } },
    { key: 'daughter', opts: { kind: 'daughter', name: 'shot_daughter', female: true } },
    { key: 'governor', opts: { kind: 'governor', name: 'shot_governor' } },
    { key: 'priest', opts: { kind: 'priest', name: 'shot_priest' } },
  ];
  for (const sub of subjects) {
    await page.evaluate(async ({ key, opts }) => {
      const S = window.__CHAR_SHOTS__;
      for (const c of S.cast) { try { c.dispose(); } catch { /* ignore */ } }
      S.cast = [];
      const c = S.M.createCharacter(S.scene, opts);
      c.root.parent = null;
      c.setPosition(S.base.x, S.base.y, S.base.z);
      c.setRotation(0);
      S.cast.push(c);
      S.cam.target = new S.B.Vector3(S.base.x, S.base.y + 0.93, S.base.z);
      S.cam.beta = 1.38; S.cam.radius = 3.25; S.cam.fov = 0.62;
      for (let i = 0; i < 14; i++) { c.update(1 / 30, 0, 0); S.g.scene.render(); }
      window.__CHAR_SUBJECT__ = { key, c };
    }, sub);
    for (const [view, alpha] of [['front', Math.PI / 2], ['back', -Math.PI / 2], ['side', 0.0]]) {
      await page.evaluate((alpha) => {
        const S = window.__CHAR_SHOTS__;
        if (S.scene.activeCamera !== S.cam) S.scene.activeCamera = S.cam;
        S.cam.alpha = alpha;
        const c = window.__CHAR_SUBJECT__.c;
        for (let i = 0; i < 3; i++) { c.update(1 / 30, 0, 0); S.g.scene.render(); }
      }, alpha);
      await renderShot(path.join(OUT, `gauntlet-char-${sub.key}-${view}.png`));
    }
  }

  // ---- Cast lineups showing the broader role table ----
  async function shootCast(key, roles, { cols, camera }) {
    await page.evaluate(async ({ key, roles, cols, camera }) => {
      const S = window.__CHAR_SHOTS__;
      for (const c of S.cast) { try { c.dispose(); } catch { /* ignore */ } }
      S.cast = [];
      const rows = Math.ceil(roles.length / cols);
      roles.forEach((kind, i) => {
        const r = Math.floor(i / cols), c = i % cols;
        const x = (c - (cols - 1) / 2) * camera.dx;
        const z = (r - (rows - 1) / 2) * camera.dz;
        const opts = { kind, name: `cast_${key}_${kind}` };
        if (kind === 'daughter' || kind === 'courtier') opts.female = true;
        const ch = S.M.createCharacter(S.scene, opts);
        ch.root.parent = null;
        ch.setPosition(S.base.x + x, S.base.y, S.base.z + z);
        ch.setRotation(0);
        S.cast.push(ch);
      });
      S.cam.target = new S.B.Vector3(S.base.x, S.base.y + camera.ty, S.base.z);
      S.cam.alpha = camera.alpha;
      S.cam.beta = camera.beta;
      S.cam.radius = camera.radius;
      S.cam.fov = camera.fov;
      for (let i = 0; i < 12; i++) { for (const c of S.cast) c.update(1 / 30, 0, 0); S.g.scene.render(); }
    }, { key, roles, cols, camera });
    await renderShot(path.join(OUT, `gauntlet-char-${key}.png`), { wait: 160 });
  }
  await shootCast('cast', ['captain', 'governor', 'guard', 'soldier', 'sailor', 'merchant', 'priest', 'native', 'scoundrel', 'beggar', 'daughter', 'courtier'], {
    cols: 6,
    camera: { dx: 0.9, dz: 2.1, ty: 0.95, alpha: Math.PI / 2 - 0.12, beta: 0.98, radius: 7.4, fov: 0.72 },
  });
  await shootCast('cast-trades', ['blacksmith', 'carpenter', 'shipwright', 'tavern', 'vendor', 'musician', 'child', 'refugee'], {
    cols: 4,
    camera: { dx: 1.0, dz: 2.0, ty: 0.92, alpha: Math.PI / 2 - 0.14, beta: 0.98, radius: 7.1, fov: 0.72 },
  });

  // ---- Live town shot at Tortuga with the third-person captain and crowd ----
  await page.evaluate(async () => {
    const S = window.__CHAR_SHOTS__;
    for (const c of S.cast) { try { c.dispose(); } catch { /* ignore */ } }
    for (const o of S.stage) { try { o.dispose(); } catch { /* ignore */ } }
    try { S.cam.dispose(); } catch { /* ignore */ }
    if (S.origCam) S.scene.activeCamera = S.origCam;
    document.getElementById('charShotsHideUI')?.remove();
    const G = window.__GAME__; const g = G.game;
    await G.newGame({ name: 'Gauntlet', specialty: 'Swordfighting', nation: 'England', era: '1680', seed: 77 });
    document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
    g.ui.hideDialogue(); g.ui.hideScreen(); g.ui.setHudVisible(true); g.ui.hideTutorial?.();
    g._tutorialStep = 99; g.ui.toast = () => {};
    const tt = document.getElementById('toasts'); if (tt) tt.innerHTML = '';
    g.renderer.setQuality('high');
    g.qualityController.update = () => 'high';
    g.paused = false; g.freeCamera = false;
    g.world.time.hour = 16.2;
    g.world.weather.windDir = 0.9; g.world.weather.windSpeed = 14; g.world.weather.cloud = 0.3;
    g.world.weather.storm = 0; g.world.weather.rain = 0; g.world.weather.lightning = 0;
    await G.sailTo('tortuga'); await G.step(1 / 30, 4); await G.dock(); await G.stepPort(1 / 30, 2);
    g.ui.hideDialogue(); g.ui.hideScreen(); g._tutorialStep = 99; g.ui.hideTutorial?.();
    g.portView = 'third'; g.applyPortView();
    // Stand in the plaza facing the fountain with the crowd around.
    g.charPos.x = 1.2; g.charPos.z = 24; g.charHeading = Math.PI; g.cameraYaw = Math.PI; g.cameraPitch = 0.06;
    await G.stepPort(1 / 30, 4);
    const cp = g.camera.position;
    for (const c of g.portVisual.crowd) {
      const wx = g.portOrigin.x + c.x, wz = g.portOrigin.z + c.z;
      if (Math.hypot(wx - cp.x, wz - cp.z) < 3.6) c.character.root.setEnabled(false);
    }
    document.getElementById('toasts').innerHTML = '';
    const cam = g.scene.activeCamera;
    if (cam && 'fov' in cam) cam.fov = 0.92;
  });
  await page.waitForFunction(() => window.__GAME__.game.portVisual?.peopleReady === true, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(500);
  await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    g.portView = 'third'; g.applyPortView();
    g.charPos.x = 1.2; g.charPos.z = 24; g.charHeading = Math.PI; g.cameraYaw = Math.PI; g.cameraPitch = 0.06;
    await G.stepPort(1 / 30, 4);
    const cp = g.camera.position;
    for (const c of g.portVisual.crowd) {
      const wx = g.portOrigin.x + c.x, wz = g.portOrigin.z + c.z;
      if (Math.hypot(wx - cp.x, wz - cp.z) < 3.6) c.character.root.setEnabled(false);
    }
    g.scene.render();
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT, 'gauntlet-char-town.png'), timeout: 180000 });
  console.log('shot', path.relative(process.cwd(), path.join(OUT, 'gauntlet-char-town.png')));

  console.log(`done — ${errors.length} page error(s)`);
  if (errors.length) process.exitCode = 1;
} catch (err) {
  console.error('CHARACTER SHOTS ERROR', err);
  try { await page.screenshot({ path: path.join(OUT, 'gauntlet-char-failure.png') }); } catch { /* ignore */ }
  process.exitCode = 1;
} finally {
  await browser.close();
}
