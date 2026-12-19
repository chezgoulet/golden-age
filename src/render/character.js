// Procedural characters. Low-poly but characterful: period coats, tricornes,
// skirts, periwigs and facial animation (blink/talk) driven by transforms.
// One model serves the captain, townsfolk, governors, daughters and guards.
import { MeshBuilder, StandardMaterial, Color3, TransformNode, Vector3, Mesh } from '@babylonjs/core';
import { Mat } from './materials.js';

const PALETTES = {
  captain: { coat: '#23406a', trim: '#e6bd55', skin: '#c98f6a', hat: '#1c1510' },
  governor: { coat: '#74283c', trim: '#f0ca6a', skin: '#d0a17c', hat: '#2a1a18' },
  daughter: { coat: '#a8436a', trim: '#f2dfc0', skin: '#e0b48f', hat: null },
  tavern: { coat: '#7a5330', trim: '#d8c090', skin: '#c9916a', hat: '#3a2a1c' },
  merchant: { coat: '#3f5c42', trim: '#d0b46a', skin: '#c9906a', hat: '#2a2018' },
  guard: { coat: '#a63434', trim: '#e6bf4c', skin: '#c08a62', hat: '#20242c' },
  priest: { coat: '#363640', trim: '#e6dece', skin: '#d0a17c', hat: null },
  pirate: { coat: '#3c2b24', trim: '#b64a3a', skin: '#b07a52', hat: '#141010' },
  native: { coat: '#8a6a3a', trim: '#c8a85a', skin: '#a06a42', hat: null },
  musician: { coat: '#4c3a6c', trim: '#d8b870', skin: '#c9916a', hat: '#241c2a' },
  shipwright: { coat: '#5c462c', trim: '#c0a068', skin: '#c08058', hat: null },
  guardian: { coat: '#3c5c42', trim: '#b8c468', skin: '#7a6a4a', hat: null },
  noble: { coat: '#5c2e5c', trim: '#f0dcc0', skin: '#d8a882', hat: '#2a1a2a' },
};

const STATIC_TEMPLATES = new Map();

