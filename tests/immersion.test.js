import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { NullEngine, Scene } from '@babylonjs/core';
import { ANIM_STATES, PALETTES } from '../src/render/character.js';
import { MODEL_CATALOG, assetStats } from '../src/render/assets.js';
import { buildWeaponMesh } from '../src/render/weapons.js';
import { allWeapons } from '../src/sim/weapons.js';
import { DEFAULT_BINDINGS } from '../src/core/input.js';
import { UI } from '../src/ui/ui.js';
import { townProfile } from '../src/sim/towns.js';
import { World } from '../src/sim/world.js';

const ROOT = process.cwd();
const QROOT = path.join(ROOT, 'public/assets/quaternius');

function glbJson(file) {
  if (file.toLowerCase().endsWith('.gltf')) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const buf = fs.readFileSync(file);
  expect(buf.toString('ascii', 0, 4)).toBe('glTF');
  const chunkLen = buf.readUInt32LE(12);
  return JSON.parse(buf.toString('utf8', 20, 20 + chunkLen));
}

describe('Quaternius CC0 asset library integration', () => {
  const ual1 = glbJson(path.join(QROOT, 'characters/anims/ual1.glb'));
  const ual2 = glbJson(path.join(QROOT, 'characters/anims/ual2.glb'));
  const clips = new Set([...ual1.animations, ...ual2.animations].map((a) => a.name.replace(/^Armature\|/, '')));

  it('ships the selected CC0 outfits, animation libraries and licenses, with credits', () => {
    for (const outfit of ['Male_Peasant', 'Female_Peasant', 'Male_Ranger', 'Female_Ranger']) {
      // Joined single-mesh skinned outfits (authored from the Quaternius parts in Blender).
      const file = path.join(QROOT, 'characters/outfits', `${outfit}.glb`);
      expect(fs.existsSync(file), outfit).toBe(true);
      const j = glbJson(file);
      expect(j.skins?.length, outfit).toBe(1);
      expect(j.skins[0].joints.length, outfit).toBe(65);
      expect(j.meshes?.length, outfit).toBe(1);
      expect(j.images?.length, outfit).toBeGreaterThanOrEqual(3);
    }
    expect(fs.existsSync(path.join(QROOT, 'licenses/UniversalAnimationLibrary_License.txt'))).toBe(true);
    expect(fs.existsSync(path.join(QROOT, 'licenses/UniversalAnimationLibrary2_License.txt'))).toBe(true);
    expect(fs.existsSync(path.join(QROOT, 'licenses/StylizedNatureMegaKit_License_Standard.txt'))).toBe(true);
    expect(fs.readFileSync(path.join(QROOT, 'licenses/StylizedNatureMegaKit_License_Standard.txt'), 'utf8')).toMatch(/CC0 1\.0/);
    const lic = fs.readFileSync(path.join(QROOT, 'licenses/UniversalAnimationLibrary_License.txt'), 'utf8');
    expect(lic).toMatch(/CC0 1\.0/);
    const credits = fs.readFileSync(path.join(ROOT, 'CREDITS.md'), 'utf8');
    expect(credits).toContain('Quaternius');
    expect(credits).toContain('CC0');
    expect(credits).not.toMatch(/QAL|Quaternius Asset License/i);
    // Selected library remains a reasonable size (not the whole 2.5 GB mirror).
    let bytes = 0;
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else bytes += fs.statSync(p).size; } };
    walk(QROOT);
    expect(bytes).toBeLessThan(60 * 1024 * 1024);
    expect(bytes).toBeGreaterThan(5 * 1024 * 1024);
  });

  it('every catalogued model and every animation-state clip exists in the shipped files', () => {
    for (const [key, meta] of Object.entries(MODEL_CATALOG)) {
      const p = path.join(QROOT, meta.path);
      expect(fs.existsSync(p), `${key} -> ${meta.path}`).toBe(true);
      expect(fs.statSync(p).size).toBeGreaterThan(1000);
      const j = glbJson(p);
      expect(j.meshes?.length, key).toBeGreaterThan(0);
    }
    for (const [state, def] of Object.entries(ANIM_STATES)) {
      expect(clips.has(def.clip), `${state} -> ${def.clip}`).toBe(true);
    }
    // Coverage required by the gauntlet brief.
    const required = ['idle', 'walk', 'run', 'talk', 'swordIdle', 'swordAttack', 'swordAttackB', 'swordAttackC', 'parry', 'block', 'hit', 'death',
      'pistolAim', 'pistolFire', 'pistolReload', 'kick', 'dodge', 'dance', 'workChop', 'workHarvest', 'workFix', 'workLantern', 'armsFolded', 'sit'];
    for (const s of required) expect(ANIM_STATES[s], s).toBeTruthy();
    // Creature models carry their own rigs/animations.
    for (const key of ['chicken', 'pig', 'dog', 'cat', 'horse', 'crab', 'dolphin', 'shark', 'manta']) {
      const j = glbJson(path.join(QROOT, MODEL_CATALOG[key].path));
      expect(j.animations?.length, `${key} animations`).toBeGreaterThan(0);
      expect(j.skins?.length, `${key} skin`).toBeGreaterThan(0);
    }
  });

  it('rigged outfit skeletons share the 65-bone Quaternius rig that the animation library targets', () => {
    const gltf = glbJson(path.join(QROOT, 'characters/outfits/Male_Peasant.glb'));
    const joints = gltf.skins[0].joints.map((i) => gltf.nodes[i].name);
    expect(joints.length).toBe(65);
    for (const b of ['root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'upperarm_r', 'lowerarm_r', 'hand_r', 'thigh_l', 'calf_l']) {
      expect(joints).toContain(b);
    }
    const ualJoints = ual1.skins[0].joints.map((i) => ual1.nodes[i].name);
    expect(ualJoints.length).toBe(65);
    for (const b of joints) expect(ualJoints).toContain(b);
  });

  it('has role palettes and town / fauna systems wired for every nation', () => {
    for (const k of ['captain', 'governor', 'daughter', 'guard', 'soldier', 'merchant', 'tavern', 'shipwright', 'pirate', 'sailor', 'dockworker', 'vendor', 'beggar', 'smuggler', 'scoundrel', 'pickpocket', 'drunk', 'child', 'musician', 'priest', 'patrician', 'native', 'refugee']) {
      expect(PALETTES[k], k).toBeTruthy();
      expect(PALETTES[k].coat).toMatch(/^#/);
    }
    expect(assetStats().loaded).toBe(false); // no scene loaded in unit tests; browser tests bind it
    const world = new World({ seed: 3, eraId: '1680' });
    const owners = {};
    for (const p of Object.values(world.ports)) { const prof = townProfile(p, world); owners[prof.owner] = (owners[prof.owner] || 0) + 1; }
    for (const n of ['England', 'France', 'Spain', 'Netherlands', 'Pirate', 'Native']) expect(owners[n], n).toBeGreaterThan(0);
  });
});

