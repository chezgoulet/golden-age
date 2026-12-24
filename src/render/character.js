// Characters: Quaternius CC0 Modular Character Outfits native part recipes
// (Peasant/Ranger Body, Arms, Bracers, Legs, Boots/Kneepads, Belts, Hoods,
// Pauldrons) + Universal Base Characters bodies and hairstyles, with
// role-styled native atlas textures shared from assets.js. Held weapons attach
// to the right hand or to the first-person camera rig; a minimal unclothed
// fallback body exists only for quality-low / no-WebGL2 machines.
import {
  MeshBuilder, Color3, Vector3, Quaternion, Matrix, TransformNode, Mesh,
} from '@babylonjs/core';
import { Mat } from './materials.js';
import {
  assetsLoaded, getOutfitContainer, instantiateOutfit, instantiateHair, instantiateFpArm, retargetClip, getLibraryClip, libraryClipNames,
} from './assets.js';
import charStyles from '../data/character_styles.json';
import garmentRecipes from '../data/garment_recipes.json';
import { buildWeaponMesh } from './weapons.js';
import { ITEM_BY_ID } from '../sim/content.js';

// Role palettes and native-part recipes come from a single data table shared
// with tools/build-character-textures.py (per-role palette / pattern / wear).
export const PALETTES = Object.fromEntries(
  Object.entries(charStyles.roles).map(([kind, spec]) => [kind, { ...spec.palette }]),
);

export const ROLE_CFG = Object.fromEntries(
  Object.entries(charStyles.roles).map(([kind, spec]) => [kind, {
    outfit: spec.recipe,
    outfitF: spec.recipeF || spec.recipe,
    nativeRecipe: spec.recipe,
    nativeRecipeF: spec.recipeF || spec.recipe,
    foundryRecipe: spec.foundryRecipe || null,
    foundryRecipeF: spec.foundryRecipeF || spec.foundryRecipe || null,
    female: !!spec.female,
    hair: spec.hair || null,
    hairF: spec.hairF || spec.hair || null,
    beard: !!spec.beard,
    gear: spec.gear || [],
    scale: spec.scale || 1,
    // Period hats/coats/gowns/aprons are not generated procedurally; native
    // parts, hair and texture styling carry every role.
    hat: null,
    regalia: [],
  }]),
);

// State machine table. Each state maps to a Quaternius Universal Animation clip.
export const ANIM_STATES = {
  idle: { clip: 'Idle_Loop', loop: true, speed: 1 },
  walk: { clip: 'Walk_Loop', loop: true, speed: 1.05 },
  run: { clip: 'Jog_Fwd_Loop', loop: true, speed: 1.1 },
  sprint: { clip: 'Sprint_Loop', loop: true, speed: 1.12 },
  talk: { clip: 'Idle_Talking_Loop', loop: true, speed: 1 },
  sit: { clip: 'Sitting_Idle_Loop', loop: true, speed: 1 },
  sitTalk: { clip: 'Sitting_Talking_Loop', loop: true, speed: 1 },
  crouch: { clip: 'Crouch_Idle_Loop', loop: true, speed: 1 },
  crouchWalk: { clip: 'Crouch_Fwd_Loop', loop: true, speed: 1 },
  swordIdle: { clip: 'Sword_Idle', loop: true, speed: 1 },
  swordDraw: { clip: 'Interact', loop: false, next: 'swordIdle', duration: 0.6 },
  swordAttack: { clip: 'Sword_Regular_A', loop: false, next: 'swordIdle', duration: 0.55, speed: 1.35 },
  swordAttackB: { clip: 'Sword_Regular_B', loop: false, next: 'swordIdle', duration: 0.55, speed: 1.35 },
  swordAttackC: { clip: 'Sword_Regular_C', loop: false, next: 'swordIdle', duration: 0.55, speed: 1.35 },
  swordHeavy: { clip: 'Sword_Heavy_Combo', loop: false, next: 'swordIdle', duration: 0.85, speed: 1.2 },
  swordCombo: { clip: 'Sword_Regular_Combo', loop: false, next: 'swordIdle', duration: 1.0, speed: 1.15 },
  parry: { clip: 'Sword_Block', loop: false, next: 'swordIdle', duration: 0.45, speed: 1.3 },
  block: { clip: 'Sword_Block', loop: true, speed: 1 },
  feint: { clip: 'Sword_Regular_A_Rec', loop: false, next: 'swordIdle', duration: 0.35 },
  hit: { clip: 'Hit_Chest', loop: false, next: 'idle', duration: 0.55 },
  hitHead: { clip: 'Hit_Head', loop: false, next: 'idle', duration: 0.55 },
  death: { clip: 'Death01', loop: false, next: null, duration: 1.6, hold: true },
  pistolIdle: { clip: 'Pistol_Idle_Loop', loop: true, speed: 1 },
  pistolAim: { clip: 'Pistol_Aim_Neutral', loop: true, speed: 1 },
  pistolFire: { clip: 'Pistol_Shoot', loop: false, next: 'pistolIdle', duration: 0.65, speed: 1.25 },
  pistolReload: { clip: 'Pistol_Reload', loop: false, next: 'pistolIdle', duration: 1.7, speed: 1.1 },
  dodge: { clip: 'Roll', loop: false, next: 'swordIdle', duration: 0.7, speed: 1.25 },
  kick: { clip: 'Punch_Jab', loop: false, next: 'swordIdle', duration: 0.45, speed: 1.3 },
  dance: { clip: 'Dance_Loop', loop: true, speed: 1 },
  cheer: { clip: 'Yes', loop: false, next: 'idle', duration: 0.8 },
  pickUp: { clip: 'PickUp_Table', loop: false, next: 'idle', duration: 0.8 },
  workChop: { clip: 'TreeChopping_Loop', loop: true, speed: 0.9 },
  workHarvest: { clip: 'Farm_Harvest', loop: true, speed: 0.85 },
  workPlant: { clip: 'Farm_PlantSeed', loop: true, speed: 0.8 },
  workFix: { clip: 'Fixing_Kneeling', loop: true, speed: 0.8 },
  workCarry: { clip: 'Walk_Carry_Loop', loop: true, speed: 0.9 },
  workTorch: { clip: 'Idle_Torch_Loop', loop: true, speed: 0.9 },
  workLantern: { clip: 'Idle_Lantern_Loop', loop: true, speed: 0.9 },
  workPush: { clip: 'Push_Loop', loop: true, speed: 0.8 },
  armsFolded: { clip: 'Idle_FoldArms_Loop', loop: true, speed: 0.9 },
  railLean: { clip: 'Idle_Rail_Loop', loop: true, speed: 0.9 },
  drink: { clip: 'Consume', loop: false, next: 'idle', duration: 0.9 },
  swim: { clip: 'Swim_Fwd_Loop', loop: true, speed: 0.9 },
  sitTalkCrew: { clip: 'Sitting_Talking_Loop', loop: true, speed: 1 },
};

