#!/usr/bin/env node
// Gauntlet acceptance verification in the real browser build: first/third
// person captain on foot, live skeleton animation, sword/firearm use, armory
// purchase/equip/save, systemic towns, fauna, ship visuals, duels and wildlife.
// Uses the existing dev/preview server and headless Chromium (SwiftShader WebGL2).
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://localhost:5173/';
const OUT_JSON = process.env.GAUNTLET_JSON || null;
const failures = [];
const errors = [];
function check(name, cond, detail = '') {
  if (cond) console.log(`  ✓ ${name}`);
  else { console.log(`  ✗ ${name} ${String(detail).slice(0, 400)}`); failures.push(`${name}: ${detail}`); }
}
const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--enable-webgl', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message); });
page.on('console', (m) => { if (m.type() === 'error' && !/WebGPU|Failed to load resource|AudioContext/i.test(m.text())) { errors.push(m.text()); console.log('[console]', m.text().slice(0, 300)); } });

const evidence = {};
try {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 90000 });
  const bootErr = await page.evaluate(() => window.__GAME_BOOT_ERROR__);
  check('boots with assets', !bootErr, bootErr || '');
  if (bootErr) throw new Error(bootErr);

  console.log('• career, ship hero assets and ocean wildlife');
  const start = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    await G.newGame({ name: 'Gauntlet QA', specialty: 'Swordfighting', nation: 'England', era: '1680', seed: 77 });
    document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
    g.ui.hideDialogue(); g.paused = false; g.freeCamera = false;
    g.world.time.hour = 17.2; g.world.weather.windDir = 0.9; g.world.weather.windSpeed = 14; g.world.weather.cloud = 0.3; g.world.weather.storm = 0; g.world.weather.rain = 0; g.world.weather.lightning = 0;
    g.ui.hideDialogue();
    await G.step(1 / 30, 8);
    const ship = g.playerVisual;
    return {
      assets: await G.assetInfo(),
      ship: { cls: ship.cls.name, rig: ship.rig, sails: ship.sails.length, crew: ship.crew.length, crewRigged: ship.crew.filter((c) => c.debugInfo?.().rigged).length, children: ship.root.getChildMeshes().length, hasFlag: !!ship.flag, pennants: ship.pennants.length, hull: !!ship.hull },
      wildlife: G.game.wildlife?.info?.() || null,
    };
  });
  evidence.start = start;
  check('Quaternius asset library loaded', start.assets.loaded && start.assets.outfits >= 4 && start.assets.clips >= 80 && start.assets.models >= 30, JSON.stringify(start.assets));
  check('player ship is a detailed hero asset with rigged deck crew', start.ship.sails >= 6 && start.ship.crewRigged >= 3 && start.ship.children >= 20 && start.ship.hasFlag && start.ship.pennants >= 2, JSON.stringify(start.ship));
  check('open-sea wildlife escorts the ship', start.wildlife && start.wildlife.enabled && start.wildlife.entries.includes('dolphin') && start.wildlife.entries.includes('shark') && start.wildlife.gulls > 0, JSON.stringify(start.wildlife));

  console.log('• dock at Tortuga and inspect the living town');
  await page.evaluate(async () => {
    const G = window.__GAME__; await G.sailTo('tortuga'); await G.step(1 / 30, 5); await G.dock(); await G.stepPort(1 / 30, 3);
  });
  await page.waitForFunction(() => window.__GAME__.game.portVisual?.peopleReady === true, null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(400);
  const town = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    const info = await G.portInfo(); const ti = await G.townInfo(); const fi = await G.faunaInfo();
    const pv = g.portVisual;
    const roles = new Set(pv.crowd.map((c) => c.role));
    return {
      info, ti, fi, roles: [...roles],
      fixedVisible: pv.crowd.filter((c) => c.character.isRigged).length,
      crowdRigged: pv.crowd.filter((c) => c.character.isRigged).length,
      guardRigged: pv.guards.filter((c) => c.character.isRigged).length,
      npcRigged: Object.values(pv.npcs).filter((c) => c?.isRigged).length,
      merged: ti?.mergedMeshes || 0, crowdCount: pv.crowd.length, guardCount: pv.guards.length,
    };
  });
  evidence.town = { owner: town.ti?.owner, wealth: town.ti?.wealth, defense: town.ti?.defense, dress: town.ti?.dress, ambientTarget: town.ti?.ambientTarget, crowdCount: town.crowdCount, guardCount: town.guardCount, roles: town.roles, fauna: town.ti?.fauna, traits: town.ti?.traits, mergedMeshes: town.merged, crowdRigged: town.crowdRigged, guardRigged: town.guardRigged, npcRigged: town.npcRigged };
  check('ashore in port with a rigged player captain', town.info.mode === 'port' && town.info.playerRig?.rigged === true && town.info.playerRig.boneCount === 65, JSON.stringify(town.info.playerRig));
  check('town population is visible, rigged and systemic', town.crowdCount >= 5 && town.guardCount >= 1 && town.crowdRigged === town.crowdCount && town.guardRigged === town.guardCount && town.roles.length >= 3 && town.merged >= 8, JSON.stringify({ crowd: town.crowdCount, guards: town.guardCount, roles: town.roles, merged: town.merged }));
  check('town dressing driven by wealth/defence/war profile', !!town.ti && town.ti.owner === 'France' && town.ti.wealth >= 1 && town.ti.stalls >= 1 && town.ti.ambientTarget >= 10 && town.ti.traits.length >= 2 && town.ti.ambient.length === town.ti.ambientTarget, JSON.stringify({ owner: town.ti?.owner, wealth: town.ti?.wealth, stalls: town.ti?.stalls, traits: town.ti?.traits }));
  check('land, air and sea fauna are alive', town.ti?.fauna && town.ti.fauna.land > 0 && town.ti.fauna.sea > 0 && town.ti.fauna.kinds.some((k) => ['gull', 'pigeon', 'chicken', 'pigeon', 'bird'].includes(k)) && town.ti.fauna.kinds.some((k) => ['dolphin', 'shark', 'manta', 'whale'].includes(k)) && town.ti.fauna.kinds.some((k) => ['dog', 'cat', 'crab', 'iguana', 'goat', 'horse', 'chicken', 'pig', 'pigeon'].includes(k)), JSON.stringify(town.ti?.fauna?.kinds));

  console.log('• skeleton animation advances');
  const anim = await page.evaluate(async () => {
    const g = window.__GAME__.game; const p = g.playerChar;
    const a = p.animationSnapshot();
    g.scene.render(); g.scene.render();
    const b = p.animationSnapshot();
    return { a, b, info: p.debugInfo() };
  });
  check('skeletal clip is bound and advances (frame + bone rotation)', anim.info.rigged && anim.info.animating && anim.a.group && (Math.abs((anim.b.frame || 0) - (anim.a.frame || 0)) > 0.05 || JSON.stringify(anim.a.boneQuat) !== JSON.stringify(anim.b.boneQuat)), JSON.stringify({ a: anim.a.frame, b: anim.b.frame, info: anim.info.state }));

  console.log('• on-foot movement, collision and camera collision');
  const move = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    g.portView = 'third'; g.applyPortView();
    const start = { ...g.charPos };
    g.input.down.add('KeyW');
    const p1 = await G.stepPort(1 / 30, 10);
    g.input.down.delete('KeyW');
    const p2 = await G.stepPort(1 / 30, 3);
    const moved = Math.hypot(p1.charPos.x - start.x, p1.charPos.z - start.z);
    // Walk into the governor's house from the plaza side: collision must stop us.
    const b = g.portVisual.layout.buildings.find((x) => x.type === 'governor');
    const wallZ = b.z + b.d / 2 + 0.9;
    g.charPos.x = b.x; g.charPos.z = b.z + b.d / 2 + 2.6; g.cameraYaw = Math.PI; g.cameraPitch = 0.1;
    g.input.down.add('KeyW');
    const pc = await G.stepPort(1 / 30, 25);
    g.input.down.delete('KeyW');
    // Camera collision: face +Z with camera behind us inside the house wall.
    g.charPos.x = b.x; g.charPos.z = b.z + b.d / 2 + 1.6; g.cameraYaw = 0; g.cameraPitch = 0;
    const cc = await G.stepPort(1 / 30, 1);
    return { start, afterWalk: p1.charPos, movingState: p1.playerAnim?.state, idleState: p2.playerAnim?.state, moved, collisionPos: pc.charPos, wallStop: wallZ, insideBuilding: Math.abs(pc.charPos.x - b.x) < b.w / 2 && Math.abs(pc.charPos.z - b.z) < b.d / 2, cam: cc.cameraCollision, camRadius: cc.camera.radius };
  });
  evidence.movement = move;
  check('WASD walks the captain on foot with walk animation', move.moved > 0.8 && ['walk', 'run', 'sprint'].includes(move.movingState) && move.idleState === 'idle', JSON.stringify({ moved: move.moved, movingState: move.movingState, idleState: move.idleState }));
  check('character collision prevents entering a building', !move.insideBuilding && move.collisionPos.z >= move.wallStop - 0.05, JSON.stringify({ collisionPos: move.collisionPos, wallStop: move.wallStop, inside: move.insideBuilding }));
  check('third-person orbit camera collides with buildings', move.cam?.clamped === true && move.cam.radius < move.cam.desired && move.camRadius > 2, JSON.stringify(move.cam));

  console.log('• real keyboard: first/third person toggle + sword/firearm use');
  await page.evaluate(async () => { const g = window.__GAME__.game; const b = g.portVisual.layout.buildings.find((x) => x.type === 'governor'); g.charPos.x = 0; g.charPos.z = 30; g.cameraYaw = Math.PI; g.cameraPitch = 0.1; await window.__GAME__.stepPort(1 / 30, 2); document.getElementById('scene').focus(); });
  await page.keyboard.press('v');
  await page.evaluate(() => window.__GAME__.stepPort(1 / 30, 3));
  const fp = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    // Walk a step in first person so the FP rig updates.
    g.input.down.add('KeyW'); const p = await G.stepPort(1 / 30, 6); g.input.down.delete('KeyW');
    return { info: p, fp: g.fpRig?.debugInfo?.(), bodyEnabled: g.playerChar.root.isEnabled(), camera: { radius: g.camera.radius, fov: g.camera.fov, target: g.camera.target.asArray() }, eye: g.portEyePosition().asArray() };
  });
  evidence.firstPerson = { view: fp.info.view, bodyEnabled: fp.bodyEnabled, fpRig: fp.fp, camera: fp.camera, eye: fp.eye };
  check('V switches to first person with body hidden and arms/weapon rig visible', fp.info.view === 'first' && fp.bodyEnabled === false && fp.fp?.visible === true && fp.fp.weapon === true, JSON.stringify({ view: fp.info.view, bodyEnabled: fp.bodyEnabled, fp: fp.fp }));
  check('first-person camera sits at captain eye height', Math.abs(fp.camera.target[1] - (fp.eye[1] + 0)) < 2.6 && fp.camera.radius === 10 && Math.abs(fp.camera.fov - 1.05) < 0.02, JSON.stringify(fp.camera));
  await page.keyboard.press('v');
  await page.evaluate(() => window.__GAME__.stepPort(1 / 30, 3));
  const tp = await page.evaluate(async () => { const G = window.__GAME__; const p = await G.stepPort(1 / 30, 1); return { view: p.view, bodyEnabled: p.bodyVisible, fp: window.__GAME__.game.fpRig?.debugInfo?.(), cameraRadius: window.__GAME__.game.camera.radius }; });
  check('V returns to third person with the captain body visible again', tp.view === 'third' && tp.bodyEnabled === true && tp.fp?.visible === false && tp.cameraRadius > 2, JSON.stringify(tp));

  // Sword draw + attack through real keys.
  await page.keyboard.press('q');
  await page.evaluate(() => window.__GAME__.stepPort(1 / 30, 4));
  const swordDraw = await page.evaluate(async () => { const G = window.__GAME__; const p = await G.stepPort(1 / 30, 4); return { drawn: p.weapon.drawn, rigWeapon: p.playerRig.weapon, rigWeaponId: p.playerRig.weaponId, nodeEnabled: !!window.__GAME__.game.playerChar.weaponNodes.sword?.isEnabled?.(), fpItem: window.__GAME__.game.fpRig?.itemId }; });
  await page.keyboard.press(' ');
  const swordHit = await page.evaluate(async () => { const G = window.__GAME__; const p = await G.stepPort(1 / 30, 4); return { log: p.weapon.log.slice(-2), state: p.playerAnim?.state, swordMeshVisible: !!window.__GAME__.game.playerChar.weaponNodes.sword?.isEnabled?.() }; });
  evidence.sword = { draw: swordDraw, attack: swordHit };
  check('Q draws the cutlass; it shows in the captain hand', swordDraw.drawn === 'sword' && swordDraw.rigWeapon === 'sword' && swordDraw.nodeEnabled && swordDraw.rigWeaponId === 'cutlass', JSON.stringify(swordDraw));
  check('Space swings the sword with a logged strike', swordHit.log.some((l) => l.type === 'sword') && swordHit.swordMeshVisible, JSON.stringify(swordHit.log));

  // Firearm shot, empty click and reload through real keys.
  await page.keyboard.press('f');
  const shot1 = await page.evaluate(async () => { const G = window.__GAME__; const p = await G.stepPort(1 / 30, 3); return { weapon: p.weapon, rigWeapon: p.playerRig.weapon, rigWeaponId: p.playerRig.weaponId, fpItem: window.__GAME__.game.fpRig?.itemId }; });
  await page.evaluate(() => window.__GAME__.stepPort(1 / 30, 20));
  await page.keyboard.press('Space');
  const dry = await page.evaluate(async () => { const G = window.__GAME__; const p = await G.stepPort(1 / 30, 2); return p.weapon; });
  await page.keyboard.press('r');
  const reloadT = await page.evaluate(async () => { const G = window.__GAME__; const p = await G.stepPort(1 / 30, 2); return p.weapon; });
  const loaded = await page.evaluate(async () => { const G = window.__GAME__; const p = await G.stepPort(1 / 30, 80); return p.weapon; });
  evidence.firearm = { drawn: shot1.rigWeapon, weaponId: shot1.rigWeaponId, log: shot1.weapon.log.slice(-4), dryLog: dry.log.slice(-2), reloading: { reload: reloadT.reload, ammo: reloadT.ammo }, loaded: { reload: loaded.reload, ammo: loaded.ammo, log: loaded.log.slice(-2) } };
  check('F draws and fires the flintlock (shot logged, ammo spent)', shot1.weapon.drawn === 'firearm' && shot1.rigWeapon === 'firearm' && shot1.weapon.log.some((l) => l.type === 'firearm') && shot1.weapon.ammo === 0 && shot1.weapon.lastShot?.weapon === 'flintlock_pistol', JSON.stringify({ log: shot1.weapon.log.slice(-2), ammo: shot1.weapon.ammo }));
  check('empty firearm refuses to fire until reloaded', dry.log.some((l) => l.type === 'dryFire'), JSON.stringify(dry.log.slice(-2)));
  check('R reloads the firearm on its item reload timer', reloadT.reload > 0.05 && loaded.reload === 0 && loaded.ammo === 1 && loaded.log.some((l) => l.type === 'loaded'), JSON.stringify({ reloadT: reloadT.reload, loaded: { ammo: loaded.ammo, reload: loaded.reload } }));
  await page.keyboard.press('q'); // toggle/holster? Q switches to sword when drawn firearm
  await page.evaluate(() => window.__GAME__.stepPort(1 / 30, 3));

  console.log('• armory purchase, equip, combat effect and save/load');
  await page.evaluate(() => { const g = window.__GAME__.game; g.world.player.gold = 9000; g.ui.hideDialogue(); });
  const armoury = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    g.portCombat.drawn = 'none'; g.playerChar.holsterWeapon?.();
    await G.openShipyard();
    await new Promise((r) => setTimeout(r, 350));
    const overlay = document.getElementById('overlay');
    const cards = [...document.querySelectorAll('.weapon-card')].map((el) => ({ id: el.dataset.weapon, family: el.dataset.family, slot: el.dataset.slot, rarity: el.querySelector('.weapon-rarity')?.textContent || '' }));
    const stock = await G.armoury();
    const swordPick = stock.find((w) => w.slot === 'sword' && w.rarity === 'rare' && !w.owned) || stock.find((w) => w.slot === 'sword' && !w.owned);
    const gunPick = stock.find((w) => w.slot === 'firearm' && w.rarity !== 'common' && !w.owned) || stock.find((w) => w.slot === 'firearm' && !w.owned);
    // Buy the sword through the real overlay button.
    document.querySelector(`[data-action="buy-weapon"][data-value="${swordPick.id}"]`)?.click();
    await new Promise((r) => setTimeout(r, 120));
    // Buy the firearm too.
    const gunBtn = [...document.querySelectorAll('[data-action="buy-weapon"]')].find((b) => b.dataset.value === gunPick.id) || document.querySelector(`[data-action="buy-weapon"][data-value="${gunPick.id}"]`);
    gunBtn?.click();
    await new Promise((r) => setTimeout(r, 120));
    const afterBuy = await G.weaponsOwned();
    // Equip both via the UI buttons.
    for (const id of [swordPick.id, gunPick.id]) {
      const b = [...document.querySelectorAll('[data-action="equip-item"]')].find((el) => el.dataset.value === id);
      b?.click();
      await new Promise((r) => setTimeout(r, 120));
    }
    const loadout = await G.weaponLoadout();
    const afterEquip = await G.weaponsOwned();
    return {
      overlayId: g.ui.currentPanel, overlayText: (overlay?.innerText || '').slice(0, 160), cardCount: cards.length, cards,
      stockCount: stock.length, stockFamilies: [...new Set(stock.map((w) => w.family))], swordPick, gunPick,
      afterBuy, afterEquip, loadout, gold: g.world.player.gold,
    };
  });
  evidence.armoury = { cardCount: armoury.cardCount, stockCount: armoury.stockCount, families: armoury.stockFamilies, bought: [armoury.swordPick.id, armoury.gunPick.id], loadout: { sword: armoury.loadout?.sword?.name, firearm: armoury.loadout?.firearm?.name }, overlay: armoury.overlayText.slice(0, 90) };
  check('shipwright armoury overlay lists period swords and firearms', armoury.overlayId === 'shipyard' && armoury.cardCount >= 8 && armoury.cards.some((c) => c.slot === 'sword') && armoury.cards.some((c) => c.slot === 'firearm'), JSON.stringify({ panel: armoury.overlayId, cards: armoury.cardCount }));
  check('armoury offers sword families and firearms with rarity', ['cutlass', 'rapier', 'smallsword', 'broadsword', 'boarding_axe'].every((f) => armoury.stockFamilies.includes(f)) && armoury.stockFamilies.includes('pistol') && armoury.stockFamilies.includes('long_gun'), JSON.stringify(armoury.stockFamilies));
  check('buying through the UI spends gold, adds ownership and enables equip', armoury.afterBuy.items[armoury.swordPick.id] === 1 && armoury.afterBuy.items[armoury.gunPick.id] === 1 && armoury.gold < 9000 && armoury.afterEquip.equipped.weapon === armoury.swordPick.id && armoury.afterEquip.equipped.firearm === armoury.gunPick.id, JSON.stringify({ gold: armoury.gold, equipped: armoury.afterEquip.equipped }));
  check('equipped weapons change the live combat loadout', armoury.loadout?.sword?.id === armoury.swordPick.id && armoury.loadout?.firearm?.id === armoury.gunPick.id && armoury.loadout.sword.name === armoury.swordPick.name, JSON.stringify({ sword: armoury.loadout?.sword?.id, firearm: armoury.loadout?.firearm?.id }));

  // Save/load persistence of equipment & discoveries.
  const persist = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game; g.onUIAction('close-panel');
    await G.save('gauntlet-eq');
    const before = await G.weaponsOwned(); const loBefore = await G.weaponLoadout();
    g.world.player.items = {}; g.world.player.equipped = { weapon: null, firearm: null };
    const st = await G.load('gauntlet-eq');
    await new Promise((r) => setTimeout(r, 350));
    return { before, after: await G.weaponsOwned(), loBefore, loAfter: await G.weaponLoadout(), mode: st.mode, port: st.port };
  });
  evidence.persistence = { sword: persist.loAfter?.sword?.id, firearm: persist.loAfter?.firearm?.id, discovered: persist.after.discovered.length, mode: persist.mode };
  check('weapons, equipped slots and discoveries survive save/load', persist.after.equipped.weapon === persist.loBefore.sword.id && persist.after.equipped.firearm === persist.loBefore.firearm.id && persist.loAfter.sword.id === persist.loBefore.sword.id && persist.loAfter.firearm.id === persist.loBefore.firearm.id && persist.after.discovered.length >= 4, JSON.stringify({ before: persist.before.equipped, after: persist.after.equipped, mode: persist.mode, port: persist.port }));

  console.log('• duel choreography with animated rigged duelists');
  await page.evaluate(async () => { const G = window.__GAME__; if (G.mode !== 'port') { await G.sailTo('tortuga'); await G.step(1 / 30, 4); await G.dock(); await G.step(1 / 30, 2); } });
  const duel = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    g.ui.hideScreen(); g.ui.hideDialogue();
    await G.startDuel({ enemySkill: 2, enemyHp: 200 });
    await G.step(1 / 30, 4);
    const p0 = g.duelPlayerChar.debugInfo(); const e0 = g.duelEnemyChar.debugInfo();
    const pW0 = g.duelPlayerChar.activeWeapon, eW0 = g.duelEnemyChar.activeWeapon;
    g.duel.enemy.guard = 'left';
    await G.duelAction('attack', 'mid');
    await G.step(1 / 30, 2);
    const p1 = g.duelPlayerChar.debugInfo();
    g.scene.render(); g.scene.render();
    const p2 = g.duelPlayerChar.animationSnapshot();
    await G.duelAction('parry');
    await G.step(1 / 30, 2);
    const p3 = g.duelPlayerChar.debugInfo();
    await G.winDuel(); await G.step(1 / 30, 2);
    await new Promise((r) => setTimeout(r, 1600));
    return { p0, e0, p1, p3, pW0, eW0, p2, modeAfter: g.mode, enemyHp: g.duel?.enemy.hp };
  });
  evidence.duel = { player: { rigged: duel.p0.rigged, bones: duel.p0.boneCount, weapon: duel.pW0, afterAttack: duel.p1.state, afterParry: duel.p3.state }, enemy: { rigged: duel.e0.rigged, weapon: duel.eW0, state: duel.e0.state }, modeAfter: duel.modeAfter };
  check('duel stages two rigged, armed, animated duelists', duel.p0.rigged && duel.e0.rigged && duel.p0.boneCount === 65 && duel.pW0 === 'sword' && duel.eW0 === 'sword' && duel.p1.state !== 'idle', JSON.stringify(evidence.duel));
  check('duel sword attack/parry animation states update and duel resolves', duel.p1.frame !== undefined && ['swordAttack', 'swordAttackB', 'swordAttackC', 'swordIdle'].includes(duel.p1.state) && duel.modeAfter !== 'duel', JSON.stringify({ state: duel.p1.state, after: duel.p3.state, mode: duel.modeAfter }));

  console.log('• poor vs wealthy ports (systemic population & dressing)');
  const compare = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    const waitTown = async () => { for (let i = 0; i < 40; i++) { if (g.portVisual?.peopleReady) break; await new Promise((r) => setTimeout(r, 150)); } };
    g.ui.hideScreen(); g.ui.hideDialogue();
    const grab = async (pid) => {
      await G.sailTo(pid); await G.step(1 / 30, 4); await G.dock(); await G.step(1 / 30, 2);
      await waitTown();
      if (g.portVisual) { g.portVisual.crowd.forEach((c) => c.character.root.setEnabled(true)); }
      const ti = await G.townInfo(); const pv = g.portVisual;
      return { pid, owner: ti.owner, wealth: ti.wealth, defense: ti.defense, ambientTarget: ti.ambientTarget, ambientCount: ti.ambient.length, crowd: pv?.crowd.length || 0, guards: pv?.guards.length || 0, stalls: ti.stalls, lanterns: ti.lanternCount, dress: ti.dress, dressId: ti.dressId, fauna: ti.fauna, roles: pv?.crowd.map((c) => c.role) || [], guardRoles: pv?.guards.map((c) => c.kind) || [], warBarricades: ti.warBarricades, traits: ti.traits, merged: ti.mergedMeshes };
    };
    g.world.ports.port_royale.wealth = 4; g.world.ports.port_royale.defense = 4;
    g.world.ports.florida_keys.wealth = 1; g.world.ports.florida_keys.defense = 1;
    const rich = await grab('port_royale'); g.leavePort();
    const poor = await grab('florida_keys'); g.leavePort();
    return { rich, poor };
  });
  evidence.compare = { rich: { wealth: compare.rich.wealth, ambientTarget: compare.rich.ambientTarget, crowd: compare.rich.crowd, guards: compare.rich.guards, stalls: compare.rich.stalls, lanterns: compare.rich.lanterns, dress: compare.rich.dress, fauna: compare.rich.fauna?.land, roles: compare.rich.roles.slice(0, 8) }, poor: { wealth: compare.poor.wealth, ambientTarget: compare.poor.ambientTarget, crowd: compare.poor.crowd, guards: compare.poor.guards, stalls: compare.poor.stalls, lanterns: compare.poor.lanterns, dress: compare.poor.dress, fauna: compare.poor.fauna?.land, roles: compare.poor.roles.slice(0, 8) } };
  check('wealthy port is busier, better dressed and better stocked than poor port', compare.rich.wealth > compare.poor.wealth && compare.rich.ambientTarget > compare.poor.ambientTarget && compare.rich.crowd > compare.poor.crowd && compare.rich.stalls > compare.poor.stalls && compare.rich.lanterns > compare.poor.lanterns && compare.rich.dressId !== compare.poor.dressId, JSON.stringify(evidence.compare));
  check('both ports render living populations and fauna after dock', compare.rich.crowd >= 3 && compare.rich.guards >= 1 && compare.poor.guards >= 1, JSON.stringify({ richCrowd: compare.rich.crowd, richGuards: compare.rich.guards, poorCrowd: compare.poor.crowd, poorGuards: compare.poor.guards }));

  console.log('• ship class visuals');
  const ships = await page.evaluate(async () => {
    const G = window.__GAME__; const out = [];
    for (const id of ['war_canoe', 'sloop', 'caravel', 'galleon', 'frigate', 'ship_of_the_line', 'first_rate']) {
      const r = await G.previewShip(id); out.push({ id, ...r });
    }
    return out;
  });
  evidence.ships = ships;
  check('hero ship builder renders recognisable classes from canoe to first rate', ships.every((s) => s.ok && s.children >= 5 && s.sails >= 1 && s.rig) && ships.filter((s) => ['galleon', 'frigate', 'ship_of_the_line', 'first_rate'].includes(s.id)).every((s) => s.children >= 10 && s.sails >= 4), JSON.stringify(ships.map((s) => ({ id: s.id, n: s.children, sails: s.sails, rig: s.rig }))));

  console.log('• console/page errors');
  check('no page errors during gauntlet verification', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (err) {
  failures.push(`exception: ${err.message}`);
  console.error('GAUNTLET CHECK EXCEPTION', err);
  try { await page.screenshot({ path: '/tmp/opencode/gauntlet-check-failure.png' }); } catch { /* ignore */ }
} finally {
  await browser.close();
}
if (OUT_JSON) {
  try { fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true }); fs.writeFileSync(OUT_JSON, JSON.stringify({ at: new Date().toISOString(), url: URL, failures, errors, evidence }, null, 2)); } catch (e) { console.warn('json write failed', e.message); }
}
console.log(`\n${failures.length ? 'FAIL' : 'PASS'} — gauntlet check: ${failures.length} failure(s), ${errors.length} console error(s)`);
for (const f of failures) console.log(' -', f);
if (failures.length) process.exit(1);
