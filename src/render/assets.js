// Quaternius CC0 asset library loader. Only selected assets live in
// public/assets/quaternius (see CREDITS.md). Character outfits, animation
// libraries and the placed flora/fauna/props are loaded once into Babylon
// AssetContainers, then instantiated cheaply per character, town or ship.
import '@babylonjs/loaders/glTF/index.js';
import {
  LoadAssetContainerAsync, TransformNode, Vector3, Quaternion, Matrix, AnimationGroup, Texture, Color3,
} from '@babylonjs/core';
import charStyles from '../data/character_styles.json';
import garmentRecipes from '../data/garment_recipes.json';

const ROOT = '/assets/quaternius/';
const OUTFITS = Object.keys(charStyles.recipes);
const FOUNDRY_OUTFITS = Object.keys(garmentRecipes.outfits || {});
export const ALL_OUTFITS = [...OUTFITS, ...FOUNDRY_OUTFITS];
export { FOUNDRY_OUTFITS };
const HAIR_ASSETS = [];
for (const [gender, styles] of Object.entries(charStyles.hairStyles || {})) {
  for (const style of Object.keys(styles)) HAIR_ASSETS.push({ gender, style, key: `hair_${gender}_${style}` });
}
const TEX_ROOT = `${ROOT}characters/tex/`;
const ANIMS = ['ual1', 'ual2'];

