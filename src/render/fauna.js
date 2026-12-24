// Living fauna: Quaternius CC0 rigged animals plus lightweight procedural
// goats, iguanas and gulls. Used for town streets/beaches/harbour and for the
// open-sea escort (dolphins, mantas, sharks, gulls, distant whales).
import {
  MeshBuilder, Mesh, Color3, Vector3, TransformNode,
} from '@babylonjs/core';
import { Mat } from './materials.js';
import { instantiateModel, playModelClip } from './assets.js';
import { RNG, clamp } from '../core/rng.js';

const ANIM_MATS = new Map();
function fmat(scene, key, hex, gloss = 0.08) {
  const k = `${key}_${hex}_${gloss}`;
  if (ANIM_MATS.has(k)) return ANIM_MATS.get(k);
  const m = new Mat(`fauna_${key}`, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.specularColor = new Color3(gloss, gloss, gloss);
  m.roughness = 0.8;
  m.environmentIntensity = 0.45;
  ANIM_MATS.set(k, m);
  return m;
}

function edgeRadius(layout, a) {
  return layout.islandRadius * (1 + Math.sin(a * 3 + 1) * 0.06 + Math.sin(a * 5) * 0.04);
}

function groundY(layout, x, z) {
  return typeof layout._heightAt === 'function' ? layout._heightAt(x, z) : (layout.heightAt ? layout.heightAt(x, z) : 2.2);
}

function makeGoat(scene, name, color = '#d8cdb8') {
  const root = new TransformNode(`goat_${name}`, scene);
  const body = fmat(scene, 'goatBody', color, 0.04);
  const dark = fmat(scene, 'goatDark', '#56483a', 0.05);
  const horn = fmat(scene, 'goatHorn', '#c9b78c', 0.2);
  const torso = MeshBuilder.CreateCapsule('goatTorso', { height: 0.76, radius: 0.2, tessellation: 8 }, scene);
  torso.rotation.x = Math.PI / 2; torso.material = body; torso.parent = root; torso.position.y = 0.62;
  const neck = MeshBuilder.CreateCapsule('goatNeck', { height: 0.36, radius: 0.085, tessellation: 6 }, scene);
  neck.material = body; neck.parent = root; neck.position.set(0, 0.82, 0.32); neck.rotation.x = 0.55;
  const head = MeshBuilder.CreateBox('goatHead', { width: 0.16, height: 0.17, depth: 0.28 }, scene);
  head.material = body; head.parent = root; head.position.set(0, 0.95, 0.45);
  const snout = MeshBuilder.CreateBox('goatSnout', { width: 0.11, height: 0.1, depth: 0.13 }, scene);
  snout.material = dark; snout.parent = root; snout.position.set(0, 0.91, 0.6);
  for (const s of [-1, 1]) {
    const h = MeshBuilder.CreateCylinder('goatHorn', { height: 0.24, diameterTop: 0.025, diameterBottom: 0.055, tessellation: 5 }, scene);
    h.material = horn; h.parent = root; h.position.set(s * 0.055, 1.08, 0.38); h.rotation.x = -0.45; h.rotation.z = -s * 0.25;
    const ear = MeshBuilder.CreateBox('goatEar', { width: 0.12, height: 0.04, depth: 0.07 }, scene);
    ear.material = dark; ear.parent = root; ear.position.set(s * 0.12, 0.99, 0.41); ear.rotation.z = -s * 0.35;
  }
  const beard = MeshBuilder.CreateCylinder('goatBeard', { height: 0.16, diameterTop: 0.01, diameterBottom: 0.07, tessellation: 5 }, scene);
  beard.material = dark; beard.parent = root; beard.position.set(0, 0.82, 0.55); beard.rotation.x = Math.PI;
  const legs = [];
  for (const [lx, lz] of [[-0.12, 0.25], [0.12, 0.25], [-0.12, -0.25], [0.12, -0.25]]) {
    const leg = MeshBuilder.CreateCylinder('goatLeg', { height: 0.48, diameterTop: 0.065, diameterBottom: 0.045, tessellation: 5 }, scene);
    leg.material = dark; leg.parent = root; leg.position.set(lx, 0.26, lz); legs.push(leg);
  }
  const tail = MeshBuilder.CreateCylinder('goatTail', { height: 0.18, diameterTop: 0.02, diameterBottom: 0.06, tessellation: 5 }, scene);
  tail.material = body; tail.parent = root; tail.position.set(0, 0.72, -0.42); tail.rotation.x = -0.8;
  root.metadata = { faunaKind: 'goat', legs, head, phase: Math.random() * 6 };
  return { root, kind: 'goat', legs, head, procedural: true };
}

function makeIguana(scene, name) {
  const root = new TransformNode(`iguana_${name}`, scene);
  const bodyM = fmat(scene, 'iguanaBody', '#4c6a3a', 0.18);
  const bandM = fmat(scene, 'iguanaBand', '#7d8a48', 0.14);
  const crestM = fmat(scene, 'iguanaCrest', '#a86a3a', 0.1);
  const body = MeshBuilder.CreateCapsule('iguanaBody', { height: 0.9, radius: 0.11, tessellation: 7 }, scene);
  body.rotation.x = Math.PI / 2; body.material = bodyM; body.parent = root; body.position.y = 0.15;
  for (let i = 0; i < 4; i++) {
    const band = MeshBuilder.CreateTorus('iguanaBand', { diameter: 0.23, thickness: 0.02, tessellation: 8 }, scene);
    band.material = bandM; band.parent = root; band.position.set(0, 0.15, -0.28 + i * 0.17);
  }
  const tailParts = [];
  for (let i = 0; i < 4; i++) {
    const t = MeshBuilder.CreateCylinder('iguanaTail', { height: 0.43 - i * 0.07, diameterTop: 0.04, diameterBottom: 0.16 - i * 0.03, tessellation: 5 }, scene);
    t.rotation.x = Math.PI / 2; t.material = bodyM; t.parent = root; t.position.set(0, 0.12, -0.6 - i * 0.26); tailParts.push(t);
  }
  const head = MeshBuilder.CreateBox('iguanaHead', { width: 0.16, height: 0.13, depth: 0.26 }, scene);
  head.material = bodyM; head.parent = root; head.position.set(0, 0.17, 0.5);
  for (let i = 0; i < 7; i++) {
    const spike = MeshBuilder.CreateCylinder('iguanaCrest', { height: 0.11 - Math.abs(i - 3) * 0.012, diameterTop: 0.008, diameterBottom: 0.045, tessellation: 4 }, scene);
    spike.material = crestM; spike.parent = root; spike.position.set(0, 0.29, -0.3 + i * 0.14);
  }
  const legs = [];
  for (const s of [-1, 1]) for (const z of [0.26, -0.26]) {
    const leg = MeshBuilder.CreateCylinder('iguanaLeg', { height: 0.26, diameter: 0.045, tessellation: 5 }, scene);
    leg.material = bodyM; leg.parent = root; leg.position.set(s * 0.16, 0.11, z); leg.rotation.z = s * 1.05; legs.push(leg);
  }
  root.metadata = { faunaKind: 'iguana', legs, head, tailParts, phase: Math.random() * 6 };
  return { root, kind: 'iguana', legs, head, tailParts, procedural: true };
}

function makeGull(s, name, color = '#f2f0e8') {
  const root = new TransformNode(`gull_${name}`, s);
  const white = fmat(s, 'gullWhite', color, 0.05);
  const grey = fmat(s, 'gullGrey', '#a8b0b6', 0.05);
  const yellow = fmat(s, 'gullBeak', '#e7b440', 0.2);
  const body = MeshBuilder.CreateSphere('gullBody', { diameter: 0.3, segments: 7 }, s);
  body.material = white; body.parent = root; body.scaling.set(0.8, 0.75, 1.6);
  const head = MeshBuilder.CreateSphere('gullHead', { diameter: 0.15, segments: 6 }, s);
  head.material = white; head.parent = root; head.position.set(0, 0.08, 0.24);
  const beak = MeshBuilder.CreateCylinder('gullBeak', { height: 0.11, diameterTop: 0.008, diameterBottom: 0.045, tessellation: 5 }, s);
  beak.material = yellow; beak.parent = root; beak.position.set(0, 0.07, 0.35); beak.rotation.x = Math.PI / 2;
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new TransformNode(`gullWingPivot${side}`, s); pivot.parent = root; pivot.position.set(side * 0.09, 0.05, 0);
    const wing = MeshBuilder.CreateBox('gullWing', { width: 0.58, height: 0.025, depth: 0.22 }, s);
    wing.material = grey; wing.parent = pivot; wing.position.x = side * 0.29;
    const tip = MeshBuilder.CreateBox('gullTip', { width: 0.2, height: 0.024, depth: 0.13 }, s);
    tip.material = fmat(s, 'gullTip', '#34383c', 0.05); tip.parent = pivot; tip.position.set(side * 0.66, 0, -0.03);
    wings.push({ pivot, side });
  }
  root.metadata = { faunaKind: 'gull', wings };
  return { root, kind: 'gull', wings, procedural: true };
}