const RIG_SEQ = { n: 0 };

export function roleConfig(kind, female) {
  const base = ROLE_CFG[kind] || ROLE_CFG.sailor;
  const pal = { ...(PALETTES[kind] || PALETTES.captain) };
  const isFemale = female ?? !!base.female;
  const foundry = isFemale ? (base.foundryRecipeF || base.foundryRecipe) : base.foundryRecipe;
  const outfit = foundry || (isFemale ? (base.outfitF || base.outfit) : base.outfit);
  const hair = isFemale ? (base.hairF || base.hair) : base.hair;
  const nativeRecipe = isFemale ? (base.nativeRecipeF || base.nativeRecipe || base.outfitF || base.outfit) : (base.nativeRecipe || base.outfit);
  return { ...base, outfit, hair, pal, female: isFemale, foundry: !!foundry, nativeRecipe };
}

// ---------------------------------------------------------------------------
// Rigged character (Quaternius outfit + UAL animation state machine)
// ---------------------------------------------------------------------------
function createRiggedCharacter(scene, opts, cfg) {
  const { kind = 'captain', name = 'figure', color = null, scale = 1, static: isStatic = false, lod = null } = opts;
  const minimal = !!opts.minimalGear;
  const uid = `r${++RIG_SEQ.n}_${name}`;
  const palette = { ...cfg.pal };
  if (color) palette.coat = color;
  const outfit = opts.outfit || cfg.outfit;
  if (!getOutfitContainer(outfit)) return null;
  const gender = cfg.female ? 'female' : 'male';
  const colorKey = color ? String(color).toLowerCase() : null;
  const texRole = colorKey && charStyles.overrides?.[colorKey]
    ? `tint_${colorKey.replace('#', '')}`
    : kind;
  const inst = instantiateOutfit(scene, outfit, { name: uid, role: texRole, gender, cloneMaterials: true });
  if (!inst || !inst.skeleton) return null;

  // Outer rig root is the gameplay handle (+Z facing forward, matching existing
  // atan2(dx,dz) rotations). The imported model faces -Z, so wrap it in an
  // inner node turned 180 degrees.
  const root = new TransformNode(`char_${name}_${uid}`, scene);
  root.metadata = { noMerge: true, character: true };
  const modelRoot = new TransformNode(`charModel_${name}_${uid}`, scene);
  modelRoot.parent = root;
  // The imported Quaternius model faces -Z; turn it so the rig root faces +Z
  // (matching atan2(dx,dz) heading).
  modelRoot.rotation.y = Math.PI;
  inst.root.parent = modelRoot;
  inst.root.position.set(0, 0, 0);
  inst.root.rotation.set(0, 0, 0);
  inst.root.scaling.setAll(1);
  root.scaling.setAll(scale * (cfg.scale || 1) * (opts.scaleMul || 1));

  const skeleton = inst.skeleton;
  const boneMap = new Map(skeleton.bones.map((b) => [b.name, b]));
  const boneNode = (n) => {
    const b = boneMap.get(n);
    return b ? (b.getTransformNode ? (b.getTransformNode() || b) : b) : null;
  };
  const restPosCache = new Map();
  function restPos(name) {
    if (restPosCache.has(name)) return restPosCache.get(name).clone();
    const tn = boneNode(name);
    root.computeWorldMatrix(true);
    if (tn) tn.computeWorldMatrix(true);
    const rootInv = Matrix.Invert(root.getWorldMatrix());
    const p = tn ? Vector3.TransformCoordinates(Vector3.Zero(), tn.getWorldMatrix().multiply(rootInv)) : new Vector3(0, 1, 0);
    restPosCache.set(name, p);
    return p.clone();
  }

  // Attach a node to a bone using a desired rig-root-space transform.
  function attachToBone(node, boneName, posRoot, quatRoot = Quaternion.Identity(), scaleRoot = 1) {
    const tn = boneNode(boneName);
    if (!tn) return false;
    root.computeWorldMatrix(true);
    tn.computeWorldMatrix(true);
    const desiredRoot = Matrix.Compose(new Vector3(scaleRoot, scaleRoot, scaleRoot), quatRoot, posRoot);
    const desiredWorld = desiredRoot.multiply(root.getWorldMatrix());
    const local = desiredWorld.multiply(Matrix.Invert(tn.getWorldMatrix()));
    node.parent = tn;
    if (!node.rotationQuaternion) node.rotationQuaternion = Quaternion.Identity();
    local.decompose(node.scaling, node.rotationQuaternion, node.position);
    if (node.getTotalVertices && !node.metadata?.weapon) node.metadata = { ...(node.metadata || {}), gear: true };
    return true;
  }
  // Re-orient a held weapon relative to the hand's *current* animated pose so
  // its rest orientation in view is exactly the desired root-space pose (blade
  // or barrel rising forward), while it keeps following the hand in swings.
  function reattachHeld(node, slot) {
    const tn = boneNode('hand_r');
    if (!tn || !node) return;
    root.computeWorldMatrix(true);
    tn.computeWorldMatrix(true);
    const handWorld = tn.getWorldMatrix().clone();
    const handPos = Vector3.TransformCoordinates(Vector3.Zero(), handWorld);
    const q = slot === 'sword'
      ? Quaternion.RotationYawPitchRoll(0.18, -1.22, 0.08)
      : Quaternion.RotationYawPitchRoll(0.06, -1.08, -0.05);
    const desiredWorld = Matrix.Compose(new Vector3(1, 1, 1), q, handPos);
    const local = desiredWorld.multiply(Matrix.Invert(handWorld));
    node.parent = tn;
    if (!node.rotationQuaternion) node.rotationQuaternion = Quaternion.Identity();
    local.decompose(node.scaling, node.rotationQuaternion, node.position);
  }

  // ---- Small belt-gear materials (weapons and belt props only) ----
  const gMats = {
    trim: mat(scene, `trim_${palette.trim}`, palette.trim || '#d9b454', 0.45),
    leather: mat(scene, `leather_${kind}_${uid}`, palette.leather || '#5a3a24', 0.06),
    darkLeather: mat(scene, `dleather_${kind}_${uid}`, '#20140d', 0.05),
    steel: mat(scene, `csteel_${uid}`, '#c9ced6', 0.85),
    gold: mat(scene, `cgold_${uid}`, palette.trim || '#d9b454', 0.7),
  };
  for (const m of [gMats.trim, gMats.gold, gMats.steel]) { m.metallic = 0.65; m.roughness = 0.33; m.environmentIntensity = 0.8; }

  const gearRoot = new TransformNode(`gear_${uid}`, scene);
  const addMesh = (mesh, parent, p = null, r = null) => {
    if (p) mesh.position.set(p[0], p[1], p[2]);
    if (r) mesh.rotation.set(r[0], r[1], r[2]);
    mesh.parent = parent;
    mesh.isPickable = false;
    mesh.metadata = { ...(mesh.metadata || {}), gear: true };
    return mesh;
  };

  // ---- Native Universal Base Characters hair / beard attached to Head ----
  const headRest = restPos('Head');
  const hairGender = cfg.female ? 'female' : 'male';
  const yawPi = Quaternion.RotationAxis(new Vector3(0, 1, 0), Math.PI);
  function addHair(style) {
    if (!style) return null;
    const h = instantiateHair(scene, hairGender, style, { name: uid });
    if (!h) return null;
    h.root.metadata = { ...(h.root.metadata || {}), noMerge: true, hair: true };
    for (const m of h.meshes) m.metadata = { ...(m.metadata || {}), noMerge: true, hair: true };
    // Hair GLBs are authored in model rest space (facing -Z), like the outfit
    // mesh under modelRoot; rotate into the gameplay +Z root frame and follow Head.
    attachToBone(h.root, 'Head', Vector3.Zero(), yawPi, 1);
    return h.root;
  }
  const hairStyle = opts.hair !== undefined ? opts.hair : cfg.hair;
  const hairNode = addHair(hairStyle);
  const beardNode = (!cfg.female && cfg.beard) ? addHair('beard') : null;
  const hatNode = null;
  const regaliaNode = null;
  const pelvisRest = restPos('pelvis');
  const spineRest = restPos('spine_03');

  // ---- Belt gear: scabbard, holster, pouch ----
  const gearList = cfg.gear || [];
  let scabbard = null;
  if (gearList.includes('scabbard') && !minimal) {
    scabbard = new TransformNode(`scabbard_${uid}`, scene);
    const sheath = MeshBuilder.CreateCylinder('sheath', { height: 0.7, diameterTop: 0.05, diameterBottom: 0.028, tessellation: 7 }, scene);
    sheath.material = gMats.darkLeather; addMesh(sheath, scabbard, [0, 0, 0]);
    const chape = MeshBuilder.CreateCylinder('sheathTip', { height: 0.06, diameterTop: 0.034, diameterBottom: 0.018, tessellation: 7 }, scene);
    chape.material = gMats.gold; addMesh(chape, scabbard, [0, -0.37, 0]);
    const throat = MeshBuilder.CreateCylinder('sheathThroat', { height: 0.055, diameterTop: 0.06, diameterBottom: 0.055, tessellation: 7 }, scene);
    throat.material = gMats.gold; addMesh(throat, scabbard, [0, 0.32, 0]);
    attachToBone(scabbard, 'pelvis', pelvisRest.add(new Vector3(-0.215, -0.13, -0.03)), Quaternion.RotationAxis(new Vector3(1, 0, 0), -0.36), 1);
  }
  if ((gearList.includes('holster') || gearList.includes('musket_sling')) && !minimal) {
    const holster = new TransformNode(`holster_${uid}`, scene);
    const pouch = MeshBuilder.CreateCylinder('holsterBody', { height: 0.125, diameterTop: 0.062, diameterBottom: 0.05, tessellation: 7 }, scene);
    pouch.material = gMats.darkLeather; addMesh(pouch, holster, [0, 0, 0]);
    const flap = MeshBuilder.CreateCylinder('holsterFlap', { height: 0.04, diameterTop: 0.072, diameterBottom: 0.066, tessellation: 7 }, scene);
    flap.material = gMats.leather; addMesh(flap, holster, [0, 0.045, 0.004]);
    const stud = MeshBuilder.CreateSphere('holsterStud', { diameter: 0.022, segments: 5 }, scene);
    stud.material = gMats.gold; addMesh(stud, holster, [0, 0.005, 0.038]);
    attachToBone(holster, 'pelvis', pelvisRest.add(new Vector3(0.185, -0.01, 0.055)), Quaternion.RotationAxis(new Vector3(1, 0, 0), 0.1), 1);
  }
  if (gearList.includes('pouch') && !minimal) {
    const pouch = MeshBuilder.CreateBox('beltPouch', { width: 0.085, height: 0.09, depth: 0.048 }, scene);
    pouch.material = gMats.leather;
    attachToBone(pouch, 'pelvis', pelvisRest.add(new Vector3(0.115, 0.005, 0.13)), Quaternion.Identity(), 1);
    const buckle = MeshBuilder.CreateSphere('pouchStud', { diameter: 0.022, segments: 5 }, scene);
    buckle.material = gMats.gold;
    attachToBone(buckle, 'pelvis', pelvisRest.add(new Vector3(0.115, 0.015, 0.16)), Quaternion.Identity(), 1);
  }
  if (gearList.includes('bottle') && !minimal) {
    const bottle = MeshBuilder.CreateCylinder('bottleGear', { height: 0.19, diameter: 0.055, tessellation: 8 }, scene);
    bottle.material = mat(scene, `bottle_${uid}`, '#3f5a3c', 0.35);
    attachToBone(bottle, 'pelvis', pelvisRest.add(new Vector3(0.2, -0.06, 0.08)), Quaternion.RotationAxis(new Vector3(1, 0, 0), 0.2), 1);
  }
  if (gearList.includes('tankard') && !minimal) {
    const tank = MeshBuilder.CreateCylinder('tankard', { height: 0.115, diameter: 0.078, tessellation: 8 }, scene);
    tank.material = mat(scene, `tank_${uid}`, '#8d8a82', 0.45);
    attachToBone(tank, 'pelvis', pelvisRest.add(new Vector3(-0.18, 0.0, 0.1)), Quaternion.Identity(), 1);
  }
  if (gearList.includes('hammer') && !minimal) {
    const hammer = new TransformNode(`hammer_${uid}`, scene);
    const haft = MeshBuilder.CreateCylinder('hammerHaft', { height: 0.30, diameter: 0.022, tessellation: 6 }, scene);
    haft.material = gMats.leather; addMesh(haft, hammer);
    const head = MeshBuilder.CreateBox('hammerHead', { width: 0.09, height: 0.045, depth: 0.05 }, scene);
    head.material = gMats.steel; addMesh(head, hammer, [0, 0.14, 0]);
    attachToBone(hammer, 'pelvis', pelvisRest.add(new Vector3(0.21, -0.17, 0.04)), Quaternion.RotationAxis(new Vector3(0, 0, 1), 0.3), 1);
  }
  if (gearList.includes('cross') && !minimal) {
    const crossV = MeshBuilder.CreateBox('crossV', { width: 0.026, height: 0.15, depth: 0.018 }, scene);
    crossV.material = gMats.gold; attachToBone(crossV, 'spine_03', restPos('spine_03').add(new Vector3(0, -0.08, 0.14)), Quaternion.Identity(), 1);
    const crossH = MeshBuilder.CreateBox('crossH', { width: 0.09, height: 0.026, depth: 0.018 }, scene);
    crossH.material = gMats.gold; attachToBone(crossH, 'spine_03', restPos('spine_03').add(new Vector3(0, -0.04, 0.14)), Quaternion.Identity(), 1);
  }

  // ---- Held weapon nodes on the right hand ----
  const handRest = restPos('hand_r');
  // Rest-pose orientation: blade/barrel pointing up, canted forward. Tuned so
  // that the arm-down idle pose carries a sword low at the side / pistol muzzle up.
  const heldQuat = Quaternion.RotationYawPitchRoll(0.0, 1.15, 0.35);
  const weaponNodes = { sword: null, firearm: null };
  const weaponIds = { sword: 'cutlass', firearm: 'flintlock_pistol' };
  const activeWeapons = { type: null, node: null };
  let pendingReattach = null;
  function makeHeldNode(slot, itemId) {
    if (weaponNodes[slot]) { try { weaponNodes[slot].dispose(false, false); } catch { /* ignore */ } }
    const id = itemId || (slot === 'sword' ? 'cutlass' : 'flintlock_pistol');
    const w = buildWeaponMesh(scene, id, { namePrefix: `${uid}_${slot}` });
    w.setEnabled(false);
    attachToBone(w, 'hand_r', handRest.clone().add(new Vector3(0, 0.02, 0.02)), heldQuat, 1);
    reattachHeld(w, slot);
    weaponNodes[slot] = w;
    weaponIds[slot] = id;
    return w;
  }
  if (!minimal && cfg.gear?.includes('scabbard')) makeHeldNode('sword', 'cutlass');
  if (!minimal && (cfg.gear?.includes('holster') || cfg.gear?.includes('musket_sling'))) makeHeldNode('firearm', 'flintlock_pistol');

  // Consolidate period-gear meshes per bone & material: one draw per material
  // on each bone instead of a dozen tiny buttons, flaps and trim strips.
  (function consolidateGear() {
    try {
      root.computeWorldMatrix(true);
      const boneSet = new Set();
      for (const n of [boneNode('Head'), boneNode('neck_01'), boneNode('spine_01'), boneNode('spine_02'), boneNode('spine_03'), boneNode('pelvis'),
        boneNode('upperarm_l'), boneNode('upperarm_r'), boneNode('lowerarm_l'), boneNode('lowerarm_r'), boneNode('hand_l'), boneNode('hand_r')]) if (n) boneSet.add(n);
      const excluded = new Set();
      for (const n of [scabbard, weaponNodes.sword, weaponNodes.firearm]) if (n) { excluded.add(n); for (const m of n.getChildMeshes?.() || []) excluded.add(m); }
      const meshes = [];
      const walk = (node) => { for (const ch of node.getChildren?.() || []) { if (ch.getTotalVertices?.() && ch.metadata?.gear) meshes.push(ch); walk(ch); } };
      walk(root);
      const groups = new Map();
      for (const m of meshes) {
        if (excluded.has(m) || m.skeleton) continue;
        let anc = m.parent, bone = null;
        while (anc && anc !== root) { if (boneSet.has(anc)) { bone = anc; break; } anc = anc.parent; }
        if (!bone) continue;
        const key = `${bone.uniqueId || bone.name}|${m.material?.name || m.material?.uniqueId || 'm'}`;
        if (!groups.has(key)) groups.set(key, { bone, list: [] });
        groups.get(key).list.push(m);
      }
      for (const { bone, list } of groups.values()) {
        if (list.length < 2) continue;
        try {
          const merged = Mesh.MergeMeshes(list, true, true, undefined, false, false);
          if (!merged) continue;
          merged.material = list[0].material;
          bone.computeWorldMatrix(true);
          const inv = Matrix.Invert(bone.getWorldMatrix());
          merged.parent = bone;
          if (!merged.rotationQuaternion) merged.rotationQuaternion = Quaternion.Identity();
          inv.decompose(merged.scaling, merged.rotationQuaternion, merged.position);
          merged.isPickable = false;
          merged.metadata = { gear: true, noMerge: true };
        } catch { /* keep separate meshes if merge fails */ }
      }
    } catch { /* non-fatal */ }
  })();

  // ---- Animation state machine ----
  const groups = new Map();
  let currentGroup = null;
  let currentClip = null;
  let state = 'idle';
  let baseState = 'idle';
  let autoLocomotion = true;
  let returnState = 'idle';
  let oneShotTimer = 0;
  let actionSeq = 0;
  let t = 0;
  let talkingAmt = 0;
  let activeSpeed = 1;
  let useLodPose = false;
  let animPaused = false;
  const clipNames = new Set(libraryClipNames());

  function clipFor(stateName) {
    const def = ANIM_STATES[stateName] || ANIM_STATES.idle;
    if (clipNames.has(def.clip)) return def.clip;
    if (clipNames.has('Idle_Loop')) return 'Idle_Loop';
    return null;
  }
  function getGroupFor(stateName) {
    const clip = clipFor(stateName);
    if (!clip) return null;
    if (groups.has(clip)) return groups.get(clip);
    const g = retargetClip(scene, clip, boneMap, uid);
    if (g) {
      g.enableBlending = false;
      groups.set(clip, g);
    }
    return g;
  }
  function stopCurrent() {
    if (currentGroup) { try { currentGroup.stop(); } catch { /* ignore */ } }
  }
  function startState(name, { force = false, speed = null, next = null, base = false } = {}) {
    const def = ANIM_STATES[name] || ANIM_STATES.idle;
    if (base) baseState = name;
    if (!force && state === name && currentGroup) return;
    const g = getGroupFor(name);
    if (!g) return;
    stopCurrent();
    state = name;
    currentGroup = g;
    currentClip = clipFor(name);
    activeSpeed = (speed ?? 1) * (def.speed || 1);
    if (!animPaused) {
      try { g.start(!!def.loop, activeSpeed, g.from, g.to, false); } catch { /* ignore */ }
    } else {
      // Keep the group dormant while offscreen; resume via play() later.
      g.loopAnimation = !!def.loop;
      g.speedRatio = activeSpeed;
    }
    if (!def.loop) {
      const dur = def.duration ?? (getLibraryClip(currentClip) ? Math.max(0.25, (g.to - g.from) / 60) : 0.6);
      oneShotTimer = dur / Math.max(0.3, activeSpeed);
      returnState = next ?? def.next ?? baseState ?? 'idle';
    } else {
      oneShotTimer = 0;
    }
  }
  function setCombatStance(type) {
    autoLocomotion = false;
    const desired = type === 'sword' ? 'swordIdle' : type === 'firearm' ? 'pistolIdle' : 'idle';
    baseState = desired;
    startState(desired, { force: true, base: true });
  }
  function setIdleMode() {
    autoLocomotion = true;
    baseState = 'idle';
    startState('idle', { force: true, base: true });
  }
  function setBaseState(name, { speed = null } = {}) {
    autoLocomotion = false;
    baseState = name;
    startState(name, { force: true, base: true, speed });
  }
  function playAction(action) {
    let name = action;
    if (action === 'swordAttack') {
      name = ['swordAttack', 'swordAttackB', 'swordAttackC'][actionSeq % 3];
      actionSeq++;
      autoLocomotion = false;
      baseState = 'swordIdle';
    } else if (['swordHeavy', 'swordCombo', 'parry', 'feint', 'block', 'dodge', 'kick', 'pistolFire', 'pistolReload', 'hit', 'hitHead', 'cheer', 'pickUp', 'drink'].includes(action)) {
      if (!autoLocomotion && !baseState) baseState = 'idle';
    }
    const def = ANIM_STATES[name] || ANIM_STATES.idle;
    const next = def.next ? (['swordIdle', 'pistolIdle'].includes(def.next) ? (baseState === 'pistolIdle' ? 'pistolIdle' : 'swordIdle') : def.next) : baseState;
    startState(name, { force: true, next });
    return name;
  }
  function equipWeapon(slot, itemId) {
    if (slot !== 'sword' && slot !== 'firearm') return;
    makeHeldNode(slot, itemId || (slot === 'sword' ? 'cutlass' : 'flintlock_pistol'));
    if (activeWeapons.type === slot) {
      activeWeapons.node = weaponNodes[slot];
      if (activeWeapons.node) { activeWeapons.node.setEnabled(true); pendingReattach = slot; }
      setCombatStance(slot);
    }
  }
  function drawWeapon(slot = 'sword') {
    if (activeWeapons.node) activeWeapons.node.setEnabled(false);
    activeWeapons.type = slot;
    activeWeapons.node = weaponNodes[slot] || makeHeldNode(slot, weaponIds[slot]);
    activeWeapons.node?.setEnabled(true);
    pendingReattach = slot;
    if (scabbard) scabbard.setEnabled(slot !== 'sword');
    setCombatStance(slot);
    return activeWeapons.node;
  }
  function holsterWeapon() {
    if (activeWeapons.node) activeWeapons.node.setEnabled(false);
    activeWeapons.type = null;
    activeWeapons.node = null;
    if (scabbard) scabbard.setEnabled(true);
    setIdleMode();
  }
  function refreshVisibility() {
    if (currentGroup) { /* state machine */ }
  }

  root.scaling.setAll(scale * (cfg.scale || 1) * (opts.scaleMul || 1));
  let curBaseMoving = 0;

  const isFoundry = !!cfg.foundry || Object.prototype.hasOwnProperty.call(garmentRecipes.outfits || {}, outfit);
  const api = {
    root, modelRoot, skeleton, bones: boneMap, boneNode, outfit, kind, female: cfg.female,
    isRigged: true, animatedBy: 'ual-clips', gearRoot, hatNode, regaliaNode, hairNode, beardNode, scabbard,
    nativeOutfit: !isFoundry, foundryOutfit: isFoundry,
    nativeRecipe: isFoundry ? (cfg.nativeRecipe || cfg.nativeRecipeF) : outfit,
    foundryRecipe: isFoundry ? outfit : null,
    nativeParts: isFoundry ? (garmentRecipes.outfits?.[outfit]?.garments || []) : (charStyles.recipes?.[outfit]?.parts || []),
    weaponNodes, activeWeapons, groups,
    get state() { return state; },
    get activeWeapon() { return activeWeapons.type; },
    setPosition(x, y, z) { root.position.set(x, y, z); },
    setRotation(y) { root.rotation.y = y; },
    setEnabled(v) { root.setEnabled(!!v); },
    // Animation LOD: paused animatables skip keyframe interpolation entirely
    // (large GC saving); restart() resumes from the paused frame.
    setAnimationActive(active) {
      const pause = !active;
      if (animPaused === pause) return;
      animPaused = pause;
      if (!currentGroup) return;
      try {
        if (animPaused) currentGroup.stop(true);
        else currentGroup.play();
      } catch { /* ignore */ }
    },
    get animationPaused() { return animPaused; },
    setState(name, o = {}) { oneShotTimer = 0; startState(name, { force: true, ...o }); },
    setBaseState,
    setIdleMode,
    setCombatStance,
    playAction,
    equipWeapon,
    drawWeapon,
    holsterWeapon,
    setTraining(moving = 0) { curBaseMoving = moving; },
    update(dt, moving = 0, talking = 0) {
      if (animPaused) return;
      t += dt;
      talkingAmt = talking;
      if (pendingReattach && activeWeapons.node && currentGroup) {
        const frame = currentGroup.animatables?.[0]?.masterFrame ?? 0;
        if (frame > 0.5 || !currentGroup.isPlaying) {
          reattachHeld(activeWeapons.node, pendingReattach);
          pendingReattach = null;
        }
      }
      if (oneShotTimer > 0) {
        oneShotTimer -= dt;
        if (oneShotTimer <= 0) {
          if (returnState) startState(returnState, { force: true, base: returnState === baseState });
          else oneShotTimer = 0;
        }
        return;
      }
      if (autoLocomotion) {
        const movingNow = Math.max(moving, curBaseMoving);
        let desired;
        if (talking > 0.5) desired = 'talk';
        else if (movingNow > 0.86) desired = 'sprint';
        else if (movingNow > 0.6) desired = 'run';
        else if (movingNow > 0.08) desired = 'walk';
        else desired = 'idle';
        if (desired !== state) startState(desired, { force: true });
        else if (currentGroup) {
          const rate = desired === 'walk' ? 0.75 + movingNow * 0.45 : desired === 'run' ? 1.0 + movingNow * 0.12 : 1;
          if (Math.abs(currentGroup.speedRatio - rate * (ANIM_STATES[desired]?.speed || 1)) > 0.03) {
            currentGroup.speedRatio = rate * (ANIM_STATES[desired]?.speed || 1);
          }
        }
      }
    },
    debugInfo() {
      const a = currentGroup?.animatables?.[0];
      const bone = boneNode('upperarm_r');
      const q = bone?.rotationQuaternion;
      return {
        rigged: true, mode: 'ual-clips', outfit, recipe: outfit, nativeOutfit: !isFoundry, foundryOutfit: isFoundry,
        foundryGarments: isFoundry ? (garmentRecipes.outfits?.[outfit]?.garments || []) : [], hair: hairStyle, beard: !!beardNode, state, clip: currentClip, baseState, autoLocomotion,
        animating: !!currentGroup?.isPlaying,
        frame: a?.masterFrame ?? null, masterFrame: a?.masterFrame ?? null,
        boneCount: skeleton?.bones?.length || 0,
        boneQuat: q ? q.asArray().map((v) => +v.toFixed(4)) : null,
        groupCount: groups.size, weapon: activeWeapons.type, weaponId: activeWeapons.type ? weaponIds[activeWeapons.type] : null,
        position: root.position.asArray(), scale: root.scaling.x, t: +t.toFixed(2),
      };
    },
    animationSnapshot() {
      const bone = boneNode('upperarm_r');
      const a = currentGroup?.animatables?.[0];
      return {
        state, clip: currentClip, group: !!currentGroup,
        frame: a?.masterFrame ?? null,
        boneQuat: bone?.rotationQuaternion ? bone.rotationQuaternion.asArray().slice() : null,
        bonePos: bone?.position ? bone.position.asArray().slice() : null,
      };
    },
    dispose() {
      stopCurrent();
      for (const g of groups.values()) { try { g.dispose(); } catch { /* ignore */ } }
      groups.clear();
      try { root.dispose(false, false); } catch { /* ignore */ }
      try { skeleton.dispose(); } catch { /* ignore */ }
    },
  };
  // Kick off the idle clip immediately.
  startState(opts.initialState || 'idle', { force: true, base: true });
  return api;
}

