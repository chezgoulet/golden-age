// Characters: Quaternius CC0 modular skeletal outfits + Universal Animation
// Library clips for hero characters, with a lightweight rigged-skeleton pose
// driver for background crowds, and a procedural primitive fallback for
// quality-low / no-WebGL2 machines. Period hats, coats, sashes, gowns and gear
// are layered onto the rig, and held weapons attach to the right hand or to the
// first-person camera rig.
import {
  MeshBuilder, StandardMaterial, Color3, Vector3, Quaternion, Matrix, TransformNode, Mesh,
} from '@babylonjs/core';
import { Mat } from './materials.js';
import {
  assetsLoaded, getOutfitContainer, instantiateOutfit, retargetClip, getLibraryClip, libraryClipNames,
} from './assets.js';
import { buildWeaponMesh } from './weapons.js';
import { ITEM_BY_ID } from '../sim/content.js';

const WHITE = new Color3(1, 1, 1);

export const PALETTES = {
  captain: { coat: '#23406a', trim: '#e6bd55', skin: '#c98f6a', hat: '#1c1510' },
  governor: { coat: '#74283c', trim: '#f0ca6a', skin: '#d0a17c', hat: '#2a1a18' },
  daughter: { coat: '#a8436a', trim: '#f2dfc0', skin: '#e0b48f', hat: null },
  tavern: { coat: '#7a5330', trim: '#d8c090', skin: '#c9916a', hat: '#3a2a1c' },
  merchant: { coat: '#3f5c42', trim: '#d0b46a', skin: '#c9906a', hat: '#2a2018' },
  guard: { coat: '#a63434', trim: '#e6bf4c', skin: '#c08a62', hat: '#20242c' },
  soldier: { coat: '#8e2f2f', trim: '#e6bf4c', skin: '#c08a62', hat: '#1d2026' },
  priest: { coat: '#363640', trim: '#e6dece', skin: '#d0a17c', hat: null },
  pirate: { coat: '#3c2b24', trim: '#b64a3a', skin: '#b07a52', hat: '#141010' },
  native: { coat: '#8a6a3a', trim: '#c8a85a', skin: '#a06a42', hat: null },
  musician: { coat: '#4c3a6c', trim: '#d8b870', skin: '#c9916a', hat: '#241c2a' },
  shipwright: { coat: '#5c462c', trim: '#c0a068', skin: '#c08058', hat: null },
  dockworker: { coat: '#4b5560', trim: '#b9a382', skin: '#b98158', hat: '#3b2a1d' },
  blacksmith: { coat: '#3d3632', trim: '#b26a3c', skin: '#b07a52', hat: null },
  carpenter: { coat: '#69513a', trim: '#c8b088', skin: '#c9906a', hat: '#33251a' },
  vendor: { coat: '#82512f', trim: '#e0c078', skin: '#c98f6a', hat: '#5a4630' },
  child: { coat: '#b9a26f', trim: '#7a5a36', skin: '#d0a17c', hat: '#6a4c30' },
  sailor: { coat: '#3a4d68', trim: '#d8c9a4', skin: '#bd855f', hat: '#2e3a4a' },
  beggar: { coat: '#4e4638', trim: '#80725a', skin: '#b07a52', hat: '#3b3128' },
  smuggler: { coat: '#353a37', trim: '#9a7d4a', skin: '#b07a52', hat: '#1f1c19' },
  scoundrel: { coat: '#422f31', trim: '#a44c3e', skin: '#b88058', hat: '#181313' },
  pickpocket: { coat: '#3e443c', trim: '#8b8762', skin: '#c48d65', hat: '#24211e' },
  drunk: { coat: '#5a3e3a', trim: '#b79672', skin: '#c18462', hat: null },
  refugee: { coat: '#6a665b', trim: '#a29a84', skin: '#c5916a', hat: '#4a4339' },
  patrician: { coat: '#4c2d5a', trim: '#f0d99b', skin: '#dab090', hat: '#24182a' },
  courtier: { coat: '#28635c', trim: '#f2d27c', skin: '#deb696', hat: '#1d2424' },
  guardian: { coat: '#3c5c42', trim: '#b8c468', skin: '#7a6a4a', hat: null },
  noble: { coat: '#5c2e5c', trim: '#f0dcc0', skin: '#d8a882', hat: '#2a1a2a' },
  crew: { coat: '#4b5360', trim: '#c8b586', skin: '#bd855f', hat: '#3b2b1e' },
};

// Role-specific outfitting: body, tint strength, hat, layers and gear.
export const ROLE_CFG = {
  captain: { outfit: 'Male_Peasant', tint: 0.22, hat: 'tricorn', regalia: ['sash', 'epaulettes', 'baldric', 'coat'], gear: ['scabbard', 'holster', 'pouch'] },
  governor: { outfit: 'Male_Peasant', tint: 0.22, hat: 'bicorne', regalia: ['sash', 'epaulettes', 'coat', 'wig'], gear: ['scabbard'] },
  noble: { outfit: 'Male_Peasant', tint: 0.22, hat: 'tricorn', regalia: ['sash', 'coat', 'wig'], gear: ['scabbard'] },
  patrician: { outfit: 'Male_Peasant', tint: 0.22, hat: 'bicorne', regalia: ['sash', 'coat', 'wig'], gear: ['scabbard'] },
  courtier: { outfit: 'Female_Peasant', female: true, tint: 0.2, hat: 'fancy', regalia: ['gown', 'necklace'], gear: [] },
  daughter: { outfit: 'Female_Peasant', female: true, tint: 0.2, hat: 'fancy', regalia: ['gown', 'necklace'], gear: [] },
  guard: { outfit: 'Male_Peasant', tint: 0.28, hat: 'tricorn', regalia: ['sash', 'epaulettes', 'coat'], gear: ['scabbard', 'musket_sling'] },
  soldier: { outfit: 'Male_Peasant', tint: 0.28, hat: 'tricorn', regalia: ['sash', 'epaulettes', 'coat'], gear: ['scabbard', 'musket_sling'] },
  pirate: { outfit: 'Male_Peasant', tint: 0.38, hat: 'bandana', regalia: ['sash', 'baldric'], gear: ['scabbard', 'holster'] },
  scoundrel: { outfit: 'Male_Peasant', tint: 0.42, hat: 'bandana', regalia: ['sash', 'baldric'], gear: ['scabbard', 'holster'] },
  smuggler: { outfit: 'Male_Peasant', tint: 0.42, hat: 'cap', regalia: ['sash'], gear: ['holster', 'pouch'] },
  pickpocket: { outfit: 'Male_Peasant', tint: 0.4, hat: 'cap', regalia: [], gear: ['pouch'] },
  sailor: { outfit: 'Male_Peasant', tint: 0.36, hat: 'bandana', regalia: ['sash'], gear: ['scabbard'] },
  crew: { outfit: 'Male_Peasant', tint: 0.36, hat: 'bandana', regalia: ['sash'], gear: [] },
  dockworker: { outfit: 'Male_Peasant', tint: 0.34, hat: 'cap', regalia: [], gear: ['pouch'] },
  tavern: { outfit: 'Male_Peasant', tint: 0.34, hat: 'cap', regalia: ['apron'], gear: ['tankard'] },
  merchant: { outfit: 'Male_Peasant', tint: 0.22, hat: 'tricorn', regalia: ['sash', 'coat'], gear: ['pouch'] },
  vendor: { outfit: 'Male_Peasant', tint: 0.34, hat: 'straw', regalia: ['apron'], gear: ['basket'] },
  musician: { outfit: 'Male_Peasant', tint: 0.22, hat: 'tricorn', regalia: ['sash', 'epaulettes', 'coat'], gear: [] },
  shipwright: { outfit: 'Male_Peasant', tint: 0.32, hat: 'cap', regalia: ['apron'], gear: ['hammer'] },
  carpenter: { outfit: 'Male_Peasant', tint: 0.32, hat: 'cap', regalia: ['apron'], gear: ['hammer'] },
  blacksmith: { outfit: 'Male_Peasant', tint: 0.3, hat: null, regalia: ['apron'], gear: ['hammer'] },
  priest: { outfit: 'Male_Peasant', tint: 0.5, hat: 'priest', regalia: ['robe'], gear: ['cross'] },
  native: { outfit: 'Male_Peasant', tint: 0.3, hat: 'feather', regalia: ['necklace', 'sash'], gear: [], barefoot: true },
  beggar: { outfit: 'Male_Peasant', tint: 0.3, hat: 'ragged', regalia: [], gear: [] },
  drunk: { outfit: 'Male_Peasant', tint: 0.3, hat: null, regalia: [], gear: ['bottle'] },
  refugee: { outfit: 'Male_Peasant', tint: 0.25, hat: 'wrap', regalia: [], gear: ['bundle'] },
  child: { outfit: 'Male_Peasant', tint: 0.25, hat: 'cap', regalia: [], gear: [], scale: 0.68 },
  guardian: { outfit: 'Male_Peasant', tint: 0.3, hat: 'feather', regalia: ['necklace', 'sash', 'gown'], gear: [], scale: 1.25 },
};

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

