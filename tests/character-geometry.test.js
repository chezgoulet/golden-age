import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { NullEngine, Scene } from '@babylonjs/core';
import {
  ROLE_CFG, PALETTES, roleConfig, createCharacter,
} from '../src/render/character.js';
import { nativeMaterialMaps } from '../src/render/assets.js';
import charStyles from '../src/data/character_styles.json';
import garmentRecipes from '../src/data/garment_recipes.json';
import { NATION_UNIFORMS, DRESS_TIERS } from '../src/sim/towns.js';

const ROOT = process.cwd();
const QROOT = path.join(ROOT, 'public/assets/quaternius');
const CHAR_ROOT = path.join(QROOT, 'characters');
const NATIVE_PARTS = new Set([
  'Male_Peasant_Body', 'Male_Peasant_Arms', 'Male_Peasant_Legs', 'Male_Peasant_Feet',
  'Male_Ranger_Body', 'Male_Ranger_Arms', 'Male_Ranger_Arms_Bracer', 'Male_Ranger_Legs',
  'Male_Ranger_Feet_Boots', 'Male_Ranger_Feet_KneePads', 'Male_Ranger_Head_Hood',
  'Male_Ranger_Body_Belts', 'Male_Ranger_Acc_Pauldron',
  'Female_Peasant_Body', 'Female_Peasant_Arms', 'Female_Peasant_Legs', 'Female_Peasant_Feet',
  'Female_Ranger_Body', 'Female_Ranger_Arms', 'Female_Ranger_Arms_Bracer', 'Female_Ranger_Legs',
  'Female_Ranger_Feet_Boots', 'Female_Ranger_Feet_Kneepads', 'Female_Ranger_Head_Hood',
  'Female_Ranger_Body_Belts', 'Female_Ranger_Acc_Pauldrons',
]);
const NATIVE_MATERIALS = new Set([
  'MI_Peasant', 'MI_Ranger', 'MI_Superhero_Male', 'MI_Superhero_Female',
  'MI_Hair_1', 'MI_Hair_2', 'MI_Eyes',
]);

function gltfJson(file) {
  if (file.toLowerCase().endsWith('.gltf')) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const buf = fs.readFileSync(file);
  expect(buf.toString('ascii', 0, 4)).toBe('glTF');
  const chunkLen = buf.readUInt32LE(12);
  return JSON.parse(buf.toString('utf8', 20, 20 + chunkLen));
}
function sha(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }

const ualJoints = (() => {
  const j = gltfJson(path.join(CHAR_ROOT, 'anims/ual1.glb'));
  return j.skins[0].joints.map((i) => j.nodes[i].name);
})();

function recipePrimitives(name) {
  const file = path.join(CHAR_ROOT, 'recipes', `${name}.gltf`);
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { j, file, prims: j.meshes[0].primitives };
}

