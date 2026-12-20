#!/usr/bin/env node
// 1920x1080 evidence for the garment foundry proof:
//  - hero foundry white shirt + brown breeches + boots front/back/side
//  - second proof waistcoat front/back
//  - live Tortuga town (front three-quarter portrait + third-person walk)
//  - live deck duel with the foundry-clad captain
// Also writes docs/qa/foundry-shots.json with runtime outfit/debug evidence.
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://localhost:5173/';
const OUT = process.env.SHOT_DIR || path.join(process.cwd(), 'docs/screenshots');
const QA_JSON = process.env.FOUNDRY_JSON || path.join(process.cwd(), 'docs/qa/foundry-shots.json');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(path.dirname(QA_JSON), { recursive: true });

const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--enable-webgl', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.setDefaultTimeout(240000);
await page.addInitScript(() => {
  try { localStorage.setItem('golden-age:settings:v1', JSON.stringify({ quality: 'high' })); } catch { /* ignore */ }
});
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message); });
page.on('console', (m) => { if (m.type() === 'error' && !/WebGPU|Failed to load resource|AudioContext/i.test(m.text())) console.log('[console]', m.text().slice(0, 240)); });

const evidence = { generatedAt: new Date().toISOString(), screenshots: [], studio: {}, town: {}, duel: {} };
async function shot(name) {
  await page.waitForTimeout(140);
  const file = path.join(OUT, name);
  await page.screenshot({ path: file, timeout: 240000 });
  evidence.screenshots.push(path.relative(process.cwd(), file));
  console.log('shot', path.relative(process.cwd(), file));
}