const STATIC_TEMPLATES = new Map();
const RIG_SEQ = { n: 0 };

function hexColor(hex) { return Color3.FromHexString(hex || '#888888'); }
export function roleConfig(kind, female) {
  const base = ROLE_CFG[kind] || ROLE_CFG.sailor;
  const pal = { ...(PALETTES[kind] || PALETTES.captain) };
  const isFemale = female ?? !!base.female;
  let outfit = base.outfit || (isFemale ? 'Female_Peasant' : 'Male_Peasant');
  if (isFemale && outfit.startsWith('Male_')) outfit = `Female_${outfit.slice(5)}`;
  if (!isFemale && outfit.startsWith('Female_') && !base.female) outfit = `Male_${outfit.slice(7)}`;
  return { ...base, outfit, pal, female: isFemale };
}


// ---------------------------------------------------------------------------
// Procedural period garments layered on the rigged Quaternius body. Exported
// so headless geometry tests can verify open panels / arm clearance.
// ---------------------------------------------------------------------------
export function buildRiggedRegalia(scene, rig) {
  const { uid, cfg, minimal = false, kind, gMats, restPos, attachToBone, addMesh, hatNode, headRest } = rig;
  const reg = cfg.regalia || [];
    // ---- Torso / waist regalia ----
    const regaliaNode = new TransformNode(`regalia_${uid}`, scene);
    const pelvisRest = restPos('pelvis');
    const spine02Rest = restPos('spine_02');
    const spineRest = restPos('spine_03');
    const neckRest = restPos('neck_01');
    const hipY = pelvisRest.y + 0.04;

    const quatY = (yaw) => Quaternion.RotationYawPitchRoll(yaw, 0, 0);
    const quatFromYTo = (dir) => {
      const d = dir.clone(); d.normalize();
      const up = new Vector3(0, 1, 0);
      const dot = Math.max(-1, Math.min(1, Vector3.Dot(up, d)));
      if (dot > 0.9999) return Quaternion.Identity();
      if (dot < -0.9999) return Quaternion.RotationAxis(new Vector3(1, 0, 0), Math.PI);
      const axis = Vector3.Cross(up, d); axis.normalize();
      return Quaternion.RotationAxis(axis, Math.acos(dot));
    };
    // Open arc garment panel (partial cylinder, no caps). `beta` is the centre
    // direction in the X/Z plane measured from +X toward +Z (+PI/2 = front,
    // -PI/2 = back); the arc leaves a real opening instead of wrapping the torso.
    const arcPanel = (name, material, spec, posRoot, bone, extraQ = null) => {
      const m = MeshBuilder.CreateCylinder(name, {
        height: spec.height, diameterTop: spec.top, diameterBottom: spec.bottom,
        tessellation: spec.tess || 12, arc: spec.arc, cap: Mesh.NO_CAP,
        sideOrientation: Mesh.DOUBLESIDE,
      }, scene);
      m.material = material;
      m.metadata = { ...(m.metadata || {}), garment: spec.tag || name, openShell: true, panelArc: spec.arc, panelBeta: spec.beta };
      let q = quatY(-Math.PI * spec.arc - spec.beta);
      if (extraQ) q = q.multiply(extraQ);
      attachToBone(m, bone, posRoot, q, 1);
      return m;
    };
    const addSleeveSet = (side, { upperMat, lowerMat, cuffMat, cuffLinen = false, cuffsOnly = false }) => {
      const upper = restPos(`upperarm_${side}`);
      const lower = restPos(`lowerarm_${side}`);
      const hand = restPos(`hand_${side}`);
      const dUp = lower.subtract(upper); const lUp = dUp.length(); dUp.scaleInPlace(1 / Math.max(0.001, lUp));
      const dLo = hand.subtract(lower); const lLo = dLo.length(); dLo.scaleInPlace(1 / Math.max(0.001, lLo));
      if (!cuffsOnly) {
        // Sized to clear the muscular Quaternius forearms (no skin poking through).
        const up = MeshBuilder.CreateCylinder('coatSleeveUpper', { height: lUp * 0.98, diameterTop: 0.232, diameterBottom: 0.19, tessellation: 12 }, scene);
        up.material = upperMat; up.metadata = { ...(up.metadata || {}), garment: 'sleeve', armBone: `upperarm_${side}` };
        attachToBone(up, `upperarm_${side}`, upper.add(dUp.scale(lUp * 0.49)), quatFromYTo(dUp), 1);
        const lo = MeshBuilder.CreateCylinder('coatSleeveLower', { height: lLo * 0.92, diameterTop: 0.186, diameterBottom: 0.142, tessellation: 12 }, scene);
        lo.material = lowerMat; lo.metadata = { ...(lo.metadata || {}), garment: 'sleeve', armBone: `lowerarm_${side}` };
        attachToBone(lo, `lowerarm_${side}`, lower.add(dLo.scale(lLo * 0.44)), quatFromYTo(dLo), 1);
      }
      const cuff = MeshBuilder.CreateCylinder(cuffLinen ? 'laceCuff' : 'coatCuff', { height: cuffLinen ? 0.052 : 0.068, diameterTop: cuffLinen ? 0.116 : 0.146, diameterBottom: cuffLinen ? 0.13 : 0.162, tessellation: 12 }, scene);
      cuff.material = cuffMat; cuff.metadata = { ...(cuff.metadata || {}), garment: 'cuff', armBone: `lowerarm_${side}` };
      attachToBone(cuff, `lowerarm_${side}`, lower.add(dLo.scale(lLo * 0.88)), quatFromYTo(dLo), 1);
    };

    // Curved cross-strap built as a thin ribbon draped over the torso ellipse;
    // hugs chest and back without boards poking out in profile or hooping over
    // the arms.
    const addCrossStrap = (name, material, { x0, x1, yTop, yBot, R, width, tag }) => {
      const segs = 8;
      const mk = (sign) => {
        const a = [], b = [];
        const dx = x1 - x0, dy = yBot - yTop;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        for (let i = 0; i <= segs; i++) {
          const t = i / segs;
          const cx = x0 + dx * t, cy = yTop + dy * t;
          const ax = cx + nx * width * 0.5, ay = cy + ny * width * 0.5;
          const bx = cx - nx * width * 0.5, by = cy - ny * width * 0.5;
          const zAt = (x) => sign * (Math.sqrt(Math.max(0.0004, R * R - x * x)) + 0.004);
          a.push(new Vector3(ax, ay, zAt(ax)));
          b.push(new Vector3(bx, by, zAt(bx)));
        }
        return [a, b];
      };
      for (const sign of [1, -1]) {
        const paths = mk(sign);
        const band = MeshBuilder.CreateRibbon(`${name}_${sign > 0 ? 'f' : 'b'}`, {
          pathArray: paths, sideOrientation: Mesh.DOUBLESIDE, updatable: false,
        }, scene);
        band.material = material;
        band.metadata = { ...(band.metadata || {}), garment: tag, openShell: true };
        attachToBone(band, 'spine_02', spine02Rest.clone(), Quaternion.Identity(), 1);
      }
    };
    if (reg.includes('sash')) {
      const coatOn = reg.includes('coat') && !cfg.female;
      const R = coatOn ? 0.186 : 0.158;
      addCrossStrap('sash', gMats.trim, { x0: -R * 0.70, x1: R * 0.72, yTop: 0.255, yBot: -0.25, R, width: 0.06, tag: 'sash' });
      if (!minimal) {
        const belt = MeshBuilder.CreateTorus('belt', { diameter: coatOn ? 0.345 : 0.32, thickness: 0.04, tessellation: 14 }, scene);
        belt.material = gMats.darkLeather; belt.scaling.set(1, 0.55, 0.82);
        attachToBone(belt, 'pelvis', pelvisRest.add(new Vector3(0, 0.03, 0.0)), Quaternion.Identity(), 1);
        const buckle = MeshBuilder.CreateBox('buckle', { width: 0.07, height: 0.06, depth: 0.026 }, scene);
        buckle.material = gMats.gold;
        attachToBone(buckle, 'pelvis', pelvisRest.add(new Vector3(0, 0.03, coatOn ? 0.165 : 0.138)), Quaternion.Identity(), 1);
      }
    }
    if (reg.includes('baldric')) {
      const coatOn = reg.includes('coat') && !cfg.female;
      const R = coatOn ? 0.193 : 0.169;
      addCrossStrap('baldric', gMats.leather, { x0: R * 0.72, x1: -R * 0.74, yTop: 0.255, yBot: -0.25, R, width: 0.052, tag: 'baldric' });
    }
    if (reg.includes('apron')) {
      arcPanel('apron', gMats.linen, { height: 0.54, top: 0.34, bottom: 0.39, arc: 0.22, beta: Math.PI / 2, tag: 'apron', tess: 12 }, pelvisRest.add(new Vector3(0, -0.16, 0)), 'pelvis');
    }
    if (reg.includes('robe')) {
      // Cassock: open-front torso panels and a split, open-front skirt so the
      // rigged body, arms and boots stay readable.
      const robeMat = gMats.coat;
      const torsoPos = spine02Rest.add(new Vector3(0, 0.06, 0));
      arcPanel('robeBack', robeMat, { height: 0.44, top: 0.34, bottom: 0.38, arc: 0.32, beta: -Math.PI / 2, tag: 'robe' }, torsoPos, 'spine_02');
      for (const s of [-1, 1]) {
        arcPanel('robeFront', robeMat, { height: 0.44, top: 0.34, bottom: 0.38, arc: 0.13, beta: Math.PI / 2 - s * 0.60, tag: 'robe' }, torsoPos, 'spine_02');
        arcPanel('robeSkirtFront', robeMat, { height: 0.84, top: 0.38, bottom: 0.58, arc: 0.13, beta: Math.PI / 2 - s * 0.60, tag: 'robe' }, pelvisRest.add(new Vector3(0, -0.34, 0)), 'pelvis');
      }
      arcPanel('robeSkirtBack', robeMat, { height: 0.84, top: 0.38, bottom: 0.58, arc: 0.50, beta: -Math.PI / 2, tag: 'robe' }, pelvisRest.add(new Vector3(0, -0.34, 0)), 'pelvis');
      const collar = MeshBuilder.CreateTorus('collar', { diameter: 0.23, thickness: 0.042, tessellation: 14 }, scene);
      collar.material = gMats.linen;
      attachToBone(collar, 'neck_01', neckRest.add(new Vector3(0, 0.025, 0.0)), Quaternion.Identity(), 1);
    }
    if (reg.includes('gown')) {
      const gownMat = mat(scene, `gown_${uid}`, cfg.pal.coat, 0.12);
      gownMat.metadata = { noMerge: true };
      if (cfg.female) {
        // Court gown: fitted front bodice panel (open back/sides so arms show),
        // layered open-front overskirt + petticoat below the waist, lace cuffs.
        const bodicePos = spine02Rest.add(new Vector3(0, 0.04, 0));
        arcPanel('gownBodice', gMats.dress, { height: 0.30, top: 0.30, bottom: 0.29, arc: 0.29, beta: Math.PI / 2, tag: 'gown' }, bodicePos, 'spine_02');
        arcPanel('gownBack', gMats.dress, { height: 0.39, top: 0.31, bottom: 0.29, arc: 0.27, beta: -Math.PI / 2, tag: 'gown' }, spine02Rest.add(new Vector3(0, 0.01, 0)), 'spine_02');
        arcPanel('gownBackWaist', gMats.dress, { height: 0.20, top: 0.31, bottom: 0.30, arc: 0.29, beta: -Math.PI / 2, tag: 'gown' }, pelvisRest.add(new Vector3(0, 0.14, 0)), 'pelvis');
        const stomacher = MeshBuilder.CreateBox('stomacher', { width: 0.105, height: 0.25, depth: 0.022 }, scene);
        stomacher.material = gMats.linen;
        stomacher.metadata = { ...(stomacher.metadata || {}), garment: 'gown' };
        attachToBone(stomacher, 'spine_02', spine02Rest.add(new Vector3(0, 0.045, 0.15)), Quaternion.Identity(), 1);
        const waist = MeshBuilder.CreateTorus('gownWaist', { diameter: 0.305, thickness: 0.042, tessellation: 14 }, scene);
        waist.material = gMats.trim; waist.scaling.set(1, 0.58, 0.85);
        attachToBone(waist, 'pelvis', pelvisRest.add(new Vector3(0, 0.082, 0.0)), Quaternion.Identity(), 1);
        const skirtPos = pelvisRest.add(new Vector3(0, -0.31, 0));
        arcPanel('gownSkirt', gMats.dress, { height: 0.76, top: 0.31, bottom: 0.80, arc: 0.78, beta: -Math.PI / 2, tag: 'gown', tess: 16 }, skirtPos, 'pelvis');
        arcPanel('gownPetticoat', mat(scene, `gownPetti_${uid}`, cfg.pal.trim || '#f0e2c8', 0.08), { height: 0.72, top: 0.29, bottom: 0.68, arc: 0.43, beta: Math.PI / 2, tag: 'gown', tess: 16 }, pelvisRest.add(new Vector3(0, -0.33, 0)), 'pelvis');
        arcPanel('gownHem', gMats.trim, { height: 0.06, top: 0.78, bottom: 0.81, arc: 0.78, beta: -Math.PI / 2, tag: 'gown', tess: 16 }, pelvisRest.add(new Vector3(0, -0.675, 0)), 'pelvis');
        for (const side of ['l', 'r']) addSleeveSet(side, { upperMat: gMats.dress, lowerMat: gMats.dress, cuffMat: gMats.linen, cuffLinen: true, cuffsOnly: true });
      } else {
        // Native guardian / ceremonial long coat: open front, rigid skirt panels
        // that clear the arms and reveal the tunic and boots.
        const torsoPos = spine02Rest.add(new Vector3(0, 0.06, 0));
        arcPanel('gownBack', gownMat, { height: 0.44, top: 0.34, bottom: 0.38, arc: 0.32, beta: -Math.PI / 2, tag: 'gown' }, torsoPos, 'spine_02');
        for (const s of [-1, 1]) {
          arcPanel('gownFront', gownMat, { height: 0.44, top: 0.34, bottom: 0.38, arc: 0.13, beta: Math.PI / 2 - s * 0.60, tag: 'gown' }, torsoPos, 'spine_02');
          arcPanel('gownSkirtFront', gownMat, { height: 0.80, top: 0.37, bottom: 0.56, arc: 0.13, beta: Math.PI / 2 - s * 0.60, tag: 'gown' }, pelvisRest.add(new Vector3(0, -0.32, 0)), 'pelvis');
        }
        arcPanel('gownSkirtBack', gownMat, { height: 0.80, top: 0.37, bottom: 0.56, arc: 0.50, beta: -Math.PI / 2, tag: 'gown' }, pelvisRest.add(new Vector3(0, -0.32, 0)), 'pelvis');
        arcPanel('gownHem', gMats.trim, { height: 0.055, top: 0.55, bottom: 0.575, arc: 0.50, beta: -Math.PI / 2, tag: 'gown' }, pelvisRest.add(new Vector3(0, -0.70, 0)), 'pelvis');
      }
    }
    if (reg.includes('epaulettes') && !cfg.female && !minimal) {
      for (const side of ['l', 'r']) {
        const upper = restPos(`upperarm_${side}`);
        const sx = upper.x >= 0 ? 1 : -1;
        const epPos = new Vector3(upper.x + sx * 0.012, upper.y + 0.052, upper.z + 0.005);
        const ep = MeshBuilder.CreateBox('epaulette', { width: 0.145, height: 0.03, depth: 0.15 }, scene);
        ep.material = gMats.gold;
        ep.metadata = { ...(ep.metadata || {}), garment: 'epaulette' };
        attachToBone(ep, `clavicle_${side}`, epPos, quatY(sx * 0.05), 1);
        const fringe = MeshBuilder.CreateBox('epFringe', { width: 0.13, height: 0.042, depth: 0.032 }, scene);
        fringe.material = gMats.gold;
        fringe.metadata = { ...(fringe.metadata || {}), garment: 'epaulette' };
        attachToBone(fringe, `clavicle_${side}`, epPos.add(new Vector3(sx * 0.012, -0.035, 0.0)), quatY(sx * 0.05), 1);
        const stud = MeshBuilder.CreateSphere('epStud', { diameter: 0.032, segments: 6 }, scene);
        stud.material = gMats.gold;
        attachToBone(stud, `clavicle_${side}`, epPos.add(new Vector3(-sx * 0.045, 0.022, 0.0)), Quaternion.Identity(), 1);
      }
    }
    if (reg.includes('coat') && !cfg.female) {
      // Justaucorps / officer's coat: open-front curved torso panels + open
      // skirt panels over the rigged tunic, with proper sleeves/cuffs attached
      // to the arm bones. No closed torso cylinder or shoulder sphere.
      const coatMat = gMats.coat;
      const torsoPos = spine02Rest.add(new Vector3(0, 0.06, 0));
      arcPanel('coatBack', coatMat, { height: 0.44, top: 0.33, bottom: 0.37, arc: 0.31, beta: -Math.PI / 2, tag: 'coat' }, torsoPos, 'spine_02');
      for (const s of [-1, 1]) {
        arcPanel('coatFront', coatMat, { height: 0.44, top: 0.33, bottom: 0.37, arc: 0.14, beta: Math.PI / 2 - s * 0.60, tag: 'coat' }, torsoPos, 'spine_02');
        const sidePanel = MeshBuilder.CreateBox('coatSide', { width: 0.024, height: 0.24, depth: 0.15 }, scene);
        sidePanel.material = coatMat;
        sidePanel.metadata = { ...(sidePanel.metadata || {}), garment: 'coat' };
        attachToBone(sidePanel, 'spine_02', spine02Rest.add(new Vector3(s * 0.148, -0.005, 0.0)), Quaternion.Identity(), 1);
        arcPanel('coatSkirtFront', coatMat, { height: 0.38, top: 0.35, bottom: 0.48, arc: 0.13, beta: Math.PI / 2 - s * 0.60, tag: 'coat' }, pelvisRest.add(new Vector3(0, -0.19, 0)), 'pelvis');
      }
      arcPanel('coatSkirtBack', coatMat, { height: 0.38, top: 0.35, bottom: 0.50, arc: 0.50, beta: -Math.PI / 2, tag: 'coat' }, pelvisRest.add(new Vector3(0, -0.19, 0)), 'pelvis');
      if (!minimal) {
        for (const s of [-1, 1]) {
          const lapel = MeshBuilder.CreateBox('coatLapel', { width: 0.032, height: 0.40, depth: 0.018 }, scene);
          lapel.material = gMats.trim;
          lapel.metadata = { ...(lapel.metadata || {}), garment: 'coat' };
          attachToBone(lapel, 'spine_02', spine02Rest.add(new Vector3(s * 0.045, 0.06, 0.168)), Quaternion.RotationAxis(new Vector3(0, 0, 1), -s * 0.14), 1);
        }
        for (let i = 0; i < 4; i++) {
          const btn = MeshBuilder.CreateSphere('coatButton', { diameter: 0.032, segments: 6 }, scene);
          btn.material = gMats.gold;
          attachToBone(btn, 'spine_02', spine02Rest.add(new Vector3(0.075, 0.19 - i * 0.115, 0.16)), Quaternion.Identity(), 1);
        }
      }
      for (const side of ['l', 'r']) addSleeveSet(side, { upperMat: coatMat, lowerMat: coatMat, cuffMat: gMats.trim });
    }
    if (reg.includes('necklace')) {
      const neck = MeshBuilder.CreateTorus('necklace', { diameter: 0.235, thickness: 0.024, tessellation: 16 }, scene);
      neck.material = reg.includes('gown') ? gMats.gold : gMats.trim;
      attachToBone(neck, 'spine_03', spineRest.add(new Vector3(0, 0.105, 0.01)), Quaternion.RotationAxis(new Vector3(1, 0, 0), -0.28), 1);
    }
    if (reg.includes('wig') && !cfg.female) {
      // Powdered periwig built around the head (leaves the face visible):
      // back mass, side rolls, forehead roll and a hanging queue.
      const wigMat = mat(scene, `wig_${uid}`, '#e8e2d8', 0.04);
      const applyWig = (m, p, r = null, sc = null) => {
        m.material = wigMat;
        if (sc) m.scaling.set(sc[0], sc[1], sc[2]);
        addMesh(m, hatNode || regaliaNode, p, r);
        return m;
      };
      // attach directly to Head via the hat transform so it aligns with hats.
      const wigRoot = new TransformNode(`wig_${uid}`, scene);
      const back = MeshBuilder.CreateSphere('wigBack', { diameter: 0.25, segments: 8 }, scene);
      applyWig(back, [0, 0.095, -0.10], null, [1.1, 0.95, 0.58]);
      back.parent = wigRoot;
      for (const s of [-1, 1]) {
        const roll = MeshBuilder.CreateSphere('wigRoll', { diameter: 0.105, segments: 7 }, scene);
        applyWig(roll, [s * 0.108, 0.06, -0.01], null, [0.82, 1.35, 1.0]);
        roll.parent = wigRoot;
      }
      const topRoll = MeshBuilder.CreateBox('wigTop', { width: 0.17, height: 0.04, depth: 0.06 }, scene);
      applyWig(topRoll, [0, 0.135, 0.055]);
      topRoll.parent = wigRoot;
      const tail = MeshBuilder.CreateCylinder('wigTail', { height: 0.28, diameterTop: 0.06, diameterBottom: 0.035, tessellation: 7 }, scene);
      applyWig(tail, [0, -0.075, -0.12], [-0.22, 0, 0]);
      tail.parent = wigRoot;
      attachToBone(wigRoot, 'Head', headRest.clone(), Quaternion.Identity(), 1);
    }

  return regaliaNode;
}