export const MODEL_CATALOG = {
  // Flora
  palm_a: { path: 'nature/Palm-Tree-A6cKJYFsIb.glb', fit: 9.5, kind: 'flora' },
  palm_b: { path: 'nature/Palm-Tree-DsrrAYmucG.glb', fit: 8.5, kind: 'flora' },
  palm_c: { path: 'nature/Palm-Tree-nr1B5DbICA.glb', fit: 7.5, kind: 'flora' },
  palm_d: { path: 'nature/Palm-Tree-P0tgwyXBgr.glb', fit: 10.5, kind: 'flora' },
  fern: { path: 'nature/Fern-jqcanvH7D6.glb', fit: 2.2, kind: 'flora' },
  bush: { path: 'nature/Bush-92EytlU1El.glb', fit: 1.6, kind: 'flora' },
  flower_bush: { path: 'nature/Flower-Bushes-1X06RgvSr6.glb', fit: 1.4, kind: 'flora' },
  grass_a: { path: 'nature/Grass-AkGoA1SaHA.glb', fit: 0.7, kind: 'flora' },
  grass_b: { path: 'nature/Grass-Small-9TA7f3dgU8.glb', fit: 0.5, kind: 'flora' },
  rock_a: { path: 'nature/Rock-Large-54jZKTAt5p.glb', fit: 2.6, kind: 'rock' },
  rock_b: { path: 'nature/Rock-Large-d2VWOdthtR.glb', fit: 3.8, kind: 'rock' },
  rock_moss: { path: 'nature/Rock-Moss-Oar39tFugM.glb', fit: 1.8, kind: 'rock' },
  stump: { path: 'nature/Tree-Stump-with-Moss-nFvEbUX6LE.glb', fit: 1.2, kind: 'flora' },
  broadleaf: { path: 'nature/Tree-Blob-j0byyoIGOv.glb', fit: 8.0, kind: 'flora' },
  tree_a: { path: 'nature/trees/CommonTree_1.gltf', fit: 8.6, kind: 'flora' },
  tree_b: { path: 'nature/trees/CommonTree_2.gltf', fit: 9.4, kind: 'flora' },
  tree_c: { path: 'nature/trees/CommonTree_3.gltf', fit: 7.8, kind: 'flora' },
  bamboo: { path: 'nature/Bamboo-xBPj13w3JQ.glb', fit: 4.5, kind: 'flora' },
  // Fauna
  crab: { path: 'animals/Crab-Enemy-Gs3yfsV5lB.glb', fit: 0.55, kind: 'animal', clip: /Walk|Idle/i },
  dolphin: { path: 'animals/Dolphin-3LzFgI3GLO.glb', fit: 2.4, kind: 'animal', clip: /Swim/i, length: true },
  shark: { path: 'animals/Shark-AyHTK3zUSG.glb', fit: 3.2, kind: 'animal', clip: /Swim/i, length: true },
  manta: { path: 'animals/Manta-ray-yzD8b7ZHZm.glb', fit: 2.8, kind: 'animal', clip: /Swim/i, length: true },
  whale: { path: 'animals/Whale-JGFwp6xWgk.glb', fit: 9.0, kind: 'animal', clip: /Swim/i, length: true },
  dog: { path: 'animals/Dog-2kUk0QqpCg.glb', fit: 0.8, kind: 'animal', clip: /Idle|Walk/i },
  cat: { path: 'animals/Cat-2f54vbV0In.glb', fit: 0.5, kind: 'animal', clip: /Idle|Walk/i },
  horse: { path: 'animals/Horse-D3hAeqeDBE.glb', fit: 1.9, kind: 'animal', clip: /Idle|Gallop|Walk/i },
  chicken: { path: 'animals/Chicken-ineV9pU5VL.glb', fit: 0.55, kind: 'animal', clip: /Idle|Walk/i },
  pig: { path: 'animals/Pig-TNvG3QUFlp.glb', fit: 0.85, kind: 'animal', clip: /Idle/i },
  sheep: { path: 'animals/Sheep-C39AUXUUes.glb', fit: 0.95, kind: 'animal', clip: /Idle/i },
  cow: { path: 'animals/Cow-26zM1outCr.glb', fit: 1.55, kind: 'animal', clip: /Idle|Walk/i },
  bird: { path: 'animals/Bird-gYYC0gYMnw.glb', fit: 0.36, kind: 'bird' },
  pigeon: { path: 'animals/Pigeon-9NGlBTpDEr.glb', fit: 0.4, kind: 'bird', clip: /Idle|Walk/i },
  // Props
  barrel: { path: 'props/Barrel-Eko3cjAMW9.glb', fit: 1.1, kind: 'prop' },
  crate: { path: 'props/Crate-3OEFd1AWfa.glb', fit: 0.95, kind: 'prop' },
  cannon: { path: 'props/Cannon-J15vlPVvKK.glb', fit: 1.5, kind: 'prop', length: true },
  anchor: { path: 'props/Anchor-ejWQny9Gcz.glb', fit: 1.8, kind: 'prop', length: true },
  market_stall: { path: 'props/Market-Stalls-4ZAhRv2tLG.glb', fit: 3.0, kind: 'prop' },
  hut: { path: 'props/Hut-I0IzdnH2iN.glb', fit: 4.0, kind: 'prop' },
  well: { path: 'props/Well-QlqncKYxXb.glb', fit: 2.6, kind: 'prop' },
  cart: { path: 'props/Cart-l7bDe7ak6j.glb', fit: 2.4, kind: 'prop', length: true },
  boat: { path: 'props/Boat-5UEl54KsuC.glb', fit: 4.4, kind: 'prop', length: true },
  treasure_chest: { path: 'props/Chest-with-Gold-haqf9qoiOG.glb', fit: 1.3, kind: 'prop', length: true },
  banner: { path: 'props/Banner-Wall-dQjx8fBjIl.glb', fit: 2.8, kind: 'prop' },
};

const lib = {
  scene: null,
  loaded: false,
  loadingPromise: null,
  outfits: new Map(),
  hair: new Map(),
  fpArm: null,
  textures: new WeakMap(),
  models: new Map(),
  clips: new Map(),          // clip name -> AnimationGroup (library master)
  clipMeta: new Map(),       // clip name -> { duration, frames, targets }
  animRoots: [],             // containers kept alive
  failures: [],
  stats: { outfitCount: 0, hairCount: 0, clipCount: 0, modelCount: 0, instances: 0 },
};

