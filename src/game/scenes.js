// Set-piece scene builders used by the non-sailing gameplay modes: a ballroom
// for courtship, a lost-city ruin, a dig site, boarding decks and land-battle
// markers. All are built inside the same Babylon scene — no loading screens.
import {
  MeshBuilder, Mesh, VertexData, StandardMaterial, Color3, Vector3, TransformNode, Quaternion,
  DynamicTexture, PointLight, ParticleSystem, Texture, Color4, GlowLayer,
} from '@babylonjs/core';
import { Mat, woodPlankTexture, sailTexture } from '../render/materials.js';
import { createCharacter } from '../render/character.js';
import { instantiateModel, assetsLoaded } from '../render/assets.js';
import { RNG } from '../core/rng.js';
import { SHIP_BY_ID } from '../sim/content.js';

function mat(scene, name, hex, gloss = 0.1) {
  const m = new Mat(name, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.specularColor = new Color3(gloss, gloss, gloss);
  return m;
}

export function buildBallroom(scene, port, daughter) {
  const root = new TransformNode(`ballroom_${port.id}`, scene);
  const origin = new Vector3(3200 + Math.abs(port.coords?.x || 0) * 2, 120, 2200 + Math.abs(port.coords?.z || 0) * 2);
  root.position.copyFrom(origin);
  const rng = new RNG(port.id, 'ball');
  // Parquet floor with an inlaid marble medallion.
  const floorTex = new DynamicTexture(`ballFloor_${port.id}`, { width: 1024, height: 1024 }, scene, true);
  const ctx = floorTex.getContext();
  ctx.fillStyle = '#4a2f1d'; ctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 1024; i += 32) {
    ctx.fillStyle = i % 64 ? '#5c3d24' : '#3f2717'; ctx.fillRect(i, 0, 30, 1024);
    ctx.fillStyle = 'rgba(20,12,6,.45)'; ctx.fillRect(i, 0, 2, 1024);
    ctx.fillStyle = 'rgba(255,220,170,.04)'; ctx.fillRect(i + 4, 0, 1, 1024);
  }
  for (let row = 0; row < 16; row++) {
    ctx.fillStyle = 'rgba(20,12,6,.28)'; ctx.fillRect(0, row * 64, 1024, 2);
  }
  // Central medallion.
  const grad = ctx.createRadialGradient(512, 512, 40, 512, 512, 290);
  grad.addColorStop(0, 'rgba(232,194,106,.32)'); grad.addColorStop(0.72, 'rgba(120,75,45,.24)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad; ctx.beginPath(); ctx.ellipse(512, 512, 360, 250, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(232,194,106,.55)'; ctx.lineWidth = 7; ctx.beginPath(); ctx.ellipse(512, 512, 320, 220, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(512, 512, 250, 170, 0, 0, Math.PI * 2); ctx.stroke();
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    ctx.strokeStyle = 'rgba(232,194,106,.4)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(512 + Math.cos(a) * 70, 512 + Math.sin(a) * 48); ctx.lineTo(512 + Math.cos(a) * 240, 512 + Math.sin(a) * 165); ctx.stroke();
  }
  floorTex.update();
  const floorMat = new Mat('ballFloorMat', scene);
  floorMat.diffuseTexture = floorTex; floorMat.specularColor = new Color3(0.45, 0.38, 0.28); floorMat.specularPower = 56; floorMat.roughness = 0.36; floorMat.environmentIntensity = 0.8;
  const floor = MeshBuilder.CreateBox('ballFloor', { width: 26, height: 0.4, depth: 18 }, scene);
  floor.material = floorMat; floor.parent = root; floor.position.y = 0;
  // Rich plaster walls with walnut wainscot, pilasters and gilded cornice.
  const wallMat = mat(scene, 'ballWall', '#7c4a45', 0.06);
  wallMat.emissiveColor = new Color3(0.06, 0.035, 0.03);
  const wainscot = mat(scene, 'ballWainscot', '#3d2617', 0.14);
  const trimMat = mat(scene, 'ballTrim', '#d8b34a', 0.5);
  trimMat.metallic = 0.55; trimMat.roughness = 0.36;
  const wainscotMat = mat(scene, 'ballWain2', '#4f321f', 0.12);
  for (const [w, d, x, z] of [[26, 0.5, 0, -9], [26, 0.5, 0, 9], [0.5, 18, -13, 0], [0.5, 18, 13, 0]]) {
    const wall = MeshBuilder.CreateBox('ballWall', { width: w === 0.5 ? 0.5 : 26, height: 9, depth: d === 0.5 ? 0.5 : 18 }, scene);
    wall.material = wallMat; wall.position.set(x, 4.5, z); wall.parent = root;
    const low = MeshBuilder.CreateBox('ballWainscot', { width: w === 0.5 ? 0.56 : 25.6, height: 2.1, depth: d === 0.5 ? 0.56 : 17.6 }, scene);
    low.material = wainscotMat; low.position.set(x, 1.05, z); low.parent = root;
  }
  // Pilasters along the long walls.
  for (let i = 0; i < 6; i++) {
    for (const side of [-1, 1]) {
      const px = -11 + i * 4.4;
      const pil = MeshBuilder.CreateBox('pilaster', { width: 0.65, height: 7.6, depth: 0.32 }, scene);
      pil.material = trimMat; pil.position.set(px, 4.3, side * 8.72); pil.parent = root;
      const cap = MeshBuilder.CreateBox('pilasterCap', { width: 0.95, height: 0.32, depth: 0.46 }, scene);
      cap.material = wainscot; cap.position.set(px, 8.0, side * 8.66); cap.parent = root;
    }
  }
  const cornice = MeshBuilder.CreateBox('ballCornice', { width: 26.2, height: 0.35, depth: 18.2 }, scene);
  cornice.material = trimMat; cornice.position.y = 8.55; cornice.parent = root;
  const ceiling = MeshBuilder.CreateBox('ballCeiling', { width: 26, height: 0.3, depth: 18 }, scene);
  const ceilMat = mat(scene, 'ceilMat', '#35251c', 0.04);
  ceiling.material = ceilMat; ceiling.position.y = 9; ceiling.parent = root;
  // Coffered ceiling beams.
  for (let i = -2; i <= 2; i++) {
    const beam = MeshBuilder.CreateBox('ceilBeam', { width: 26, height: 0.2, depth: 0.35 }, scene);
    beam.material = wainscot; beam.position.set(0, 8.82, i * 3.2); beam.parent = root;
  }
  // Chandeliers with candle clusters and warm point lights.
  const chandGlow = new Mat('chandMat', scene);
  chandGlow.emissiveColor = new Color3(1, 0.78, 0.4).scale(1.0); chandGlow.diffuseColor = new Color3(1, 0.9, 0.6);
  for (const x of [-7, 7]) {
    const chain = MeshBuilder.CreateCylinder('chain', { height: 2, diameter: 0.06 }, scene);
    chain.material = trimMat; chain.position.set(x, 8, 0); chain.parent = root;
    const body = MeshBuilder.CreateCylinder('chand', { height: 0.5, diameterTop: 0.55, diameterBottom: 1.15, tessellation: 12 }, scene);
    body.material = trimMat; body.position.set(x, 6.85, 0); body.parent = root;
    const ring = MeshBuilder.CreateTorus('chandRing', { diameter: 1.6, thickness: 0.09, tessellation: 18 }, scene);
    ring.material = trimMat; ring.position.set(x, 6.68, 0); ring.parent = root;
    for (let c = 0; c < 10; c++) {
      const a = (c / 10) * Math.PI * 2;
      const candle = MeshBuilder.CreateCylinder('chandCandle', { height: 0.26, diameter: 0.055, tessellation: 6 }, scene);
      candle.material = mat(scene, 'candleWax', '#efe4c8', 0.1); candle.position.set(x + Math.cos(a) * 0.95, 6.9, Math.sin(a) * 0.95); candle.parent = root;
      const flame = MeshBuilder.CreateSphere('chandFlame', { diameter: 0.13, segments: 6 }, scene);
      flame.material = chandGlow; flame.scaling.set(0.7, 1.3, 0.7); flame.position.set(x + Math.cos(a) * 0.95, 7.1, Math.sin(a) * 0.95); flame.parent = root;
    }
  }
  const light = new PointLight('ballLight', new Vector3(0, 7, 0), scene);
  light.parent = root; light.intensity = 34; light.range = 38; light.diffuse = new Color3(1, 0.82, 0.56);
  const light2 = new PointLight('ballLight2', new Vector3(0, 5, 6), scene);
  light2.parent = root; light2.intensity = 14; light2.range = 24; light2.diffuse = new Color3(1, 0.76, 0.5);
  // Tall windows showing a moonlit tropical sky, framed by drapes.
  const winMat = new Mat('ballWin', scene);
  winMat.emissiveColor = new Color3(0.14, 0.24, 0.46); winMat.diffuseColor = new Color3(0.05, 0.09, 0.18);
  const winGlow = new Mat('ballWinGlow', scene);
  winGlow.emissiveColor = new Color3(0.85, 0.72, 0.45); winGlow.diffuseColor = new Color3(0.8, 0.7, 0.5);
  const drapeMat = mat(scene, 'ballDrape', '#6e1f2a', 0.08);
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1]) {
      const wx = -7 + i * 4.6;
      const win = MeshBuilder.CreatePlane('bwin', { width: 2.2, height: 4.4 }, scene);
      win.material = winMat; win.position.set(wx, 4.7, side * 8.7); win.rotation.y = side > 0 ? Math.PI : 0; win.parent = root;
      const frameT = MeshBuilder.CreateBox('winFrameT', { width: 2.55, height: 0.18, depth: 0.18 }, scene);
      frameT.material = trimMat; frameT.position.set(wx, 7.0, side * 8.68); frameT.parent = root;
      const mullion = MeshBuilder.CreateBox('winMullion', { width: 0.09, height: 4.4, depth: 0.12 }, scene);
      mullion.material = trimMat; mullion.position.set(wx, 4.7, side * 8.68); mullion.parent = root;
      const cross = MeshBuilder.CreateBox('winCross', { width: 2.2, height: 0.08, depth: 0.12 }, scene);
      cross.material = trimMat; cross.position.set(wx, 4.7, side * 8.68); cross.parent = root;
      for (const s of [-1, 1]) {
        const drape = MeshBuilder.CreateBox('drape', { width: 0.42, height: 4.9, depth: 0.22 }, scene);
        drape.material = drapeMat; drape.position.set(wx + s * 1.32, 4.8, side * 8.52); drape.parent = root;
        const valance = MeshBuilder.CreateBox('valance', { width: 3.1, height: 0.42, depth: 0.26 }, scene);
        valance.material = trimMat; valance.position.set(wx, 7.12, side * 8.5); valance.parent = root;
      }
    }
  }
  // Candle sconces between the pilasters.
  for (let i = 0; i < 5; i++) for (const side of [-1, 1]) {
    const sx = -8.8 + i * 4.4;
    const sconce = MeshBuilder.CreateBox('sconce', { width: 0.22, height: 0.5, depth: 0.12 }, scene);
    sconce.material = trimMat; sconce.position.set(sx, 4.7, side * 8.73); sconce.parent = root;
    const fl = MeshBuilder.CreateSphere('sconceFlame', { diameter: 0.16, segments: 6 }, scene);
    fl.material = winGlow; fl.position.set(sx, 5.03, side * 8.62); fl.parent = root;
  }
  // Refreshment table with punch bowl, goblets and candelabra.
  const table = MeshBuilder.CreateBox('ballTable', { width: 3.8, height: 0.12, depth: 0.95 }, scene);
  table.material = wainscot; table.position.set(-10.6, 1.05, -7.8); table.parent = root;
  for (const lx of [-12.3, -8.9]) for (const lz of [-8.2, -7.4]) {
    const leg = MeshBuilder.CreateBox('tableLeg', { width: 0.14, height: 1.0, depth: 0.14 }, scene);
    leg.material = wainscot; leg.position.set(lx, 0.52, lz); leg.parent = root;
  }
  const cloth = MeshBuilder.CreateBox('tableCloth', { width: 3.9, height: 0.04, depth: 1.05 }, scene);
  cloth.material = mat(scene, 'tableCloth', '#e8ddc8', 0.05); cloth.position.set(-10.6, 1.13, -7.8); cloth.parent = root;
  const bowl = MeshBuilder.CreateSphere('punchBowl', { diameter: 0.62, segments: 10, slice: 0.55 }, scene);
  bowl.material = mat(scene, 'punchSilver', '#c6c9ce', 0.7); bowl.position.set(-10.6, 1.4, -7.8); bowl.parent = root;
  for (let g = 0; g < 5; g++) {
    const goblet = MeshBuilder.CreateCylinder('goblet', { height: 0.18, diameterTop: 0.1, diameterBottom: 0.055, tessellation: 7 }, scene);
    goblet.material = mat(scene, 'gobletGold', '#d9b454', 0.65); goblet.position.set(-12 + g * 0.7, 1.24, -7.55 + (g % 2) * 0.25); goblet.parent = root;
  }
  // Raised musicians' dais with a music stand.
  const dais = MeshBuilder.CreateBox('musicianDais', { width: 4.8, height: 0.32, depth: 2.6 }, scene);
  dais.material = wainscot; dais.position.set(10.6, 0.36, -5.6); dais.parent = root;
  const stand = MeshBuilder.CreateCylinder('musicStand', { height: 1.2, diameter: 0.07, tessellation: 5 }, scene);
  stand.material = wainscot; stand.position.set(9.1, 1.0, -5.0); stand.parent = root;
  const sheet = MeshBuilder.CreateBox('musicSheet', { width: 0.65, height: 0.1, depth: 0.46 }, scene);
  sheet.material = mat(scene, 'sheetMat', '#efe6cf', 0.05); sheet.position.set(9.1, 1.58, -5.0); sheet.rotation.x = 0.6; sheet.parent = root;
  // Characters: rigged Quaternius dancers, guests and musicians.
  const musicians = [];
  const musStates = ['dance', 'idle', 'dance'];
  for (let i = 0; i < 3; i++) {
    const c = createCharacter(scene, { kind: 'musician', name: `mus${i}`, minimalGear: true });
    c.setPosition(9.8 + (i % 2) * 1.1, 0.55, -6.1 + i * 0.72); c.setRotation(-Math.PI / 2 + 0.25); c.root.parent = root;
    c.setBaseState?.(musStates[i]);
    musicians.push(c);
  }
  const guests = [];
  const guestKinds = ['merchant', 'governor', 'patrician', 'tavern', 'courtier', 'pirate', 'noble', 'musician'];
  for (let i = 0; i < 10; i++) {
    const kind = rng.pick(guestKinds);
    const female = kind === 'courtier' || (i % 2 === 0 && rng.next() < 0.5);
    const c = createCharacter(scene, { kind, name: `guest${i}`, female, minimalGear: true });
    const gx = rng.float(-11, 8) * (i < 4 ? 0.7 : 1), gz = rng.float(-7, 6.5);
    c.setPosition(gx, 0.22, gz); c.setRotation(rng.float(0, 6.28)); c.root.parent = root;
    if (i < 4) c.setBaseState?.('dance');
    else c.setBaseState?.(i % 3 === 0 ? 'talk' : 'armsFolded');
    guests.push({ c, gx, gz, phase: rng.float(0, 6.28), dancing: i < 4 });
  }
  const daughterChar = createCharacter(scene, { kind: 'daughter', name: `dance_${port.id}`, female: true, minimalGear: false });
  daughterChar.setPosition(0, 0.22, -2); daughterChar.setRotation(0); daughterChar.root.parent = root;
  const playerChar = createCharacter(scene, { kind: 'captain', name: 'dancePlayer' });
  playerChar.setPosition(0, 0.22, 1.4); playerChar.setRotation(Math.PI); playerChar.root.parent = root;
  let t = 0;
  let lastDancing = null;
  return {
    root, floor, daughterChar, playerChar, musicians, guests, origin,
    camera: { alpha: -Math.PI / 2, beta: 1.18, radius: 9.5, target: origin.add(new Vector3(0, 2, 0)) },
    update(dt, dance) {
      t += dt;
      const dancing = !!dance && dance.phase !== 'done' && dance.phase !== 'dialogue';
      if (dancing !== lastDancing) {
        lastDancing = dancing;
        playerChar.setBaseState?.(dancing ? 'dance' : 'idle');
        daughterChar.setBaseState?.(dancing ? 'dance' : (dance?.phase === 'dialogue' ? 'talk' : 'idle'));
        for (const m of musicians) m.setBaseState?.(dance?.phase === 'dialogue' ? 'idle' : 'dance');
      }
      for (const g of guests) {
        g.c.update(dt, 0, 0);
        if (g.dancing) { g.c.setRotation(g.c.root.rotation.y + Math.sin(t * 0.9 + g.phase) * dt * 0.5); }
      }
      for (const m of musicians) m.update(dt, 0, 0);
      const ang = (dance?.time || t) * 0.55;
      if (dance && dance.phase !== 'done' && dance.phase !== 'dialogue') {
        const r = 2.4;
        const px = Math.sin(ang) * r, pz = Math.cos(ang) * r;
        playerChar.setPosition(px, 0.22, pz);
        daughterChar.setPosition(Math.sin(ang + Math.PI) * r, 0.22, Math.cos(ang + Math.PI) * r);
        playerChar.setRotation(Math.atan2(Math.cos(ang), -Math.sin(ang)));
        daughterChar.setRotation(Math.atan2(-Math.cos(ang), Math.sin(ang)));
      }
      playerChar.update(dt, 0, 0);
      daughterChar.update(dt, 0, 0);
    },
    dispose() { for (const g of guests) g.c.dispose?.(); for (const m of musicians) m.dispose?.(); daughterChar.dispose?.(); playerChar.dispose?.(); root.dispose(false, false); light.dispose(); light2.dispose(); },
  };
}