export function createCharacter(scene, { kind = 'captain', name = 'figure', color = null, scale = 1, female = false, static: isStatic = false } = {}) {
  const staticKey = isStatic ? `${kind}_${female}_${color || ''}` : null;
  if (staticKey && STATIC_TEMPLATES.has(staticKey)) {
    const root = new TransformNode(`char_${name}_${Math.floor(Math.random() * 1e6)}`, scene);
    root.scaling.setAll(scale);
    const clone = STATIC_TEMPLATES.get(staticKey).clone(`static_${name}`);
    clone.parent = root;
    clone.isPickable = false;
    let t = Math.random() * 10;
    return {
      root, arms: [], legs: [], eyes: [], head: null,
      setPosition(x, y, z) { root.position.set(x, y, z); },
      setRotation(y) { root.rotation.y = y; },
      update(dt, moving = 0) { t += dt; root.position.y += Math.sin(t * 2 + moving * 6) * 0.004 * (moving > 0.1 ? 1 : 0.15); },
      dispose() { root.dispose(false, false); },
    };
  }
  const pal = { ...(PALETTES[kind] || PALETTES.captain) };
  if (color) pal.coat = color;
  const root = new TransformNode(`char_${name}_${Math.floor(Math.random() * 1e6)}`, scene);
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
  // Coat tails / skirt.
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
  // Collar, belt + buckle, cuffs and boots add period silhouette/contrast.
  const collar = MeshBuilder.CreateCylinder(`collar_${name}`, { height: 0.12, diameterTop: 0.3, diameterBottom: 0.38, tessellation: 10 }, scene);
  collar.material = trim; collar.position.y = 1.46; collar.parent = root;
  const belt = MeshBuilder.CreateCylinder(`belt_${name}`, { height: 0.09, diameterTop: 0.53, diameterBottom: 0.55, tessellation: 12 }, scene);
  belt.material = hatMat; belt.position.y = 0.9; belt.parent = root;
  const buckle = MeshBuilder.CreateBox(`buckle_${name}`, { width: 0.1, height: 0.09, depth: 0.04 }, scene);
  buckle.material = trim; buckle.position.set(0, 0.9, 0.275); buckle.parent = root;

  const officer = ['captain', 'governor', 'guard', 'noble', 'musician', 'priest'].includes(kind);
  if (officer && !female) {
    for (const s of [-1, 1]) {
      const lapel = MeshBuilder.CreateBox(`lapel_${s}_${name}`, { width: 0.1, height: 0.46, depth: 0.04 }, scene);
      lapel.material = trim; lapel.position.set(s * 0.11, 1.2, 0.245); lapel.rotation.z = s * 0.14; lapel.parent = root;
    }
  }
  if (['captain', 'guard', 'pirate', 'native', 'noble'].includes(kind) && !female) {
    const sash = MeshBuilder.CreateBox(`sash_${name}`, { width: 0.085, height: 0.84, depth: 0.05 }, scene);
    sash.material = trim; sash.position.set(0.02, 1.08, 0.255); sash.rotation.z = 0.58; sash.parent = root;
  }
  if (officer || kind === 'captain') {
    for (let i = 0; i < 3; i++) {
      const btn = MeshBuilder.CreateSphere(`btn_${i}_${name}`, { diameter: 0.045, segments: 5 }, scene);
      btn.material = trim; btn.position.set(female ? 0 : 0.065, 1.34 - i * 0.16, 0.27); btn.parent = root;
    }
  }
  if (['captain', 'governor', 'guard', 'noble'].includes(kind)) {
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
  if (['captain', 'pirate', 'guard', 'tavern', 'governor'].includes(kind) && !female) {
    const stache = MeshBuilder.CreateBox(`stache_${name}`, { width: 0.13, height: 0.03, depth: 0.04 }, scene);
    stache.material = hairMat; stache.position.set(0, 1.62, 0.195); stache.parent = root;
  }
  if (pal.hat !== null) {
    const band = MeshBuilder.CreateCylinder(`hatband_${name}`, { height: 0.055, diameterTop: 0.315, diameterBottom: 0.34, tessellation: 10 }, scene);
    band.material = trim; band.position.y = 1.82; band.parent = root;
  }

  // Sword.
  if (kind === 'captain' || kind === 'guard' || kind === 'pirate') {
    const blade = MeshBuilder.CreateCylinder(`sword_${name}`, { height: 0.8, diameterTop: 0.015, diameterBottom: 0.035, tessellation: 4 }, scene);
    blade.material = mat(scene, `steel_${name}`, '#c8ccd2', 0.9);
    blade.position.set(-0.42, 0.75, 0.1); blade.rotation.z = -0.25; blade.parent = root;
    const hilt = MeshBuilder.CreateBox(`hilt_${name}`, { width: 0.18, height: 0.04, depth: 0.05 }, scene);
    hilt.material = trim; hilt.position.set(-0.42, 1.12, 0.1); hilt.parent = root;
  }
  root.scaling.setAll(scale);
  let t = Math.random() * 10;
  let walk = 0;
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
  return {
    root, arms, legs, eyes, head,
    setPosition(x, y, z) { root.position.set(x, y, z); },
    setRotation(y) { root.rotation.y = y; },
    update(dt, moving = 0, talking = 0) {
      t += dt;
      if (isStatic) {
        root.position.y += Math.sin(t * 2 + moving * 6) * 0.004 * (moving > 0.1 ? 1 : 0.15);
        return;
      }
      walk += dt * (2 + moving * 8);
      const swing = Math.sin(walk) * moving * 0.55;
      legs[0].rotation.x = swing;
      legs[1].rotation.x = -swing;
      arms[0].rotation.x = -swing * 0.7;
      arms[1].rotation.x = swing * 0.7;
      root.position.y += Math.sin(t * 2 + moving * 6) * 0.006 * (moving > 0.1 ? 1 : 0.2);
      const blink = (Math.sin(t * 0.7) > 0.995) ? 0.2 : 1;
      eyes.forEach((e) => e.scaling.set(1, blink, 1));
      if (talking > 0) head.rotation.z = Math.sin(t * 16) * 0.05;
      else head.rotation.z = 0;
    },
    dispose() { root.dispose(false, false); },
  };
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


// Warm one static template of each town archetype at startup so the first
// landing never pays PBR pipeline-compilation cost mid-transition.
export function prewarmCharacters(scene) {
  const kinds = ['merchant', 'tavern', 'pirate', 'governor', 'guard', 'priest', 'shipwright', 'native', 'daughter'];
  const roots = [];
  for (const kind of kinds) {
    try {
      const c = createCharacter(scene, { kind, name: `prewarm_${kind}`, static: true, female: kind === 'daughter' });
      c.root.position.set(kinds.indexOf(kind) * 3, -420, 0);
      roots.push(c.root);
    } catch { /* non-fatal */ }
  }
  setTimeout(() => { for (const r of roots) r.setEnabled(false); }, 800);
}