export function assetsLoaded() { return lib.loaded; }
export function getAssetLib() { return lib; }
export function getOutfitContainer(name) { return lib.outfits.get(name) || null; }
export function getModelContainer(key) { return lib.models.get(key) || null; }
export function getHairContainer(gender, style) { return lib.hair.get(`hair_${gender}_${style}`) || null; }
export function getLibraryClip(name) {
  const c = lib.clips.get(name);
  return c || null;
}
export function libraryClipNames() { return [...lib.clips.keys()]; }
export function assetStats() {
  return {
    loaded: lib.loaded,
    outfits: lib.outfits.size,
    hair: lib.hair.size,
    clips: lib.clips.size,
    models: lib.models.size,
    instances: lib.stats.instances,
    failures: lib.failures.slice(0, 6),
  };
}

export async function loadQuaterniusAssets(scene, { onProgress = null } = {}) {
  if (lib.loaded && lib.scene === scene) return lib;
  if (lib.loadingPromise && lib.scene === scene) return lib.loadingPromise;
  lib.scene = scene;
  const report = (pct, label) => { try { onProgress?.(pct, label); } catch { /* ignore */ } };
  lib.loadingPromise = (async () => {
    const jobs = [];
    // Animation libraries first so hero characters can bind as soon as outfits arrive.
    for (const a of ANIMS) {
      jobs.push(loadAnimLibrary(scene, a).catch((err) => { lib.failures.push(`${a}: ${err.message}`); }));
    }
    for (const o of ALL_OUTFITS) {
      jobs.push(loadOutfit(scene, o).catch((err) => { lib.failures.push(`${o}: ${err.message}`); }));
    }
    for (const h of HAIR_ASSETS) {
      jobs.push(loadHair(scene, h).catch((err) => { lib.failures.push(`${h.key}: ${err.message}`); }));
    }
    jobs.push(loadFpArm(scene).catch((err) => { lib.failures.push(`fp_arm: ${err.message}`); }));
    let done = 0;
    const total = ANIMS.length + ALL_OUTFITS.length + HAIR_ASSETS.length + 1;
    await Promise.all(jobs.map((p) => p.then(() => { done++; report(0.15 + 0.55 * (done / total), 'Rigging characters…'); })));
    // Environment models load in parallel; a single missing prop should never stop the game.
    const keys = Object.keys(MODEL_CATALOG);
    let mdone = 0;
    await Promise.all(keys.map((key) => loadModel(scene, key).catch((err) => {
      lib.failures.push(`${key}: ${err.message}`);
    }).finally(() => { mdone++; report(0.7 + 0.3 * (mdone / keys.length), 'Planting islands…'); })));
    dedupeModelMaterials();
    lib.stats.outfitCount = lib.outfits.size;
    lib.stats.hairCount = lib.hair.size;
    lib.stats.clipCount = lib.clips.size;
    lib.stats.modelCount = lib.models.size;
    lib.loaded = lib.outfits.size > 0 || lib.models.size > 0;
    report(1, 'Ready');
    return lib;
  })();
  return lib.loadingPromise;
}

// Strip constant scale tracks and non-root/pelvis translation tracks from a
// loaded UAL group. Every clip carries 65 rotation + 65 position + 65 scale
// channels; retaining only the 67 channels that move the skeleton keeps the
// exact pose/rotation animation while dropping ~2/3 of the master keyframe
// objects (never retargeted, so they can be collected) and ~2/3 of per-frame
// interpolation garbage for live characters.
function stripStaticAnimationChannels(g) {
  const arr = g._targetedAnimations || g.targetedAnimations;
  if (!arr?.length) return;
  for (let i = arr.length - 1; i >= 0; i--) {
    const ta = arr[i];
    const prop = ta.animation?.targetProperty;
    const n = ta.target?.name || '';
    if (prop === 'scaling' || (prop === 'position' && !/^(root|pelvis)$/i.test(n))) arr.splice(i, 1);
  }
}

