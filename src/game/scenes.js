// Set-piece scene builders used by the non-sailing gameplay modes: a ballroom
// for courtship, a lost-city ruin, a dig site, boarding decks and land-battle
// markers. All are built inside the same Babylon scene — no loading screens.
import {
  MeshBuilder, Mesh, StandardMaterial, Color3, Vector3, TransformNode,
  DynamicTexture, PointLight, ParticleSystem, Texture, Color4, GlowLayer,
} from '@babylonjs/core';
import { Mat } from '../render/materials.js';
import { createCharacter } from '../render/character.js';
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
  const floorTex = new DynamicTexture(`ballFloor_${port.id}`, { width: 512, height: 512 }, scene, true);
  const ctx = floorTex.getContext();
  ctx.fillStyle = '#4a3320'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 512; i += 32) {
    ctx.fillStyle = i % 64 ? '#5a4028' : '#3f2a18'; ctx.fillRect(i, 0, 30, 512);
    ctx.fillStyle = 'rgba(20,12,6,.4)'; ctx.fillRect(i, 0, 2, 512);
  }
  floorTex.update();
  const floorMat = new Mat('ballFloorMat', scene);
  floorMat.diffuseTexture = floorTex; floorMat.specularColor = new Color3(0.4, 0.35, 0.25); floorMat.specularPower = 42;
  const floor = MeshBuilder.CreateBox('ballFloor', { width: 26, height: 0.4, depth: 18 }, scene);
  floor.material = floorMat; floor.parent = root; floor.position.y = 0;
  const wallMat = mat(scene, 'ballWall', '#7a563f', 0.06);
  wallMat.emissiveColor = new Color3(0.1, 0.07, 0.05);
  const trimMat = mat(scene, 'ballTrim', '#d8b34a', 0.5);
  for (const [w, d, x, z] of [[26, 0.5, 0, -9], [26, 0.5, 0, 9], [0.5, 18, -13, 0], [0.5, 18, 13, 0]]) {
    const wall = MeshBuilder.CreateBox('ballWall', { width: w === 0.5 ? 0.5 : 26, height: 9, depth: d === 0.5 ? 0.5 : 18 }, scene);
    wall.material = wallMat; wall.position.set(x, 4.5, z); wall.parent = root;
  }
  const ceiling = MeshBuilder.CreateBox('ballCeiling', { width: 26, height: 0.3, depth: 18 }, scene);
  ceiling.material = mat(scene, 'ceilMat', '#3a2a20'); ceiling.position.y = 9; ceiling.parent = root;
  // Chandeliers.
  for (const x of [-7, 7]) {
    const chain = MeshBuilder.CreateCylinder('chain', { height: 2, diameter: 0.06 }, scene);
    chain.material = trimMat; chain.position.set(x, 8, 0); chain.parent = root;
    const body = MeshBuilder.CreateSphere('chand', { diameter: 1.6, segments: 8 }, scene);
    const glow = new Mat('chandMat', scene);
    glow.emissiveColor = new Color3(1, 0.78, 0.4); glow.diffuseColor = new Color3(1, 0.9, 0.6);
    body.material = glow; body.position.set(x, 6.8, 0); body.parent = root;
  }
  const light = new PointLight('ballLight', new Vector3(0, 7, 0), scene);
  light.parent = root; light.intensity = 3.4; light.range = 60; light.diffuse = new Color3(1, 0.84, 0.58);
  // Painted windows (emissive).
  const winMat = new Mat('ballWin', scene);
  winMat.emissiveColor = new Color3(0.25, 0.36, 0.55); winMat.diffuseColor = new Color3(0.1, 0.15, 0.25);
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1]) {
      const win = MeshBuilder.CreatePlane('bwin', { width: 2.2, height: 4.2 }, scene);
      win.material = winMat; win.position.set(-7 + i * 4.6, 4.6, side * 8.95);
      win.rotation.y = side > 0 ? Math.PI : 0; win.parent = root;
    }
  }
  // Musicians.
  const musicians = [];
  for (let i = 0; i < 3; i++) {
    const c = createCharacter(scene, { kind: 'musician', name: `mus${i}` });
    c.setPosition(10.5, 0.2, -5 + i * 1.6); c.setRotation(-Math.PI / 2); c.root.parent = root;
    musicians.push(c);
  }
  const guests = [];
  const rng = new RNG(port.id, 'ball');
  for (let i = 0; i < 10; i++) {
    const c = createCharacter(scene, { kind: rng.pick(['merchant', 'governor', 'tavern', 'pirate']), name: `guest${i}`, female: rng.next() < 0.5 });
    c.setPosition(rng.float(-11, 11), 0.2, rng.float(-7, 7)); c.setRotation(rng.float(0, 6.28)); c.root.parent = root;
    guests.push(c);
  }
  const daughterChar = createCharacter(scene, { kind: 'daughter', name: `dance_${port.id}`, female: true });
  daughterChar.setPosition(0, 0.2, -2); daughterChar.setRotation(0); daughterChar.root.parent = root;
  const playerChar = createCharacter(scene, { kind: 'captain', name: 'dancePlayer' });
  playerChar.setPosition(0, 0.2, 1.4); playerChar.setRotation(Math.PI); playerChar.root.parent = root;
  let t = 0;
  return {
    root, floor, daughterChar, playerChar, musicians, guests, origin,
    camera: { alpha: -Math.PI / 2, beta: 1.18, radius: 9.5, target: origin.add(new Vector3(0, 2, 0)) },
    update(dt, dance) {
      t += dt;
      for (const g of guests) g.update(dt, 0.2);
      for (const m of musicians) m.update(dt, 0, 1);
      const spin = dance?.phase === 'dancing' ? Math.min(1, (dance.time % 4) / 2) : 0;
      const ang = (dance?.time || t) * 0.55;
      if (dance && dance.phase !== 'done') {
        const r = 2.4;
        playerChar.setPosition(Math.sin(ang) * r, 0.2, Math.cos(ang) * r);
        daughterChar.setPosition(Math.sin(ang + Math.PI) * r, 0.2, Math.cos(ang + Math.PI) * r);
        playerChar.setRotation(ang + Math.PI);
        daughterChar.setRotation(ang);
        playerChar.update(dt, 0.5);
        daughterChar.update(dt, 0.5);
      } else {
        daughterChar.update(dt, 0.1);
        playerChar.update(dt, 0.1);
      }
    },
    dispose() { root.dispose(false, true); light.dispose(); },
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
    dispose() { root.dispose(false, true); light.dispose(); },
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
  const player = createCharacter(scene, { kind: 'captain', name: 'digPlayer' });
  player.root.position.set(4, 1.4, 4); player.root.parent = root;
  return {
    root, origin, mound, player,
    camera: { alpha: -Math.PI / 2, beta: 1.15, radius: 16, target: origin.add(new Vector3(0, 2, 0)) },
    update(dt) { player.update(dt, 0.05); },
    dispose() { root.dispose(false, true); },
  };
}