// ---------------------------------------------------------------------------
// Procedural period headwear attached to the Head bone. Exported for
// headless hat-fit/placement tests.
// ---------------------------------------------------------------------------
export function buildRiggedHeadwear(scene, rig) {
  const { uid, cfg, hatType, minimal = false, gMats, attachToBone, addMesh, headRest } = rig;
  if (!hatType) return null;
  const hatNode = new TransformNode(`hat_${uid}`, scene);
  const crownColor = gMats.hat;
  const bandMat = cfg.pal.trim ? gMats.trim : gMats.gold;
  if (hatType === 'tricorn' || hatType === 'bicorne') {
    const brimW = hatType === 'bicorne' ? 0.62 : 0.54;
    const brim = MeshBuilder.CreateCylinder('tricornBrim', { height: 0.035, diameter: 0.52, tessellation: 12 }, scene);
    brim.material = crownColor; brim.scaling.set(hatType === 'bicorne' ? 1.55 : 1.12, 1, 1.0); addMesh(brim, hatNode, [0, 0.04, 0]);
    const crown = MeshBuilder.CreateCylinder('tricornCrown', { height: 0.17, diameterTop: 0.27, diameterBottom: 0.34, tessellation: 12 }, scene);
    crown.material = crownColor; addMesh(crown, hatNode, [0, 0.13, 0]);
    const n = hatType === 'bicorne' ? 2 : 3;
    for (let i = 0; i < n; i++) {
      const ang = hatType === 'bicorne' ? (i === 0 ? Math.PI / 2 : -Math.PI / 2) : (i / 3) * Math.PI * 2 + 0.5;
      const flap = MeshBuilder.CreateBox('tricornFlap', { width: 0.34, height: 0.13, depth: 0.035 }, scene);
      flap.material = crownColor;
      addMesh(flap, hatNode, [Math.sin(ang) * 0.23, 0.085, Math.cos(ang) * 0.23], [0.45, ang, 0]);
      const edge = MeshBuilder.CreateBox('tricornEdge', { width: 0.35, height: 0.022, depth: 0.045 }, scene);
      edge.material = bandMat;
      addMesh(edge, hatNode, [Math.sin(ang) * 0.26, 0.14, Math.cos(ang) * 0.26], [0.45, ang, 0]);
    }
    const band = MeshBuilder.CreateCylinder('hatBand', { height: 0.045, diameterTop: 0.325, diameterBottom: 0.345, tessellation: 12 }, scene);
    band.material = bandMat; addMesh(band, hatNode, [0, 0.075, 0]);
    if (!minimal) {
      const cockade = MeshBuilder.CreateSphere('cockade', { diameter: 0.09, segments: 6 }, scene);
      cockade.material = mat(scene, `cockade_${uid}`, cfg.pal.coat, 0.1); addMesh(cockade, hatNode, [0.08, 0.12, 0.235]);
    }
  } else if (hatType === 'straw') {
    const brim = MeshBuilder.CreateCylinder('strawBrim', { height: 0.03, diameter: 0.62, tessellation: 14 }, scene);
    brim.material = mat(scene, `straw_${uid}`, '#c8a55a', 0.03); addMesh(brim, hatNode, [0, 0.035, 0]);
    const crown = MeshBuilder.CreateCylinder('strawCrown', { height: 0.14, diameterTop: 0.2, diameterBottom: 0.3, tessellation: 12 }, scene);
    crown.material = brim.material; addMesh(crown, hatNode, [0, 0.12, 0]);
    const ribbon = MeshBuilder.CreateCylinder('strawRibbon', { height: 0.035, diameterTop: 0.27, diameterBottom: 0.3, tessellation: 12 }, scene);
    ribbon.material = mat(scene, `ribbon_${uid}`, cfg.pal.coat, 0.1); addMesh(ribbon, hatNode, [0, 0.075, 0]);
  } else if (hatType === 'bandana' || hatType === 'wrap') {
    // Snug head wrap: sits on the forehead/crown instead of a floating halo.
    const band = MeshBuilder.CreateTorus('bandana', { diameter: 0.225, thickness: 0.045, tessellation: 16 }, scene);
    band.material = mat(scene, `bandana_${uid}`, hatType === 'bandana' ? (cfg.pal.trim || '#b64a3a') : '#d4c7a8', 0.03);
    band.scaling.set(1.0, 1.0, 1.18);
    addMesh(band, hatNode, [0, -0.015, 0]);
    const knot = MeshBuilder.CreateSphere('bandKnot', { diameter: 0.075, segments: 6 }, scene);
    knot.material = band.material; addMesh(knot, hatNode, [0.065, -0.01, -0.115]);
    for (let i = 0; i < 2; i++) {
      const tail = MeshBuilder.CreateBox('bandTail', { width: 0.045, height: 0.19, depth: 0.018 }, scene);
      tail.material = band.material; addMesh(tail, hatNode, [0.075 + i * 0.038, -0.11, -0.125], [0.16, 0, -0.22 + i * 0.36]);
    }
  } else if (hatType === 'cap') {
    // Flat wool cap / sailor cap: low crown with a soft flat top and short
    // front visor, seated down over the hair rather than a floating dome.
    const crown = MeshBuilder.CreateCylinder('cap', { height: 0.09, diameterTop: 0.235, diameterBottom: 0.245, tessellation: 12 }, scene);
    crown.material = crownColor; crown.scaling.set(1.05, 1, 1.06); addMesh(crown, hatNode, [0, 0.075, -0.008]);
    const capTop = MeshBuilder.CreateCylinder('capTop', { height: 0.028, diameterTop: 0.285, diameterBottom: 0.25, tessellation: 12 }, scene);
    capTop.material = crownColor; capTop.scaling.set(1.05, 1, 1.08); addMesh(capTop, hatNode, [0, 0.13, -0.008]);
    const capBand = MeshBuilder.CreateCylinder('capBand', { height: 0.032, diameterTop: 0.248, diameterBottom: 0.252, tessellation: 12 }, scene);
    capBand.material = bandMat; capBand.scaling.set(1.05, 1, 1.06); addMesh(capBand, hatNode, [0, 0.052, -0.008]);
    if (!minimal) {
      const brim = MeshBuilder.CreateBox('capBrim', { width: 0.19, height: 0.018, depth: 0.095 }, scene);
      brim.material = crownColor; addMesh(brim, hatNode, [0, 0.052, 0.135], [0.16, 0, 0]);
    }
  } else if (hatType === 'fancy') {
    // Feathered court hat; the rigged hair mesh supplies the curls.
    const brim = MeshBuilder.CreateCylinder('fancyBrim', { height: 0.028, diameter: 0.43, tessellation: 14 }, scene);
    brim.material = mat(scene, `fancyHat_${uid}`, cfg.pal.trim || '#f0dcc0', 0.06); addMesh(brim, hatNode, [0, 0.04, -0.01]);
    const crown = MeshBuilder.CreateCylinder('fancyCrown', { height: 0.11, diameterTop: 0.21, diameterBottom: 0.26, tessellation: 12 }, scene);
    crown.material = brim.material; addMesh(crown, hatNode, [0, 0.105, -0.01]);
    const plume = MeshBuilder.CreateSphere('plume', { diameter: 0.12, segments: 6 }, scene);
    plume.material = mat(scene, `plume_${uid}`, '#f2e8dc', 0.05); plume.scaling.set(0.75, 1.5, 0.75);
    addMesh(plume, hatNode, [0.15, 0.16, -0.06], [0.2, 0, -0.5]);
  } else if (hatType === 'feather') {
    const band = MeshBuilder.CreateTorus('headband', { diameter: 0.222, thickness: 0.038, tessellation: 14 }, scene);
    band.scaling.set(1.0, 1.0, 1.18);
    band.material = gMats.leather; addMesh(band, hatNode, [0, -0.01, 0]);
    for (let i = 0; i < 2; i++) {
      const feather = MeshBuilder.CreateBox('feather', { width: 0.03, height: 0.27, depth: 0.026 }, scene);
      feather.material = mat(scene, `feather_${uid}_${i}`, i ? '#e8dcc0' : (cfg.pal.trim || '#d85c3a'), 0.05);
      addMesh(feather, hatNode, [-0.045 - i * 0.04, 0.115, -0.075], [-0.72, 0, 0.32 + i * 0.24]);
    }
  } else if (hatType === 'priest') {
    const cap = MeshBuilder.CreateCylinder('priestCap', { height: 0.11, diameterTop: 0.23, diameterBottom: 0.31, tessellation: 12 }, scene);
    cap.material = crownColor; addMesh(cap, hatNode, [0, 0.11, 0]);
  } else if (hatType === 'ragged') {
    // Open-front cowl: wraps the back/sides of the head and crowns it, with
    // the face left clear instead of a closed sphere floating overhead.
    const hoodMat = mat(scene, `rag_${uid}`, '#5c5040', 0.03);
    const hoodArc = 0.72;
    const cowl = MeshBuilder.CreateCylinder('ragHood', { height: 0.30, diameterTop: 0.265, diameterBottom: 0.33, tessellation: 12, arc: hoodArc, cap: Mesh.NO_CAP, sideOrientation: Mesh.DOUBLESIDE }, scene);
    cowl.material = hoodMat; cowl.scaling.set(1.04, 1, 1.08);
    addMesh(cowl, hatNode, [0, -0.07, 0], [0, -Math.PI * hoodArc + Math.PI / 2, 0]);
    const crownHood = MeshBuilder.CreateSphere('ragHoodTop', { diameter: 0.275, segments: 10, slice: 0.48 }, scene);
    crownHood.material = hoodMat; crownHood.scaling.set(1.04, 0.95, 1.12);
    addMesh(crownHood, hatNode, [0, 0.055, -0.008]);
  }
  attachToBone(hatNode, 'Head', headRest.add(new Vector3(0, 0.145, 0.0)), Quaternion.Identity(), 1);
  attachToBone(hatNode, 'Head', headRest.add(new Vector3(0, 0.145, 0.0)), Quaternion.Identity(), 1);
  return hatNode;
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
  const outfitPal = cfg.pal;
  const tintColor = hexColor(palette.coat || outfitPal.coat);
  const tint = WHITE.scale(1 - cfg.tint).add(tintColor.scale(cfg.tint)).scale(1.12);
  const inst = instantiateOutfit(scene, outfit, { name: uid, tint, cloneMaterials: true });
  if (!inst || !inst.skeleton) return null;

  // Outer rig root is the gameplay handle (+Z facing forward, matching existing
  // atan2(dx,dz) rotations). The imported model faces -Z, so wrap it in an
  // inner node turned 180 degrees.
  const root = new TransformNode(`char_${name}_${uid}`, scene);
  root.metadata = { noMerge: true, character: true };
  const modelRoot = new TransformNode(`charModel_${name}_${uid}`, scene);
  modelRoot.parent = root;
  // The imported Quaternius model faces -Z; turn it so the rig root faces +Z
  // (matching atan2(dx,dz) heading and the +Z period-regalia offsets).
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

  // ---- Materials for layered period clothing ----
  const gMats = {
    coat: mat(scene, `coat_${palette.coat}`, palette.coat, 0.08),
    trim: mat(scene, `trim_${palette.trim}`, palette.trim, 0.45),
    hat: mat(scene, `hat_${palette.hat || '#221812'}`, palette.hat || '#221812', 0.05),
    leather: mat(scene, `leather_${kind}_${uid}`, '#3a2517', 0.06),
    darkLeather: mat(scene, `dleather_${kind}_${uid}`, '#20140d', 0.05),
    linen: mat(scene, `linen_${kind}_${uid}`, '#e6dcc4', 0.04),
    steel: mat(scene, `csteel_${uid}`, '#c9ced6', 0.85),
    gold: mat(scene, `cgold_${uid}`, '#d9b454', 0.7),
    hair: mat(scene, `chair_${uid}`, cfg.female ? '#3c2518' : '#2a1c13', 0.05),
    dress: mat(scene, `cdress_${palette.coat}`, palette.coat, 0.14),
  };
  // Give brass/gold a metallic PBR feel.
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

  // ---- Hats / headwear (attached to Head) ----
  const headRest = restPos('Head');
  const hatType = opts.hat !== undefined ? opts.hat : (cfg.hat || null);
  const hatNode = buildRiggedHeadwear(scene, { uid, cfg, hatType, minimal, gMats, attachToBone, addMesh, headRest });

  const regaliaNode = buildRiggedRegalia(scene, {
    uid, cfg, minimal, kind, gMats, restPos, attachToBone, addMesh, hatNode, headRest,
  });
  const pelvisRest = restPos('pelvis');
  const spineRest = restPos('spine_03');

  // ---- Belt gear: scabbard, holster, pouch ----
  const gearList = cfg.gear || [];
  let scabbard = null;
  if (gearList.includes('scabbard') && !minimal) {
    scabbard = new TransformNode(`scabbard_${uid}`, scene);
    const sheath = MeshBuilder.CreateBox('sheath', { width: 0.055, height: 0.78, depth: 0.035 }, scene);
    sheath.material = gMats.darkLeather; addMesh(sheath, scabbard, [0, 0, 0]);
    const chape = MeshBuilder.CreateBox('sheathTip', { width: 0.065, height: 0.1, depth: 0.045 }, scene);
    chape.material = gMats.gold; addMesh(chape, scabbard, [0, -0.4, 0]);
    const throat = MeshBuilder.CreateBox('sheathThroat', { width: 0.07, height: 0.07, depth: 0.05 }, scene);
    throat.material = gMats.gold; addMesh(throat, scabbard, [0, 0.36, 0]);
    attachToBone(scabbard, 'pelvis', pelvisRest.add(new Vector3(-0.22, -0.15, -0.03)), Quaternion.RotationAxis(new Vector3(1, 0, 0), -0.36), 1);
  }
  if ((gearList.includes('holster') || gearList.includes('musket_sling')) && !minimal) {
    const holster = new TransformNode(`holster_${uid}`, scene);
    const pouch = MeshBuilder.CreateBox('holsterBody', { width: 0.11, height: 0.2, depth: 0.07 }, scene);
    pouch.material = gMats.leather; addMesh(pouch, holster, [0, 0, 0]);
    const flap = MeshBuilder.CreateBox('holsterFlap', { width: 0.12, height: 0.06, depth: 0.08 }, scene);
    flap.material = gMats.darkLeather; addMesh(flap, holster, [0, 0.07, 0.01]);
    const stud = MeshBuilder.CreateSphere('holsterStud', { diameter: 0.035, segments: 5 }, scene);
    stud.material = gMats.gold; addMesh(stud, holster, [0, 0.015, 0.05]);
    attachToBone(holster, 'pelvis', pelvisRest.add(new Vector3(0.19, 0.02, 0.07)), Quaternion.RotationAxis(new Vector3(1, 0, 0), 0.1), 1);
  }
  if (gearList.includes('pouch') && !minimal) {
    const pouch = MeshBuilder.CreateBox('beltPouch', { width: 0.13, height: 0.14, depth: 0.08 }, scene);
    pouch.material = gMats.leather;
    attachToBone(pouch, 'pelvis', pelvisRest.add(new Vector3(0.12, 0.0, 0.15)), Quaternion.Identity(), 1);
    const buckle = MeshBuilder.CreateSphere('pouchStud', { diameter: 0.035, segments: 5 }, scene);
    buckle.material = gMats.gold;
    attachToBone(buckle, 'pelvis', pelvisRest.add(new Vector3(0.12, 0.01, 0.195)), Quaternion.Identity(), 1);
  }
  if (gearList.includes('bottle') && !minimal) {
    const bottle = MeshBuilder.CreateCylinder('bottleGear', { height: 0.24, diameter: 0.075, tessellation: 8 }, scene);
    bottle.material = mat(scene, `bottle_${uid}`, '#3f5a3c', 0.35);
    attachToBone(bottle, 'pelvis', pelvisRest.add(new Vector3(0.2, -0.06, 0.08)), Quaternion.RotationAxis(new Vector3(1, 0, 0), 0.2), 1);
  }
  if (gearList.includes('tankard') && !minimal) {
    const tank = MeshBuilder.CreateCylinder('tankard', { height: 0.15, diameter: 0.11, tessellation: 8 }, scene);
    tank.material = mat(scene, `tank_${uid}`, '#8d8a82', 0.45);
    attachToBone(tank, 'pelvis', pelvisRest.add(new Vector3(-0.18, 0.0, 0.1)), Quaternion.Identity(), 1);
  }
  if (gearList.includes('hammer') && !minimal) {
    const hammer = new TransformNode(`hammer_${uid}`, scene);
    const haft = MeshBuilder.CreateBox('hammerHaft', { width: 0.035, height: 0.42, depth: 0.035 }, scene);
    haft.material = gMats.leather; addMesh(haft, hammer);
    const head = MeshBuilder.CreateBox('hammerHead', { width: 0.16, height: 0.075, depth: 0.08 }, scene);
    head.material = gMats.steel; addMesh(head, hammer, [0, 0.2, 0]);
    attachToBone(hammer, 'pelvis', pelvisRest.add(new Vector3(0.21, -0.18, 0.04)), Quaternion.RotationAxis(new Vector3(0, 0, 1), 0.3), 1);
  }
  if (gearList.includes('bundle') && !minimal) {
    const bundle = MeshBuilder.CreateSphere('bundle', { diameter: 0.38, segments: 7 }, scene);
    bundle.material = mat(scene, `bundle_${uid}`, '#85735a', 0.03);
    attachToBone(bundle, 'spine_02', spineRest.add(new Vector3(0, -0.14, -0.21)), Quaternion.Identity(), 1);
  }
  if (gearList.includes('cross') && !minimal) {
    const crossV = MeshBuilder.CreateBox('crossV', { width: 0.035, height: 0.2, depth: 0.025 }, scene);
    crossV.material = gMats.gold; attachToBone(crossV, 'spine_03', restPos('spine_03').add(new Vector3(0, -0.08, 0.14)), Quaternion.Identity(), 1);
    const crossH = MeshBuilder.CreateBox('crossH', { width: 0.12, height: 0.035, depth: 0.025 }, scene);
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

  const api = {
    root, modelRoot, skeleton, bones: boneMap, boneNode, outfit, kind, female: cfg.female,
    isRigged: true, animatedBy: 'ual-clips', gearRoot, hatNode, regaliaNode, scabbard,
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
        rigged: true, mode: 'ual-clips', outfit, state, clip: currentClip, baseState, autoLocomotion,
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
  const { kind = 'captain', name = 'figure', color = null, scale = 1, female = false, static: isStatic = false } = opts;
  const staticKey = isStatic ? `${kind}_${female}_${color || ''}` : null;
  if (staticKey && STATIC_TEMPLATES.has(staticKey)) {
    const root = new TransformNode(`char_${name}_${Math.floor(Math.random() * 1e6)}`, scene);
    root.scaling.setAll(scale);
    const clone = STATIC_TEMPLATES.get(staticKey).clone(`static_${name}`);
    clone.parent = root;
    clone.isPickable = false;
    let t = Math.random() * 10;
    return fallbackApi(root, [], [], [], null, scale, t, true, kind);
  }
  const pal = { ...(PALETTES[kind] || PALETTES.captain) };
  if (color) pal.coat = color;
  const root = new TransformNode(`char_${name}_${Math.floor(Math.random() * 1e6)}`, scene);
  root.metadata = { noMerge: true, character: true };
  const skin = mat(scene, `skin_${name}`, pal.skin, 0.1);
  const coat = mat(scene, `coat_${name}`, pal.coat, 0.08);
  const trim = mat(scene, `trim_${name}`, pal.trim, 0.3);
  const hatMat = mat(scene, `hat_${name}`, pal.hat || pal.coat, 0.05);
  const hairMat = mat(scene, `hair_${name}`, female ? '#3a2418' : '#2a1c12', 0.05);

  const torso = MeshBuilder.CreateCapsule(`torso_${name}`, { height: 0.95, radius: 0.27, tessellation: 8 }, scene);
  torso.material = coat; torso.position.y = 1.05; torso.parent = root;
  const hips = MeshBuilder.CreateCapsule(`hips_${name}`, { height: 0.4, radius: 0.24, tessellation: 8 }, scene);
  hips.material = female ? coat : mat(scene, `breeches_${name}`, '#2a2620', 0.05);
  hips.position.y = 0.68; hips.parent = root;
  const tails = MeshBuilder.CreateCylinder(`tails_${name}`, { height: 0.55, diameterTop: 0.42, diameterBottom: female ? 0.85 : 0.6, tessellation: 10 }, scene);
  tails.material = coat; tails.position.y = 0.52; tails.parent = root;

  const head = MeshBuilder.CreateSphere(`head_${name}`, { diameter: 0.36, segments: 10 }, scene);
  head.material = skin; head.position.y = 1.68; head.parent = root;
  const nose = MeshBuilder.CreateBox(`nose_${name}`, { width: 0.06, height: 0.07, depth: 0.1 }, scene);
  nose.material = skin; nose.position.set(0, 1.66, 0.18); nose.parent = root;
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = MeshBuilder.CreateSphere(`eye_${s}_${name}`, { diameter: 0.055, segments: 5 }, scene);
    eye.material = mat(scene, `eyeMat_${name}`, '#141210', 0.4);
    eye.position.set(s * 0.08, 1.72, 0.16);
    eye.parent = root; eyes.push(eye);
  }
  const hair = MeshBuilder.CreateSphere(`hair_${name}`, { diameter: 0.4, segments: 8 }, scene);
  hair.material = hairMat; hair.position.set(0, 1.72, -0.03); hair.scaling.set(1, 0.85, 1); hair.parent = root;
  if (female) {
    const bun = MeshBuilder.CreateSphere(`bun_${name}`, { diameter: 0.22, segments: 6 }, scene);
    bun.material = hairMat; bun.position.set(0, 1.62, -0.2); bun.parent = root;
    const skirt = MeshBuilder.CreateCylinder(`skirt_${name}`, { height: 0.75, diameterTop: 0.4, diameterBottom: 1.05, tessellation: 12 }, scene);
    skirt.material = coat; skirt.position.y = 0.42; skirt.parent = root;
  }
  if (pal.hat !== null) {
    const crown = MeshBuilder.CreateCylinder(`hat_${name}`, { height: 0.28, diameterTop: 0.3, diameterBottom: 0.34, tessellation: 10 }, scene);
    crown.material = hatMat; crown.position.y = 1.9; crown.parent = root;
    const brim = MeshBuilder.CreateCylinder(`brim_${name}`, { height: 0.04, diameter: 0.62, tessellation: 14 }, scene);
    brim.material = hatMat; brim.position.y = 1.78; brim.parent = root;
  }
  const arms = [];
  for (const s of [-1, 1]) {
    const arm = MeshBuilder.CreateCapsule(`arm_${s}_${name}`, { height: 0.72, radius: 0.09, tessellation: 6 }, scene);
    arm.material = coat;
    arm.position.set(s * 0.34, 1.2, 0);
    arm.rotation.z = s * 0.12;
    arm.parent = root;
    arms.push(arm);
  }
  const legs = [];
  for (const s of [-1, 1]) {
    const leg = MeshBuilder.CreateCapsule(`leg_${s}_${name}`, { height: 0.72, radius: 0.1, tessellation: 6 }, scene);
    leg.material = mat(scene, `stocking_${name}`, '#d8cfc0', 0.05);
    leg.position.set(s * 0.13, 0.4, 0);
    leg.parent = root;
    legs.push(leg);
  }
  const collar = MeshBuilder.CreateCylinder(`collar_${name}`, { height: 0.12, diameterTop: 0.3, diameterBottom: 0.38, tessellation: 10 }, scene);
  collar.material = trim; collar.position.y = 1.46; collar.parent = root;
  const belt = MeshBuilder.CreateCylinder(`belt_${name}`, { height: 0.09, diameterTop: 0.53, diameterBottom: 0.55, tessellation: 12 }, scene);
  belt.material = hatMat; belt.position.y = 0.9; belt.parent = root;
  const buckle = MeshBuilder.CreateBox(`buckle_${name}`, { width: 0.1, height: 0.09, depth: 0.04 }, scene);
  buckle.material = trim; buckle.position.set(0, 0.9, 0.275); buckle.parent = root;

  const officer = ['captain', 'governor', 'guard', 'noble', 'musician', 'priest', 'patrician', 'soldier'].includes(kind);
  if (officer && !female) {
    for (const s of [-1, 1]) {
      const lapel = MeshBuilder.CreateBox(`lapel_${s}_${name}`, { width: 0.1, height: 0.46, depth: 0.04 }, scene);
      lapel.material = trim; lapel.position.set(s * 0.11, 1.2, 0.245); lapel.rotation.z = s * 0.14; lapel.parent = root;
    }
  }
  if (['captain', 'guard', 'pirate', 'native', 'noble', 'soldier', 'scoundrel'].includes(kind) && !female) {
    const sash = MeshBuilder.CreateBox(`sash_${name}`, { width: 0.085, height: 0.84, depth: 0.05 }, scene);
    sash.material = trim; sash.position.set(0.02, 1.08, 0.255); sash.rotation.z = 0.58; sash.parent = root;
  }
  if (officer || kind === 'captain') {
    for (let i = 0; i < 3; i++) {
      const btn = MeshBuilder.CreateSphere(`btn_${i}_${name}`, { diameter: 0.045, segments: 5 }, scene);
      btn.material = trim; btn.position.set(female ? 0 : 0.065, 1.34 - i * 0.16, 0.27); btn.parent = root;
    }
  }
  if (['captain', 'governor', 'guard', 'noble', 'patrician', 'soldier'].includes(kind)) {
    for (const s of [-1, 1]) {
      const ep = MeshBuilder.CreateBox(`epaulette_${s}_${name}`, { width: 0.17, height: 0.05, depth: 0.21 }, scene);
      ep.material = trim; ep.position.set(s * 0.34, 1.55, 0); ep.parent = root;
    }
  }
  for (const s of [-1, 1]) {
    const cuff = MeshBuilder.CreateCylinder(`cuff_${s}_${name}`, { height: 0.09, diameterTop: 0.2, diameterBottom: 0.22, tessellation: 7 }, scene);
    cuff.material = trim; cuff.position.set(s * 0.355, 0.9, 0); cuff.parent = root;
  }
  const bootMat = mat(scene, `boots_${name}`, '#2a1c14', 0.08);
  if (!female) {
    for (const s of [-1, 1]) {
      const boot = MeshBuilder.CreateBox(`boot_${s}_${name}`, { width: 0.15, height: 0.18, depth: 0.28 }, scene);
      boot.material = bootMat; boot.position.set(s * 0.13, 0.09, 0.05); boot.parent = root;
    }
  }
  if (['captain', 'pirate', 'guard', 'tavern', 'governor', 'soldier'].includes(kind) && !female) {
    const stache = MeshBuilder.CreateBox(`stache_${name}`, { width: 0.13, height: 0.03, depth: 0.04 }, scene);
    stache.material = hairMat; stache.position.set(0, 1.62, 0.195); stache.parent = root;
  }
  if (pal.hat !== null) {
    const band = MeshBuilder.CreateCylinder(`hatband_${name}`, { height: 0.055, diameterTop: 0.315, diameterBottom: 0.34, tessellation: 10 }, scene);
    band.material = trim; band.position.y = 1.82; band.parent = root;
  }
  let heldSword = null, heldGun = null;
  const attachHeld = (slot) => {
    const node = new TransformNode(`held_${slot}_${name}`, scene);
    return node;
  };
  // Scabbard + sword.
  const swordMesh = MeshBuilder.CreateCylinder(`sword_${name}`, { height: 0.8, diameterTop: 0.015, diameterBottom: 0.035, tessellation: 4 }, scene);
  swordMesh.material = mat(scene, `steel_${name}`, '#c8ccd2', 0.9);
  swordMesh.position.set(-0.42, 0.75, 0.1); swordMesh.rotation.z = -0.25; swordMesh.parent = root;
  const hilt = MeshBuilder.CreateBox(`hilt_${name}`, { width: 0.18, height: 0.04, depth: 0.05 }, scene);
  hilt.material = trim; hilt.position.set(-0.42, 1.12, 0.1); hilt.parent = root;
  heldSword = swordMesh; heldGun = hilt;
  root.scaling.setAll(scale * (cfg?.scale || 1));
  if (isStatic) {
    const merged = Mesh.MergeMeshes(root.getChildMeshes().filter((m) => m.getTotalVertices() > 0), true, true, undefined, false, true);
    if (merged && staticKey) {
      merged.parent = null;
      merged.setEnabled(false);
      merged.isPickable = false;
      STATIC_TEMPLATES.set(staticKey, merged);
      const clone = merged.clone(`static_${name}`);
      clone.parent = root;
      clone.isPickable = false;
    } else if (merged) {
      merged.parent = root;
      merged.isPickable = false;
    }
  }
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
  api.debugInfo = () => ({ rigged: false, mode: 'procedural', outfit: 'primitives', state: api.state, clip: null, animating: !api.isStatic, frame: null, boneCount: 0, weapon: api.activeWeapons?.type || null, weaponId: null, position: root.position.asArray(), scale: root.scaling.x, t: api._t });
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
  const sleeveMat = mat(scene, `fpSleeve_${coatColor}`, coatColor, 0.1);
  const cuffMat = mat(scene, `fpCuff_${trimColor}`, trimColor, 0.35);
  const skinMat = mat(scene, 'fpSkin', '#c98f6a', 0.15);
  const gloveMat = mat(scene, 'fpGlove', '#3a2518', 0.08);
  let weaponNode = null, leftArm = null, rightArm = null, itemId = null;
  let sway = 0, bob = 0, recoil = 0, swing = 0, reloadT = 0, reloadMax = 1.4, kickT = 0;

  function buildArm(side, { long = false } = {}) {
    const arm = new TransformNode(`fpArm_${side}`, scene);
    arm.parent = root;
    const a = MeshBuilder.CreateBox(`fpSleeve_${side}`, { width: 0.095, height: 0.095, depth: 0.38 }, scene);
    a.material = sleeveMat; a.parent = arm; a.position.set(0, -0.04, -0.16);
    const cuff = MeshBuilder.CreateBox(`fpCuff_${side}`, { width: 0.105, height: 0.105, depth: 0.08 }, scene);
    cuff.material = cuffMat; cuff.parent = arm; cuff.position.set(0, -0.02, 0.05);
    const hand = MeshBuilder.CreateSphere(`fpHand_${side}`, { diameter: 0.095, segments: 8 }, scene);
    hand.material = gloveMat; hand.parent = arm; hand.position.set(0, 0.0, 0.1); hand.scaling.set(0.9, 0.8, 1.1);
    const thumb = MeshBuilder.CreateBox(`fpThumb_${side}`, { width: 0.034, height: 0.035, depth: 0.07 }, scene);
    thumb.material = gloveMat; thumb.parent = arm; thumb.position.set(side === 'r' ? -0.035 : 0.035, 0.025, 0.13); thumb.rotation.y = side === 'r' ? 0.5 : -0.5;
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
      rightArm.scaling.setAll(0.86);
      rightArm.position.set(basePos[0] - 0.015, basePos[1] - 0.035, basePos[2] - 0.04);
      rightArm.rotation.set(-0.12, 0.1, -0.12);
      leftArm = buildArm('l');
      leftArm.scaling.setAll(0.86);
      leftArm.position.set(basePos[0] - (isLong ? 0.04 : 0.05), basePos[1] - 0.07, basePos[2] + (isLong ? 0.2 : 0.08));
      leftArm.rotation.set(-0.1, isLong ? 0.32 : 0.52, isLong ? 0.26 : 0.5);
    } else {
      // Sword held low in the right hand, blade rising diagonally across the view.
      const scale = itemId === 'boarding_axe' ? 0.62 : itemId === 'rapier' || itemId === 'smallsword' || itemId === 'balanced_sword' ? 0.53 : 0.58;
      w.scaling.setAll(scale);
      basePos = itemId === 'boarding_axe' ? [0.27, -0.27, 0.56] : [0.27, -0.28, 0.58];
      baseRot = itemId === 'boarding_axe' ? [-0.48, -0.22, 0.3] : [-0.62, -0.26, 0.34];
      w.position.set(...basePos); w.rotation.set(...baseRot);
      rightArm = buildArm('r');
      rightArm.scaling.setAll(0.86);
      rightArm.position.set(basePos[0] - 0.01, basePos[1] - 0.02, basePos[2] - 0.04);
      rightArm.rotation.set(-0.22, 0.14, -0.38);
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
          if (rightArm) rightArm.position.y = bp[1] - 0.035 - reloadPhase * 0.1 + breathe * 0.6;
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