async function loadAnimLibrary(scene, name) {
  const container = await LoadAssetContainerAsync(`${ROOT}characters/anims/${name}.glb`, scene, { pluginExtension: '.glb' });
  lib.animRoots.push(container);
  for (const g of container.animationGroups || []) {
    stripStaticAnimationChannels(g);
    // Additive/root-motion variants aren't needed: these are the in-place clips.
    const clipName = g.name.replace(/^Armature\|/, '');
    if (!lib.clips.has(clipName) || name === 'ual2') {
      lib.clips.set(clipName, g);
      const frames = g.to - g.from;
      lib.clipMeta.set(clipName, {
        from: g.from, to: g.to, frames,
        fps: g.targetedAnimations?.[0]?.animation?.framePerSecond || 30,
        duration: frames / (g.targetedAnimations?.[0]?.animation?.framePerSecond || 30),
        targets: g.targetedAnimations?.length || 0,
        source: name,
      });
    }
  }
  gStop(container);
}


function gStop(container) {
  for (const g of container.animationGroups || []) {
    try { g.stop(); } catch { /* ignore */ }
  }
}

async function loadOutfit(scene, name) {
  // Native-part recipes are single skinned glTF meshes with one primitive per
  // native atlas; foundry outfits are skinned GLBs authored on the Universal
  // Base Characters mannequin. Both share the 65-bone rig and the tex/ pool.
  const foundry = FOUNDRY_OUTFITS.includes(name);
  const url = foundry ? `${ROOT}characters/foundry/${name}.glb` : `${ROOT}characters/recipes/${name}.gltf`;
  const container = await LoadAssetContainerAsync(url, scene, { pluginExtension: foundry ? '.glb' : '.gltf' });
  lib.outfits.set(name, container);
}

async function loadHair(scene, { key }) {
  const container = await LoadAssetContainerAsync(`${ROOT}characters/accessories/${key}.glb`, scene, { pluginExtension: '.glb' });
  lib.hair.set(key, container);
}

async function loadFpArm(scene) {
  lib.fpArm = await LoadAssetContainerAsync(`${ROOT}characters/accessories/fp_arm.glb`, scene, { pluginExtension: '.glb' });
}

async function loadModel(scene, key) {
  const meta = MODEL_CATALOG[key];
  const ext = meta.path.toLowerCase().endsWith('.gltf') ? '.gltf' : '.glb';
  const container = await LoadAssetContainerAsync(`${ROOT}${meta.path}`, scene, { pluginExtension: ext });
  for (const g of container.animationGroups || []) {
    try { g.stop(); } catch { /* ignore */ }
  }
  lib.models.set(key, container);
  return container;
}

// Share identical PBR materials across catalog containers (e.g. the three
// CommonTree glTFs all reference the same bark/leaf maps, several props share
// the same flat Green). Sharing the material object lets the static town
// merger collapse those pieces into one draw call.
function materialSignature(mat) {
  const tex = (t) => (t ? (t.url || t.name || t.uniqueId || '') : '');
  const col = (c) => (c ? [c.r, c.g, c.b, c.a ?? 1].map((v) => Math.round(v * 1000) / 1000).join(',') : '');
  return [
    mat.getClassName?.(), mat.name, tex(mat.albedoTexture), tex(mat.bumpTexture), tex(mat.metallicTexture),
    col(mat.albedoColor), col(mat.emissiveColor), mat.metallic, mat.roughness, mat.alphaCutoff,
    mat.backFaceCulling, mat.transparencyMode, mat.useAlphaFromAlbedoTexture,
  ].join('|');
}

function dedupeModelMaterials() {
  const canonical = new Map();
  for (const container of lib.models.values()) {
    for (const m of container.meshes || []) {
      const mat = m.material;
      if (!mat) continue;
      const key = materialSignature(mat);
      const existing = canonical.get(key);
      if (existing && existing !== mat) m.material = existing;
      else if (!existing) canonical.set(key, mat);
    }
  }
}