// Simple, cheap ship for AI traffic and distant views.
export function buildSimpleShip(scene, classId, { nation = 'Spain', key = 0 } = {}) {
  const root = new TransformNode(`simpleShip_${key}`, scene);
  const cls = SHIP_BY_ID.get(classId) || { length: 24, beam: 6, masts: 2 };
  const hull = MeshBuilder.CreateBox(`hull_${key}`, { width: cls.beam, height: cls.length * 0.09, depth: cls.length }, scene);
  hull.material = mat(scene, `hullMat_${key}`, nation === 'Pirate' ? '#2f241c' : '#5a3f28');
  hull.position.y = 0.6; hull.parent = root;
  const bow = MeshBuilder.CreateCylinder(`bow_${key}`, { height: cls.length * 0.3, diameterTop: 0.1, diameterBottom: cls.beam, tessellation: 6 }, scene);
  bow.rotation.x = Math.PI / 2; bow.material = hull.material; bow.position.set(0, 0.6, cls.length * 0.6); bow.parent = root;
  const sailMat = new Mat(`sailMat_${key}`, scene);
  sailMat.diffuseColor = new Color3(0.86, 0.83, 0.72); sailMat.emissiveColor = new Color3(0.1, 0.1, 0.09);
  sailMat.backFaceCulling = false;
  for (let i = 0; i < (cls.masts || 1); i++) {
    const mast = MeshBuilder.CreateCylinder(`mast_${key}_${i}`, { height: cls.length * 1.05, diameter: 0.25 }, scene);
    mast.material = hull.material; mast.position.set(0, cls.length * 0.55, (i / Math.max(1, (cls.masts || 1) - 1) - 0.5) * cls.length * 0.5); mast.parent = root;
    const sail = MeshBuilder.CreatePlane(`sail_${key}_${i}`, { width: cls.beam * 1.5, height: cls.length * 0.45, sideOrientation: Mesh.DOUBLESIDE }, scene);
    sail.material = sailMat; sail.position.set(0, cls.length * 0.6, (i / Math.max(1, (cls.masts || 1) - 1) - 0.5) * cls.length * 0.5 + 0.2); sail.parent = root;
  }
  const flagMat = new Mat(`flagMat_${key}`, scene);
  flagMat.diffuseColor = Color3.FromHexString({ England: '#c9463f', France: '#4a6fbf', Spain: '#d8b13c', Netherlands: '#e08a3c', Pirate: '#222', Native: '#5f8a4c' }[nation] || '#888');
  flagMat.emissiveColor = flagMat.diffuseColor.scale(0.4); flagMat.backFaceCulling = false;
  const flag = MeshBuilder.CreatePlane(`flag_${key}`, { width: cls.length * 0.16, height: cls.length * 0.08, sideOrientation: Mesh.DOUBLESIDE }, scene);
  flag.material = flagMat; flag.position.set(cls.length * 0.08, cls.length * 0.95, -cls.length * 0.15); flag.parent = root;
  return { root, hull, cls, setNation(n) { hull.material = mat(scene, `hullMat_${key}_${n}`, n === 'Pirate' ? '#2f241c' : '#5a3f28'); }, dispose() { root.dispose(false, true); } };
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
