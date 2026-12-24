// Period sword and firearm meshes. Every weapon family has its own silhouette:
// curved cutlass with brass knuckle bow, cup-hilt rapier, gentleman's smallsword,
// heavy broadsword, boarding axe, swept-hilt balanced sword, and flintlock /
// matchlock / duelling pistols, blunderbuss, musket, carbine and brace of pistols.
// Weapon local +Z points down the blade or barrel; origin sits at the grip.
import {
  MeshBuilder, Mesh, VertexData, Color3, Vector3, TransformNode,
} from '@babylonjs/core';
import { Mat } from './materials.js';

const MATS = new Map();
function wMat(scene, key, hex, metallic = 0.2, roughness = 0.55, emissive = null) {
  const k = `${scene.uid || 0}_${key}`;
  if (MATS.has(k)) return MATS.get(k);
  const m = new Mat(`wmat_${key}`, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.metallic = metallic;
  m.roughness = roughness;
  m.environmentIntensity = 0.9;
  if (emissive) m.emissiveColor = Color3.FromHexString(emissive);
  MATS.set(k, m);
  return m;
}

function prism(scene, name, length, width, thick, { curve = 0, tipWidth = 0.05, taperStart = 0.08, material = null, point = true } = {}) {
  // Tapered blade along +Z, diamond-ish cross section, optionally curved in X.
  const zs = [0, length * 0.18, length * 0.72, length];
  const ws = [width * 0.78, width, width * 0.82, width * tipWidth];
  const ts = [thick * 0.7, thick, thick * 0.75, thick * 0.15];
  const pos = [], idx = [];
  for (let i = 0; i < zs.length; i++) {
    const z = zs[i];
    const cx = curve * Math.sin((i / (zs.length - 1)) * Math.PI * 0.72);
    const w = ws[i], t = ts[i];
    // 4 verts: left, top ridge, right, bottom ridge
    pos.push(cx - w / 2, 0, z, cx, t / 2, z, cx + w / 2, 0, z, cx, -t / 2, z);
  }
  for (let i = 0; i < zs.length - 1; i++) {
    for (let r = 0; r < 4; r++) {
      const a = i * 4 + r, b = i * 4 + ((r + 1) % 4);
      const c = (i + 1) * 4 + r, d = (i + 1) * 4 + ((r + 1) % 4);
      idx.push(a, c, b, b, c, d);
    }
  }
  // end caps
  if (point) {
    const tip = pos.length / 3;
    const lx = curve * Math.sin(Math.PI * 0.72), lz = length + width * 0.7;
    pos.push(lx, 0, lz);
    idx.push((zs.length - 1) * 4, tip, (zs.length - 1) * 4 + 1, (zs.length - 1) * 4 + 1, tip, (zs.length - 1) * 4 + 2, (zs.length - 1) * 4 + 2, tip, (zs.length - 1) * 4 + 3, (zs.length - 1) * 4 + 3, tip, (zs.length - 1) * 4);
  }
  idx.push(0, 1, 2, 0, 2, 3);
  const normals = [];
  VertexData.ComputeNormals(pos, idx, normals);
  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = pos; vd.indices = idx; vd.normals = normals;
  vd.applyToMesh(mesh);
  if (material) mesh.material = material;
  return mesh;
}

function add(root, mesh, p = null, r = null) {
  if (p) mesh.position.set(p[0], p[1], p[2]);
  if (r) mesh.rotation.set(r[0], r[1], r[2]);
  mesh.parent = root;
  return mesh;
}

function cylinderZ(scene, name, len, dTop, dBottom, mat, tess = 8) {
  const m = MeshBuilder.CreateCylinder(name, { height: len, diameterTop: dTop, diameterBottom: dBottom, tessellation: tess }, scene);
  m.rotation.x = Math.PI / 2;
  m.material = mat;
  return m;
}

function box(scene, name, w, h, d, mat) {
  const m = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
  m.material = mat;
  return m;
}

export function buildWeaponMesh(scene, itemId = 'cutlass', { namePrefix = 'wpn', firstPerson = false } = {}) {
  const root = new TransformNode(`weapon_${namePrefix}_${itemId}`, scene);
  const steel = wMat(scene, 'steel', '#d7dde4', 0.92, 0.24);
  const bright = wMat(scene, 'bright', '#eef3f8', 0.96, 0.16);
  const darkSteel = wMat(scene, 'darksteel', '#59616b', 0.86, 0.34);
  const brass = wMat(scene, 'brass', '#d6a94a', 0.86, 0.3);
  const gold = wMat(scene, 'gold', '#e7c565', 0.9, 0.25);
  const wood = wMat(scene, 'wood', '#5a351d', 0.05, 0.62);
  const darkWood = wMat(scene, 'darkwood', '#321d11', 0.05, 0.58);
  const leather = wMat(scene, 'leather', '#33221a', 0.02, 0.78);
  const scale = firstPerson ? 1.0 : 1.0;

  if (itemId === 'rapier') {
    add(root, prism(scene, 'rapier_blade', 1.02, 0.032, 0.018, { curve: 0.0, tipWidth: 0.03, material: bright }));
    const cup = add(root, MeshBuilder.CreateCylinder('rapier_cup', { height: 0.045, diameterTop: 0.18, diameterBottom: 0.1, tessellation: 12 }, scene), [0, 0, 0.06], [Math.PI / 2, 0, 0]);
    cup.material = gold;
    add(root, MeshBuilder.CreateTorus('rapier_ring', { diameter: 0.15, thickness: 0.018, tessellation: 16 }, scene), [0, 0, 0.03], [Math.PI / 2, 0, 0]).material = gold;
    add(root, cylinderZ(scene, 'rapier_grip', 0.16, 0.032, 0.038, leather), [0, 0, -0.06]);
    add(root, MeshBuilder.CreateSphere('rapier_pommel', { diameter: 0.07, segments: 8 }, scene), [0, 0, -0.16]).material = gold;
    add(root, box(scene, 'rapier_quillon', 0.24, 0.022, 0.026, gold), [0, 0, 0.01]);
  } else if (itemId === 'smallsword') {
    add(root, prism(scene, 'small_blade', 0.8, 0.026, 0.016, { curve: 0, tipWidth: 0.025, material: bright }));
    const guard = add(root, MeshBuilder.CreateSphere('small_guard', { diameter: 0.13, segments: 10, slice: 0.55 }, scene), [0, 0, 0.055], [Math.PI / 2, 0, 0]);
    guard.material = steel; guard.scaling.set(1, 0.55, 1);
    add(root, MeshBuilder.CreateTorus('small_ring', { diameter: 0.12, thickness: 0.014, tessellation: 14 }, scene), [0, 0, 0.015], [Math.PI / 2, 0, 0]).material = gold;
    add(root, cylinderZ(scene, 'small_grip', 0.13, 0.028, 0.034, leather), [0, 0, -0.05]);
    add(root, MeshBuilder.CreateSphere('small_pommel', { diameter: 0.055, segments: 8 }, scene), [0, 0, -0.125]).material = gold;
  } else if (itemId === 'broadsword') {
    add(root, prism(scene, 'broad_blade', 0.92, 0.085, 0.026, { curve: 0, tipWidth: 0.12, material: steel }));
    add(root, box(scene, 'broad_guard', 0.34, 0.034, 0.045, brass), [0, 0, 0.02]);
    for (const s of [-1, 1]) add(root, MeshBuilder.CreateSphere('broad_guardball', { diameter: 0.06, segments: 6 }, scene), [s * 0.17, 0, 0.02]).material = brass;
    add(root, cylinderZ(scene, 'broad_grip', 0.23, 0.044, 0.05, leather), [0, 0, -0.1]);
    add(root, MeshBuilder.CreateSphere('broad_pommel', { diameter: 0.09, segments: 8 }, scene), [0, 0, -0.235]).material = darkSteel;
    // fuller line
    add(root, box(scene, 'broad_fuller', 0.017, 0.03, 0.52, darkSteel), [0, 0.002, 0.33]);
  } else if (itemId === 'boarding_axe') {
    add(root, cylinderZ(scene, 'axe_haft', 0.86, 0.042, 0.055, wood), [0, 0, 0.16]);
    add(root, box(scene, 'axe_head', 0.04, 0.28, 0.24, darkSteel), [0, 0.02, 0.56]);
    add(root, box(scene, 'axe_edge', 0.032, 0.36, 0.07, bright), [0, 0.02, 0.67]);
    add(root, box(scene, 'axe_spike', 0.035, 0.05, 0.18, steel), [0, 0.02, 0.42]);
    add(root, MeshBuilder.CreateTorus('axe_band', { diameter: 0.085, thickness: 0.022, tessellation: 10 }, scene), [0, 0, 0.5], [Math.PI / 2, 0, 0]).material = brass;
    add(root, MeshBuilder.CreateTorus('axe_band2', { diameter: 0.085, thickness: 0.022, tessellation: 10 }, scene), [0, 0, 0.25], [Math.PI / 2, 0, 0]).material = brass;
    add(root, MeshBuilder.CreateSphere('axe_pommel', { diameter: 0.07, segments: 6 }, scene), [0, 0, -0.28]).material = brass;
  } else if (itemId === 'balanced_sword') {
    add(root, prism(scene, 'bal_blade', 0.96, 0.052, 0.022, { curve: 0.01, tipWidth: 0.05, material: bright }));
    add(root, MeshBuilder.CreateTorus('bal_guard', { diameter: 0.2, thickness: 0.022, tessellation: 16 }, scene), [0, 0, 0.018], [Math.PI / 2, 0, 0]).material = brass;
    add(root, box(scene, 'bal_quillon', 0.28, 0.024, 0.03, brass), [0, 0, 0.018]);
    add(root, MeshBuilder.CreateTorus('bal_knuckle', { diameter: 0.15, thickness: 0.02, tessellation: 12, arc: 0.55 }, scene), [0.045, 0, -0.07], [0, Math.PI / 2, Math.PI / 2]).material = brass;
    add(root, cylinderZ(scene, 'bal_grip', 0.2, 0.038, 0.044, leather), [0, 0, -0.09]);
    add(root, MeshBuilder.CreateSphere('bal_pommel', { diameter: 0.08, segments: 8 }, scene), [0, 0, -0.205]).material = gold;
  } else if (['flintlock_pistol', 'matchlock_pistol', 'duelling_pistol', 'brace_pistols', 'blunderbuss', 'musket', 'carbine'].includes(itemId)) {
    const isLong = ['blunderbuss', 'musket', 'carbine'].includes(itemId);
    const isBlunder = itemId === 'blunderbuss';
    const isMatch = itemId === 'matchlock_pistol';
    const isDuel = itemId === 'duelling_pistol';
    const isBrace = itemId === 'brace_pistols';
    const barrelLen = isLong ? (itemId === 'musket' ? 1.22 : itemId === 'blunderbuss' ? 0.92 : 1.02) : isDuel ? 0.46 : 0.36;
    const stockLen = isLong ? 0.52 : 0.26;
    // Barrel
    const barrel = cylinderZ(scene, 'gun_barrel', barrelLen, isBlunder ? 0.095 : 0.038, isBlunder ? 0.05 : 0.044, darkSteel, 10);
    add(root, barrel, [0, 0.025, 0.08 + barrelLen / 2]);
    // Muzzle ring / flare
    add(root, MeshBuilder.CreateTorus('muzzle_ring', { diameter: isBlunder ? 0.115 : 0.052, thickness: 0.018, tessellation: 12 }, scene), [0, 0.025, 0.08 + barrelLen], [Math.PI / 2, 0, 0]).material = brass;
    if (isBlunder) add(root, cylinderZ(scene, 'blunder_flare', 0.13, 0.13, 0.06, brass, 12), [0, 0.025, 0.06 + barrelLen]);
    // Barrel bands
    for (let i = 0; i < (isLong ? 3 : 1); i++) {
      add(root, MeshBuilder.CreateTorus('gun_band', { diameter: isBlunder ? 0.075 : 0.056, thickness: 0.013, tessellation: 10 }, scene), [0, 0.025, 0.14 + i * (barrelLen * 0.3)], [Math.PI / 2, 0, 0]).material = brass;
    }
    // Stock
    const stock = box(scene, 'gun_stock', 0.052, 0.1, stockLen, wood);
    add(root, stock, [0, -0.035, -stockLen / 2 + 0.04]);
    stock.rotation.x = -0.09;
    if (isLong) {
      const fore = box(scene, 'gun_forestock', 0.05, 0.06, barrelLen * 0.72, wood);
      add(root, fore, [0, -0.012, 0.12 + barrelLen * 0.34]);
    }
    // Grip
    const grip = box(scene, 'gun_grip', 0.048, 0.12, 0.085, darkWood);
    add(root, grip, [0, -0.115, -0.035]);
    grip.rotation.x = 0.42;
    add(root, MeshBuilder.CreateSphere('gun_pommel', { diameter: 0.07, segments: 8 }, scene), [0, -0.175, -0.075]).material = brass;
    // Lock plate + hammer
    add(root, box(scene, 'gun_lock', 0.028, 0.075, 0.15, brass), [0.03, 0.005, 0.02]);
    const hammer = box(scene, 'gun_hammer', 0.026, 0.085, 0.038, darkSteel);
    add(root, hammer, [0.045, 0.07, isMatch ? 0.03 : 0.04]); hammer.rotation.z = -0.45;
    if (isMatch) {
      // Matchlock serpentine with glowing slow-match tip.
      add(root, box(scene, 'match_arm', 0.018, 0.11, 0.026, darkSteel), [0.04, 0.095, 0.08]).rotation.z = -0.7;
      add(root, MeshBuilder.CreateSphere('match_ember', { diameter: 0.032, segments: 6 }, scene), [0.065, 0.15, 0.095]).material = wMat(scene, 'ember', '#ff7a2a', 0.1, 0.4, '#ff6a1a');
    }
    add(root, MeshBuilder.CreateTorus('trigger_guard', { diameter: 0.075, thickness: 0.012, tessellation: 10, arc: 0.55 }, scene), [0, -0.055, 0.015], [Math.PI / 2, 0, Math.PI / 2]).material = brass;
    add(root, box(scene, 'trigger', 0.014, 0.05, 0.018, steel), [0, -0.065, 0.015]).rotation.x = 0.25;
    if (isLong) {
      // Ramrod under barrel and a sling ring.
      add(root, cylinderZ(scene, 'ramrod', barrelLen * 0.9, 0.014, 0.014, darkWood, 6), [0, -0.01, 0.08 + barrelLen * 0.45]);
      if (itemId === 'musket') add(root, box(scene, 'bayonet_lug', 0.03, 0.04, 0.1, steel), [0, 0.02, 0.08 + barrelLen + 0.04]);
    }
    if (isDuel || isBrace) {
      // Gold inlay and finer grain for duelling pieces.
      add(root, box(scene, 'gun_inlay', 0.056, 0.018, stockLen * 0.45, gold), [0, -0.004, -stockLen * 0.25 + 0.04]);
    }
    if (isBrace) {
      // Second pistol slung beside the first.
      const b2 = cylinderZ(scene, 'second_barrel', 0.32, 0.034, 0.038, darkSteel, 8);
      add(root, b2, [0.075, 0.055, 0.25]);
      add(root, MeshBuilder.CreateTorus('second_ring', { diameter: 0.05, thickness: 0.012, tessellation: 10 }, scene), [0.075, 0.055, 0.41], [Math.PI / 2, 0, 0]).material = brass;
    }
  } else {
    // Default: sailor's cutlass — curved broad blade with brass knuckle bow.
    add(root, prism(scene, 'cutlass_blade', 0.72, 0.072, 0.024, { curve: 0.075, tipWidth: 0.11, material: steel }));
    add(root, box(scene, 'cutlass_guard', 0.2, 0.03, 0.04, brass), [0, 0, 0.02]);
    const bow = MeshBuilder.CreateTorus('cutlass_bow', { diameter: 0.17, thickness: 0.022, tessellation: 14, arc: 0.58 }, scene);
    bow.material = brass; add(root, bow, [0.0, 0.0, -0.05], [Math.PI / 2, Math.PI / 2, Math.PI / 2]);
    add(root, cylinderZ(scene, 'cutlass_grip', 0.17, 0.036, 0.044, darkWood), [0, 0, -0.065]);
    add(root, MeshBuilder.CreateSphere('cutlass_pommel', { diameter: 0.07, segments: 8 }, scene), [0, 0, -0.16]).material = brass;
    add(root, box(scene, 'cutlass_back', 0.02, 0.028, 0.55, darkSteel), [0.02, 0.004, 0.34]);
  }
  root.scaling.setAll(scale);
  root.metadata = { itemId, weapon: true };
  return root;
}

// Muzzle / blade tip in weapon-root local space for effects and tracing.
export function weaponTipLocal(itemId, stats = null) {
  const range = stats?.reach || (stats?.weaponType === 'firearm' ? 18 : 1.2);
  return new Vector3(0, 0.03, range);
}

export function disposeWeapon(weaponRoot) {
  try { weaponRoot?.dispose(false, false); } catch { /* ignore */ }
}