// Shared texture pool: role base-colour variants are generated offline from
// the native Quaternius atlases (tools/build-character-textures.py), and every
// character role shares the same GPU textures and PBR maps.
export function getCharacterTexture(scene, file) {
  let cache = lib.textures.get(scene);
  if (!cache) { cache = new Map(); lib.textures.set(scene, cache); }
  if (cache.has(file)) return cache.get(file);
  const tex = new Texture(`${TEX_ROOT}${file}`, scene, {
    noMipmap: false, invertY: false, samplingMode: Texture.TRILINEAR_SAMPLINGMODE,
  });
  tex.name = file;
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  cache.set(file, tex);
  return tex;
}

function setPbrMaps(mat, maps) {
  try {
    if (maps.albedo) {
      mat.albedoTexture = getCharacterTexture(mat.getScene(), maps.albedo);
      if (mat.albedoColor) mat.albedoColor = Color3.White();
    }
    if (maps.normal) {
      const nt = getCharacterTexture(mat.getScene(), maps.normal);
      if (mat.bumpTexture !== nt) {
        mat.bumpTexture = nt;
        mat.bumpTexture.level = 1;
      }
    }
    if (maps.orm) {
      mat.metallicTexture = getCharacterTexture(mat.getScene(), maps.orm);
      mat.useRoughnessFromMetallicTextureAlpha = false;
      mat.useRoughnessFromMetallicTextureGreen = true;
      mat.useMetallnessFromMetallicTextureBlue = true;
      mat.metallic = maps.metallic ?? 1;
      mat.roughness = maps.roughness ?? 1;
    } else if (!maps.metallicTexture) {
      mat.metallic = maps.metallic ?? 0;
      mat.roughness = maps.roughness ?? 0.8;
    }
    mat.environmentIntensity = maps.env ?? 0.78;
  } catch { /* tolerate NullEngine / stub material cases */ }
}

export function nativeMaterialMaps(matName, role = null, gender = null) {
  const n = matName || '';
  const foundry = /MI_Foundry_([A-Za-z0-9_]+)$/.exec(n);
  if (foundry) {
    const key = foundry[1];
    return {
      albedo: `T_Foundry_${key}_BaseColor.jpg`,
      normal: `T_Foundry_${key}_Normal.jpg`,
      orm: `T_Foundry_${key}_ORM.jpg`,
    };
  }
  if (/Peasant/i.test(n)) {
    return {
      albedo: role ? `T_Peasant_BaseColor_${role}.jpg` : 'T_Peasant_BaseColor.jpg',
      normal: 'T_Peasant_Normal.jpg', orm: 'T_Peasant_ORM.jpg',
    };
  }
  if (/Ranger/i.test(n)) {
    return {
      albedo: role ? `T_Ranger_BaseColor_${role}.jpg` : 'T_Ranger_BaseColor.jpg',
      normal: 'T_Ranger_Normal.jpg', orm: 'T_Ranger_ORM.jpg',
    };
  }
  if (/Superhero/i.test(n)) {
    const female = /Female/i.test(n) || gender === 'female';
    const p = female ? 'f' : 'm';
    return { albedo: `skin_${p}_base.jpg`, normal: `skin_${p}_norm.jpg`, orm: `skin_${p}_orm.jpg`, metallic: 0 };
  }
  if (/Hair_2/i.test(n)) return { albedo: 'hair2_base.jpg', normal: 'hair2_norm.jpg', orm: null, metallic: 0, roughness: 0.82 };
  if (/Hair_1/i.test(n)) return { albedo: 'hair1_base.jpg', normal: 'hair1_norm.jpg', orm: null, metallic: 0, roughness: 0.82 };
  if (/Eyes/i.test(n)) return { albedo: 'eye_base.jpg', normal: 'eye_norm.jpg', orm: null, metallic: 0, roughness: 0.35 };
  return null;
}