describe('native Quaternius character outfits', () => {
  it('assembles every role recipe only from native Peasant/Ranger parts and Universal base bodies', () => {
    const usedParts = new Set();
    const recipeNames = Object.keys(charStyles.recipes);
    expect(recipeNames.length).toBeGreaterThanOrEqual(10);
    let mixedAtlasRecipes = 0;
    for (const [name, recipe] of Object.entries(charStyles.recipes)) {
      expect(recipe.parts.length, name).toBeGreaterThanOrEqual(4);
      for (const part of recipe.parts) {
        expect(NATIVE_PARTS.has(part), `${name}: ${part}`).toBe(true);
        usedParts.add(part);
      }
      expect(recipe.parts.some((p) => /Body$/.test(p)), `${name} body`).toBe(true);
      expect(recipe.parts.some((p) => /Arms/.test(p)), `${name} arms`).toBe(true);
      expect(recipe.parts.some((p) => /Legs/.test(p)), `${name} legs`).toBe(true);
      expect(recipe.parts.some((p) => /Feet/.test(p)), `${name} feet`).toBe(true);
      const { j, file, prims } = recipePrimitives(name);
      expect(fs.existsSync(file.replace(/\.gltf$/, '.bin')), `${name} bin`).toBe(true);
      expect(j.skins?.length, `${name} skin count`).toBe(1);
      expect(j.skins[0].joints.length, `${name} joints`).toBe(65);
      const joints = j.skins[0].joints.map((i) => j.nodes[i].name);
      for (const b of ['root', 'pelvis', 'spine_02', 'neck_01', 'Head', 'hand_r', 'thigh_l', 'calf_l']) {
        expect(joints, `${name} ${b}`).toContain(b);
      }
      expect(joints.length).toBe(65);
      expect([...joints].sort()).toEqual([...ualJoints].sort());
      expect(j.meshes.length, name).toBe(1);
      expect((j.images || []).length, `${name} embeds no textures`).toBe(0);
      expect((j.textures || []).length, `${name} embeds no textures`).toBe(0);
      expect(j.meshes[0].primitives.length, `${name} primitives`).toBeGreaterThanOrEqual(4);
      let top = -Infinity, maxAbsX = 0;
      const mats = new Set();
      for (const p of prims) {
        const m = j.materials[p.material]?.name;
        expect(NATIVE_MATERIALS.has(m), `${name} material ${m}`).toBe(true);
        mats.add(m);
        const a = j.accessors[p.attributes.POSITION];
        top = Math.max(top, a.max[1]);
        maxAbsX = Math.max(maxAbsX, Math.abs(a.min[0]), Math.abs(a.max[0]));
        expect(p.attributes.JOINTS_0, `${name} skinned`).toBeDefined();
        expect(p.attributes.WEIGHTS_0, `${name} skinned`).toBeDefined();
      }
      // Visible head and hands/arms on every recipe.
      expect(top, `${name} head height`).toBeGreaterThan(1.70);
      expect(maxAbsX, `${name} hand/arm span`).toBeGreaterThan(0.60);
      expect([...mats].some((m) => m.startsWith('MI_Superhero_')), `${name} skin body`).toBe(true);
      expect([...mats].some((m) => m.startsWith('MI_Eyes')), `${name} eyes`).toBe(true);
      if (mats.has('MI_Peasant') && mats.has('MI_Ranger')) mixedAtlasRecipes++;
      expect(j.asset.extras.nativeParts, `${name} provenance`).toEqual(recipe.parts);
    }
    // Every native garment family is used somewhere across the role table.
    for (const token of ['Body', 'Arms', 'Arms_Bracer', 'Legs', 'Feet', 'Feet_Boots', 'Kneepads', 'Body_Belts', 'Head_Hood', 'Acc_Pauldron']) {
      expect([...usedParts].some((p) => p.includes(token)), `native part ${token} used`).toBe(true);
    }
    // Recipes truly mix Peasant and Ranger primitives rather than using four joined outfits.
    expect(mixedAtlasRecipes).toBeGreaterThanOrEqual(5);
  });

  it('maps every role to native recipes, native hairstyles and generated palette leather/trim textures', () => {
    for (const [kind, cfg] of Object.entries(ROLE_CFG)) {
      expect(cfg.hat, `${kind} has no procedural hat`).toBe(null);
      expect(cfg.regalia, `${kind} has no procedural regalia`).toEqual([]);
      for (const female of [false, true]) {
        const rc = roleConfig(kind, female);
        const recipe = rc.outfit;
        const spec = garmentRecipes.outfits?.[recipe] || charStyles.recipes[recipe];
        expect(spec, `${kind}/${female ? 'f' : 'm'} recipe`).toBeTruthy();
        const expectedGender = female ? 'female' : 'male';
        expect(spec.gender, `${kind}/${expectedGender} recipe gender`).toBe(expectedGender);
        expect(charStyles.hairStyles[expectedGender][rc.hair], `${kind}/${expectedGender} hair ${rc.hair}`).toBeTruthy();
        if (kind === 'captain') expect(rc.foundry, `${kind}/${expectedGender} foundry hero`).toBe(true);
        else expect(charStyles.recipes[recipe], `${kind}/${expectedGender} native recipe`).toBeTruthy();
      }
      const pal = PALETTES[kind];
      expect(pal.coat).toMatch(/^#[0-9a-f]{6}$/i);
      expect(pal.trim).toMatch(/^#[0-9a-f]{6}$/i);
      expect(pal.leather).toMatch(/^#[0-9a-f]{6}$/i);
      for (const atlas of ['Peasant', 'Ranger']) {
        const file = path.join(CHAR_ROOT, 'tex', `T_${atlas}_BaseColor_${kind}.jpg`);
        expect(fs.existsSync(file), `${kind} ${atlas} palette variant`).toBe(true);
        expect(nativeMaterialMaps(`MI_${atlas}`, kind).albedo).toBe(`T_${atlas}_BaseColor_${kind}.jpg`);
      }
    }
    // Several roles get visibly different cloth palettes from the same native atlas.
    const hashes = new Set(['captain', 'governor', 'guard', 'soldier', 'sailor', 'merchant', 'priest', 'beggar']
      .map((r) => sha(path.join(CHAR_ROOT, 'tex', `T_Ranger_BaseColor_${r}.jpg`))));
    expect(hashes.size).toBe(8);
    expect(sha(path.join(CHAR_ROOT, 'tex', 'T_Ranger_BaseColor_captain.jpg')))
      .not.toBe(sha(path.join(CHAR_ROOT, 'tex', 'T_Ranger_BaseColor.jpg')));
  });

  it('keeps the hero in the foundry white-shirt and brown-breeches base on the Universal Base Characters body', () => {
    const pal = PALETTES.captain;
    const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const [cr, cg, cb] = rgb(pal.coat);
    const [lr, lg, lb] = rgb(pal.leather);
    // Off-white shirt: bright and near-neutral; earthy brown breeches: warm dark tone.
    expect(Math.min(cr, cg, cb)).toBeGreaterThan(190);
    expect(Math.max(cr, cg, cb) - Math.min(cr, cg, cb)).toBeLessThan(45);
    expect(lr).toBeGreaterThan(lg);
    expect(lg).toBeGreaterThan(lb);
    expect(lr).toBeLessThan(140);
    expect(pal.pattern).toBe('plain');
    expect(pal.hat).toBe(null);
    // Foundry fabric colours also match the plain white shirt / brown breeches brief.
    const shirt = rgb(garmentRecipes.materials.MI_Foundry_Shirt.color);
    const breeches = rgb(garmentRecipes.materials.MI_Foundry_Breeches.color);
    expect(Math.min(...shirt)).toBeGreaterThan(200);
    expect(Math.max(...shirt) - Math.min(...shirt)).toBeLessThan(40);
    expect(breeches[0]).toBeGreaterThan(breeches[1]);
    expect(breeches[1]).toBeGreaterThan(breeches[2]);
    expect(breeches[0]).toBeLessThan(140);
    for (const [female, gender] of [[false, 'male'], [true, 'female']]) {
      const rc = roleConfig('captain', female);
      expect(rc.outfit).toBe(female ? 'f_foundry_hero' : 'm_foundry_hero');
      expect(rc.foundry).toBe(true);
      const recipe = garmentRecipes.outfits[rc.outfit];
      expect(recipe.gender).toBe(gender);
      expect(recipe.garments).toEqual(['shirt', 'breeches', 'belt', 'boots']);
      // The native Peasant recipe remains the untouched fallback reference.
      expect(rc.nativeRecipe).toBe(female ? 'f_peasant' : 'm_peasant');
      const nativeRecipe = charStyles.recipes[rc.nativeRecipe];
      for (const part of nativeRecipe.parts) {
        expect(part.startsWith(female ? 'Female_Peasant_' : 'Male_Peasant_'), part).toBe(true);
      }
      expect(nativeRecipe.parts.some((p) => /Bracer|Pauldron|Knee|Belts|Hood|Ranger/.test(p))).toBe(false);
    }
    expect(ROLE_CFG.captain.beard).toBe(false);
    // Foundry garments are parameterised body-derived recipes, including the waistcoat proof.
    for (const g of ['shirt', 'breeches', 'belt', 'boots', 'waistcoat']) {
      const spec = garmentRecipes.garments[g];
      expect(spec, `garment ${g}`).toBeTruthy();
      expect(spec.slices.length, `${g} body-region slices`).toBeGreaterThan(0);
      expect(spec.offset, `${g} normal offset`).toBeGreaterThan(0);
      expect(spec.solidify, `${g} solidify`).toBeGreaterThan(0);
    }
    expect(garmentRecipes.garments.waistcoat.filters.some((f) => f.type === 'front_v')).toBe(true);
    expect(garmentRecipes.outfits.m_foundry_waistcoat.garments).toContain('waistcoat');
  });

  it('preserves skin/hair maps and ships palette variants for nation and dress-tier colour overrides', () => {
    expect(nativeMaterialMaps('MI_Superhero_Male', 'captain', 'male')).toMatchObject({ albedo: 'skin_m_base.jpg', metallic: 0 });
    expect(nativeMaterialMaps('MI_Superhero_Female', 'daughter', 'female')).toMatchObject({ albedo: 'skin_f_base.jpg', metallic: 0 });
    expect(nativeMaterialMaps('MI_Hair_1', 'governor', 'male')).toMatchObject({ albedo: 'hair1_base.jpg' });
    expect(nativeMaterialMaps('MI_Hair_2', 'daughter', 'female')).toMatchObject({ albedo: 'hair2_base.jpg' });
    expect(nativeMaterialMaps('MI_Eyes', 'captain', 'male')).toMatchObject({ albedo: 'eye_base.jpg' });
    // Cloth maps get role base colour plus native normal and ORM atlases.
    expect(nativeMaterialMaps('MI_Peasant', 'captain')).toMatchObject({
      albedo: 'T_Peasant_BaseColor_captain.jpg', normal: 'T_Peasant_Normal.jpg', orm: 'T_Peasant_ORM.jpg',
    });
    expect(nativeMaterialMaps('MI_Ranger', 'captain')).toMatchObject({
      albedo: 'T_Ranger_BaseColor_captain.jpg', normal: 'T_Ranger_Normal.jpg', orm: 'T_Ranger_ORM.jpg',
    });
    for (const file of ['skin_m_base.jpg', 'skin_f_base.jpg', 'hair1_base.jpg', 'hair2_base.jpg', 'eye_base.jpg']) {
      expect(fs.existsSync(path.join(CHAR_ROOT, 'tex', file)), file).toBe(true);
    }
    // Nation uniforms and settlement dress-tier colours get pre-styled native
    // atlas variants so guards/crowds keep nation and wealth colour variation.
    const overrideColours = new Set([
      ...Object.values(NATION_UNIFORMS).map((u) => u.coat),
      ...DRESS_TIERS.flatMap((t) => t.colors),
    ]);
    for (const color of overrideColours) {
      const key = `tint_${color.replace('#', '').toLowerCase()}`;
      expect(charStyles.overrides[color.toLowerCase()], `${color} override style`).toBeTruthy();
      for (const atlas of ['Peasant', 'Ranger']) {
        expect(fs.existsSync(path.join(CHAR_ROOT, 'tex', `T_${atlas}_BaseColor_${key}.jpg`)), `${atlas} ${color}`).toBe(true);
      }
    }
  });

  it('contains no procedural coat/gown/hat shell geometry in character code or fallback output', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/render/character.js'), 'utf8');
    const code = src.split('\n').filter((line) => !/^\s*\/\//.test(line)).join('\n');
    const forbidden = [
      'buildRiggedRegalia', 'buildRiggedHeadwear', 'arcPanel',
      'coatJacket', 'coatShoulders', 'coatSkirt', 'coatBack', 'coatFront', 'coatLapel', 'coatButton',
      'robeBack', 'robeFront', 'robeSkirt', 'gownBodice', 'gownSkirt', 'gownPetticoat', 'gownHem', 'stomacher', 'gownWaist',
      'tricorn', 'bicorne', 'bandana', 'bandKnot', 'bandTail', 'strawBrim', 'strawCrown', 'fancyBrim', 'fancyCrown',
      'priestCap', 'ragHood', 'headband', 'epaulette', 'epFringe', 'epStud', 'wigBack', 'wigRoll', 'wigTail', 'corset', 'apron',
    ];
    for (const token of forbidden) {
      expect(code.includes(token), `procedural garment token ${token} removed`).toBe(false);
    }
    let engine, scene;
    try {
      engine = new NullEngine();
      scene = new Scene(engine);
      const c = createCharacter(scene, { kind: 'captain', name: 'fallback_check', forceProcedural: true });
      expect(c.isRigged).toBe(false);
      const meshes = c.root.getChildMeshes ? c.root.getChildMeshes() : [];
      for (const m of meshes) {
        expect(/coat|gown|robe|tricorn|bicorne|bandana|hat_|brim|skirt|corset|apron|epaulette|lapel|sash|wig/i.test(m.name || ''), m.name).toBe(false);
        expect(m.metadata?.garment, m.name).toBeUndefined();
        expect(m.metadata?.openShell, m.name).toBeUndefined();
      }
    } finally {
      try { scene?.dispose(); engine?.dispose(); } catch { /* ignore */ }
    }
  });

  it('ships rigid Universal Base Characters hair/beard accessories aligned to each outfit head', () => {
    for (const [gender, styles] of Object.entries(charStyles.hairStyles)) {
      for (const [style, meta] of Object.entries(styles)) {
        expect(meta.source).toMatch(/^(Hair_|Eyebrows_)/);
        const file = path.join(CHAR_ROOT, 'accessories', `hair_${gender}_${style}.glb`);
        expect(fs.existsSync(file), `${gender}/${style}`).toBe(true);
        expect(fs.statSync(file).size).toBeGreaterThan(10000);
        const j = gltfJson(file);
        expect(j.skins?.length || 0, `${gender}/${style} rigid (no second skeleton)`).toBe(0);
        expect(j.meshes?.length, `${gender}/${style} mesh`).toBe(1);
        const prim = j.meshes[0].primitives[0];
        expect(j.materials[prim.material].name, `${gender}/${style} material`).toMatch(/^MI_Hair_[12]$/);
        expect(prim.attributes.JOINTS_0, `${gender}/${style} rigid`).toBeUndefined();
        expect(prim.attributes.TEXCOORD_0, `${gender}/${style} uv`).toBeDefined();
        const a = j.accessors[prim.attributes.POSITION];
        expect(a.min[1], `${gender}/${style} sits on head`).toBeGreaterThan(1.4);
        expect(a.max[1], `${gender}/${style} head scale`).toBeLessThan(1.9);
        expect(a.max[0] - a.min[0], `${gender}/${style} width`).toBeLessThan(0.33);
      }
    }
    // Female roles use female hairstyles, male roles male hair; beard is male only.
    for (const [kind, cfg] of Object.entries(ROLE_CFG)) {
      expect(charStyles.hairStyles.female[roleConfig(kind, true).hair], `${kind} female hair`).toBeTruthy();
      expect(charStyles.hairStyles.male[roleConfig(kind, false).hair], `${kind} male hair`).toBeTruthy();
    }
    // First-person view-model forearm is the native Ranger sleeve/bracer/glove.
    const fpFile = path.join(CHAR_ROOT, 'accessories', 'fp_arm.glb');
    expect(fs.existsSync(fpFile)).toBe(true);
    const fp = gltfJson(fpFile);
    expect(fp.skins?.length || 0).toBe(0);
    expect(fp.meshes?.length).toBe(1);
    const fprim = fp.meshes[0].primitives[0];
    expect(fp.materials[fprim.material].name).toBe('MI_Ranger');
    expect(fprim.attributes.JOINTS_0).toBeUndefined();
    const fa = fp.accessors[fprim.attributes.POSITION];
    expect(fa.min[2]).toBeGreaterThan(-0.4);
    expect(fa.max[2]).toBeLessThan(0.4);
    expect(Math.abs(fa.min[0])).toBeLessThan(0.3);
  });
});

describe('legacy joined outfit compatibility', () => {
  it('still ships the four joined Quaternius outfit reference meshes used by the asset tests', () => {
    for (const outfit of ['Male_Peasant', 'Female_Peasant', 'Male_Ranger', 'Female_Ranger']) {
      const file = path.join(CHAR_ROOT, 'outfits', `${outfit}.glb`);
      expect(fs.existsSync(file), outfit).toBe(true);
    }
  });
});