// ---------------------------------------------------------------------------
// Procedural fallback (original low-poly character, used on quality-low / no assets)
// ---------------------------------------------------------------------------
function createProceduralCharacter(scene, opts = {}, cfg = null) {
  // Minimal low-quality / no-WebGL body fallback. Period clothing, gowns,
  // corsets, aprons and hats are never synthesized from primitive solids here;
  // the real characters use the native Quaternius recipe/original meshes.
  const { kind = 'captain', name = 'figure', color = null, scale = 1, female = false, static: isStatic = false } = opts;
  const pal = { ...(PALETTES[kind] || PALETTES.captain) };
  const root = new TransformNode(`char_${name}_${Math.floor(Math.random() * 1e6)}`, scene);
  root.metadata = { noMerge: true, character: true };
  const skin = mat(scene, `skin_${name}`, pal.skin, 0.1);
  const body = mat(scene, `body_${name}`, color || pal.coat, 0.08);
  const legsMat = mat(scene, `legs_${name}`, '#3a332a', 0.05);
  const torso = MeshBuilder.CreateCapsule(`body_${name}`, { height: 0.92, radius: 0.25, tessellation: 8 }, scene);
  torso.material = body; torso.position.y = 1.04; torso.parent = root;
  const hips = MeshBuilder.CreateCapsule(`hips_${name}`, { height: 0.34, radius: 0.23, tessellation: 8 }, scene);
  hips.material = legsMat; hips.position.y = 0.68; hips.parent = root;
  const head = MeshBuilder.CreateSphere(`head_${name}`, { diameter: 0.34, segments: 10 }, scene);
  head.material = skin; head.position.y = 1.68; head.parent = root;
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = MeshBuilder.CreateSphere(`eye_${s}_${name}`, { diameter: 0.05, segments: 5 }, scene);
    eye.material = mat(scene, `eyeMat_${name}`, '#141210', 0.4);
    eye.position.set(s * 0.075, 1.71, 0.15);
    eye.parent = root; eyes.push(eye);
  }
  const arms = [];
  for (const s of [-1, 1]) {
    const arm = MeshBuilder.CreateCapsule(`arm_${s}_${name}`, { height: 0.7, radius: 0.085, tessellation: 6 }, scene);
    arm.material = body;
    arm.position.set(s * 0.33, 1.19, 0);
    arm.rotation.z = s * 0.12;
    arm.parent = root;
    arms.push(arm);
  }
  const legs = [];
  for (const s of [-1, 1]) {
    const leg = MeshBuilder.CreateCapsule(`leg_${s}_${name}`, { height: 0.72, radius: 0.095, tessellation: 6 }, scene);
    leg.material = legsMat;
    leg.position.set(s * 0.125, 0.4, 0);
    leg.parent = root;
    legs.push(leg);
  }
  const heldSword = buildWeaponMesh(scene, 'cutlass', { namePrefix: `${name}_sword` });
  heldSword.setEnabled(false); heldSword.parent = root; heldSword.position.set(-0.36, 0.82, 0.05);
  const heldGun = buildWeaponMesh(scene, 'flintlock_pistol', { namePrefix: `${name}_gun` });
  heldGun.setEnabled(false); heldGun.parent = root; heldGun.position.set(0.36, 0.82, 0.05);
  root.scaling.setAll(scale * (cfg?.scale || 1));
  const api = fallbackApi(root, arms, legs, eyes, head, scale, Math.random() * 10, isStatic, kind);
  api.weaponNodes = { sword: heldSword, firearm: heldGun };
  api.activeWeapons = { type: null, node: null };
  api.scabbard = null;
  api.drawWeapon = (slot = 'sword') => {
    api.activeWeapons.type = slot;
    if (slot === 'sword') { heldSword?.setEnabled(true); } else { heldGun?.setEnabled(true); }
    api.setCombatStance(slot);
    return heldSword;
  };
  api.holsterWeapon = () => { api.activeWeapons.type = null; api.setCombatStance(null); };
  api.equipWeapon = (slot, itemId) => { api.equippedIds = { ...(api.equippedIds || {}), [slot]: itemId }; };
  api.setCombatStance = (type) => {
    api.autoLocomotion = false;
    api.state = type === 'sword' ? 'swordIdle' : type === 'firearm' ? 'pistolIdle' : 'idle';
  };
  api.setBaseState = (name) => { api.autoLocomotion = false; api.state = name; };
  api.setIdleMode = () => { api.autoLocomotion = true; api.state = 'idle'; };
  api.playAction = (name) => { api.actionPulse = { name, t: 0.45 }; return name; };
  api.debugInfo = () => ({ rigged: false, mode: 'procedural-fallback', outfit: 'fallback-body', state: api.state, clip: null, animating: !api.isStatic, frame: null, boneCount: 0, weapon: api.activeWeapons?.type || null, weaponId: null, position: root.position.asArray(), scale: root.scaling.x, t: api._t });
  api.animationSnapshot = () => ({ state: api.state, clip: null, group: false, frame: null, boneQuat: null, bonePos: root.position.asArray().slice(), procedural: true });
  return api;
}