export function applyNativeMaterialStyle(materials, { role = null, gender = null } = {}) {
  for (const mat of materials || []) {
    const maps = nativeMaterialMaps(mat?.name, role, gender);
    if (maps) setPbrMaps(mat, maps);
  }
  return materials;
}

// InstancedMesh.receiveShadows is a no-op (Babylon warns on every assignment);
// propagate the flag to the source mesh instead and keep non-instanced meshes
// receiving shadows normally.
function enableReceiveShadows(m) {
  if (!m) return;
  if (m.getClassName?.() === 'InstancedMesh') {
    if (m.sourceMesh) m.sourceMesh.receiveShadows = true;
    return;
  }
  m.receiveShadows = true;
}

// Instantiate one native outfit recipe. Returns a TransformNode wrapper plus
// mesh/skeleton handles; materials share role-styled textures from the pool.
export function instantiateOutfit(scene, outfitName, { name = 'char', role = null, gender = null, cloneMaterials = true } = {}) {
  const container = lib.outfits.get(outfitName);
  if (!container) return null;
  const inst = container.instantiateModelsToScene((n) => `${name}_${n}`, cloneMaterials, { doNotInstantiate: false });
  const root = new TransformNode(`rig_${name}`, scene);
  for (const rn of inst.rootNodes || []) {
    rn.parent = root;
    rn.position.setAll?.(0);
    rn.rotation?.set?.(0, 0, 0);
    rn.scaling?.setAll?.(1);
  }
  const meshes = [];
  const materials = new Set();
  const collect = (n) => {
    if (n.getChildMeshes) for (const m of n.getChildMeshes()) { if (!meshes.includes(m)) meshes.push(m); }
  };
  for (const rn of inst.rootNodes || []) collect(rn);
  for (const m of meshes) {
    m.isPickable = false;
    enableReceiveShadows(m);
    if (m.material) materials.add(m.material);
    if (m.skeleton) m.alwaysSelectAsActiveMesh = false;
  }
  applyNativeMaterialStyle(materials, { role, gender });
  const skeleton = inst.skeletons?.[0] || meshes.find((m) => m.skeleton)?.skeleton || null;
  lib.stats.instances++;
  return { root, meshes, materials, skeleton, inst };
}

// Instantiate a native Universal Base Characters hairstyle/beard accessory.
export function instantiateHair(scene, gender, style, { name = 'hair' } = {}) {
  const key = `hair_${gender}_${style}`;
  const container = lib.hair.get(key);
  if (!container) return null;
  const inst = container.instantiateModelsToScene((n) => `${name}_${n}`, true, { doNotInstantiate: false });
  const root = new TransformNode(`hair_${name}`, scene);
  for (const rn of inst.rootNodes || []) {
    rn.parent = root;
    rn.position.setAll?.(0);
    rn.rotation?.set?.(0, 0, 0);
    rn.scaling?.setAll?.(1);
  }
  const meshes = [];
  const materials = new Set();
  for (const rn of inst.rootNodes || []) {
    if (rn.getTotalVertices?.()) meshes.push(rn);
    for (const m of rn.getChildMeshes?.() || []) if (m.getTotalVertices?.()) meshes.push(m);
  }
  for (const m of meshes) {
    m.isPickable = false;
    enableReceiveShadows(m);
    if (m.material) materials.add(m.material);
  }
  applyNativeMaterialStyle(materials, { gender });
  return { root, meshes, materials, inst };
}