export function buildRuinScene(scene, city) {
  const root = new TransformNode(`ruin_${city.id}`, scene);
  const origin = new Vector3(2600 + (Math.abs(city.coords?.x || 0) % 600), 60, 3400 + (Math.abs(city.coords?.z || 0) % 500));
  root.position.copyFrom(origin);
  const stone = mat(scene, `ruinStone_${city.id}`, '#7a6f58', 0.05);
  const moss = mat(scene, `ruinMoss_${city.id}`, '#3f5232', 0.02);
  const ground = MeshBuilder.CreateCylinder('ruinGround', { height: 2, diameter: 90, tessellation: 24 }, scene);
  ground.material = moss; ground.position.y = -1; ground.parent = root;
  // Stepped pyramid.
  let y = 0;
  for (let i = 0; i < 6; i++) {
    const size = 34 - i * 4.5;
    const step = MeshBuilder.CreateBox(`step${i}`, { width: size, height: 3.2, depth: size }, scene);
    step.material = i % 2 ? stone : moss;
    step.position.y = y + 1.6; step.parent = root;
    y += 3.2;
  }
  const temple = MeshBuilder.CreateBox('temple', { width: 11, height: 7, depth: 9 }, scene);
  temple.material = stone; temple.position.y = y + 3.5; temple.parent = root;
  const door = MeshBuilder.CreateBox('door', { width: 4, height: 5, depth: 0.4 }, scene);
  door.material = mat(scene, 'doorMat', '#181410'); door.position.set(0, y + 2.5, 4.6); door.parent = root;
  // Pillars.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const col = MeshBuilder.CreateCylinder(`pillar${i}`, { height: 9, diameter: 1.6, tessellation: 8 }, scene);
    col.material = stone;
    col.position.set(Math.cos(a) * 24, 4, Math.sin(a) * 24);
    col.rotation.z = Math.cos(a) * 0.05;
    col.parent = root;
  }
  // Glyph slabs.
  const glyphs = [];
  const names = ['jaguar', 'serpent', 'sun', 'moon', 'rain', 'maize'];
  for (let i = 0; i < 6; i++) {
    const slab = MeshBuilder.CreateBox(`glyph${i}`, { width: 3.2, height: 4.4, depth: 0.5 }, scene);
    slab.material = stone;
    slab.position.set(-15 + i * 6, 4.4, 20);
    slab.parent = root;
    const dt = new DynamicTexture(`glyphTex${i}`, { width: 128, height: 128 }, scene, true);
    const ctx = dt.getContext();
    ctx.fillStyle = '#5a5142'; ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#1f2a1a'; ctx.lineWidth = 7;
    ctx.beginPath();
    for (let k = 0; k < 7; k++) ctx.lineTo(20 + Math.random() * 88, 20 + Math.random() * 88);
    ctx.stroke();
    dt.update();
    const gm = new Mat(`glyphMat${i}`, scene);
    gm.diffuseTexture = dt; gm.emissiveColor = new Color3(0.08, 0.2, 0.1);
    slab.material = gm;
    glyphs.push({ mesh: slab, glyph: names[i], material: gm });
  }
  // Torches.
  const torches = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const post = MeshBuilder.CreateCylinder('tpost', { height: 4, diameter: 0.3 }, scene);
    post.material = mat(scene, 'tpostMat', '#3a2a18'); post.position.set(Math.cos(a) * 30, 2, Math.sin(a) * 30); post.parent = root;
    const flame = MeshBuilder.CreateSphere('flame', { diameter: 0.8, segments: 6 }, scene);
    const fm = new Mat('flameMat', scene);
    fm.emissiveColor = new Color3(1, 0.55, 0.15); fm.diffuseColor = new Color3(1, 0.5, 0.1);
    flame.material = fm; flame.position.set(Math.cos(a) * 30, 4.4, Math.sin(a) * 30); flame.parent = root;
    torches.push(flame);
  }
  const light = new PointLight('ruinLight', new Vector3(0, 12, 12), scene);
  light.parent = root; light.intensity = 1.4; light.range = 80; light.diffuse = new Color3(1, 0.6, 0.25);
  const guardian = createCharacter(scene, { kind: 'guardian', name: 'guardian', scale: 1.7, color: '#3a4a3a' });
  guardian.setPosition(0, 0, 14); guardian.setRotation(Math.PI); guardian.root.parent = root;
  guardian.setBaseState?.('swordIdle');
  if (assetsLoaded()) {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.3, r = 34 + (i % 3) * 5;
      const kind = i % 3 === 0 ? 'palm_a' : i % 3 === 1 ? 'fern' : 'flower_bush';
      const inst = instantiateModel(scene, kind, { name: `ruin_veg${i}`, fit: kind === 'palm_a' ? 8 : 2.0, yaw: a });
      if (inst) { inst.root.parent = root; inst.root.position.set(Math.cos(a) * r, -0.2, Math.sin(a) * r); }
    }
    for (let i = 0; i < 4; i++) {
      const a = 0.6 + i * 1.45, inst = instantiateModel(scene, i % 2 ? 'rock_moss' : 'rock_b', { name: `ruin_rock${i}`, fit: 3.2, yaw: a });
      if (inst) { inst.root.parent = root; inst.root.position.set(Math.cos(a) * 28, 0.2, Math.sin(a) * 28); }
    }
    const altar = instantiateModel(scene, 'treasure_chest', { name: 'ruin_chest', fit: 1.4, yaw: 0.2 });
    if (altar) { altar.root.parent = root; altar.root.position.set(0, 8.6, -4.5); }
  }
  // Entry point for the player.
  const spawn = origin.add(new Vector3(0, 0, 30));
  return {
    root, origin, glyphs, guardian, torches, light, spawn,
    points: {
      entrance: { x: 0, z: 30 }, hall: { x: 0, z: 18 }, door: { x: 0, z: 5.5 },
      guardian: { x: 0, z: 14 }, altar: { x: 0, z: 0 },
    },
    camera: { alpha: -Math.PI / 2, beta: 1.1, radius: 22, target: origin.add(new Vector3(0, 8, 8)) },
    update(dt, time) {
      torches.forEach((f, i) => { f.scaling.setAll(0.85 + Math.sin(time * 8 + i) * 0.14); });
      guardian.update(dt, 0.1);
    },
    dispose() { guardian.dispose?.(); root.dispose(false, false); light.dispose(); },
  };
}

