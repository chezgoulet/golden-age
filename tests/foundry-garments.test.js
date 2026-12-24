import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { NullEngine, Scene } from '@babylonjs/core';
import { createCharacter, roleConfig, ROLE_CFG } from '../src/render/character.js';
import { nativeMaterialMaps, FOUNDRY_OUTFITS, assetStats } from '../src/render/assets.js';
import charStyles from '../src/data/character_styles.json';
import garmentRecipes from '../src/data/garment_recipes.json';

const ROOT = process.cwd();
const CHAR_ROOT = path.join(ROOT, 'public/assets/quaternius/characters');
const FOUNDRY_DIR = path.join(CHAR_ROOT, 'foundry');
const TEX_DIR = path.join(CHAR_ROOT, 'tex');

function readGlb(file) {
  const buf = fs.readFileSync(file);
  expect(buf.toString('ascii', 0, 4)).toBe('glTF');
  const version = buf.readUInt32LE(4);
  expect(version).toBe(2);
  const total = buf.readUInt32LE(8);
  expect(total).toBe(buf.length);
  let off = 12, json = null, bin = null;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off);
    const type = buf.readUInt32LE(off + 4);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
    else if (type === 0x004e4942) bin = data;
    off += 8 + len;
  }
  return { json, bin, bytes: buf.length };
}

function readAccessor(json, bin, index) {
  const a = json.accessors[index];
  const bv = json.bufferViews[a.bufferView];
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type];
  const size = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[a.componentType];
  const base = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const stride = bv.byteStride || comps * size;
  const out = new Array(a.count);
  for (let i = 0; i < a.count; i++) {
    const vals = new Array(comps);
    for (let c = 0; c < comps; c++) {
      const o = base + i * stride + c * size;
      switch (a.componentType) {
        case 5126: vals[c] = bin.readFloatLE(o); break;
        case 5121: vals[c] = bin.readUInt8(o); break;
        case 5123: vals[c] = bin.readUInt16LE(o); break;
        case 5125: vals[c] = bin.readUInt32LE(o); break;
        case 5122: vals[c] = bin.readInt16LE(o); break;
        case 5120: vals[c] = bin.readInt8(o); break;
        default: throw new Error(`componentType ${a.componentType}`);
      }
    }
    if (a.normalized) {
      const div = { 5121: 255, 5123: 65535, 5120: 127, 5122: 32767 }[a.componentType] || 1;
      for (let c = 0; c < comps; c++) vals[c] /= div;
    }
    out[i] = vals;
  }
  return out;
}

const ualJoints = (() => {
  const { json } = readGlb(path.join(CHAR_ROOT, 'anims/ual1.glb'));
  return json.skins[0].joints.map((i) => json.nodes[i].name);
})();