// Instantiate the rigid native Quaternius first-person forearm/bracer/hand.
export function instantiateFpArm(scene, { name = 'fpArm' } = {}) {
  const container = lib.fpArm;
  if (!container) return null;
  const inst = container.instantiateModelsToScene((n) => `${name}_${n}`, true, { doNotInstantiate: false });
  const root = new TransformNode(`fp_arm_${name}`, scene);
  for (const rn of inst.rootNodes || []) {
    rn.parent = root;
    rn.position.setAll?.(0);
    rn.rotation?.set?.(0, 0, 0);
    rn.scaling?.setAll?.(1);
  }
  const meshes = [];
  const materials = new Set();
  for (const rn of inst.rootNodes || []) {
    if (rn.getTotalVertices?.()) meshes.push(rn);
    for (const m of rn.getChildMeshes?.() || []) if (m.getTotalVertices?.()) meshes.push(m);
  }
  for (const m of meshes) {
    m.isPickable = false;
    enableReceiveShadows(m);
    if (m.material) materials.add(m.material);
  }
  applyNativeMaterialStyle(materials, { role: 'captain', gender: 'male' });
  return { root, meshes, materials, inst };
}

function rn0HasSkeleton(m) { return !!m.skeleton; }

// Instantiate a catalog model, normalised to a target height and ground aligned.
export function instantiateModel(scene, key, { name = null, scale = 1, fit = null, yaw = 0 } = {}) {
  const meta = MODEL_CATALOG[key];
  const container = lib.models.get(key);
  if (!container) return null;
  try {
    const nm = name || key;
    const inst = container.instantiateModelsToScene((n) => `${nm}_${n}`, false, { doNotInstantiate: false });
    const root = new TransformNode(`model_${nm}`, scene);
    for (const rn of inst.rootNodes || []) rn.parent = root;
    const meshes = [];
    for (const rn of inst.rootNodes || []) {
      for (const m of rn.getChildMeshes?.() || []) if (!meshes.includes(m)) meshes.push(m);
    }
    // Static (non-skinned) Quaternius models arrive as InstancedMesh nodes;
    // turn them into regular shared-geometry clones so the town merger can
    // collapse them by material into a handful of draw calls.
    if (!(inst.skeletons || []).length) {
      for (let i = 0; i < meshes.length; i++) {
        const m = meshes[i];
        if (m.getClassName?.() !== 'InstancedMesh' || !m.sourceMesh) continue;
        try {
          const clone = m.sourceMesh.clone(`${m.name}_m`);
          if (!clone) continue;
          clone.parent = m.parent;
          clone.position.copyFrom(m.position);
          if (m.rotationQuaternion) { clone.rotationQuaternion = m.rotationQuaternion.clone(); }
          else clone.rotation.copyFrom(m.rotation);
          clone.scaling.copyFrom(m.scaling);
          m.dispose();
          meshes[i] = clone;
        } catch { /* keep the instance */ }
      }
    }
    for (const m of meshes) { m.isPickable = false; enableReceiveShadows(m); }
    const target = fit ?? meta.fit ?? 1;
    const scaleFactor = normalizeRoot(root, meshes, target, !!meta.length) * scale;
    root.rotation.y = yaw;
    root.metadata = { catalogKey: key, kind: meta.kind, normalized: true };
    const groups = inst.animationGroups || [];
    lib.stats.instances++;
    return { root, meshes, animationGroups: groups, skeletons: inst.skeletons || [], meta, dispose: () => disposeModelInstance(root, groups, inst.skeletons) };
  } catch (err) {
    lib.failures.push(`instantiate ${key}: ${err.message}`);
    return null;
  }
}

export function disposeModelInstance(root, groups, skeletons) {
  try { for (const g of groups || []) { g.stop(); g.dispose(); } } catch { /* ignore */ }
  try { for (const s of skeletons || []) s.dispose(); } catch { /* ignore */ }
  try { root.dispose(false, false); } catch { /* ignore */ }
}

