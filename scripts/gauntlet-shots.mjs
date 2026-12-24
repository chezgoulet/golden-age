#!/usr/bin/env node
// Fixed-viewpoint 1920x1080 gauntlet screenshots. Uses the public debug surface
// against the Vite dev server (so the character module can be imported for the
// cast close-up). Quality is forced to high and the adaptive controller is
// pinned so software WebGL captures stay on the high preset.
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

async function renderAndShot(name, { wait = 220, renders = 2 } = {}) {
  await page.evaluate(async (renders) => {
    const g = window.__GAME__.game;
    for (let i = 0; i < renders; i++) g.scene.render();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, renders);
  await page.waitForTimeout(wait);
  const file = path.join(OUT, `gauntlet-${name}.png`);
  await page.screenshot({ path: file, timeout: 180000 });
  console.log('shot', file);
  return file;
}

async function setupGame(hour = 17.2, { seed = 77, fresh = true } = {}) {
  await page.evaluate(async ({ hour, seed, fresh }) => {
    const G = window.__GAME__; const g = G.game;
    if (fresh) {
      await G.newGame({ name: 'Gauntlet', specialty: 'Swordfighting', nation: 'England', era: '1680', seed });
      document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
      g.ui.hideDialogue();
    }
    g.paused = false; g.freeCamera = false;
    g.ui.hideDialogue(); g.ui.hideScreen(); g.ui.setHudVisible(true); g.ui.hideTutorial?.();
    g._tutorialStep = 99;
    g.ui.toast = () => {};
    const tt = document.getElementById('toasts'); if (tt) tt.innerHTML = '';
    // Pin high quality for captures (software WebGL is slow, not a reason to drop preset).
    g.renderer.setQuality('high');
    g.qualityController.update = () => 'high';
    g.world.time.hour = hour;
    g.world.weather.windDir = 0.9; g.world.weather.windSpeed = 14; g.world.weather.cloud = 0.3;
    g.world.weather.storm = 0; g.world.weather.rain = 0; g.world.weather.lightning = 0;
    for (const m of g.scene.meshes) if (/^muzzle/.test(m.name)) m.setEnabled(false);
  }, { hour, seed, fresh });
}

async function dockAt(portId) {
  await page.evaluate(async (portId) => {
    const G = window.__GAME__; const g = G.game;
    g.ui.hideDialogue(); g.ui.hideScreen();
    await G.sailTo(portId); await G.step(1 / 30, 4); await G.dock(); await G.stepPort(1 / 30, 2);
  }, portId);
  await page.waitForFunction(() => window.__GAME__.game.portVisual?.peopleReady === true, null, { timeout: 45000 }).catch(() => {});
  await page.waitForTimeout(350);
}

try {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 90000 });
  const bootErr = await page.evaluate(() => window.__GAME_BOOT_ERROR__);
  if (bootErr) throw new Error(bootErr);
  await page.addStyleTag({ content: '.screen,.sheet{animation:none!important;transition:none!important}' });

  // 1. Third-person town at Tortuga (full pop on high preset).
  await setupGame(16.2);
  await dockAt('tortuga');
  await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    g.ui.hideDialogue(); g.ui.hideScreen(); g._tutorialStep = 99; g.ui.hideTutorial?.();
    g.portView = 'third'; g.applyPortView();
    g.charPos.x = 1.6; g.charPos.z = 22; g.charHeading = Math.PI; g.cameraYaw = Math.PI; g.cameraPitch = 0.04;
    g.freeCamera = false;
    await G.stepPort(1 / 30, 4);
    // Keep the camera's near foreground clear (some ambient walkers pass right by the lens).
    const cp = g.camera.position;
    for (const c of g.portVisual.crowd) {
      const wx = g.portOrigin.x + c.x, wz = g.portOrigin.z + c.z;
      if (Math.hypot(wx - cp.x, wz - cp.z) < 4.2) c.character.root.setEnabled(false);
    }
    document.getElementById('toasts').innerHTML = '';
  });
  await renderAndShot('01-town-third-person');

  // 2. First-person view at the same spot, cutlass drawn.
  await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    g.portView = 'first'; g.applyPortView();
    g.portCombat.drawn = 'none';
    G.drawWeapon('sword');
    g.charPos.x = 1.6; g.charPos.z = 27; g.cameraYaw = Math.PI; g.cameraPitch = 0.0;
    await G.stepPort(1 / 30, 6);
    document.getElementById('toasts').innerHTML = '';
  });
  await page.evaluate(async () => { for (let i = 0; i < 4; i++) { await window.__GAME__.stepPort(1 / 30, 1); window.__GAME__.game.fpRig?.update(1 / 30, { moving: 0.3, sprint: false, aiming: false }); } });
  await renderAndShot('02-first-person');

  // 3. Close-up cast & animation shot on the quay.
  await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    const M = await import('/src/render/character.js');
    const B = window.BABYLON;
    g.portCombat.drawn = 'none'; g.playerChar.holsterWeapon?.(); g.fpRig?.setEnabled(false);
    g.playerChar.root.setEnabled(false);
    document.getElementById('hud').style.display = 'none';
    const ox = g.portOrigin.x, oz = g.portOrigin.z;
    const gy = 2.27; const gz = oz + 48; const gx = ox + 12.4;
    const cast = [];
    const mk = (kind, x, opts = {}) => { const c = M.createCharacter(g.scene, { kind, name: `show_${kind}`, ...opts }); c.setPosition(gx + x, gy, gz); c.setRotation(0); c.root.parent = null; cast.push(c); return c; };
    const cap = mk('captain', -2.05);
    const guard = mk('guard', -0.75);
    const daughter = mk('daughter', 0.65, { female: true });
    const pirate = mk('pirate', 2.0);
    cap.equipWeapon?.('sword', 'balanced_sword'); cap.drawWeapon?.('sword');
    guard.equipWeapon?.('sword', 'cutlass'); guard.drawWeapon?.('sword');
    pirate.equipWeapon?.('firearm', 'duelling_pistol'); pirate.drawWeapon?.('firearm');
    daughter.setBaseState?.('dance');
    const key = new B.PointLight('showKeyLight', new B.Vector3(gx + 2.5, gy + 3.4, gz + 4.2), g.scene);
    key.intensity = 2.2; key.range = 18; key.diffuse = new B.Color3(1, 0.88, 0.72);
    window.__castShow = { cast, key, gx, gy, gz, ox, oz };
    for (let i = 0; i < 4; i++) {
      for (const c of cast) c.update(1 / 30, 0, 0);
      g.scene.render();
    }
    g.freeCamera = true;
    g.camera.lowerRadiusLimit = 1.5;
    g.camera.target = new B.Vector3(gx, gy + 1.02, gz);
    g.camera.alpha = Math.PI / 2 - 0.05; g.camera.beta = 1.41; g.camera.radius = 4.7; g.camera.fov = 0.82;
  });
  await page.evaluate(async () => {
    const g = window.__GAME__.game; const { cast } = window.__castShow;
    for (let i = 0; i < 6; i++) { for (const c of cast) c.update(1 / 30, 0, 0); g.scene.render(); }
  });
  await renderAndShot('03-character-closeup', { wait: 150, renders: 2 });
  await page.evaluate(() => {
    const { cast, key } = window.__castShow; const g = window.__GAME__.game;
    for (const c of cast) { try { c.dispose(); } catch { /* ignore */ } }
    key.dispose(); document.getElementById('hud').style.display = ''; g.playerChar.root.setEnabled(true);
    g.freeCamera = false; g.camera.lowerRadiusLimit = 6; g.camera.fov = 0.92;
  });

  // 4. Armoury UI (shipwright overlay, scrolled to the weapon cards).
  await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    g.portView = 'third'; g.applyPortView(); g.playerChar.root.setEnabled(true);
    g.world.player.gold = 9000;
    await G.openShipyard();
    await new Promise((r) => setTimeout(r, 500));
    const title = document.querySelector('.armoury-title');
    if (title) title.scrollIntoView({ block: 'start' });
    const ov = document.getElementById('overlay'); ov.scrollTop = Math.max(0, ov.scrollTop - 10);
    await new Promise((r) => setTimeout(r, 400));
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, 'gauntlet-04-armoury.png'), timeout: 180000 });
  console.log('shot', path.join(OUT, 'gauntlet-04-armoury.png'));
  await page.evaluate(() => window.__GAME__.click('close-panel'));

  // 5. Lush island + fauna from the harbour.
  await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game; const B = window.BABYLON;
    g.ui.hideScreen(); g.ui.setHudVisible(false);
    document.getElementById('hud').style.display = 'none';
    g.freeCamera = true;
    const o = g.portOrigin;
    g.camera.target = new B.Vector3(o.x - 4, 9, o.z - 14);
    g.camera.alpha = Math.PI / 2 - 0.48; g.camera.beta = 1.3; g.camera.radius = 88; g.camera.fov = 0.92;
  });
  await renderAndShot('05-island-fauna', { renders: 2, wait: 250 });
  // Fauna close-up: frame a real land animal (goat/iguana/dog/horse) with town/palms behind.
  await page.evaluate(async () => {
    const g = window.__GAME__.game; const B = window.BABYLON;
    const fauna = g.portVisual?.fauna; const layout = g.portVisual.layout;
    const order = { goat: 0, iguana: 1, sheep: 2, horse: 3, pig: 4, chicken: 5, dog: 6, cat: 7, crab: 8, pigeon: 9 };
    const list = (fauna?.animals || []).filter((a) => !a.fly && a.kind in order)
      .sort((a, b) => (order[a.kind] - order[b.kind]) || (Math.hypot(b.x, b.z) - Math.hypot(a.x, a.z)));
    const o = g.portOrigin; let chosen = null;
    for (const a of list) {
      a.state = 'idle'; a.timer = 99; a.speed = 0;
      const eyeOff = a.kind === 'goat' ? 0.62 : a.kind === 'horse' ? 0.95 : a.kind === 'iguana' ? 0.24 : 0.36;
      const targetLocal = new B.Vector3(a.x, a.baseY + eyeOff, a.z);
      for (let k = 0; k < 12; k++) {
        const alpha = (k / 12) * Math.PI * 2;
        for (const radius of [4.4, 3.6, 5.4]) {
          const cc = g.cameraCollisionRadius(layout, targetLocal, alpha, 1.28, radius);
          if (cc.radius >= radius - 0.05) {
            const cx = a.x + Math.cos(alpha) * Math.sin(1.28) * radius, cz = a.z + Math.sin(alpha) * Math.sin(1.28) * radius;
            const camY = targetLocal.y + Math.cos(1.28) * radius;
            const h = layout.heightAt ? layout.heightAt(cx, cz) : 2;
            if (h > 0.2 && camY > h + 0.5) { chosen = { a, alpha, radius, eyeOff }; break; }
          }
        }
        if (chosen) break;
      }
      if (chosen) break;
    }
    if (!chosen && list[0]) { chosen = { a: list[0], alpha: Math.PI / 2, radius: 5.0, eyeOff: 0.4 }; }
    if (chosen) {
      const { a, alpha, radius, eyeOff } = chosen;
      a.rootNode.computeWorldMatrix(true);
      const ap = a.rootNode.getAbsolutePosition();
      g.camera.target = new B.Vector3(ap.x, ap.y + eyeOff, ap.z);
      g.camera.alpha = alpha; g.camera.beta = 1.28; g.camera.radius = radius; g.camera.fov = 0.82;
      window.__faunaPick = { kind: a.kind, ap: ap.asArray(), alpha, radius };
    }
  });
  await renderAndShot('06-fauna-closeup', { renders: 2, wait: 200 });
  await page.evaluate(() => { const g = window.__GAME__.game; document.getElementById('hud').style.display = ''; g.ui.setHudVisible(true); g.freeCamera = false; g.camera.fov = 0.92; g.portView = 'third'; g.applyPortView(); });
  await page.evaluate(() => { const g = window.__GAME__.game; if (g.mode === 'port') g.leavePort(); });

  // 6. Wealthy vs poor Havana, same camera, same hour, same style.
  await setupGame(16.35, { fresh: false });
  await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game; const w = g.world;
    g.ui.hideDialogue(); g.ui.hideScreen(); g.ui.hideTutorial?.(); g._tutorialStep = 99;
    w.politics.wars = [];
    const p = w.ports.havana;
    p.owner = 'Spain'; p.wealth = 4; p.wealthF = 4; p.defense = 4; p.defenseF = 4; p.unrest = 0; p.blockade = false; p.prosperity = 0.95; p.isHaven = false;
    await G.sailTo('havana'); await G.step(1 / 30, 3); await G.dock(); await G.stepPort(1 / 30, 2);
  });
  await page.waitForFunction(() => window.__GAME__.game.portVisual?.peopleReady === true, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(400);
  await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game; const B = window.BABYLON;
    g.ui.hideScreen(); g.ui.hideDialogue(); g._tutorialStep = 99; g.ui.hideTutorial?.();
    document.getElementById('toasts').innerHTML = '';
    g.portView = 'third'; g.applyPortView();
    g.charPos.x = 0; g.charPos.z = 30; g.charHeading = Math.PI; g.cameraYaw = Math.PI; g.cameraPitch = 0.05;
    await G.stepPort(1 / 30, 3);
    g.freeCamera = true;
    const o = g.portOrigin;
    g.camera.target = new B.Vector3(o.x - 2, 6.2, o.z + 4);
    g.camera.alpha = Math.PI / 2 - 0.14; g.camera.beta = 1.14; g.camera.radius = 54; g.camera.fov = 0.92;
  });
  await renderAndShot('07-port-wealthy', { renders: 2, wait: 250 });
  await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game; const w = g.world;
    g.ui.hideScreen(); g.freeCamera = false;
    g.leavePort();
    const p = w.ports.havana;
    p.wealth = 1; p.wealthF = 1; p.defense = 1; p.defenseF = 1; p.unrest = 0.3; p.blockade = false; p.prosperity = 0.35;
    g.enterPort('havana'); await G.stepPort(1 / 30, 2);
  });
  await page.waitForFunction(() => window.__GAME__.game.portVisual?.peopleReady === true, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(400);
  await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game; const B = window.BABYLON;
    g.ui.hideScreen(); g.ui.hideDialogue(); g._tutorialStep = 99; g.ui.hideTutorial?.();
    document.getElementById('toasts').innerHTML = '';
    g.portView = 'third'; g.applyPortView();
    g.charPos.x = 0; g.charPos.z = 30; g.charHeading = Math.PI; g.cameraYaw = Math.PI; g.cameraPitch = 0.05;
    await G.stepPort(1 / 30, 3);
    g.freeCamera = true;
    const o = g.portOrigin;
    g.camera.target = new B.Vector3(o.x - 2, 6.2, o.z + 4);
    g.camera.alpha = Math.PI / 2 - 0.14; g.camera.beta = 1.14; g.camera.radius = 54; g.camera.fov = 0.92;
  });
  await renderAndShot('08-port-poor', { renders: 2, wait: 250 });

  // 7. Ship beauty shot on golden-hour open sea.
  await setupGame(17.25, { fresh: true });
  await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    g.ui.hideDialogue(); g.ui.hideScreen(); g.ui.setHudVisible(false); document.getElementById('hud').style.display = 'none';
    g.body.x = 3400; g.body.z = 400; g.body.heading = 0.65; g.body.speed = 9; g.body.sailState = 2;
    g.world.playerPos = { x: 3400, z: 400 }; g.world.weather.windDir = 0.65 - 2.3;
    await G.step(1 / 30, 45);
    await new Promise((r) => setTimeout(r, 1300));
    g.freeCamera = true;
    g.camera.target = g.camera.target.clone().set(g.body.x, g.body.y + 7.5, g.body.z);
    g.camera.alpha = -g.body.heading - Math.PI / 2 + 0.95; g.camera.beta = 1.22; g.camera.radius = 54; g.camera.fov = 0.92;
  });
  await renderAndShot('09-ship', { renders: 2, wait: 300 });
  await page.evaluate(() => { const g = window.__GAME__.game; document.getElementById('hud').style.display = ''; g.ui.setHudVisible(true); });

  // 8. Deck duel action shot.
  await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game; const w = g.world;
    g.ui.hideScreen(); g.ui.hideDialogue(); g._tutorialStep = 99; g.ui.hideTutorial?.();
    document.getElementById('toasts').innerHTML = '';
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
    g.camera.alpha = -Math.PI / 2 + 0.55; g.camera.beta = 1.22; g.camera.radius = 7.8; g.camera.fov = 0.86;
    document.getElementById('toasts').innerHTML = '';
  });
  await renderAndShot('10-duel', { renders: 2, wait: 250 });
  await page.evaluate(() => { const g = window.__GAME__.game; g.scene.animationTimeScale = 1; g.paused = false; });

  console.log(`done — ${errors.length} page error(s)`);
  if (errors.length) process.exitCode = 1;
} catch (err) {
  console.error('GAUNTLET SHOTS ERROR', err);
  try { await page.screenshot({ path: path.join(OUT, 'gauntlet-failure.png') }); } catch { /* ignore */ }
  process.exitCode = 1;
} finally {
  await browser.close();
}