export function buildDigSite(scene, treasure) {
  const root = new TransformNode(`dig_${treasure.id}`, scene);
  const origin = new Vector3(500 + (treasure.coords?.x || 0) * 3, 0, 2600 + (treasure.coords?.z || 0) * 3);
  root.position.copyFrom(origin);
  const sand = mat(scene, 'digSand', '#c8b184', 0.02);
  const grass = mat(scene, 'digGrass', '#4a5a32', 0.02);
  const island = MeshBuilder.CreateCylinder('digIsland', { height: 1.5, diameter: 70, tessellation: 20 }, scene);
  island.material = grass; island.position.y = 0.5; island.parent = root;
  const beach = MeshBuilder.CreateCylinder('digBeach', { height: 0.8, diameter: 92, tessellation: 24 }, scene);
  beach.material = sand; beach.position.y = 0; beach.parent = root;
  const mound = MeshBuilder.CreateSphere('mound', { diameter: 8, segments: 8, slice: 0.5 }, scene);
  mound.material = sand; mound.position.set(0, 0.6, 0); mound.parent = root;
  // X marks the spot.
  for (const r of [0.6, -0.6]) {
    const bar = MeshBuilder.CreateBox('xbar', { width: 5, height: 0.08, depth: 0.7 }, scene);
    bar.material = mat(scene, 'xMat', '#3a2418'); bar.position.set(0, 1.5, 0); bar.rotation.y = r; bar.parent = root;
  }
  const palms = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const trunk = MeshBuilder.CreateCylinder('dt', { height: 9, diameterTop: 0.2, diameterBottom: 0.5 }, scene);
    trunk.material = mat(scene, 'dtMat', '#5a4128'); trunk.position.set(Math.cos(a) * 26, 5, Math.sin(a) * 26); trunk.parent = root;
    for (let k = 0; k < 5; k++) {
      const leaf = MeshBuilder.CreatePlane('dl', { width: 5, height: 1.1, sideOrientation: Mesh.DOUBLESIDE }, scene);
      const lm = new Mat('dlm', scene); lm.diffuseColor = new Color3(0.2, 0.42, 0.16); lm.backFaceCulling = false;
      leaf.material = lm; leaf.position.set(Math.cos(a) * 26, 9.5, Math.sin(a) * 26);
      leaf.rotation.y = (k / 5) * Math.PI * 2; leaf.rotation.z = 0.6; leaf.parent = root;
    }
  }
  // Driftwood, palms, ferns and a waiting treasure chest (Quaternius) dress the dig site.
  if (assetsLoaded()) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.5;
      const kind = i % 2 ? 'palm_a' : 'palm_c';
      const palm = instantiateModel(scene, kind, { name: `dig_palm${i}`, fit: 7 + (i % 3), yaw: a });
      if (palm) { palm.root.parent = root; palm.root.position.set(Math.cos(a) * 28, 1.2, Math.sin(a) * 28); }
      const fern = instantiateModel(scene, i % 2 ? 'fern' : 'flower_bush', { name: `dig_fern${i}`, fit: 1.8, yaw: a * 2 });
      if (fern) { fern.root.parent = root; fern.root.position.set(Math.cos(a + 0.5) * 22, 1.2, Math.sin(a + 0.5) * 22); }
      const rock = instantiateModel(scene, i % 2 ? 'rock_a' : 'rock_moss', { name: `dig_rock${i}`, fit: 2.2, yaw: a });
      if (rock) { rock.root.parent = root; rock.root.position.set(Math.cos(a + 1.2) * 33, 0.6, Math.sin(a + 1.2) * 33); }
    }
    const chest = instantiateModel(scene, 'treasure_chest', { name: 'dig_chest', scale: 1.0, yaw: 0.4 });
    if (chest) { chest.root.parent = root; chest.root.position.set(0.2, 0.8, 2.2); chest.root.setEnabled(false); root.metadata = { ...(root.metadata || {}), chest: chest.root }; }
  }
  const player = createCharacter(scene, { kind: 'captain', name: 'digPlayer' });
  player.root.position.set(4, 1.4, 4); player.root.parent = root;
  return {
    root, origin, mound, player, chest: root.metadata?.chest || null,
    camera: { alpha: -Math.PI / 2, beta: 1.15, radius: 16, target: origin.add(new Vector3(0, 2, 0)) },
    update(dt) { player.update(dt, 0.05); },
    dispose() { player.dispose?.(); root.dispose(false, false); },
  };
}