function normalizeRoot(root, meshes, target, useLength = false) {
  let min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
  let found = false;
  for (const m of meshes) {
    try {
      m.computeWorldMatrix(true);
      const bi = m.getBoundingInfo?.();
      if (!bi) continue;
      const bb = bi.boundingBox;
      const mn = bb.minimumWorld, mx = bb.maximumWorld;
      // Before root scaling (root at identity), world == normalized local-ish.
      min = Vector3.Minimize(min, mn); max = Vector3.Maximize(max, mx); found = true;
    } catch { /* ignore */ }
  }
  if (!found) return 1;
  const size = max.subtract(min);
  const measured = useLength ? Math.max(size.x, size.z) : size.y;
  const s = measured > 1e-5 ? target / measured : 1;
  root.scaling.setAll(s);
  // Recompute after scaling to ground the model at local y=0.
  root.computeWorldMatrix(true);
  let bottom = Infinity;
  for (const m of meshes) {
    try {
      m.computeWorldMatrix(true);
      const bb = m.getBoundingInfo?.()?.boundingBox;
      if (bb) bottom = Math.min(bottom, bb.minimumWorld.y);
    } catch { /* ignore */ }
  }
  if (Number.isFinite(bottom) && bottom !== 0) root.position.y -= bottom;
  return s;
}

// Pick a named clip from an instantiated model's own animation groups and play it.
export function playModelClip(inst, pattern, { loop = true, speed = 1 } = {}) {
  if (!inst?.animationGroups?.length) return null;
  const re = pattern instanceof RegExp ? pattern : new RegExp(pattern, 'i');
  const g = inst.animationGroups.find((x) => re.test(x.name)) || inst.animationGroups[0];
  if (!g) return null;
  for (const other of inst.animationGroups) if (other !== g) { try { other.stop(); } catch { /* ignore */ } }
  try { g.start(loop, speed, g.from, g.to, false); } catch { /* ignore */ }
  return g;
}

// Retarget a library clip by bone name onto a specific character skeleton.
export function retargetClip(scene, clipName, boneMap, namePrefix = 'c') {
  const master = lib.clips.get(clipName);
  if (!master) return null;
  let missing = 0, mapped = 0;
  const cloned = new AnimationGroup(`${namePrefix}_${clipName}`, scene, master.weight, master.playOrder);
  cloned.from = master.from;
  cloned.to = master.to;
  cloned.speedRatio = master.speedRatio;
  cloned.loopAnimation = master.loopAnimation;
  cloned.enableBlending = master.enableBlending;
  cloned.blendingSpeed = master.blendingSpeed;
  for (const ta of master.targetedAnimations) {
    const n = ta.target?.name || '';
    const entry = boneMap.get(n);
    const node = entry?.getTransformNode ? (entry.getTransformNode() || entry) : entry;
    if (node) {
      const prop = ta.animation?.targetProperty;
      // 65-bone UAL clips carry translation + rotation + scale for every bone
      // (195 animatables/character). Scale is constant and only root/pelvis
      // translation carries body motion; skipping the other 127 constant tracks
      // preserves the skeletal pose/animation while cutting keyframe GC ~3x.
      if (prop === 'scaling') continue;
      if (prop === 'position' && !/^(root|pelvis)$/i.test(n)) continue;
      mapped++;
      cloned.addTargetedAnimation(ta.animation, node);
    } else {
      missing++;
    }
  }
  if (!mapped) { try { cloned.dispose(); } catch { /* ignore */ } return null; }
  cloned.metadata = { ...(master.metadata || {}), clipName, mapped, missing };
  return cloned;
}

export function disposeAssetLibrary() {
  for (const c of lib.animRoots) { try { c.dispose(); } catch { /* ignore */ } }
  lib.animRoots = [];
  for (const c of lib.outfits.values()) { try { c.dispose(); } catch { /* ignore */ } }
  lib.outfits.clear();
  for (const c of lib.hair.values()) { try { c.dispose(); } catch { /* ignore */ } }
  lib.hair.clear();
  try { lib.fpArm?.dispose(); } catch { /* ignore */ }
  lib.fpArm = null;
  lib.textures = new WeakMap();
  for (const c of lib.models.values()) { try { c.dispose(); } catch { /* ignore */ } }
  lib.models.clear();
  lib.clips.clear();
  lib.clipMeta.clear();
  lib.loaded = false;
  lib.loadingPromise = null;
}

export { AnimationGroup, Quaternion, Matrix };