function fallbackApi(root, arms, legs, eyes, head, scale, t0, isStatic, kind) {
  let t = t0, walk = 0, animActive = true;
  const api = {
    root, arms, legs, eyes, head, kind, isRigged: false, animatedBy: 'procedural', state: 'idle',
    autoLocomotion: true, isStatic, _t: t, activeWeapons: { type: null, node: null }, weaponNodes: { sword: null, firearm: null },
    setPosition(x, y, z) { root.position.set(x, y, z); },
    setRotation(y) { root.rotation.y = y; },
    setEnabled(v) { root.setEnabled(!!v); },
    setAnimationActive(active) { animActive = !!active; },
    get animationPaused() { return !animActive; },
    setState(name) { api.state = name; },
    setTraining(m) { api.training = m; },
    setCombatStance(type) { api.autoLocomotion = false; api.state = type === 'sword' ? 'swordIdle' : type === 'firearm' ? 'pistolIdle' : 'idle'; },
    setBaseState(name) { api.autoLocomotion = false; api.state = name; },
    setIdleMode() { api.autoLocomotion = true; api.state = 'idle'; },
    playAction(name) { api.actionPulse = { name, t: 0.45 }; return name; },
    equipWeapon(slot, itemId) { api.equippedIds = { ...(api.equippedIds || {}), [slot]: itemId }; },
    drawWeapon(slot = 'sword') {
      if (api.activeWeapons.node) api.activeWeapons.node.setEnabled?.(false);
      api.activeWeapons.type = slot;
      api.activeWeapons.node = api.weaponNodes?.[slot] || null;
      api.activeWeapons.node?.setEnabled?.(true);
      api.setCombatStance(slot);
      return api.activeWeapons.node;
    },
    holsterWeapon() { api.activeWeapons.node?.setEnabled?.(false); api.activeWeapons.type = null; api.setCombatStance(null); },
    debugInfo() {
      return { rigged: false, mode: 'procedural', outfit: 'primitives', state: api.state, clip: null, animating: !isStatic, frame: null, boneCount: 0, weapon: api.activeWeapons.type, weaponId: null, position: root.position.asArray(), scale: root.scaling.x, t: api._t };
    },
    animationSnapshot() { return { state: api.state, clip: null, group: false, frame: null, boneQuat: null, bonePos: root.position.asArray().slice(), procedural: true }; },
    update(dt, moving = 0, talking = 0) {
      t += dt; api._t = t;
      if (!animActive) return;
      if (isStatic) {
        root.position.y += Math.sin(t * 2 + moving * 6) * 0.004 * (moving > 0.1 ? 1 : 0.15);
        return;
      }
      if (api.actionPulse) {
        api.actionPulse.t -= dt;
        if (api.actionPulse.t <= 0) api.actionPulse = null;
      }
      walk += dt * (2 + moving * 8);
      const swing = Math.sin(walk) * Math.max(moving, api.training || 0) * 0.55;
      if (legs[0]) legs[0].rotation.x = swing;
      if (legs[1]) legs[1].rotation.x = -swing;
      if (arms[0]) arms[0].rotation.x = -swing * 0.7;
      if (arms[1]) arms[1].rotation.x = swing * 0.7;
      root.position.y += Math.sin(t * 2 + moving * 6) * 0.006 * (moving > 0.1 ? 1 : 0.2);
      const blink = (Math.sin(t * 0.7) > 0.995) ? 0.2 : 1;
      eyes.forEach((e) => e.scaling.set(1, blink, 1));
      if (head) head.rotation.z = talking > 0 ? Math.sin(t * 16) * 0.05 : 0;
    },
    dispose() { root.dispose(false, false); },
  };
  return api;
}