// Lightweight but detailed AI-traffic ship: lofted textured hull, nation stripe,
// stern castle, bowsprit, curved billowing sails, masthead flags, lanterns and
// deck clutter. Still cheap enough for every visible AI sail on the horizon.
export function buildSimpleShip(scene, classId, { nation = 'Spain', key = 0 } = {}) {
  const root = new TransformNode(`simpleShip_${key}`, scene);
  const cls = SHIP_BY_ID.get(classId) || { length: 24, beam: 6, masts: 2, draft: 1.8, maxGuns: 10 };
  const L = cls.length, B = cls.beam, D = cls.draft || 1.8;
  const accent = { England: '#b23a32', France: '#3f62a8', Spain: '#c99b34', Netherlands: '#d07432', Pirate: '#8a2f2b', Native: '#5f8a4c' }[nation] || '#999';
  // Lofted hull.
  const stations = 12, ring = 10;
  const positions = [], indices = [], uvs = [];
  const widthAt = (t) => B / 2 * (t > 0.78 ? Math.max(0.03, (1 - (t - 0.78) * 3.2) * Math.sin(Math.min(1, t * 1.1) * Math.PI * 0.5)) : 0.55 + 0.45 * Math.min(1, t * 4));
  const deckH = 1.5 + L * 0.05;
  for (let si = 0; si <= stations; si++) {
    const t = si / stations, w = widthAt(t), z = (t - 0.42) * L;
    const sheer = deckH * (1 + 0.3 * Math.pow(1 - t, 2) + 0.1 * Math.sin(t * Math.PI));
    const keel = -D * (0.55 + 0.45 * Math.sin(t * Math.PI));
    for (let r = 0; r < ring; r++) {
      const a = (r / ring) * Math.PI * 2, sx = Math.cos(a), sy = Math.sin(a);
      positions.push(sx * w, sy > 0 ? deckH * 0.55 + sy * sheer * 0.45 : keel * (-sy) * 0.92 + deckH * 0.45, z);
      uvs.push(r / ring, t * 3);
    }
  }
  for (let si = 0; si < stations; si++) for (let r = 0; r < ring; r++) {
    const a = si * ring + r, b = si * ring + ((r + 1) % ring), c = (si + 1) * ring + r, d = (si + 1) * ring + ((r + 1) % ring);
    indices.push(a, c, b, b, c, d);
  }
  const normals = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const hull = new Mesh(`hull_${key}`, scene);
  const vd = new VertexData(); vd.positions = positions; vd.indices = indices; vd.normals = normals; vd.uvs = uvs; vd.applyToMesh(hull);
  const hullM = new Mat(`hullMat_${key}`, scene);
  hullM.diffuseTexture = woodPlankTexture(scene, `aiHull_${nation}`, {
    base: nation === 'Pirate' ? '#33271e' : '#5a3d27', plank: nation === 'Pirate' ? '#4a3729' : '#7d5a37', grain: '#2b1c11',
  });
  hullM.diffuseColor = new Color3(1, 1, 1); hullM.roughness = 0.62; hullM.metallic = 0; hullM.environmentIntensity = 0.5;
  hull.material = hullM; hull.parent = root; hull.position.y = 0.25; hull.receiveShadows = true;
  const accM = new Mat(`accMat_${key}`, scene); accM.diffuseColor = Color3.FromHexString(accent); accM.roughness = 0.65;
  const darkM = new Mat(`darkMat_${key}`, scene); darkM.diffuseColor = Color3.FromHexString('#2b1c12'); darkM.roughness = 0.8;
  const gunM = new Mat(`gunM_${key}`, scene); gunM.diffuseColor = Color3.FromHexString('#26282c'); gunM.roughness = 0.42; gunM.metallic = 0.7;
  const stripe = MeshBuilder.CreateBox(`stripe_${key}`, { width: B * 0.87, height: 0.42, depth: L * 0.6 }, scene);
  stripe.material = accM; stripe.parent = root; stripe.position.set(0, 0.25 + deckH * 0.72, -L * 0.02);
  const castle = MeshBuilder.CreateBox(`castle_${key}`, { width: B * 0.78, height: L * 0.065, depth: L * 0.22 }, scene);
  castle.material = hullM; castle.parent = root; castle.position.set(0, 0.25 + deckH + L * 0.02, -L * 0.29);
  const sternTrim = MeshBuilder.CreateBox(`stripeStern_${key}`, { width: B * 0.8, height: 0.28, depth: 0.22 }, scene);
  sternTrim.material = accM; sternTrim.parent = root; sternTrim.position.set(0, 0.25 + deckH * 0.9, -L * 0.44);
  const winM = new Mat(`sternWin_${key}`, scene); winM.diffuseColor = new Color3(1, 0.82, 0.5); winM.emissiveColor = new Color3(1, 0.68, 0.3).scale(0.8);
  for (let w = 0; w < 3; w++) {
    const sw = MeshBuilder.CreateSphere(`sternWin_${w}_${key}`, { diameter: 0.32, segments: 6 }, scene);
    sw.material = winM; sw.scaling.set(0.9, 1.2, 0.35); sw.parent = root; sw.position.set((w - 1) * B * 0.17, 0.25 + deckH * 0.95, -L * 0.447);
  }
  // Gun ports along both sides.
  const ports = Math.min(8, Math.max(2, Math.round((cls.maxGuns || 4) / 2)));
  for (let i = 0; i < ports; i++) {
    const z = (i / Math.max(1, ports - 1) - 0.5) * L * 0.55;
    for (const side of [-1, 1]) {
      const p = MeshBuilder.CreateBox(`port_${key}`, { width: 0.12, height: 0.42, depth: 0.65 }, scene);
      p.material = darkM; p.parent = root; p.position.set(side * (B * 0.445), 0.25 + deckH * 0.66, z);
      const g = MeshBuilder.CreateCylinder(`gun_${key}`, { height: L * 0.055, diameter: 0.16, tessellation: 6 }, scene);
      g.material = gunM; g.rotation.z = Math.PI / 2; g.parent = root; g.position.set(side * (B * 0.49), 0.25 + deckH * 0.66, z);
    }
  }
  // Masts, yards, bowsprit and curved sails.
  const masts = cls.masts || 1;
  const mastH = L * (cls.rig === 'Lateen' ? 0.92 : 1.05);
  const sails = [], mastTop = [];
  const sailMat = new Mat(`sailMat_${key}`, scene);
  sailMat.diffuseTexture = sailTexture(scene, nation); sailMat.diffuseColor = new Color3(1, 1, 1); sailMat.backFaceCulling = false;
  sailMat.emissiveColor = new Color3(0.05, 0.045, 0.035); sailMat.roughness = 0.95; sailMat.metallic = 0; sailMat.environmentIntensity = 0.35;
  const bow = MeshBuilder.CreateCylinder(`bowsprit_${key}`, { height: L * 0.42, diameterTop: 0.07, diameterBottom: 0.2, tessellation: 6 }, scene);
  bow.material = darkM; bow.rotation.x = Math.PI / 2.15; bow.parent = root; bow.position.set(0, 0.25 + deckH + 0.3, L * 0.54);
  for (let i = 0; i < masts; i++) {
    const z = masts === 1 ? L * 0.05 : (i / (masts - 1) - 0.5) * L * 0.52;
    const h = mastH * (i === masts - 1 && masts >= 3 ? 0.82 : 1) * (i === 0 ? 1.06 : 1);
    const mast = MeshBuilder.CreateCylinder(`mast_${key}_${i}`, { height: h, diameterTop: 0.16, diameterBottom: 0.42, tessellation: 7 }, scene);
    mast.material = darkM; mast.parent = root; mast.position.set(0, 0.25 + deckH + h / 2 - 0.2, z);
    mastTop.push({ z, h });
    const levels = cls.rig === 'Lateen' ? 1 : (h > 26 ? 3 : 2);
    for (let l = 0; l < levels; l++) {
      const y = 0.25 + deckH + h * (0.38 + l * 0.2), w = B * (0.98 - l * 0.13);
      if (cls.rig === 'Lateen') {
        const yard = MeshBuilder.CreateCylinder(`yard_${key}_${i}_${l}`, { height: h * 0.95, diameter: 0.13, tessellation: 5 }, scene);
        yard.material = darkM; yard.rotation.z = 1.0; yard.parent = root; yard.position.set(0, y + h * 0.28, z);
        const sail = MeshBuilder.CreatePlane(`sail_${key}_${i}`, { width: B * 1.25, height: h * 0.62, sideOrientation: Mesh.DOUBLESIDE }, scene);
        sail.material = sailMat; sail.position.set(0, y + h * 0.16, z + 0.15); sail.rotation.y = 0.15; sail.rotation.z = -0.28; sail.parent = root;
        sail.metadata = { baseZ: z + 0.15, phase: i * 1.3 + l };
        sails.push(sail);
      } else {
        const yard = MeshBuilder.CreateCylinder(`yard_${key}_${i}_${l}`, { height: w * 1.05, diameter: 0.15, tessellation: 5 }, scene);
        yard.material = darkM; yard.rotation.z = Math.PI / 2; yard.parent = root; yard.position.set(0, y, z);
        const sail = MeshBuilder.CreatePlane(`sail_${key}_${i}_${l}`, { width: w * 0.95, height: h * 0.23, sideOrientation: Mesh.DOUBLESIDE }, scene);
        sail.material = sailMat; sail.position.set(0, y - h * 0.11, z + 0.18); sail.parent = root;
        sail.metadata = { baseZ: z + 0.18, phase: i * 1.1 + l * 0.8 };
        sails.push(sail);
      }
    }
  }
  // Jib for multi-masted ships.
  if (masts >= 2 && cls.rig !== 'Lateen') {
    const jib = MeshBuilder.CreatePlane(`jib_${key}`, { width: B * 0.85, height: L * 0.35, sideOrientation: Mesh.DOUBLESIDE }, scene);
    jib.material = sailMat; jib.position.set(0, 0.25 + deckH + mastH * 0.42, L * 0.38); jib.rotation.y = Math.PI / 2 - 0.2; jib.rotation.z = 0.25; jib.parent = root;
    jib.metadata = { baseZ: L * 0.38, phase: 2.1 }; sails.push(jib);
  }
  // Rigging lines.
  const rigM = new Mat(`rigM_${key}`, scene); rigM.diffuseColor = Color3.FromHexString('#2a1d12'); rigM.roughness = 0.9;
  const line = (a, b, d = 0.05) => {
    const dir = b.subtract(a), len = dir.length();
    if (len < 0.1) return;
    const cyl = MeshBuilder.CreateCylinder('rig', { height: len, diameter: d, tessellation: 4 }, scene);
    cyl.material = rigM; cyl.position.copyFrom(a.add(b).scale(0.5)); cyl.parent = root;
    const axis = Vector3.Cross(new Vector3(0, 1, 0), dir.scale(1 / len));
    if (axis.lengthSquared() > 1e-6) cyl.rotationQuaternion = Quaternion.RotationAxis(axis.normalize(), Math.acos(Math.max(-1, Math.min(1, dir.y / len))));
  };
  for (const m of mastTop) {
    const top = new Vector3(0, 0.25 + deckH + m.h * 0.88, m.z);
    line(top, new Vector3(0, 0.25 + deckH + 0.3, L * 0.55));
    line(top, new Vector3(0, 0.25 + deckH + 0.2, -L * 0.48));
    for (const side of [-1, 1]) for (let s = 0; s < 2; s++) line(new Vector3(0, 0.25 + deckH + m.h * 0.68, m.z), new Vector3(side * B * 0.4, 0.25 + deckH + 0.1, m.z - B * 0.2 + s * B * 0.2), 0.04);
  }
  // Lanterns and nation flag.
  const lampM = new Mat(`lampM_${key}`, scene); lampM.emissiveColor = new Color3(1, 0.68, 0.28); lampM.diffuseColor = new Color3(1, 0.78, 0.4);
  for (const [lx, ly, lz, d] of [[0, 0.25 + deckH + L * 0.075, -L * 0.39, 0.42], [-B * 0.28, 0.25 + deckH + L * 0.07, -L * 0.37, 0.28], [B * 0.28, 0.25 + deckH + L * 0.07, -L * 0.37, 0.28]]) {
    const lamp = MeshBuilder.CreateSphere('lamp', { diameter: d, segments: 6 }, scene);
    lamp.material = lampM; lamp.parent = root; lamp.position.set(lx, ly, lz);
  }
  const flagMat = new Mat(`flagMat_${key}`, scene);
  flagMat.diffuseColor = Color3.FromHexString({ England: '#c9463f', France: '#3f62a8', Spain: '#d8b13c', Netherlands: '#e08a3c', Pirate: '#1e1e1e', Native: '#5f8a4c' }[nation] || '#888');
  flagMat.emissiveColor = flagMat.diffuseColor.scale(0.3); flagMat.backFaceCulling = false;
  const flag = MeshBuilder.CreatePlane(`flag_${key}`, { width: L * 0.15, height: L * 0.075, sideOrientation: Mesh.DOUBLESIDE }, scene);
  flag.material = flagMat; flag.parent = root; flag.position.set(L * 0.075, 0.25 + deckH + mastH * 0.98, -L * 0.2);
  const pennant = MeshBuilder.CreatePlane(`pennant_${key}`, { width: L * 0.06, height: L * 0.16, sideOrientation: Mesh.DOUBLESIDE }, scene);
  pennant.material = flagMat; pennant.parent = root; pennant.position.set(L * 0.03, 0.25 + deckH + mastH * 0.98, mastTop[0]?.z || 0);
  // Deck cargo and two simple deckhands for scale.
  for (const [px, pz, kind] of [[B * 0.22, -L * 0.12, 'barrel'], [-B * 0.24, L * 0.14, 'crate'], [B * 0.24, L * 0.2, 'barrel']]) {
    const m = kind === 'barrel' ? MeshBuilder.CreateCylinder('aiBarrel', { height: 0.9, diameterTop: 0.6, diameterBottom: 0.72, tessellation: 8 }, scene) : MeshBuilder.CreateBox('aiCrate', { size: 0.85 }, scene);
    m.material = darkM; m.parent = root; m.position.set(px, 0.25 + deckH + 0.5, pz);
  }
  // Merge static parts except sails/flag/pennant.
  try {
    const parts = root.getChildMeshes().filter((m) => !m.name.startsWith('sail') && !m.name.startsWith('jib') && !m.name.startsWith('flag') && !m.name.startsWith('pennant'));
    const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, true);
    if (merged) { merged.name = `simpleStatic_${key}`; merged.parent = root; merged.isPickable = false; }
  } catch { /* non-fatal */ }
  return {
    root, hull, cls,
    setNation(n) {
      hull.material = new Mat(`hullMat_${key}_${n}`, scene);
      const hm = hull.material; hm.diffuseTexture = woodPlankTexture(scene, `aiHull_${n}`, { base: n === 'Pirate' ? '#33271e' : '#5a3d27', plank: n === 'Pirate' ? '#4a3729' : '#7d5a37', grain: '#2b1c11' });
      hm.diffuseColor = new Color3(1, 1, 1); hm.roughness = 0.62;
      flagMat.diffuseColor = Color3.FromHexString({ England: '#c9463f', France: '#3f62a8', Spain: '#d8b13c', Netherlands: '#e08a3c', Pirate: '#222', Native: '#5f8a4c' }[n] || '#888');
      sailMat.diffuseTexture = sailTexture(scene, n);
    },
    update(dt, { time = 0, sailState = 2, windDir = 0.8 } = {}) {
      const billow = 0.25 + [0.1, 0.65, 1][sailState] * 0.75;
      for (const s of sails) {
        s.scaling.x = billow;
        s.rotation.z += Math.sin(time * 2.2 + (s.metadata?.phase || 0)) * 0.004;
        if (s.metadata?.baseZ != null) s.position.z = s.metadata.baseZ + Math.sin(time * 1.8 + (s.metadata.phase || 0)) * 0.06 + billow * 0.12;
      }
      flag.rotation.y = Math.sin(time * 4.2) * 0.35 + 0.15;
      flag.rotation.z = Math.sin(time * 3.0 + 0.5) * 0.06;
      pennant.rotation.z = Math.sin(time * 5.8) * 0.22;
    },
    dispose() { root.dispose(false, false); },
  };
}

// Boarding deck characters.
export function buildBoardingDeck(scene, enemyShipVisual, playerVisual) {
  // Uses the existing ship meshes; positions two duelists on the enemy deck.
  const deckY = (enemyShipVisual?.cls?.length || 24) * 0.12 + 1.2;
  const player = createCharacter(scene, { kind: 'captain', name: 'boardPlayer' });
  const enemy = createCharacter(scene, { kind: 'pirate', name: 'boardEnemy' });
  player.setPosition(0, deckY, 2.5);
  enemy.setPosition(0, deckY, -2.5);
  player.setRotation(Math.PI);
  enemy.setRotation(0);
  return { player, enemy, deckY };
}