describe('weapon meshes are real distinct period models', () => {
  let engine, scene;
  afterAll(() => { try { scene?.dispose(); engine?.dispose(); } catch { /* ignore */ } });
  it('builds a non-empty mesh hierarchy for every sword and firearm in the roster', () => {
    engine = new NullEngine();
    scene = new Scene(engine);
    const signatures = new Map();
    for (const w of allWeapons()) {
      const root = buildWeaponMesh(scene, w.id, { namePrefix: 't', firstPerson: true });
      const meshes = root.getChildMeshes();
      expect(meshes.length, w.id).toBeGreaterThanOrEqual(4);
      const mats = new Set(meshes.map((m) => m.material?.name).filter(Boolean));
      expect(mats.size, w.id).toBeGreaterThanOrEqual(2);
      const sig = `${w.weaponType}:${w.family}:${meshes.length}:${mats.size}`;
      signatures.set(w.id, sig);
      root.dispose(false, true);
    }
    // Families don't collapse to the same generated mesh.
    expect(new Set([...signatures.values()]).size).toBeGreaterThanOrEqual(6);
  });
});

describe('on-foot controls are discoverable and remappable', () => {
  it('binds first/third-person toggle, sword draw, firearm and reload keys and documents them', () => {
    for (const action of ['toggleView', 'drawWeapon', 'fireWeapon', 'reloadWeapon', 'interact', 'fire']) {
      expect(DEFAULT_BINDINGS[action], action).toBeTruthy();
      expect(DEFAULT_BINDINGS[action].length).toBeGreaterThan(0);
    }
    expect(DEFAULT_BINDINGS.toggleView).not.toEqual(DEFAULT_BINDINGS.interact);
    // Controls screen and the README both mention the new on-foot controls.
    const src = fs.readFileSync(path.join(ROOT, 'src/ui/ui.js'), 'utf8');
    expect(src).toMatch(/Toggle third-person orbit \/ first-person captain view/);
    expect(src).toMatch(/Draw sword \/ firearm/);
    expect(src).toMatch(/Armoury — Period Swords/);
    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    expect(readme).toMatch(/V.*first-person|first-person/i);
    expect(readme).toMatch(/Armoury|firearm/i);
  });
});