// Public factory. Keeps the historical `static` flag as a hint; by default all
// characters use the rigged Quaternius pipeline when assets are loaded.
export function createCharacter(scene, opts = {}) {
  const kind = opts.kind || 'captain';
  const cfg = roleConfig(kind, opts.female);
  const quality = opts.quality || (typeof scene?.getEngine === 'function' ? scene.getEngine()?.getHardwareScalingLevel?.() : null);
  const useFallback = opts.forceProcedural || opts.fallbackOnly || (opts.quality === 'low');
  if (!useFallback && assetsLoaded()) {
    try {
      const rig = createRiggedCharacter(scene, opts, cfg);
      if (rig) return rig;
    } catch (err) {
      console.warn('[character] rigged fallback:', err?.message || err);
    }
  }
  return createProceduralCharacter(scene, { ...opts, female: cfg.female }, cfg);
}

const CHAR_MATS = new Map();
function mat(scene, name, hex, gloss = 0.1) {
  const k = `${hex}_${gloss}`;
  if (CHAR_MATS.has(k)) return CHAR_MATS.get(k);
  const m = new Mat(name, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.specularColor = new Color3(gloss, gloss, gloss * 1.05);
  m.specularPower = 24;
  m.roughness = Math.max(0.28, Math.min(0.92, 1 - gloss * 0.62));
  m.environmentIntensity = 0.5;
  CHAR_MATS.set(k, m);
  return m;
}

export function createCrowd(scene, { count = 8, center = new Vector3(0, 0, 0), radius = 20, kinds = ['merchant', 'tavern', 'pirate'], rng = Math.random, static: isStatic = false } = {}) {
  const people = [];
  for (let i = 0; i < count; i++) {
    const kind = kinds[Math.floor(rng() * kinds.length)];
    const c = createCharacter(scene, { kind, name: `crowd${i}`, female: rng() < 0.45, scale: 0.95, static: isStatic });
    const a = rng() * Math.PI * 2, r = radius * (0.3 + rng() * 0.7);
    const x = center.x + Math.cos(a) * r, z = center.z + Math.sin(a) * r;
    c.setPosition(x, center.y, z);
    c.setRotation(rng() * Math.PI * 2);
    people.push({ character: c, x, z, idle: rng() * 10, speed: 0.2 + rng() * 0.5 });
  }
  return people;
}

// ---------------------------------------------------------------------------
// First-person view rig: forearms, hands and the active weapon, parented to the camera.
// ---------------------------------------------------------------------------
export function createFirstPersonRig(scene, camera, { name = 'fp', weaponId = 'cutlass', coatColor = '#23406a', trimColor = '#e6bd55' } = {}) {
  const root = new TransformNode(`fpRig_${name}`, scene);
  root.parent = camera;
  let weaponNode = null, leftArm = null, rightArm = null, itemId = null;
  let sway = 0, bob = 0, recoil = 0, swing = 0, reloadT = 0, reloadMax = 1.4, kickT = 0;

  const FP_HAND_Z = 0.12;
  function placeArm(arm, target, rot, scale) {
    if (!arm) return;
    arm.scaling.setAll(scale);
    arm.rotation.set(rot[0], rot[1], rot[2]);
    const m = Matrix.RotationYawPitchRoll(rot[1], rot[0], rot[2]);
    const off = Vector3.TransformNormal(new Vector3(0, 0, FP_HAND_Z * scale), m);
    arm.position.set(target[0] - off.x, target[1] - off.y, target[2] - off.z);
    arm.metadata = { ...(arm.metadata || {}), baseY: arm.position.y };
  }
  function buildArm(side) {
    // Native Quaternius Ranger sleeve/bracer/glove forearm (rigid view-model).
    const arm = new TransformNode(`fpArm_${side}`, scene);
    arm.parent = root;
    const native = instantiateFpArm(scene, { name: `${name}_${side}` });
    if (native) {
      native.root.parent = arm;
      native.root.position.set(0, 0, 0);
      native.root.rotation.set(0, 0, 0);
      native.root.scaling.setAll(1);
    }
    return arm;
  }

  function setWeapon(id) {
    itemId = id || 'cutlass';
    if (weaponNode) { try { weaponNode.dispose(false, false); } catch { /* ignore */ } weaponNode = null; }
    if (rightArm) { try { rightArm.dispose(false, false); } catch { /* ignore */ } rightArm = null; }
    if (leftArm) { try { leftArm.dispose(false, false); } catch { /* ignore */ } leftArm = null; }
    const def = ITEM_BY_ID.get(itemId);
    const isGun = def?.weaponType === 'firearm';
    const isLong = ['musket', 'carbine', 'blunderbuss'].includes(itemId);
    const w = buildWeaponMesh(scene, itemId, { namePrefix: `${name}_fp`, firstPerson: true });
    w.parent = root;
    weaponNode = w;
    let basePos, baseRot;
    if (isGun) {
      const scale = isLong ? 0.58 : 0.68;
      w.scaling.setAll(scale);
      basePos = isLong ? [0.17, -0.21, 0.38] : [0.21, -0.20, 0.50];
      baseRot = [0.02, -0.04, 0.0];
      w.position.set(...basePos); w.rotation.set(...baseRot);
      rightArm = buildArm('r');
      placeArm(rightArm, [basePos[0] - 0.015, basePos[1] - 0.015, basePos[2] - 0.02], [-0.28, 0.16, -0.34], 0.58);
      leftArm = buildArm('l');
      placeArm(leftArm, [basePos[0] - (isLong ? 0.035 : 0.04), basePos[1] - 0.035, basePos[2] + (isLong ? 0.17 : 0.07)], [-0.15, isLong ? 0.35 : 0.5, isLong ? 0.25 : 0.42], 0.55);
    } else {
      // Sword held low in the right hand, blade rising diagonally across the view.
      const scale = itemId === 'boarding_axe' ? 0.62 : itemId === 'rapier' || itemId === 'smallsword' || itemId === 'balanced_sword' ? 0.53 : 0.58;
      w.scaling.setAll(scale);
      basePos = itemId === 'boarding_axe' ? [0.27, -0.27, 0.56] : [0.27, -0.28, 0.58];
      baseRot = itemId === 'boarding_axe' ? [-0.48, -0.22, 0.3] : [-0.62, -0.26, 0.34];
      w.position.set(...basePos); w.rotation.set(...baseRot);
      rightArm = buildArm('r');
      placeArm(rightArm, [basePos[0] - 0.02, basePos[1] + 0.01, basePos[2] - 0.01], [-0.35, 0.20, -0.55], 0.62);
    }
    root.metadata = { itemId, long: isLong, sword: !isGun, basePos, baseRot };
    return w;
  }
  setWeapon(weaponId);

  return {
    root,
    get itemId() { return itemId; },
    setWeapon,
    setEnabled(v) { root.setEnabled(!!v); if (!v) { recoil = 0; swing = 0; reloadT = 0; } },
    triggerFire() { recoil = 1; kickT = 0.22; },
    triggerSwing() { swing = 1; },
    triggerReload(duration = 1.4) { reloadT = duration; reloadMax = duration; },
    triggerKick() { kickT = 0.25; },
    update(dt, { moving = 0, sprint = false, aiming = false, grounded = true } = {}) {
      if (!root.isEnabled()) return;
      bob += dt * (moving > 0.1 ? (sprint ? 13 : 9) : 1.8);
      sway += dt;
      const bobAmt = moving > 0.1 ? (sprint ? 0.018 : 0.01) : 0.003;
      const breathe = Math.sin(bob) * bobAmt;
      recoil = Math.max(0, recoil - dt * 4.2);
      swing = Math.max(0, swing - dt * 3.6);
      if (reloadT > 0) reloadT = Math.max(0, reloadT - dt);
      if (kickT > 0) kickT = Math.max(0, kickT - dt);
      root.position.y = breathe - kickT * 0.035;
      root.position.x = Math.cos(bob * 0.5) * bobAmt * 0.8;
      const w = weaponNode;
      if (w && root.metadata) {
        const isSword = root.metadata.sword;
        const bp = root.metadata.basePos, br = root.metadata.baseRot;
        const reloadPhase = reloadT > 0 ? Math.sin((1 - reloadT / (reloadMax || 1.4)) * Math.PI) : 0;
        if (isSword) {
          const sx = aiming ? -0.05 : 0;
          w.position.set(bp[0] + sx, bp[1] + Math.sin(sway * 1.3) * 0.004 - swing * 0.03, bp[2] - swing * 0.08);
          w.rotation.x = br[0] + swing * 1.25 - recoil * 0.3 + Math.sin(sway * 1.3) * 0.012;
          w.rotation.y = br[1] - swing * 0.55;
          w.rotation.z = br[2] - swing * 0.6;
        } else {
          const aimShift = aiming ? 1 : 0;
          w.position.set(bp[0] * (1 - aimShift * 0.9), bp[1] + aimShift * 0.035 - reloadPhase * 0.16 - kickT * 0.09 + Math.sin(sway * 1.2) * 0.003, bp[2] - recoil * 0.07 - aimShift * 0.12);
          w.rotation.x = br[0] + recoil * 0.3 - reloadPhase * 0.48 + Math.sin(sway * 1.2) * 0.008;
          w.rotation.y = br[1] + aimShift * 0.04;
          w.rotation.z = reloadPhase * 0.6 + kickT * 0.2;
          if (rightArm) rightArm.position.y = (rightArm.metadata?.baseY ?? (bp[1] - 0.035)) - reloadPhase * 0.1 + breathe * 0.6;
        }
      }
    },
    debugInfo() {
      return { visible: root.isEnabled(), itemId, weapon: !!weaponNode, hasLeftArm: !!leftArm, hasRightArm: !!rightArm, parent: root.parent?.name };
    },
    dispose() { try { root.dispose(false, false); } catch { /* ignore */ } },
  };
}

// Warm one character of each archetype at startup so first landing avoids
// shader/rig compilation spikes. Also validates the skeleton/animation path.
export function prewarmCharacters(scene) {
  const kinds = ['merchant', 'tavern', 'pirate', 'governor', 'guard', 'priest', 'shipwright', 'native', 'daughter'];
  const roots = [];
  const results = [];
  for (const kind of kinds) {
    try {
      const c = createCharacter(scene, { kind, name: `prewarm_${kind}`, static: true, female: kind === 'daughter' });
      c.root.position.set(kinds.indexOf(kind) * 3, -420, 0);
      roots.push(c);
    } catch { /* non-fatal */ }
  }
  setTimeout(() => {
    for (const c of roots) {
      try { c.setAnimationActive?.(false); c.root.setEnabled(false); } catch { /* ignore */ }
    }
  }, 800);
  return results;
}