function placeCatalogAnimal(scene, key, name, parent, x, y, z, { yaw = 0, scale = 1, clipSpeed = 0.8, clip = null } = {}) {
  const inst = instantiateModel(scene, key, { name, scale, yaw });
  if (!inst) return null;
  inst.root.parent = parent;
  inst.root.position.set(x, y, z);
  const meta = inst.meta;
  const g = playModelClip(inst, clip || meta.clip || /Idle/i, { loop: true, speed: clipSpeed });
  if (g) { try { g.start(true, clipSpeed, g.from, g.to, false); } catch { /* ignore */ } }
  return { inst, kind: key, animationGroup: g, root: inst.root };
}

// Town fauna rooted inside the port root (already positioned at portOrigin).
export function createTownFauna(scene, root, layout, profile, { quality = 'high' } = {}) {
  const faunaRoot = new TransformNode(`fauna_${layout.portId}`, scene);
  faunaRoot.metadata = { noMerge: true, fauna: true };
  faunaRoot.parent = root;
  const rng = new RNG(layout.portId, `fauna-${profile.wealth}-${profile.defense}`);
  const animals = [];
  const hAt = (x, z) => (layout.heightAt ? layout.heightAt(x, z) : 2.2);
  const islandR = layout.islandRadius;
  const edge = edgeRadius(layout, 1.5);
  const cap = quality === 'high' ? 1 : quality === 'medium' ? 0.6 : 0.38;

  // ---- Land animals inside town & pastures ----
  const landSpots = (count, rMin, rMax, pred = null) => {
    const out = [];
    for (let i = 0; i < count * 4 && out.length < count; i++) {
      const a = rng.float(0, Math.PI * 2);
      const r = rng.float(rMin, rMax);
      const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.9;
      if (pred && !pred(x, z)) continue;
      if (layout.buildings?.some((b) => !b.open && Math.abs(x - b.x) < b.w / 2 + 1.8 && Math.abs(z - b.z) < b.d / 2 + 1.8)) continue;
      out.push({ x, z, a });
    }
    return out;
  };
  const addWalker = (entry, x, z, { range = 2.5, speed = 0.5, fly = null, baseY = null } = {}) => {
    if (!entry) return;
    // Procedural fauna (goats, iguanas, gulls) are built at scene root; parent
    // them to the port's fauna node so they live in town space like the
    // catalogued animals.
    if (entry.root.parent !== faunaRoot) entry.root.parent = faunaRoot;
    entry.root.position.set(x, (baseY ?? hAt(x, z)) + 0.02, z);
    animals.push({
      ...entry, x, z, homeX: x, homeZ: z, tx: x, tz: z, range, speed, state: 'idle', timer: rng.float(0.5, 3),
      y: baseY ?? hAt(x, z), fly, yaw: rng.float(0, Math.PI * 2), phase: rng.float(0, 10), baseY: baseY ?? hAt(x, z), rootNode: entry.root,
    });
  };
  const counts = profile.animalsCount || {};
  // Village / town pasture ring.
  const pasture = (r0, r1) => (x, z) => {
    const r = Math.hypot(x, z);
    return r > r0 && r < r1 && Math.abs(x) > 6;
  };
  const prMin = (layout.plateau || 78) * 0.45, prMax = (layout.plateau || 78) * 0.92;

  if (counts.chickens) {
    const spots = landSpots(Math.ceil(counts.chickens * cap), 12, prMax, (x, z) => !(Math.abs(x) < 8 && z > 0));
    spots.forEach((s, i) => addWalker(placeCatalogAnimal(scene, 'chicken', `${layout.portId}_chick${i}`, faunaRoot, s.x, hAt(s.x, s.z) + 0.02, s.z, { scale: 0.95, clipSpeed: 0.5 }), s.x, s.z, { range: 1.4, speed: 0.35, baseY: hAt(s.x, s.z) + 0.02 }));
  }
  if (counts.pigs) {
    const spots = landSpots(Math.ceil(counts.pigs * cap), 20, prMax, (x, z) => !(Math.abs(x) < 9 && z > 10));
    spots.forEach((s, i) => addWalker(placeCatalogAnimal(scene, 'pig', `${layout.portId}_pig${i}`, faunaRoot, s.x, hAt(s.x, s.z) + 0.02, s.z, { scale: 0.9, clipSpeed: 0.5 }), s.x, s.z, { range: 2, speed: 0.32, baseY: hAt(s.x, s.z) + 0.02 }));
  }
  if (counts.goats) {
    const spots = landSpots(Math.ceil(counts.goats * cap), 18, prMax, (x, z) => !(Math.abs(x) < 8 && z > 20));
    spots.forEach((s, i) => {
      const g = makeGoat(scene, `${layout.portId}_goat${i}`, profile.poor ? '#b8ac98' : '#d9cfbc');
      addWalker(g, s.x, s.z, { range: 2.8, speed: 0.45, baseY: hAt(s.x, s.z) });
    });
  }
  if (counts.dogs) {
    const spots = landSpots(Math.ceil(counts.dogs * cap), 10, prMax * 0.8, (x, z) => !(Math.abs(x) < 6 && z > 0));
    spots.forEach((s, i) => addWalker(placeCatalogAnimal(scene, 'dog', `${layout.portId}_dog${i}`, faunaRoot, s.x, hAt(s.x, s.z) + 0.02, s.z, { scale: 1.0, clipSpeed: 0.7 }), s.x, s.z, { range: 3.4, speed: 0.7, baseY: hAt(s.x, s.z) + 0.02 }));
  }
  if (counts.cats) {
    const spots = landSpots(Math.ceil(counts.cats * cap), 12, 50, (x, z) => true);
    spots.forEach((s, i) => addWalker(placeCatalogAnimal(scene, 'cat', `${layout.portId}_cat${i}`, faunaRoot, s.x, hAt(s.x, s.z) + 0.02, s.z, { scale: 1.0, clipSpeed: 0.6 }), s.x, s.z, { range: 1.8, speed: 0.45, baseY: hAt(s.x, s.z) + 0.02 }));
  }
  if (counts.horses) {
    const spots = landSpots(Math.ceil(counts.horses * cap), prMin, prMax, pasture(prMin, prMax));
    spots.forEach((s, i) => addWalker(placeCatalogAnimal(scene, 'horse', `${layout.portId}_horse${i}`, faunaRoot, s.x, hAt(s.x, s.z) + 0.02, s.z, { scale: 1.0, clipSpeed: 0.5, clip: /Idle/i }), s.x, s.z, { range: 2.2, speed: 0.28, baseY: hAt(s.x, s.z) + 0.02 }));
  }
  if (counts.iguanas) {
    const spots = landSpots(Math.ceil(counts.iguanas * cap), prMin, prMax, (x, z) => Math.hypot(x, z) > 26);
    spots.forEach((s, i) => {
      const ig = makeIguana(scene, `${layout.portId}_iguana${i}`);
      addWalker(ig, s.x, s.z, { range: 1.8, speed: 0.55, baseY: hAt(s.x, s.z) });
    });
  }

  // ---- Shoreline: crabs, wading birds, gulls ----
  const shoreR = layout.islandRadius * 0.76;
  if (counts.crabs) {
    for (let i = 0; i < Math.ceil(counts.crabs * cap); i++) {
      const a = rng.float(0.15, Math.PI - 0.15) + (i % 2 ? Math.PI : 0); // mostly seaward/south beaches
      const dirX = Math.sin(a), dirZ = Math.abs(Math.cos(a)) * 0.75 + 0.25;
      // Find beach radius where height ~0.8 along angle.
      let rr = shoreR;
      for (let k = 0; k < 12; k++) { const y = hAt(dirX * rr, dirZ * rr); if (y < 0.9) break; rr *= 0.97; }
      const x = dirX * (rr + rng.float(-2, 4)), z = dirZ * (rr + rng.float(-2, 4));
      const y = Math.max(0.15, hAt(x, z));
      addWalker(placeCatalogAnimal(scene, 'crab', `${layout.portId}_crab${i}`, faunaRoot, x, y + 0.02, z, { scale: 1.0, clipSpeed: 1.2 }), x, z, { range: 1.5, speed: 0.5, baseY: y + 0.02 });
    }
  }
  if (counts.gulls) {
    for (let i = 0; i < Math.min(quality === 'high' ? 5 : 3, Math.ceil(counts.gulls * cap)); i++) {
      const g = makeGull(scene, `${layout.portId}_gull${i}`, i % 2 ? '#f2f0e8' : '#e3e6e8');
      const x = rng.float(-40, 40), z = rng.float(10, 78), y = 11 + i * 2.2 + rng.float(0, 3);
      addWalker(g, x, z, { range: 1, speed: 0, baseY: y, fly: { cx: x, cz: z, r: 12 + i * 3.5, y: y, speed: 0.22 + i * 0.03, phase: i * 1.9 } });
    }
  }
  // Pigeons in the plaza (a couple, near the market).
  if (profile.wealth >= 2 && !profile.isVillage) {
    for (let i = 0; i < 2; i++) {
      const x = rng.float(-16, 16), z = rng.float(-4, 26);
      addWalker(placeCatalogAnimal(scene, 'pigeon', `${layout.portId}_pigeon${i}`, faunaRoot, x, hAt(x, z) + 0.02, z, { scale: 0.95, clipSpeed: 0.9 }), x, z, { range: 1.2, speed: 0.35, baseY: hAt(x, z) + 0.02 });
    }
  }

  // ---- Sea life around the island (visible from dock / harbour) ----
  const seaLife = [];
  const waterR = edgeRadius(layout, 2.3) + 26;
  const seaKeys = ['dolphin', 'dolphin', 'manta', 'shark'];
  if (quality === 'high') seaKeys.push('whale', 'dolphin');
  else if (quality === 'medium') seaKeys.push('dolphin');
  seaKeys.forEach((key, i) => {
    const ang0 = Math.PI * 0.26 + i * 0.42 + rng.float(-0.1, 0.1);
    const rad = waterR * (0.88 + (i % 3) * 0.07);
    const cx = Math.cos(ang0) * rad, cz = Math.sin(ang0) * rad;
    const entry = placeCatalogAnimal(scene, key, `${layout.portId}_${key}${i}`, faunaRoot, cx, -1.2, cz, { scale: key === 'whale' ? 1.15 : 1.0, clipSpeed: 1.0, clip: /Swim/i });
    if (!entry) return;
    entry.root.rotation.y = ang0 + Math.PI / 2;
    seaLife.push({ ...entry, cx, cz, r: key === 'whale' ? 10 : 16 + i * 4, speed: (key === 'shark' ? 0.32 : 0.22) * (i % 2 ? -1 : 1), phase: i * 1.7, key, leap: key === 'dolphin' });
  });

  let t = 0;
  const info = {
    land: animals.length,
    sea: seaLife.length,
    kinds: [...new Set([...animals.map((a) => a.kind), ...seaLife.map((a) => a.key)])],
    counts,
  };
  const api = {
    root: faunaRoot, info, animals, seaLife, profile,
    update(dt, time = 0) {
      t += dt;
      for (const a of animals) {
        a.timer -= dt;
        if (a.fly) {
          a.fly.phase += dt * a.fly.speed;
          const x = a.fly.cx + Math.cos(a.fly.phase) * a.fly.r;
          const z = a.fly.cz + Math.sin(a.fly.phase) * a.fly.r * 0.7;
          const y = a.fly.y + Math.sin(a.fly.phase * 2.3) * 1.4;
          a.rootNode.position.set(x, y, z);
          a.rootNode.rotation.y = -a.fly.phase + Math.PI / 2;
          a.rootNode.rotation.z = Math.sin(a.fly.phase * 2.3) * 0.16;
          if (a.wings) {
            const flap = Math.sin(t * 5.2 + a.phase) * 0.55;
            for (const w of a.wings) w.pivot.rotation.z = w.side * flap;
          }
          continue;
        }
        if (a.timer <= 0) {
          a.timer = rng.float(1.8, 5.5);
          a.state = rng.next() < 0.55 ? 'walk' : 'idle';
          if (a.state === 'walk') {
            const ang = rng.float(0, Math.PI * 2), d = rng.float(0.3, a.range);
            a.tx = clamp(a.homeX + Math.cos(ang) * d, -a.range - 2 + a.homeX, a.homeX + a.range + 2);
            a.tz = clamp(a.homeZ + Math.sin(ang) * d, a.homeZ - a.range, a.homeZ + a.range);
          }
        }
        if (a.state === 'walk' && a.speed > 0) {
          const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
          if (d > 0.15) {
            const step = Math.min(d, a.speed * dt);
            a.x += (dx / d) * step; a.z += (dz / d) * step;
            a.yaw = Math.atan2(dx, dz);
            if (a.procedural) {
              const sw = Math.sin(t * 6 + a.phase) * 0.35;
              if (a.legs) a.legs.forEach((l, i) => { l.rotation.x = (i % 2 ? 1 : -1) * sw; });
              if (a.tailParts) a.tailParts.forEach((tp, i) => { tp.rotation.y = Math.sin(t * 4 + i * 0.7) * 0.25; });
            }
            a.rootNode.position.set(a.x, (a.baseY ?? hAt(a.x, a.z)) + Math.abs(Math.sin(t * 6 + a.phase)) * (a.kind === 'goat' || a.kind === 'iguana' ? 0.025 : 0.008), a.z);
            a.rootNode.rotation.y = a.yaw;
          } else a.state = 'idle';
        } else {
          if (a.rootNode.position.y !== a.baseY) a.rootNode.position.y = (a.baseY ?? hAt(a.x, a.z));
          if (a.head) a.head.rotation.x = Math.sin(t * 1.3 + a.phase) * 0.12;
          if (a.procedural && a.legs) a.legs.forEach((l) => { l.rotation.x *= 0.9; });
        }
        if (a.inst?.animationGroups?.length && a.state === 'idle') {
          // Let the rigged idle clip play; no extra work needed here.
        }
      }
      for (const s of seaLife) {
        s.phase += dt * s.speed;
        const x = s.cx + Math.cos(s.phase) * s.r;
        const z = s.cz + Math.sin(s.phase) * s.r * 0.85;
        let y = -1.05;
        if (s.key === 'dolphin') {
          // Periodic leap arcs: mostly submerged, bursting out in a clean arc.
          const cycle = (Math.sin(s.phase * 1.7 + s.cx) + 1) / 2;
          const leap = cycle > 0.62 ? Math.sin(((cycle - 0.62) / 0.38) * Math.PI) : 0;
          y = -0.7 + leap * 2.6;
          s.root.rotation.x = leap > 0.02 ? -0.5 + Math.cos(((cycle - 0.62) / 0.38) * Math.PI) * 0.65 : 0.05;
        } else if (s.key === 'shark') {
          y = -0.35 + Math.sin(s.phase * 3) * 0.12;
        } else if (s.key === 'manta') {
          y = -0.65 + Math.sin(s.phase * 1.2) * 0.45;
        } else {
          y = -2.4 + Math.sin(s.phase * 0.7) * 0.8;
        }
        s.root.position.set(x, y, z);
        s.root.rotation.y = s.speed > 0 ? s.phase + Math.PI / 2 : s.phase - Math.PI / 2;
        if (s.key === 'manta') s.root.rotation.z = Math.sin(s.phase * 2.2) * 0.3;
      }
    },
    dispose() {
      for (const a of animals) { try { a.inst?.dispose?.(); } catch { /* ignore */ } if (!a.inst) { try { a.rootNode?.dispose?.(false, false); } catch { /* ignore */ } } }
      for (const s of seaLife) { try { s.inst?.dispose?.(); } catch { /* ignore */ } }
      try { faunaRoot.dispose(false, false); } catch { /* ignore */ }
    },
  };
  return api;
}