describe('foundry garment builder output and data', () => {
  it('parameterises garments as body-region recipes with offset, solidify and feature metadata', () => {
    expect(garmentRecipes.version).toBeGreaterThanOrEqual(1);
    expect(garmentRecipes.generator).toContain('build-foundry-garments');
    for (const body of ['male', 'female']) {
      const spec = garmentRecipes.bodies[body];
      expect(spec.source).toMatch(/^Superhero_(Male|Female)_FullBody\.gltf$/);
      expect(spec.skinMaterial).toMatch(/^MI_Superhero_/);
    }
    for (const [name, spec] of Object.entries(garmentRecipes.garments)) {
      expect(spec.material, `${name} material`).toMatch(/^MI_Foundry_/);
      expect(garmentRecipes.materials[spec.material], `${name} material palette`).toBeTruthy();
      expect(spec.slices.length, `${name} slices`).toBeGreaterThan(0);
      for (const sl of spec.slices) {
        expect(['x', 'y', 'z']).toContain(sl.axis);
        expect(garmentRecipes.landmarks[sl.landmark], `${name} landmark ${sl.landmark}`).toBeTruthy();
        expect(['above', 'below', 'abs_below', 'abs_above']).toContain(sl.mode);
      }
      expect(spec.offset, `${name} offset`).toBeGreaterThan(0.005);
      expect(spec.solidify, `${name} solidify`).toBeGreaterThanOrEqual(0.003);
      expect(Array.isArray(spec.features), `${name} features`).toBe(true);
      expect(spec.orient?.mode, `${name} orientation`).toBeTruthy();
    }
    // Required period finishes exist as parameterised feature types.
    const types = new Set(Object.values(garmentRecipes.garments).flatMap((g) => g.features.map((f) => f.type)));
    for (const t of ['collar', 'cuff', 'hem', 'boot_cuff']) expect(types.has(t), `feature ${t}`).toBe(true);
    expect(garmentRecipes.garments.shirt.features.find((f) => f.type === 'collar')).toBeTruthy();
    expect(garmentRecipes.garments.shirt.features.find((f) => f.type === 'cuff')).toBeTruthy();
    expect(garmentRecipes.garments.waistcoat.filters.find((f) => f.type === 'weight_remove')).toBeTruthy();
    // Builder script is headless and committed alongside texture generator.
    for (const tool of ['tools/build-foundry-garments.py', 'tools/build-foundry-textures.py']) {
      const src = fs.readFileSync(path.join(ROOT, tool), 'utf8');
      expect(src).toMatch(/blender|PIL|numpy/);
    }
    const builder = fs.readFileSync(path.join(ROOT, 'tools/build-foundry-garments.py'), 'utf8');
    expect(builder).not.toMatch(/primitive_cube_add|primitive_cylinder_add|primitive_uv_sphere_add|primitive_ico_sphere_add/);
    expect(builder).toMatch(/transfer_weights_from_body/);
  });

  it('ships three skinned foundry GLBs sharing the 65-bone UAL rig with no unweighted vertices', () => {
    expect(FOUNDRY_OUTFITS).toEqual(['m_foundry_hero', 'f_foundry_hero', 'm_foundry_waistcoat']);
    for (const name of FOUNDRY_OUTFITS) {
      const file = path.join(FOUNDRY_DIR, `${name}.glb`);
      expect(fs.existsSync(file), name).toBe(true);
      const { json, bin, bytes } = readGlb(file);
      const recipe = garmentRecipes.outfits[name];
      expect(recipe, name).toBeTruthy();
      expect(json.skins?.length, `${name} skin count`).toBe(1);
      expect(json.skins[0].joints.length, `${name} joint count`).toBe(65);
      const joints = json.skins[0].joints.map((i) => json.nodes[i].name);
      expect([...joints].sort()).toEqual([...ualJoints].sort());
      for (const b of ['root', 'pelvis', 'spine_02', 'neck_01', 'Head', 'hand_r', 'thigh_l', 'calf_l']) {
        expect(joints, `${name} ${b}`).toContain(b);
      }
      expect(json.meshes?.length, `${name} mesh count`).toBe(1);
      expect((json.images || []).length, `${name} embeds no images`).toBe(0);
      expect((json.textures || []).length, `${name} embeds no textures`).toBe(0);
      expect(json.asset?.extras?.foundry, `${name} provenance`).toBe(true);
      expect(json.asset.extras.outfit).toBe(name);
      expect(json.asset.extras.garments.map((g) => g.name)).toEqual(recipe.garments);
      expect(json.asset.extras.derived || json.asset.extras.method).toMatch(/body|offset/i);
      const prims = json.meshes[0].primitives;
      expect(prims.length, `${name} primitives`).toBeGreaterThanOrEqual(6);
      const mats = new Set();
      let triangles = 0;
      let minY = Infinity, maxY = -Infinity, maxAbsX = 0;
      for (const p of prims) {
        const matName = json.materials[p.material]?.name;
        expect(matName, `${name} material name`).toBeTruthy();
        mats.add(matName);
        for (const attr of ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0']) {
          expect(p.attributes[attr], `${name} ${matName} ${attr}`).toBeDefined();
        }
        expect(p.attributes.JOINTS_1, `${name} max 4 influences`).toBeUndefined();
        const idx = readAccessor(json, bin, p.indices);
        triangles += idx.length / 3;
        const pos = json.accessors[p.attributes.POSITION];
        minY = Math.min(minY, pos.min[1]);
        maxY = Math.max(maxY, pos.max[1]);
        maxAbsX = Math.max(maxAbsX, Math.abs(pos.min[0]), Math.abs(pos.max[0]));
        const weights = readAccessor(json, bin, p.attributes.WEIGHTS_0);
        const jidx = readAccessor(json, bin, p.attributes.JOINTS_0);
        expect(weights.length, `${name} ${matName} vertex count`).toBe(pos.count);
        let unweighted = 0;
        for (let i = 0; i < weights.length; i++) {
          const sum = weights[i].reduce((a, b) => a + b, 0);
          if (!(sum > 0.98) || sum > 1.02) unweighted++;
          for (const j of jidx[i]) expect(j).toBeLessThan(65);
        }
        expect(unweighted, `${name} ${matName} unweighted vertices`).toBe(0);
      }
      // Game material conventions.
      for (const m of ['MI_Foundry_Shirt', 'MI_Foundry_Breeches', 'MI_Foundry_Boots']) {
        expect(mats.has(m), `${name} has ${m}`).toBe(true);
      }
      if (recipe.garments.includes('belt')) expect(mats.has('MI_Foundry_Belt'), `${name} belt`).toBe(true);
      if (recipe.garments.includes('waistcoat')) expect(mats.has('MI_Foundry_Waistcoat'), `${name} waistcoat`).toBe(true);
      expect([...mats].some((m) => /^MI_Superhero_(Male|Female)$/.test(m)), `${name} skin`).toBe(true);
      expect(mats.has('MI_Eyes'), `${name} eyes`).toBe(true);
      // Sensible game-ready bounds / triangle budget.
      expect(triangles, `${name} triangles`).toBeGreaterThan(15000);
      expect(triangles, `${name} triangles LOD budget`).toBeLessThan(36000);
      expect(minY, `${name} feet on ground`).toBeGreaterThan(-0.03);
      expect(maxY, `${name} head height`).toBeGreaterThan(1.7);
      expect(maxAbsX, `${name} arm span`).toBeGreaterThan(0.6);
      expect(bytes / 1024, `${name} compact GLB`).toBeLessThan(1200);
    }
  });

  it('emits native-convention foundry PBR maps and runtime material mappings', () => {
    for (const mname of Object.keys(garmentRecipes.materials)) {
      const key = garmentRecipes.materials[mname].key;
      const maps = nativeMaterialMaps(`prefixed_${mname}`, 'captain', 'male');
      expect(maps, mname).toMatchObject({
        albedo: `T_Foundry_${key}_BaseColor.jpg`,
        normal: `T_Foundry_${key}_Normal.jpg`,
        orm: `T_Foundry_${key}_ORM.jpg`,
      });
      for (const suf of ['BaseColor', 'Normal', 'ORM']) {
        const f = path.join(TEX_DIR, `T_Foundry_${key}_${suf}.jpg`);
        expect(fs.existsSync(f), f).toBe(true);
        expect(fs.statSync(f).size).toBeGreaterThan(400);
      }
    }
    // Texture files are non-uniform (real generated maps, not flat placeholders).
    const hashes = new Set(Object.values(garmentRecipes.materials).map((s) => {
      const p = path.join(TEX_DIR, `T_Foundry_${s.key}_BaseColor.jpg`);
      return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
    }));
    expect(hashes.size).toBe(Object.keys(garmentRecipes.materials).length);
  });

  it('wires the foundry hero to the player captain while every other role keeps its native recipe', () => {
    for (const [female, expected] of [[false, 'm_foundry_hero'], [true, 'f_foundry_hero']]) {
      const rc = roleConfig('captain', female);
      expect(rc.outfit).toBe(expected);
      expect(rc.foundry).toBe(true);
      expect(rc.hair).toBeTruthy();
    }
    for (const [kind, cfg] of Object.entries(ROLE_CFG)) {
      if (kind === 'captain') continue;
      expect(cfg.foundryRecipe || null, `${kind} unchanged native recipe`).toBe(null);
      for (const female of [false, true]) {
        const rc = roleConfig(kind, female);
        expect(charStyles.recipes[rc.outfit], `${kind}/${female ? 'f' : 'm'}`).toBeTruthy();
        expect(rc.foundry, `${kind} native flag`).toBe(false);
      }
    }
    expect(assetStats().loaded).toBe(false);
  });

  it('builds the foundry character through the rigged character factory on a headless scene', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      // Unit environment has no loaded glTF containers, so the factory cleanly falls back;
      // this asserts the foundry role config does not break character creation.
      const c = createCharacter(scene, { kind: 'captain', name: 'foundry_fallback' });
      expect(c).toBeTruthy();
      expect(c.root).toBeTruthy();
      c.dispose();
    } finally {
      try { scene.dispose(); engine.dispose(); } catch { /* ignore */ }
    }
  });
});