try {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 120000 });
  const bootErr = await page.evaluate(() => window.__GAME_BOOT_ERROR__);
  if (bootErr) throw new Error(bootErr);
  await page.evaluate(() => {
    const s = document.createElement('style');
    s.id = 'foundryHideUI';
    s.textContent = '.screen,.sheet,#hud,#toasts{display:none!important}';
    document.head.appendChild(s);
  });

  // ---- Studio: foundry hero + waistcoat proof ----
  await page.evaluate(async () => {
    const M = await import('/src/render/character.js');
    const B = window.BABYLON;
    const g = window.__GAME__.game;
    g.paused = true;
    try { g.ui.hideDialogue(); g.ui.hideScreen(); g.ui.setHudVisible(false); } catch { /* ignore */ }
    const scene = g.scene;
    const base = new B.Vector3(0, 800, 2000);
    const origCam = scene.activeCamera;
    const cam = new B.ArcRotateCamera('foundryShotsCam', Math.PI / 2, 1.4, 3.15, new B.Vector3(base.x, base.y + 0.96, base.z), scene);
    cam.fov = 0.58;
    scene.activeCamera = cam;
    scene.clearColor = new B.Color4(0.48, 0.64, 0.80, 1);
    const disc = B.MeshBuilder.CreateDisc('foundryShotsFloor', { radius: 16, tessellation: 40 }, scene);
    disc.rotation.x = Math.PI / 2; disc.position.set(base.x, base.y - 0.01, base.z);
    const fm = new B.StandardMaterial('foundryShotsFloorMat', scene);
    fm.diffuseColor = new B.Color3(0.44, 0.43, 0.40);
    fm.specularColor = new B.Color3(0.05, 0.05, 0.05);
    disc.material = fm;
    const key = new B.PointLight('foundryShotsKey', new B.Vector3(base.x + 2.2, base.y + 3.2, base.z + 3.6), scene);
    key.intensity = 2.1; key.range = 18; key.diffuse = new B.Color3(1.0, 0.90, 0.76);
    const fill = new B.PointLight('foundryShotsFill', new B.Vector3(base.x - 2.6, base.y + 2.4, base.z + 2.8), scene);
    fill.intensity = 0.9; fill.range = 18; fill.diffuse = new B.Color3(0.72, 0.82, 1.0);
    const hemi = new B.HemisphericLight('foundryShotsHemi', new B.Vector3(0, 1, 0), scene);
    hemi.intensity = 0.45; hemi.diffuse = new B.Color3(0.78, 0.84, 1.0);
    window.__FS__ = { M, B, g, scene, base, cam, origCam, stage: [disc, key, fill, hemi], cast: [] };
  });

  const studioSubjects = [
    { key: 'hero', outfit: null, views: [['front', Math.PI / 2], ['back', -Math.PI / 2], ['side', 0.0]] },
    { key: 'waistcoat', outfit: 'm_foundry_waistcoat', views: [['front', Math.PI / 2], ['back', -Math.PI / 2]] },
  ];
  for (const sub of studioSubjects) {
    evidence.studio[sub.key] = await page.evaluate(async ({ outfit }) => {
        const S = window.__FS__;
        for (const c of S.cast) { try { c.dispose(); } catch { /* ignore */ } }
        S.cast = [];
        const opts = { kind: 'captain', name: `foundry_${outfit ? 'waistcoat' : 'hero'}` };
        if (outfit) opts.outfit = outfit;
        const c = S.M.createCharacter(S.scene, opts);
        c.root.parent = null;
        c.setPosition(S.base.x, S.base.y, S.base.z);
        c.setRotation(0);
        S.cast.push(c);
        S.cam.target = new S.B.Vector3(S.base.x, S.base.y + 0.96, S.base.z);
        S.cam.beta = 1.4; S.cam.radius = 3.15; S.cam.fov = 0.58;
        for (let i = 0; i < 16; i++) { c.update(1 / 30, 0, 0); S.g.scene.render(); }
        window.__FS_SUB__ = c;
        const info = c.debugInfo();
        const mats = [...new Set(c.root.getChildMeshes().flatMap((m) => (m.materials || [m.material]).filter(Boolean).map((x) => x.name)))];
        return { outfit: info.outfit, foundryOutfit: info.foundryOutfit, foundryGarments: info.foundryGarments, boneCount: info.boneCount, materials: mats };
    }, sub);
    for (const [view, alpha] of sub.views) {
      await page.evaluate((alpha) => {
        const S = window.__FS__;
        S.cam.alpha = alpha;
        const c = window.__FS_SUB__;
        for (let i = 0; i < 3; i++) { c.update(1 / 30, 0, 0); S.g.scene.render(); }
      }, alpha);
      await shot(`gauntlet-foundry-${sub.key}-${view}.png`);
    }
  }

  // ---- Live Tortuga town with the foundry-clad player captain ----
  await page.evaluate(async () => {
    const S = window.__FS__;
    for (const c of S.cast) { try { c.dispose(); } catch { /* ignore */ } }
    for (const o of S.stage) { try { o.dispose(); } catch { /* ignore */ } }
    try { S.cam.dispose(); } catch { /* ignore */ }
    if (S.origCam) S.scene.activeCamera = S.origCam;
    document.getElementById('foundryHideUI')?.remove();
    const G = window.__GAME__; const g = G.game;
    await G.newGame({ name: 'Foundry', specialty: 'Swordfighting', nation: 'England', era: '1680', seed: 77 });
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
    g.charPos.x = 1.2; g.charPos.z = 24; g.charHeading = Math.PI; g.cameraYaw = Math.PI; g.cameraPitch = 0.06;
    await G.stepPort(1 / 30, 4);
    const cp = g.camera.position;
    for (const c of g.portVisual.crowd) {
      const wx = g.portOrigin.x + c.x, wz = g.portOrigin.z + c.z;
      if (Math.hypot(wx - cp.x, wz - cp.z) < 3.6) c.character.root.setEnabled(false);
    }
    document.getElementById('toasts').innerHTML = '';
  });
  await page.waitForFunction(() => window.__GAME__.game.portVisual?.peopleReady === true, null, { timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(500);

  // 1) Third-person walking gameplay shot (hero seen from behind while walking).
  const townInfo = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    g.portView = 'third'; g.applyPortView();
    g.charPos.x = 1.2; g.charPos.z = 28; g.charHeading = Math.PI; g.cameraYaw = Math.PI; g.cameraPitch = 0.05;
    await G.stepPort(1 / 30, 3);
    g.input.down.add('KeyW');
    const p = await G.stepPort(1 / 30, 7);
    g.scene.render(); g.scene.render();
    return { view: p.view, player: g.playerChar.debugInfo(), state: p.playerAnim?.state, pos: p.charPos };
  });
  await page.waitForTimeout(120);
  await shot('gauntlet-foundry-town-walk.png');
  await page.evaluate(async () => { const G = window.__GAME__; G.game.input.down.delete('KeyW'); await G.stepPort(1 / 30, 2); });
  evidence.town.walk = townInfo;

  // 2) Hero front three-quarter portrait in the live town plaza.
  const townPortrait = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game; const B = window.BABYLON;
    g.input.down.delete('KeyW');
    g.ui.hideDialogue(); g.ui.hideScreen(); g._tutorialStep = 99; g.ui.hideTutorial?.();
    g.charPos.x = 1.2; g.charPos.z = 24; g.charHeading = Math.PI; g.cameraYaw = 0; g.cameraPitch = 0.04;
    await G.stepPort(1 / 30, 5);
    g.ui.setHudVisible(false);
    const tt = document.getElementById('toasts'); if (tt) tt.innerHTML = '';
    const wx = g.portOrigin.x + g.charPos.x, wz = g.portOrigin.z + g.charPos.z;
    const wy = g.playerChar.root.position.y;
    g.paused = true;
    g.freeCamera = true;
    g.camera.target = new B.Vector3(wx, wy + 1.02, wz);
    g.camera.alpha = -Math.PI / 2 - 0.45; g.camera.beta = 1.36; g.camera.radius = 3.9; g.camera.fov = 0.82;
    // Clear any walkers standing between camera and hero.
    const cp = g.camera.position;
    for (const c of g.portVisual.crowd) {
      const cx = g.portOrigin.x + c.x, cz = g.portOrigin.z + c.z;
      if (Math.hypot(cx - wx, cz - wz) < 2.2) c.character.root.setEnabled(false);
    }
    g.scene.render(); g.scene.render();
    return g.playerChar.debugInfo();
  });
  await page.waitForTimeout(200);
  await shot('gauntlet-foundry-town.png');
  evidence.town.portrait = { outfit: townPortrait.outfit, foundryOutfit: townPortrait.foundryOutfit, foundryGarments: townPortrait.foundryGarments, state: townPortrait.state, clip: townPortrait.clip };
  await page.evaluate(() => { const g = window.__GAME__.game; g.paused = false; g.freeCamera = false; g.camera.fov = 0.92; g.ui.setHudVisible(true); });

  // ---- Deck duel with the foundry-clad captain ----
  const duelInfo = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game; const w = g.world;
    g.ui.hideScreen(); g.ui.hideDialogue(); g.ui.hideTutorial?.(); g._tutorialStep = 99;
    document.getElementById('toasts').innerHTML = '';
    if (g.mode === 'port') g.leavePort();
    g.world.time.hour = 16.2;
    g.world.weather.windDir = 0.9; g.world.weather.windSpeed = 14; g.world.weather.cloud = 0.3;
    g.world.weather.storm = 0; g.world.weather.rain = 0; g.world.weather.lightning = 0;
    g.body.x = 3400; g.body.z = 400; g.body.heading = 0.35; w.playerPos = { x: 3400, z: 400 };
    await G.step(1 / 30, 10);
    await G.startDuel({ enemySkill: 2, enemyHp: 160 });
    await G.step(1 / 30, 14);
    g.duel.player.stamina = 100; g.duel.enemy.guard = 'left';
    g.scene.animationTimeScale = 0.12;
    await G.duelAction('attack', 'mid');
    g.paused = true;
    g.freeCamera = true;
    g.camera.target = g.duelCenter.clone();
    g.camera.alpha = Math.PI - 0.35; g.camera.beta = 1.24; g.camera.radius = 6.4; g.camera.fov = 0.84;
    document.getElementById('toasts').innerHTML = '';
    g.ui.hideTutorial?.();
    g.scene.render(); g.scene.render();
    const dp = (g.duelPlayerChar || g.playerChar).debugInfo();
    const de = g.duelEnemyChar?.debugInfo?.();
    return {
      player: { outfit: dp.outfit, foundryOutfit: dp.foundryOutfit, foundryGarments: dp.foundryGarments, state: dp.state, clip: dp.clip, weapon: dp.weapon },
      enemy: de ? { outfit: de.outfit, foundryOutfit: de.foundryOutfit, state: de.state } : null,
    };
  });
  await page.waitForTimeout(180);
  await shot('gauntlet-foundry-duel.png');
  evidence.duel = duelInfo;
  await page.evaluate(() => { const g = window.__GAME__.game; g.scene.animationTimeScale = 1; g.paused = false; });

  fs.writeFileSync(QA_JSON, JSON.stringify(evidence, null, 2));
  console.log(`done — ${evidence.screenshots.length} shots, ${errors.length} page error(s)`);
  if (errors.length) process.exitCode = 1;
} catch (err) {
  console.error('FOUNDRY SHOTS ERROR', err);
  try { await page.screenshot({ path: path.join(OUT, 'gauntlet-foundry-failure.png') }); } catch { /* ignore */ }
  process.exitCode = 1;
} finally {
  await browser.close();
}