// Open-sea escort: gulls, leaping dolphins, a patrolling shark and the odd
// whale/manta that keep pace with the player's ship. Lives in world space.
export function createOceanWildlife(scene, ocean, { quality = 'high' } = {}) {
  const root = new TransformNode('oceanWildlife', scene);
  const entries = [];
  const specs = [
    { key: 'dolphin', off: [-10, 0, 14], leap: 1.0 },
    { key: 'dolphin', off: [12, 0, 10], leap: 1.45 },
    { key: 'dolphin', off: [-16, 0, 6], leap: 0.8 },
    { key: 'shark', off: [18, 0, -8], leap: 0, r: 14 },
    { key: 'manta', off: [-20, 0, -6], leap: 0, r: 10 },
  ];
  if (quality !== 'low') specs.push({ key: 'whale', off: [34, 0, -28], leap: 0, r: 12 });
  for (const sp of specs) {
    const inst = instantiateModel(scene, sp.key, { name: `ocean_${sp.key}_${entries.length}`, scale: sp.key === 'whale' ? 1.3 : 1.0 });
    if (!inst) continue;
    inst.root.parent = root;
    inst.root.setEnabled(false);
    const g = playModelClip(inst, /Swim/i, { loop: true, speed: 1.05 });
    if (g) { try { g.start(true, 1.05, g.from, g.to, false); } catch { /* ignore */ } }
    entries.push({ ...sp, inst, phase: entries.length * 1.37 });
  }
  // Gulls winging above the masts.
  const gulls = [];
  for (let i = 0; i < (quality === 'low' ? 2 : 4); i++) {
    const g = makeGull(scene, `ocean_gull_${i}`, i % 2 ? '#f3f1e9' : '#dfe4e6');
    g.root.parent = root;
    gulls.push({ ...g, phase: i * 1.7, r: 16 + i * 6, h: 14 + i * 2.5, speed: 0.55 + i * 0.09 });
  }
  let t = 0;
  let shown = false;
  return {
    root,
    update(dt, { x = 0, z = 0, heading = 0, speed = 0, visible = true } = {}) {
      t += dt;
      const on = visible;
      if (on !== shown) { shown = on; root.setEnabled(on); for (const e of entries) e.inst.root.setEnabled(on); for (const g of gulls) g.root.setEnabled(on); }
      if (!on) return;
      const sin = Math.sin(heading), cos = Math.cos(heading);
      for (const e of entries) {
        e.phase += dt * (0.55 + (e.key === 'whale' ? 0.05 : 0.18));
        // Local offset rotates with the ship so the pod escorts alongside.
        let ox = e.off[0], oz = e.off[2];
        if (e.r) { ox += Math.cos(e.phase * 0.35) * e.r; oz += Math.sin(e.phase * 0.35) * e.r * 0.6; }
        const wx = x + sin * oz + cos * ox;
        const wz = z + cos * oz - sin * ox;
        const wave = ocean?.sampleHeight ? ocean.sampleHeight(wx, wz) : 0;
        let y = wave - 0.9;
        if (e.key === 'dolphin') {
          const cycle = (Math.sin(e.phase * 1.6 + e.off[2]) + 1) / 2;
          const leap = cycle > 0.58 ? Math.sin(((cycle - 0.58) / 0.42) * Math.PI) : 0;
          y = wave - 0.65 + leap * 2.9;
          e.inst.root.rotation.x = leap > 0.02 ? -0.45 + Math.cos(((cycle - 0.58) / 0.42) * Math.PI) * 0.7 : 0.05;
          e.inst.root.rotation.y = heading + (e.off[0] > 0 ? 0.25 : -0.25);
        } else if (e.key === 'shark') {
          y = wave - 0.4 + Math.sin(e.phase * 2.5) * 0.1;
          e.inst.root.rotation.y = heading + 0.4;
        } else if (e.key === 'manta') {
          y = wave - 0.6 + Math.sin(e.phase * 1.2) * 0.4;
          e.inst.root.rotation.y = heading - 0.2; e.inst.root.rotation.z = Math.sin(e.phase * 2) * 0.25;
        } else {
          y = wave - 2.5 + Math.sin(e.phase * 0.7) * 0.9;
          e.inst.root.rotation.y = heading - 0.5;
        }
        e.inst.root.position.set(wx, y, wz);
      }
      for (const g of gulls) {
        g.phase += dt * g.speed;
        const ox = Math.cos(g.phase) * g.r, oz = Math.sin(g.phase) * g.r * 0.8 - 6;
        const wx = x + sin * oz + cos * ox, wz = z + cos * oz - sin * ox;
        const gy = (ocean?.sampleHeight ? ocean.sampleHeight(wx, wz) : 0) + g.h + Math.sin(g.phase * 1.7) * 1.2;
        g.root.position.set(wx, gy, wz);
        g.root.rotation.y = -g.phase + Math.PI / 2;
        const flap = Math.sin(t * 5 + g.phase) * 0.55;
        for (const w of g.wings) w.pivot.rotation.z = w.side * flap;
      }
    },
    info() { return { entries: entries.map((e) => e.key), gulls: gulls.length, enabled: shown }; },
    dispose() {
      for (const e of entries) { try { e.inst.dispose(); } catch { /* ignore */ } }
      for (const g of gulls) { try { g.root.dispose(false, false); } catch { /* ignore */ } }
      try { root.dispose(false, false); } catch { /* ignore */ }
    },
  };
}
