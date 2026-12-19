// Every port is a real 3D place. Islands are generated from deterministic
// seeded noise, towns are laid out around a harbour plaza and styled by nation
// (English brick, French mansard, Spanish arcades and tile, Dutch stepped
// gables, native thatch, mission chapels, pirate shacks). Buildings, docks,
// forts, NPCs and night lighting are all built here. The layout object is also
// used by stealth (obstacles, guard posts) and by interactions.
import {
  MeshBuilder, Mesh, VertexData, Color3, Vector3, TransformNode, Matrix, Quaternion,
  DynamicTexture, Texture, PointLight, Color4,
} from '@babylonjs/core';
import {
  Mat, plasterTexture, stoneTexture, roofTileTexture, thatchTexture, woodPlankTexture,
  woodGrainTexture, foliageTexture, grassTexture, windowTexture, cobbleTexture, awningTexture,
} from './materials.js';
import { RNG, hashString } from '../core/rng.js';
import { createCharacter, createCrowd } from './character.js';

const MAT_CACHE = new Map();
const sharedMat = (key, make) => { if (!MAT_CACHE.has(key)) MAT_CACHE.set(key, make()); return MAT_CACHE.get(key); };

const NATION_FLAG = { England: '#c9463f', France: '#4a6fbf', Spain: '#d8b13c', Netherlands: '#e08a3c', Pirate: '#333333', Native: '#5f8a4c' };

const STYLES = {
  english: { wall: '#c8b7a2', wall2: '#8f6a4e', roof: '#7a3b32', trim: '#e6dcc8', road: '#8a7d68', awning: '#7a2f2f' },
  french: { wall: '#d8cdb8', wall2: '#b9a98c', roof: '#4a5568', trim: '#f0e6cf', road: '#9a8f7a', awning: '#34506a' },
  spanish: { wall: '#e6d9c0', wall2: '#d6c09a', roof: '#b0552f', trim: '#8a5a32', road: '#b8a88a', awning: '#a8452f' },
  dutch: { wall: '#b06a52', wall2: '#8a4a3a', roof: '#3a3a42', trim: '#e8ddc8', road: '#8f8470', awning: '#b0602f' },
  native: { wall: '#9a8a5a', wall2: '#7a6a42', roof: '#5a4a2a', trim: '#c8b88a', road: '#7a6a4a', awning: '#4a5a32' },
  mission: { wall: '#e8e0cc', wall2: '#d0c4a8', roof: '#8a4a32', trim: '#c8b088', road: '#a89878', awning: '#8a3a2f' },
  haven: { wall: '#6a5a46', wall2: '#4a3f32', roof: '#3a3028', trim: '#8a7a5a', road: '#6a5a45', awning: '#5a2a2a' },
};

function hexToRgb(hex) {
  const h = String(hex).replace('#', '');
  const s = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}
function mixHex(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  const f = (i) => Math.round(A[i] + (B[i] - A[i]) * t).toString(16).padStart(2, '0');
  return `#${f(0)}${f(1)}${f(2)}`;
}
function shadeHex(hex, amount) {
  const [r, g, b] = hexToRgb(hex);
  const f = (v) => Math.max(0, Math.min(255, Math.round(amount >= 0 ? v + (255 - v) * amount : v * (1 + amount))));
  return `#${[f(r), f(g), f(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function mergeStaticTown(root, portId) {
  const list = root.getChildMeshes().filter((m) => m.getTotalVertices() > 0 && m.material && !m.metadata?.noMerge
    && !m.name.startsWith('island_') && !m.name.startsWith('far') && !m.name.startsWith('char_') && !m.name.startsWith('crowd'));
  if (list.length < 2) return null;
  try {
    const merged = Mesh.MergeMeshes(list, true, true, undefined, false, true);
    if (!merged) return null;
    merged.name = `mergedTown_${portId}`;
    merged.parent = root;
    merged.isPickable = false;
    merged.receiveShadows = true;
    merged.metadata = { noMerge: true };
    return merged;
  } catch (err) {
    console.warn('[port] static merge failed', err?.message || err);
    return null;
  }
}

function styleFor(port) {
  if (port.type === 'mission') return STYLES.mission;
  if (port.type === 'village') return STYLES.native;
  if (port.type === 'haven' || port.style === 'haven') return STYLES.haven;
  return STYLES[port.style] || STYLES.spanish;
}

// ---- Deterministic island + town layout ----
export function generateTownLayout(port) {
  const rng = new RNG(port.id, 'layout');
  const deco = new RNG(port.id, 'deco');
  const style = styleFor(port);
  const size = port.size || 2;
  const islandRadius = 150 + size * 24;
  const plateau = 78 + size * 9;
  const buildings = [];
  const points = {};

  const add = (type, label, x, z, w, d, h, extra = {}) => {
    const b = { id: type, type, label, x, z, w, d, h, ...extra };
    buildings.push(b);
    points[type] = { x, z, label };
    return b;
  };
  const isVillage = port.type === 'village';
  const isMission = port.type === 'mission';
  const isHaven = port.type === 'haven' || port.isHaven;

  if (isVillage) {
    add('chief', 'Chief\u2019s Longhouse', 0, -30, 16, 12, 6, { roof: 'thatch', kind: 'native' });
    add('market', 'Village Market', -22, 0, 14, 10, 4, { roof: 'thatch', kind: 'native' });
    add('shaman', 'Shaman\u2019s Hut', 24, -10, 9, 9, 5, { roof: 'thatch', kind: 'native' });
    points.dock = { x: 0, z: 58, label: 'Landing' };
  } else if (isMission) {
    add('church', 'Mission Church', 0, -26, 13, 22, 11, { roof: 'gable', kind: 'mission', tower: true });
    add('mission', 'Mission House', -24, -6, 14, 11, 7, { roof: 'tile', kind: 'mission' });
    add('market', 'Mission Store', 22, 4, 12, 9, 5, { roof: 'tile', kind: 'mission' });
    points.dock = { x: 0, z: 56, label: 'Landing' };
  } else {
    add('governor', 'Governor\u2019s House', 0, -40, 18, 14, 10, { roof: 'hip', grand: true });
    add('tavern', port.tavern || 'The Tavern', 30, 0, 14, 11, 7, { roof: 'gable', sign: true });
    add('market', 'Market Square', -28, 12, 22, 14, 0, { open: true });
    add('shipwright', 'Shipwright', 44, 34, 15, 11, 7, { roof: 'gable' });
    add('church', isVillage ? 'Shrine' : 'Church', -34, -26, 12, 18, 12, { roof: 'gable', tower: true });
    add('prison', 'Prison', 30, -30, 11, 10, 8, { roof: 'flat', bars: true });
    add('fort', 'Fort', -58, -50, 22, 18, 9, { roof: 'flat', fort: true });
    points.dock = { x: 0, z: 62, label: 'Harbour' };
  }
  points.plaza = { x: 0, z: 6, label: 'Plaza' };

  // Scattered houses.
  const houseCount = isVillage ? 8 : 6 + size * 3;
  for (let i = 0; i < houseCount; i++) {
    const a = rng.float(-Math.PI * 0.95, -Math.PI * 0.05) + (rng.next() < 0.5 ? Math.PI : 0);
    const r = rng.float(38, plateau * 0.82);
    const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.9 - 6;
    if (Math.hypot(x - 0, z + 40) < 22 && !isVillage) continue;
    add(`house${i}`, 'House', x, z, rng.float(7, 12), rng.float(6, 10), rng.float(4.5, 7.5), {
      roof: isVillage ? 'thatch' : rng.pick(['gable', 'hip', 'tile']),
      house: true,
    });
  }

  const palms = [];
  for (let i = 0; i < 26 + size * 4; i++) {
    const a = rng.float(0, Math.PI * 2);
    const r = rng.float(plateau + 6, islandRadius * 0.72);
    palms.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, h: rng.float(6, 12), lean: rng.float(-0.2, 0.2) });
  }
  const props = [];
  if (!isVillage) {
    for (let i = 0; i < 6; i++) {
      props.push({ type: rng.pick(['barrel', 'crate', 'barrel', 'cannon', 'crate']), x: rng.float(-50, 50), z: rng.float(-35, 40) });
    }
  }
  // Guard posts for stealth gameplay.
  const guards = [];
  const guardCount = Math.min(10, 3 + Math.floor(size * 1.5));
  for (let i = 0; i < guardCount; i++) {
    const a = (i / guardCount) * Math.PI * 2;
    const r = 28 + rng.float(0, 30);
    guards.push({
      x: Math.cos(a) * r, z: Math.sin(a) * r,
      patrol: [
        { x: Math.cos(a) * r, z: Math.sin(a) * r },
        { x: Math.cos(a + 0.9) * r, z: Math.sin(a + 0.9) * r },
        { x: Math.cos(a - 0.4) * (r + 8), z: Math.sin(a - 0.4) * (r + 8) },
      ],
    });
  }

  // ---- Visual dressing (separate RNG stream so gameplay layout stays put) ----
  for (const b of buildings) {
    b.wallVariant = deco.int(0, 2);
    b.roofVariant = deco.int(0, 1);
    b.chimney = b.roof !== 'flat' && b.roof !== 'thatch' && deco.next() < 0.72;
    b.timber = !b.open && b.kind !== 'native' && (b.type === 'tavern' || b.type === 'shipwright' || (b.house && deco.next() < 0.38));
    b.awning = !b.open && (b.type === 'tavern' || b.type === 'shipwright' || (b.house && deco.next() < 0.28));
    b.doorX = b.type === 'church' ? b.w * 0.08 : deco.float(-0.18, 0.18) * b.w;
  }
  if (!isVillage) {
    const market = buildings.find((b) => b.type === 'market');
    const mx = market?.x ?? -28, mz = market?.z ?? 12;
    const spots = [
      [mx - 8, mz + 7], [mx + 8, mz + 7], [mx - 8, mz - 7], [mx + 8, mz - 7],
      [mx - 1, mz + 8], [mx - 1, mz - 8], [-9, 30], [9, 26], [-6, 40], [12, 18],
    ];
    for (const [x, z] of spots) {
      props.push({ type: deco.pick(['barrel', 'crate', 'crate', 'barrel']), x: x + deco.float(-1.2, 1.2), z: z + deco.float(-1.2, 1.2) });
    }
  }
  const bushes = [];
  for (let i = 0; i < 18 + size * 3; i++) {
    const a = deco.float(0, Math.PI * 2);
    const r = deco.float(18, plateau * 0.94);
    const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.95 - 4;
    if (buildings.some((b) => Math.abs(x - b.x) < b.w / 2 + 1.6 && Math.abs(z - b.z) < b.d / 2 + 1.6)) continue;
    bushes.push({ x, z, s: deco.float(0.75, 1.7), c: deco.int(0, 1) });
  }
  const lanterns = [
    { x: -9, z: 27 }, { x: 9, z: 24 }, { x: -38, z: 4 }, { x: 22, z: 10 },
    { x: -6, z: 46 }, { x: 6, z: 46 }, { x: 30, z: -12 }, { x: -26, z: -34 },
  ];
  return {
    portId: port.id, name: port.name, style, isVillage, isMission, isHaven,
    islandRadius, plateau, buildings, points, palms, props, guards, bushes, lanterns,
    houses: buildings.filter((b) => b.house),
    obstacles: buildings.filter((b) => !b.open && b.h > 2).map((b) => ({ x: b.x, z: b.z, w: b.w + 1, d: b.d + 1 })),
  };
}

export function islandHeightAt(layout, x, z) {
  const r = Math.hypot(x, z);
  const edge = layout.islandRadius * (1 + Math.sin(Math.atan2(z, x) * 3 + 1) * 0.06 + Math.sin(Math.atan2(z, x) * 5) * 0.04);
  if (r < layout.plateau) return 2.2;
  if (r < layout.plateau + 22) {
    const t = (r - layout.plateau) / 22;
    return 2.2 * (1 - t) + 0.9 * t;
  }
  if (r < edge) {
    const t = (r - layout.plateau - 22) / Math.max(1, edge - layout.plateau - 22);
    return 0.9 * (1 - t) - 0.4 * t;
  }
  return Math.max(-9, -0.4 - (r - edge) * 0.09);
}

function islandMesh(scene, layout, style) {
  const rings = 26, seg = 64;
  const R = layout.islandRadius * 1.45;
  const positions = [], indices = [], colors = [], uvs = [];
  const sand = new Color4(0.82, 0.74, 0.52, 1);
  const grass = new Color4(0.28, 0.42, 0.2, 1);
  const darkGrass = new Color4(0.17, 0.3, 0.14, 1);
  const rock = new Color4(0.38, 0.36, 0.32, 1);
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const r = t * R;
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const wobble = 1 + Math.sin(a * 3 + 1) * 0.06 + Math.sin(a * 5) * 0.04;
      const x = Math.cos(a) * r * wobble;
      const z = Math.sin(a) * r * wobble;
      const y = islandHeightAt(layout, x, z);
      positions.push(x, y, z);
      uvs.push(j / seg * 4, t * 4);
      let c;
      if (y < 0.45) c = sand;
      else if (y < 1.3) c = Color4.Lerp(sand, grass, (y - 0.45) / 0.85);
      else if (y < 2.0) c = Color4.Lerp(grass, darkGrass, (y - 1.3) / 0.7);
      else c = grass;
      if (layout.isVillage) c = Color4.Lerp(c, darkGrass, 0.25);
      colors.push(c.r, c.g, c.b, 1);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * seg + j, b = i * seg + ((j + 1) % seg);
      const c = (i + 1) * seg + j, d = (i + 1) * seg + ((j + 1) % seg);
      indices.push(a, c, b, b, c, d);
    }
  }
  const mesh = new Mesh(`island_${layout.portId}`, scene);
  const vd = new VertexData();
  vd.positions = positions; vd.indices = indices; vd.colors = colors; vd.uvs = uvs;
  const normals = [];
  VertexData.ComputeNormals(positions, indices, normals);
  vd.normals = normals;
  vd.applyToMesh(mesh);
  mesh.useVertexColors = true;
  const mat = new Mat(`islandMat_${layout.portId}`, scene);
  mat.diffuseColor = new Color3(0.95, 0.95, 0.9);
  mat.diffuseTexture = grassTexture(scene);
  mat.roughness = 0.92;
  mat.metallic = 0;
  mat.environmentIntensity = 0.35;
  mesh.material = mat;
  mesh.receiveShadows = true;
  return mesh;
}

function mat(scene, name, hex, gloss = 0.08, opts = {}) {
  const m = new Mat(name, scene);
  m.diffuseColor = opts.tintWhite ? new Color3(1, 1, 1) : Color3.FromHexString(hex);
  if (opts.texture) m.diffuseTexture = opts.texture;
  if (opts.roughness != null) m.roughness = opts.roughness;
  if (opts.metallic != null) m.metallic = opts.metallic;
  if (opts.roughness == null && opts.metallic == null) {
    m.specularColor = new Color3(gloss, gloss, gloss);
    m.specularPower = 32;
  }
  if (opts.environmentIntensity != null) m.environmentIntensity = opts.environmentIntensity;
  return m;
}

function roofFor(scene, b, mats, layout) {
  const { w, d, h, roof } = b;
  const root = new TransformNode(`roof_${layout.portId}_${b.id}`, scene);
  const roofMat = (b.roofVariant && mats.roof2) ? mats.roof2 : mats.roof;
  if (roof === 'thatch') {
    const cone = MeshBuilder.CreateCylinder(`thatch`, { height: h * 0.7, diameterTop: 0.4, diameterBottom: Math.max(w, d) * 1.25, tessellation: 10 }, scene);
    cone.material = mats.thatch;
    cone.position.y = h * 0.55;
    cone.parent = root;
  } else if (roof === 'hip' || b.tower) {
    const cone = MeshBuilder.CreateCylinder(`hip`, { height: Math.min(w, d) * 0.55, diameterTop: 0.2, diameterBottom: Math.max(w, d) * 1.18, tessellation: 4 }, scene);
    cone.rotation.y = Math.PI / 4;
    cone.material = roofMat;
    cone.position.y = (b.tower ? h * 1.15 : h * 0.55);
    cone.parent = root;
  } else if (roof === 'tile') {
    const cone = MeshBuilder.CreateCylinder(`tile`, { height: Math.min(w, d) * 0.42, diameterTop: 0.3, diameterBottom: Math.max(w, d) * 1.15, tessellation: 4 }, scene);
    cone.rotation.y = Math.PI / 4;
    cone.material = roofMat;
    cone.position.y = h * 0.54;
    cone.parent = root;
  } else if (roof === 'flat') {
    const parapet = MeshBuilder.CreateBox('parapet', { width: w + 0.6, height: 0.7, depth: d + 0.6 }, scene);
    parapet.material = mats.wall2;
    parapet.position.y = h + 0.3;
    parapet.parent = root;
  } else {
    // Gable roof: two slanted boxes + a ridge cap.
    for (const s of [-1, 1]) {
      const slab = MeshBuilder.CreateBox('gable', { width: w * 1.18, height: 0.22, depth: d * 0.62 }, scene);
      slab.material = roofMat;
      slab.position.set(0, h + d * 0.16, s * d * 0.22);
      slab.rotation.x = s * 0.55;
      slab.parent = root;
    }
    const ridge = MeshBuilder.CreateBox('ridge', { width: w * 1.2, height: 0.24, depth: 0.32 }, scene);
    ridge.material = roofMat;
    ridge.position.y = h + d * 0.31;
    ridge.parent = root;
  }
  return root;
}

function buildBuilding(scene, b, layout, mats, nightLights) {
  const root = new TransformNode(`b_${layout.portId}_${b.id}`, scene);
  const style = layout.style;
  if (b.open) {
    // Market square: striped stalls, crates, barrels and hanging lanterns.
    for (let i = 0; i < 4; i++) {
      const sx = b.x + (i - 1.5) * 5.2 + (i > 1 ? 0.4 : -0.2);
      const sz = b.z + (i % 2 ? 2 : -2);
      const stall = MeshBuilder.CreateBox(`stall${i}`, { width: 4.2, height: 1.1, depth: 2.6 }, scene);
      stall.material = mats.wood; stall.position.set(sx, 2.2 + 0.55, sz); stall.parent = root;
      const canopy = MeshBuilder.CreateBox(`canopy${i}`, { width: 5.2, height: 0.14, depth: 3.6 }, scene);
      canopy.material = i % 2 ? mats.awningAlt : mats.awning;
      canopy.position.set(sx, 2.2 + 2.9, sz); canopy.rotation.z = 0.12; canopy.parent = root;
      const valance = MeshBuilder.CreateBox(`valance${i}`, { width: 5.2, height: 0.42, depth: 0.08 }, scene);
      valance.material = i % 2 ? mats.awningAlt : mats.awning;
      valance.position.set(sx, 2.2 + 2.62, sz + 1.75); valance.parent = root;
      for (const px of [-2.05, 2.05]) for (const pz of [-1.4, 1.4]) {
        const post = MeshBuilder.CreateCylinder('post', { height: 3, diameter: 0.12, tessellation: 5 }, scene);
        post.material = mats.wood; post.position.set(sx + px, 2.2 + 1.5, sz + pz); post.parent = root;
      }
      const crate = MeshBuilder.CreateBox('mcrate', { size: 0.8 }, scene);
      crate.material = mats.wood2; crate.position.set(sx + 1.05, 2.2 + 1.4, sz + 0.15); crate.rotation.y = 0.22; crate.parent = root;
      const crate2 = MeshBuilder.CreateBox('mcrate', { size: 0.55 }, scene);
      crate2.material = mats.wood2; crate2.position.set(sx + 0.35, 2.2 + 1.28, sz + 1.05); crate2.rotation.y = -0.3; crate2.parent = root;
      const barrel = MeshBuilder.CreateCylinder('mbarrel', { height: 1.0, diameterTop: 0.66, diameterBottom: 0.78, tessellation: 9 }, scene);
      barrel.material = mats.wood; barrel.position.set(sx - 1.25, 2.2 + 0.95, sz + 0.7); barrel.parent = root;
      // Hanging lantern from the stall corner.
      const lamp = MeshBuilder.CreateSphere(`stallLamp${i}`, { diameter: 0.26, segments: 6 }, scene);
      lamp.material = mats.lantern;
      lamp.position.set(sx - 2.05, 2.2 + 2.45, sz + 1.4);
      lamp.parent = root;
    }
    return { root };
  }
  const base = MeshBuilder.CreateBox(`body_${b.id}`, { width: b.w, height: b.h, depth: b.d }, scene);
  const wallMats = [mats.wall, mats.wall2, mats.wall3 || mats.wall];
  base.material = wallMats[(b.wallVariant || 0) % wallMats.length];
  base.position.set(b.x, 2.2 + b.h / 2, b.z);
  base.parent = root;
  // Plinth.
  const plinth = MeshBuilder.CreateBox('plinth', { width: b.w + 1, height: 0.5, depth: b.d + 1 }, scene);
  plinth.material = mats.stone; plinth.position.set(b.x, 2.2 + 0.25, b.z); plinth.parent = root;

  if (b.roof !== 'flat') {
    const roof = roofFor(scene, b, mats, layout);
    roof.position.set(b.x, 2.2, b.z);
    roof.parent = root;
  } else {
    const roof = roofFor(scene, b, mats, layout);
    roof.position.set(b.x, 2.2, b.z);
    roof.parent = root;
  }

  // Facade trim band and optional timber framing.
  if (b.h > 3) {
    const band = MeshBuilder.CreateBox('trimband', { width: b.w + 0.18, height: 0.2, depth: b.d + 0.18 }, scene);
    band.material = b.timber ? mats.wood : mats.trim;
    band.position.set(b.x, 2.2 + b.h * 0.58, b.z);
    band.parent = root;
    if (b.timber) {
      for (const s of [-1, 1]) {
        const post = MeshBuilder.CreateBox('timber', { width: 0.2, height: b.h, depth: 0.2 }, scene);
        post.material = mats.wood;
        post.position.set(b.x + s * (b.w / 2 - 0.05), 2.2 + b.h / 2, b.z + b.d / 2 + 0.06);
        post.parent = root;
      }
      const beam = MeshBuilder.CreateBox('timber', { width: b.w + 0.1, height: 0.22, depth: 0.22 }, scene);
      beam.material = mats.wood;
      beam.position.set(b.x, 2.2 + b.h - 0.24, b.z + b.d / 2 + 0.08);
      beam.parent = root;
    }
  }

  // Windows: painted warm panes with frames; lit by the shared emissive map at night.
  const addWindow = (wx, wy, wz, ry, sw = 1.05, sh = 1.55) => {
    const win = MeshBuilder.CreatePlane(`win_${b.id}`, { width: sw, height: sh, sideOrientation: Mesh.DOUBLESIDE }, scene);
    win.material = mats.window;
    win.position.set(wx, wy, wz);
    win.rotation.y = ry;
    win.parent = root;
  };
  const isChurch = b.type === 'church';
  const rows = Math.min(3, Math.max(1, Math.floor((b.h - 1.3) / 3.1)));
  const colsFront = Math.min(4, Math.max(1, Math.floor((b.w - 1.4) / 3.4)));
  const frontZ = b.z + b.d / 2 + 0.045;
  const backZ = b.z - b.d / 2 - 0.045;
  for (let r = 0; r < rows; r++) {
    const wy = 2.2 + 2.25 + r * 3.05;
    if (wy + 0.9 > 2.2 + b.h) break;
    for (let c = 0; c < colsFront; c++) {
      const wx = b.x + (c - (colsFront - 1) / 2) * (b.w / (colsFront + 0.45));
      if (Math.abs(wx - (b.x + (b.doorX || 0))) < 1.0 && r === 0 && !isChurch) continue;
      addWindow(wx, wy, frontZ, 0, isChurch ? 0.85 : 1.05, isChurch ? 2.3 : 1.55);
      if (!b.house) addWindow(wx, wy, backZ, Math.PI, isChurch ? 0.85 : 1.05, isChurch ? 2.3 : 1.55);
    }
    if (!isChurch) {
      for (const side of [-1, 1]) {
        const colsSide = Math.max(1, Math.min(2, Math.floor((b.d - 1.4) / 3.6)));
        for (let c = 0; c < colsSide; c++) {
          const wz = b.z + (c - (colsSide - 1) / 2) * (b.d / (colsSide + 0.6));
          addWindow(b.x + side * (b.w / 2 + 0.045), wy, wz, side > 0 ? Math.PI / 2 : -Math.PI / 2);
        }
      }
    }
  }
  // Door + stone step on the front facade.
  if (b.type !== 'fort' && !b.bars) {
    const doorX = b.x + (b.doorX || 0);
    const door = MeshBuilder.CreatePlane(`door_${b.id}`, { width: isChurch ? 1.55 : 1.15, height: isChurch ? 2.6 : 2.2, sideOrientation: Mesh.DOUBLESIDE }, scene);
    door.material = mats.wood2;
    door.position.set(doorX, 2.2 + (isChurch ? 1.3 : 1.1), frontZ + 0.02);
    door.parent = root;
    const step = MeshBuilder.CreateBox('step', { width: 1.75, height: 0.22, depth: 0.55 }, scene);
    step.material = mats.stone;
    step.position.set(doorX, 2.2 + 0.11, frontZ + 0.28);
    step.parent = root;
    const lintel = MeshBuilder.CreateBox('lintel', { width: isChurch ? 2.0 : 1.5, height: 0.18, depth: 0.16 }, scene);
    lintel.material = b.timber ? mats.wood : mats.trim;
    lintel.position.set(doorX, 2.2 + (isChurch ? 2.68 : 2.28), frontZ + 0.02);
    lintel.parent = root;
    if (b.awning) {
      const canopy = MeshBuilder.CreateBox('bAwning', { width: 3.1, height: 0.12, depth: 1.75 }, scene);
      canopy.material = (b.wallVariant % 2) ? mats.awningAlt : mats.awning;
      canopy.position.set(doorX, 2.2 + 2.86, frontZ + 0.72);
      canopy.rotation.x = 0.24;
      canopy.parent = root;
      for (const s of [-1, 1]) {
        const post = MeshBuilder.CreateCylinder('awnpost', { height: 2.75, diameter: 0.1, tessellation: 5 }, scene);
        post.material = mats.wood;
        post.position.set(doorX + s * 1.42, 2.2 + 1.38, frontZ + 1.46);
        post.parent = root;
      }
    }
  }
  if (b.chimney) {
    const chH = 2.2;
    const roofH = Math.min(b.w, b.d) * 0.38;
    const chimney = MeshBuilder.CreateBox('chimney', { width: 0.75, height: chH, depth: 0.75 }, scene);
    chimney.material = mats.stone;
    chimney.position.set(b.x + b.w * 0.26, 2.2 + b.h + roofH * 0.45, b.z - b.d * 0.12);
    chimney.parent = root;
    const cap = MeshBuilder.CreateBox('chimneyCap', { width: 0.95, height: 0.18, depth: 0.95 }, scene);
    cap.material = mats.trim;
    cap.position.set(chimney.position.x, chimney.position.y + chH / 2 + 0.08, chimney.position.z);
    cap.parent = root;
  }

  if (b.grand) {
    // Portico, steps and flanking lanterns.
    const portico = MeshBuilder.CreateBox('portico', { width: b.w * 0.55, height: 3.6, depth: 1.4 }, scene);
    portico.material = mats.trim; portico.position.set(b.x, 2.2 + 1.8, b.z + b.d / 2 + 0.7); portico.parent = root;
    for (const s of [-1, 1]) {
      const col = MeshBuilder.CreateCylinder('col', { height: 3.6, diameter: 0.5, tessellation: 8 }, scene);
      col.material = mats.trim; col.position.set(b.x + s * b.w * 0.22, 2.2 + 1.8, b.z + b.d / 2 + 1.2); col.parent = root;
      const lamp = MeshBuilder.CreateSphere('govLamp', { diameter: 0.34, segments: 6 }, scene);
      lamp.material = mats.lantern;
      lamp.position.set(b.x + s * b.w * 0.28, 2.2 + 3.25, b.z + b.d / 2 + 1.32);
      lamp.parent = root;
    }
    const flagPole = MeshBuilder.CreateCylinder('flagpole', { height: 10, diameter: 0.12, tessellation: 6 }, scene);
    flagPole.material = mats.wood; flagPole.position.set(b.x, 2.2 + b.h + 5, b.z - b.d / 2); flagPole.parent = root;
    const flag = MeshBuilder.CreatePlane('townflag', { width: 3.4, height: 1.8, sideOrientation: Mesh.DOUBLESIDE }, scene);
    const fm = new Mat('townFlagMat', scene);
    fm.diffuseColor = Color3.FromHexString(NATION_FLAG[layout.nation] || '#c9463f');
    fm.emissiveColor = Color3.FromHexString(NATION_FLAG[layout.nation] || '#c9463f').scale(0.4);
    fm.backFaceCulling = false;
    flag.material = fm; flag.position.set(b.x + 1.7, 2.2 + b.h + 8.5, b.z - b.d / 2); flag.parent = root;
    nightLights.push(new Vector3(b.x, 5, b.z + b.d / 2 + 2));
  }
  if (b.tower) {
    const tower = MeshBuilder.CreateBox('tower', { width: b.w * 0.42, height: b.h * 1.7, depth: b.w * 0.42 }, scene);
    tower.material = mats.wall; tower.position.set(b.x + b.w * 0.38, 2.2 + b.h * 0.85, b.z + b.d * 0.35); tower.parent = root;
    const spire = MeshBuilder.CreateCylinder('spire', { height: 4.5, diameterTop: 0.05, diameterBottom: b.w * 0.55, tessellation: 4 }, scene);
    spire.rotation.y = Math.PI / 4; spire.material = mats.roof; spire.position.set(b.x + b.w * 0.38, 2.2 + b.h * 1.7 + 2.2, b.z + b.d * 0.35); spire.parent = root;
  }
  if (b.bars) {
    for (let i = 0; i < 5; i++) {
      const bar = MeshBuilder.CreateBox('bar', { width: 0.12, height: 2.2, depth: 0.12 }, scene);
      bar.material = mats.iron; bar.position.set(b.x - 1.4 + i * 0.7, 2.2 + 1.6, b.z + b.d / 2 + 0.08); bar.parent = root;
    }
    nightLights.push(new Vector3(b.x, 4, b.z + b.d / 2 + 1));
  }
  if (b.fort) {
    // Battlements and guns.
    for (let i = 0; i < 6; i++) {
      const merlon = MeshBuilder.CreateBox('merlon', { width: 1.6, height: 1.4, depth: 1.2 }, scene);
      merlon.material = mats.stone; merlon.position.set(b.x - b.w / 2 + i * (b.w / 5), 2.2 + b.h + 0.7, b.z + b.d / 2); merlon.parent = root;
    }
    for (let i = 0; i < 4; i++) {
      const gun = MeshBuilder.CreateCylinder('fortgun', { height: 2.6, diameter: 0.55, tessellation: 8 }, scene);
      gun.material = mats.iron; gun.rotation.x = Math.PI / 2; gun.position.set(b.x - b.w / 2 + 3 + i * 4, 2.2 + 2.4, b.z + b.d / 2 + 1.4); gun.parent = root;
    }
    nightLights.push(new Vector3(b.x, 6, b.z));
  }
  if (b.sign) {
    const sign = MeshBuilder.CreatePlane('sign', { width: 4.6, height: 1.2, sideOrientation: Mesh.DOUBLESIDE }, scene);
    const dt = new DynamicTexture(`sign_${b.id}`, { width: 512, height: 128 }, scene, true);
    const ctx = dt.getContext();
    ctx.fillStyle = '#2a1c12'; ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#d8b34a'; ctx.lineWidth = 6; ctx.strokeRect(4, 4, 504, 120);
    ctx.fillStyle = '#e8d6b0'; ctx.font = 'bold 44px Georgia'; ctx.textAlign = 'center';
    ctx.fillText(String(b.label).toUpperCase().slice(0, 22), 256, 80);
    dt.update();
    const sm = new Mat('signMat', scene);
    sm.diffuseTexture = dt; sm.emissiveColor = new Color3(0.25, 0.2, 0.15);
    sign.material = sm;
    sign.position.set(b.x, 2.2 + 4.2, b.z + b.d / 2 + 0.7);
    sign.parent = root;
    nightLights.push(new Vector3(b.x, 4.5, b.z + b.d / 2 + 2));
  }
  return { root };
}

export function buildDistantIsland(scene, port) {
  const layout = generateTownLayout(port);
  layout.nation = port.owner || port.nation;
  const root = new TransformNode(`far_${port.id}`, scene);
  const style = layout.style;
  const terrain = islandMesh(scene, layout, style);
  terrain.name = `farTerrain_${port.id}`;
  terrain.parent = root;
  // A town silhouette that reads from the sea: cream walls, warm roofs, a tower.
  const wallM = mat(scene, `farWall_${port.id}`, style.wall, 0.06, { texture: plasterTexture(scene), roughness: 0.86 });
  const roofM = mat(scene, `farRoof_${port.id}`, style.roof, 0.06, { texture: roofTileTexture(scene), roughness: 0.8 });
  const stoneM = mat(scene, `farStone_${port.id}`, '#8a8272', 0.05, { texture: stoneTexture(scene), roughness: 0.9 });
  const rng = new RNG(port.id, 'far');
  const count = 7 + (port.size || 2) * 3;
  for (let i = 0; i < count; i++) {
    const a = rng.float(-Math.PI * 0.8, 0.2);
    const r = rng.float(10, 46);
    const w = rng.float(6, 12), h = rng.float(5, 11), d = rng.float(6, 11);
    const b = MeshBuilder.CreateBox(`farb_${port.id}_${i}`, { width: w, height: h, depth: d }, scene);
    b.material = wallM;
    b.position.set(Math.cos(a) * r, 2.2 + h / 2, Math.sin(a) * r - 8);
    b.parent = root;
    const roof = MeshBuilder.CreateCylinder(`farr_${port.id}_${i}`, { height: Math.min(w, d) * 0.45, diameterTop: 0.2, diameterBottom: Math.max(w, d) * 1.2, tessellation: 4 }, scene);
    roof.rotation.y = Math.PI / 4; roof.material = roofM;
    roof.position.set(b.position.x, 2.2 + h + Math.min(w, d) * 0.18, b.position.z);
    roof.parent = root;
  }
  // Church / fort tower.
  const tower = MeshBuilder.CreateBox(`fartower_${port.id}`, { width: 8, height: 18, depth: 8 }, scene);
  tower.material = stoneM; tower.position.set(0, 11, -24); tower.parent = root;
  const spire = MeshBuilder.CreateCylinder(`farspire_${port.id}`, { height: 9, diameterTop: 0.1, diameterBottom: 9, tessellation: 4 }, scene);
  spire.rotation.y = Math.PI / 4; spire.material = roofM; spire.position.set(0, 24.5, -24); spire.parent = root;
  // Palms / trees.
  const leafM = new Mat(`farLeaf_${port.id}`, scene);
  leafM.diffuseColor = new Color3(1, 1, 1); leafM.diffuseTexture = foliageTexture(scene); leafM.roughness = 0.9; leafM.metallic = 0; leafM.backFaceCulling = false;
  const trunkM = mat(scene, `farTrunk_${port.id}`, '#4a3522', 0.02, { texture: woodGrainTexture(scene), roughness: 0.9 });
  for (let i = 0; i < 24; i++) {
    const a = rng.float(0, Math.PI * 2);
    const r = rng.float(layout.plateau * 0.8, layout.islandRadius * 0.68);
    const y = islandHeightAt(layout, Math.cos(a) * r, Math.sin(a) * r);
    if (y < 0.5) continue;
    const trunk = MeshBuilder.CreateCylinder(`fart_${port.id}_${i}`, { height: rng.float(6, 10), diameterTop: 0.15, diameterBottom: 0.4, tessellation: 5 }, scene);
    trunk.material = trunkM;
    trunk.position.set(Math.cos(a) * r, y + 4, Math.sin(a) * r);
    trunk.parent = root;
    const crown = MeshBuilder.CreateCylinder(`farc_${port.id}_${i}`, { height: 4.5, diameterTop: 0.3, diameterBottom: 5, tessellation: 5 }, scene);
    crown.material = leafM; crown.position.set(Math.cos(a) * r, y + 8.5, Math.sin(a) * r); crown.parent = root;
  }
  // Dock.
  const dock = MeshBuilder.CreateBox(`fardock_${port.id}`, { width: 7, height: 0.5, depth: 34 }, scene);
  dock.material = trunkM; dock.position.set(0, 1.4, 58); dock.parent = root;
  try {
    const parts = root.getChildMeshes().filter((m) => m.getTotalVertices() > 0 && m.name !== `farTerrain_${port.id}`);
    const mergedFar = Mesh.MergeMeshes(parts, true, true, undefined, false, true);
    if (mergedFar) { mergedFar.name = `farStatic_${port.id}`; mergedFar.parent = root; }
  } catch (err) { console.warn('[port] far merge failed', err?.message || err); }
  return {
    root,
    position: port,
    dispose() { root.dispose(false, true); },
  };
}

export function buildPortVisuals(scene, port, { quality = 'high', deferPeople = false } = {}) {
  const layout = generateTownLayout(port);
  layout.nation = port.owner || port.nation;
  const root = new TransformNode(`port_${port.id}`, scene);
  let disposedFlag = false;
  const style = layout.style;
  const key = layout.style;
  const woodTex = woodPlankTexture(scene, 'townwood', { base: '#5a4128', plank: '#7a5a36', grain: '#2e1e12' });
  const woodTex2 = woodPlankTexture(scene, 'towndock', { base: '#7a6246', plank: '#98805c', grain: '#3a2a19' });
  const cobble = cobbleTexture(scene, key, style.road);
  cobble.uScale = 10; cobble.vScale = 10;
  const mats = {
    wall: sharedMat(`${key}_wall`, () => mat(scene, `wall_${key}`, style.wall, 0.07, { texture: plasterTexture(scene), roughness: 0.86, environmentIntensity: 0.5 })),
    wall2: sharedMat(`${key}_wall2`, () => mat(scene, `wall2_${key}`, style.wall2, 0.07, { texture: plasterTexture(scene), roughness: 0.88, environmentIntensity: 0.45 })),
    wall3: sharedMat(`${key}_wall3`, () => mat(scene, `wall3_${key}`, mixHex(style.wall, style.trim, 0.32), 0.07, { texture: plasterTexture(scene), roughness: 0.84, environmentIntensity: 0.5 })),
    roof: sharedMat(`${key}_roof`, () => mat(scene, `roof_${key}`, style.roof, 0.07, { texture: roofTileTexture(scene), roughness: 0.8, environmentIntensity: 0.45 })),
    roof2: sharedMat(`${key}_roof2`, () => mat(scene, `roof2_${key}`, shadeHex(style.roof, -0.15), 0.07, { texture: roofTileTexture(scene), roughness: 0.82, environmentIntensity: 0.45 })),
    trim: sharedMat(`${key}_trim`, () => mat(scene, `trim_${key}`, style.trim, 0.18, { texture: plasterTexture(scene), roughness: 0.62, environmentIntensity: 0.55 })),
    stone: sharedMat('stone', () => mat(scene, 'townStone', '#8a8272', 0.05, { texture: stoneTexture(scene), roughness: 0.9, environmentIntensity: 0.45 })),
    wood: sharedMat('wood', () => mat(scene, 'townWood', '#5a4128', 0.04, { texture: woodTex, tintWhite: true, roughness: 0.72, environmentIntensity: 0.45 })),
    wood2: sharedMat('wood2', () => mat(scene, 'townWood2', '#7a5a36', 0.04, { texture: woodTex2, tintWhite: true, roughness: 0.74, environmentIntensity: 0.45 })),
    thatch: sharedMat('thatch', () => mat(scene, 'townThatch', '#8a7442', 0.02, { texture: thatchTexture(scene), roughness: 0.96, environmentIntensity: 0.35 })),
    awning: sharedMat(`${key}_awning`, () => mat(scene, `awn_${key}`, style.awning, 0.04, { texture: awningTexture(scene, key, style.awning), tintWhite: true, roughness: 0.82, environmentIntensity: 0.4 })),
    awningAlt: sharedMat(`${key}_awning2`, () => mat(scene, `awn2_${key}`, style.awning, 0.04, { texture: awningTexture(scene, `${key}2`, shadeHex(style.awning, -0.3)), tintWhite: true, roughness: 0.82, environmentIntensity: 0.4 })),
    iron: sharedMat('iron', () => mat(scene, 'townIron', '#2c2c30', 0.6, { roughness: 0.42, metallic: 0.72, environmentIntensity: 0.6 })),
    window: sharedMat('window', () => {
      const dt = windowTexture(scene);
      const m = new Mat('townWindow', scene);
      m.diffuseColor = new Color3(1, 1, 1);
      m.diffuseTexture = dt;
      m.emissiveTexture = dt;
      m.emissiveColor = new Color3(1, 0.82, 0.5).scale(0.18);
      m.roughness = 0.28;
      m.metallic = 0;
      m.environmentIntensity = 0.7;
      return m;
    }),
    lantern: sharedMat('lantern', () => {
      const m = new Mat('townLantern', scene);
      m.diffuseColor = Color3.FromHexString('#ffd28a');
      m.emissiveColor = new Color3(1, 0.72, 0.34).scale(0.85);
      m.roughness = 0.45;
      m.metallic = 0;
      return m;
    }),
    leaf: sharedMat('leaf', () => {
      const m = new Mat('townLeaf', scene);
      m.diffuseColor = new Color3(1, 1, 1);
      m.diffuseTexture = foliageTexture(scene);
      m.roughness = 0.86;
      m.metallic = 0;
      m.backFaceCulling = false;
      return m;
    }),
    road: sharedMat(`${key}_road`, () => {
      const m = mat(scene, `road_${key}`, style.road, 0.04, { texture: cobble, tintWhite: true, roughness: 0.9, environmentIntensity: 0.4 });
      return m;
    }),
  };
  const timings = {}; let _t = performance.now();
  const nightLights = [];
  const island = islandMesh(scene, layout, style);
  timings.island = performance.now() - _t; _t = performance.now();
  island.parent = root;
  // Harbour road and plaza.
  const plaza = MeshBuilder.CreateCylinder(`plaza_${port.id}`, { height: 0.18, diameter: layout.plateau * 0.8, tessellation: 40 }, scene);
  plaza.material = mats.road; plaza.position.y = 2.2; plaza.parent = root;
  const road = MeshBuilder.CreateBox(`road_${port.id}`, { width: 10, height: 0.2, depth: 58 }, scene);
  road.material = mats.road; road.position.set(0, 2.2, 32); road.parent = root;
  // Dock: weathered planks, bollards, crates and lantern posts.
  const dock = new TransformNode(`dock_${port.id}`, scene);
  const planks = MeshBuilder.CreateBox('dockplanx', { width: 9, height: 0.35, depth: 40 }, scene);
  planks.material = mats.wood2; planks.position.set(0, 1.4, 62); planks.parent = dock;
  for (let i = 0; i < 8; i++) {
    for (const s of [-1, 1]) {
      const pile = MeshBuilder.CreateCylinder('pile', { height: 5, diameter: 0.35, tessellation: 6 }, scene);
      pile.material = mats.wood; pile.position.set(s * 4.2, -0.9, 46 + i * 4.4); pile.parent = dock;
      if (i % 2 === 0) {
        const bollard = MeshBuilder.CreateCylinder('bollard', { height: 0.7, diameter: 0.42, tessellation: 7 }, scene);
        bollard.material = mats.wood; bollard.position.set(s * 4.0, 1.95, 46 + i * 4.4); bollard.parent = dock;
      }
    }
  }
  for (const [dx, dz, ry] of [[-2.6, 58, 0.2], [2.4, 66, -0.3], [1.5, 50, 0.1]]) {
    const crate = MeshBuilder.CreateBox('dockCrate', { size: 1.0 }, scene);
    crate.material = mats.wood2; crate.position.set(dx, 2.22, dz); crate.rotation.y = ry; crate.parent = dock;
  }
  {
    const barrel = MeshBuilder.CreateCylinder('dockBarrel', { height: 1.1, diameterTop: 0.72, diameterBottom: 0.86, tessellation: 9 }, scene);
    barrel.material = mats.wood; barrel.position.set(-2.2, 2.26, 68); barrel.parent = dock;
  }
  for (const s of [-1, 1]) {
    const post = MeshBuilder.CreateCylinder('dockLampPost', { height: 3.2, diameter: 0.16, tessellation: 6 }, scene);
    post.material = mats.wood; post.position.set(s * 4.4, 3.2, 80); post.parent = dock;
    const lamp = MeshBuilder.CreateSphere('dockLamp', { diameter: 0.42, segments: 6 }, scene);
    lamp.material = mats.lantern; lamp.position.set(s * 4.4, 4.85, 80); lamp.parent = dock;
    nightLights.push(new Vector3(s * 4.4, 4.5, 80));
  }
  dock.parent = root;

  timings.roads = performance.now() - _t; _t = performance.now();
  const buildingNodes = [];
  const deferredHouses = [];
  for (const b of layout.buildings) {
    if (deferPeople) { deferredHouses.push(b); continue; }
    const node = buildBuilding(scene, b, layout, mats, nightLights);
    node.root.parent = root;
    buildingNodes.push(node);
  }

  timings.buildings = performance.now() - _t; _t = performance.now();
  // Lantern posts around the plaza and harbour road.
  for (const l of layout.lanterns || []) {
    const post = MeshBuilder.CreateCylinder('lampPost', { height: 3.1, diameter: 0.14, tessellation: 5 }, scene);
    post.material = mats.wood; post.position.set(l.x, 2.2 + 1.55, l.z); post.parent = root;
    const lamp = MeshBuilder.CreateSphere('lamp', { diameter: 0.38, segments: 6 }, scene);
    lamp.material = mats.lantern; lamp.position.set(l.x, 2.2 + 3.2, l.z); lamp.parent = root;
    const cap = MeshBuilder.CreateCylinder('lampCap', { height: 0.16, diameterTop: 0.06, diameterBottom: 0.42, tessellation: 6 }, scene);
    cap.material = mats.iron; cap.position.set(l.x, 2.2 + 3.44, l.z); cap.parent = root;
  }
  // Palms: two thin-instanced meshes (trunk + crown) instead of ~200 objects.
  const trunkGeo = MeshBuilder.CreateCylinder('palmTrunk', { height: 1, diameterTop: 0.04, diameterBottom: 0.09, tessellation: 5 }, scene);
  trunkGeo.material = mats.wood;
  trunkGeo.isPickable = false;
  const leafParts = [];
  for (let i = 0; i < 6; i++) {
    const leaf = MeshBuilder.CreatePlane('palmLeafPart', { width: 1, height: 0.22, sideOrientation: Mesh.DOUBLESIDE }, scene);
    leaf.rotation.y = (i / 6) * Math.PI * 2;
    leaf.rotation.z = 0.5;
    leaf.position.y = Math.cos((i / 6) * Math.PI * 2) * 0.18;
    leafParts.push(leaf);
  }
  const crownGeo = Mesh.MergeMeshes(leafParts, true, true, undefined, false, true);
  crownGeo.material = mats.leaf;
  crownGeo.isPickable = false;
  let palms = 0;
  for (const p of layout.palms) {
    const y = islandHeightAt(layout, p.x, p.z);
    if (y < 0.6) continue;
    const trunkM = Matrix.Compose(new Vector3(1, p.h, 1), Quaternion.RotationYawPitchRoll(0, 0, p.lean), new Vector3(p.x, y + p.h / 2, p.z));
    trunkGeo.thinInstanceAdd(trunkM);
    const crownM = Matrix.Compose(new Vector3(p.h * 0.42, p.h * 0.42, p.h * 0.42), Quaternion.RotationYawPitchRoll(p.lean * 2, p.h, 0), new Vector3(p.x, y + p.h - 0.3, p.z));
    crownGeo.thinInstanceAdd(crownM);
    palms++;
  }
  trunkGeo.thinInstanceRefreshBoundingInfo(false);
  crownGeo.thinInstanceRefreshBoundingInfo(false);
  trunkGeo.parent = root; crownGeo.parent = root;
  // Low bushes / tropical foliage clusters (thin-instanced blobs).
  const bushBase = MeshBuilder.CreateSphere('bushBase', { diameter: 1.7, segments: 6 }, scene);
  bushBase.material = mats.leaf;
  bushBase.isPickable = false;
  let bushCount = 0;
  for (const b of layout.bushes || []) {
    const y = islandHeightAt(layout, b.x, b.z);
    if (y < 0.55) continue;
    const s = b.s;
    const M = Matrix.Compose(new Vector3(s, s * 0.7, s), Quaternion.RotationYawPitchRoll(b.c * 0.7, b.c * 2.1, 0), new Vector3(b.x, y + 0.35 * s, b.z));
    bushBase.thinInstanceAdd(M);
    bushCount++;
  }
  if (bushCount) {
    bushBase.thinInstanceRefreshBoundingInfo(false);
    bushBase.parent = root;
  } else {
    bushBase.dispose();
  }

  timings.palms = performance.now() - _t; _t = performance.now();
  // Props (deferred with the crowd when transitioning).
  const buildProp = (p) => {
    let m;
    if (p.type === 'barrel') {
      m = MeshBuilder.CreateCylinder('barrel', { height: 1.2, diameterTop: 0.82, diameterBottom: 0.98, tessellation: 10 }, scene);
    } else if (p.type === 'cannon') {
      m = MeshBuilder.CreateCylinder('cannon', { height: 1.8, diameter: 0.4, tessellation: 8 }, scene);
      m.rotation.x = Math.PI / 2;
    } else {
      m = MeshBuilder.CreateBox('crate', { size: 1 }, scene);
    }
    m.material = p.type === 'cannon' ? mats.iron : mats.wood2;
    m.position.set(p.x, 2.7, p.z); m.parent = root;
  };
  const deferredProps = [];
  if (deferPeople) deferredProps.push(...layout.props);
  else for (const p of layout.props) buildProp(p);
  timings.props = performance.now() - _t; _t = performance.now();
  // Gallows and well for flavour.
  if (!layout.isVillage) {
    const well = MeshBuilder.CreateCylinder('well', { height: 1.2, diameter: 3, tessellation: 12 }, scene);
    well.material = mats.stone; well.position.set(-10, 2.8, 18); well.parent = root;
    const wellPostL = MeshBuilder.CreateCylinder('wellPost', { height: 2.4, diameter: 0.16, tessellation: 5 }, scene);
    wellPostL.material = mats.wood; wellPostL.position.set(-11.2, 4.4, 18); wellPostL.parent = root;
    const wellPostR = MeshBuilder.CreateCylinder('wellPost', { height: 2.4, diameter: 0.16, tessellation: 5 }, scene);
    wellPostR.material = mats.wood; wellPostR.position.set(-8.8, 4.4, 18); wellPostR.parent = root;
    const wellBeam = MeshBuilder.CreateBox('wellBeam', { width: 3.0, height: 0.18, depth: 0.18 }, scene);
    wellBeam.material = mats.wood; wellBeam.position.set(-10, 5.55, 18); wellBeam.parent = root;
  }
  // Town wall segments near the landward side.
  if (!layout.isVillage && !layout.isMission) {
    for (let i = 0; i < 5; i++) {
      const wall = MeshBuilder.CreateBox('townwall', { width: 14, height: 4, depth: 1.6 }, scene);
      wall.material = mats.stone;
      wall.position.set(-50 + i * 25, 4.2, -72); wall.parent = root;
    }
  }

  // Merge the static town into one multi-material mesh: one object instead of
  // hundreds, which keeps the sea/port transition under a frame budget.
  // mergeStaticTown(root, port.id);

  timings.walls = performance.now() - _t; _t = performance.now();
  // Townsfolk are created in small scheduled batches so landing never blocks
  // the frame for the ~150 ms it takes to build ~20 character meshes.
  const rng = new RNG(port.id, 'npcs');
  const lights = [];
  let portVisualNight = false;
  const npcDefs = [];
  let npcs = {};
  const crowd = [];
  const guards = [];
  let peopleMade = false;
  const makePeople = () => {
    if (peopleMade) return;
    peopleMade = true;
    const tasks = [];
    for (const p of deferredProps) tasks.push(() => buildProp(p));
    for (const b of deferredHouses) tasks.push(() => { const node = buildBuilding(scene, b, layout, mats, nightLights); node.root.parent = root; buildingNodes.push(node); });
    const p = layout.points;
    const place = (kind, label, point, dx = 0, dz = 2, female = false) => {
      if (!point) return;
      tasks.push(() => {
        const c = createCharacter(scene, { kind, name: `${port.id}_${kind}`, female, scale: 1, static: true });
        c.root.position.set(point.x + dx, 2.2, point.z + dz);
        c.setRotation(Math.PI);
        c.root.parent = root;
        npcDefs.push({ kind, label, x: point.x + dx, z: point.z + dz, character: c });
        npcs[kind] = c;
        return c;
      });
    };
    place('governor', port.governor, p.governor, 0, 9);
    if (port.daughterId) place('daughter', port.daughterName || 'The Governor\u2019s Daughter', p.governor, 6, 6, true);
    place('tavern', 'Tavern Keeper', p.tavern, 0, 7);
    place('merchant', 'Merchant', p.market, 0, 6);
    place('shipwright', 'Shipwright', p.shipwright, 0, 7);
    place('priest', 'Priest', p.church, 0, 8);
    place('guard', 'Jailer', p.prison, 0, 7);
    if (layout.isVillage) {
      place('native', 'Cacique', p.chief, 0, 7);
      place('native', 'Trader', p.market, 0, 6);
    }
    // A small crowd, one character per task.
    const crowdKinds = layout.isVillage ? ['native'] : ['merchant', 'tavern', 'pirate', 'merchant'];
    const crowdCount = Math.min(6, 3 + (port.size || 2));
    for (let i = 0; i < crowdCount; i++) {
      tasks.push(() => {
        const kind = crowdKinds[i % crowdKinds.length];
        const c = createCharacter(scene, { kind, name: `${port.id}_crowd${i}`, female: rng.next() < 0.4, scale: 0.95, static: true });
        const a = rng.float(0, Math.PI * 2), r = rng.float(8, 26);
        const x = Math.cos(a) * r, z = Math.sin(a) * r + 4;
        c.root.position.set(x, 2.2, z);
        c.setRotation(rng.float(0, 6.28));
        c.root.parent = root;
        crowd.push({ character: c, x, z, idle: rng.float(0, 10), speed: 0.2 + rng.float(0, 0.4) });
      });
    }
    const guardCount = Math.min(4, 2 + Math.floor((port.size || 2) / 2));
    for (let i = 0; i < guardCount; i++) {
      tasks.push(() => {
        const g = layout.guards[i % layout.guards.length];
        const c = createCharacter(scene, { kind: 'guard', name: `${port.id}_guard${i}`, static: true });
        c.root.position.set(g.patrol[0].x, 2.2, g.patrol[0].z);
        c.root.parent = root;
        guards.push(c);
      });
    }
    tasks.push(() => {
      for (let i = 0; i < Math.min(2, nightLights.length); i++) {
        const l = new PointLight(`townLight_${port.id}_${i}`, nightLights[i].clone(), scene);
        l.diffuse = new Color3(1, 0.72, 0.4);
        l.intensity = 0;
        l.range = 55;
        lights.push(l);
      }
      for (const l of lights) l.intensity = portVisualNight ? 1.4 : 0;
      mats.window.emissiveColor = new Color3(1, 0.82, 0.5).scale(portVisualNight ? 1.35 : 0.16);
    });
    const run = () => { if (disposedFlag) return; const task = tasks.shift(); if (task) { task(); setTimeout(run, 0); } };
    if (deferPeople) setTimeout(run, 5000); else run();
  };

  let t = 0;
  const api = {
    buildTimings: timings,
    root, layout, island, layoutPoints: layout.points, npcs, crowd, guards, lights,
    islandHeightAt: (x, z) => islandHeightAt(layout, x, z),
    setNight(night) {
      portVisualNight = !!night;
      mats.window.emissiveColor = new Color3(1, 0.82, 0.5).scale(night ? 1.35 : 0.16);
      for (const l of lights) l.intensity = night ? 1.4 : 0;
    },
    populatePeople: makePeople,
    update(dt, time, night) {
      t += dt;
      for (const person of crowd) {
        const c = person.character;
        person.x += Math.sin(t * person.speed + person.idle) * dt * 0.5;
        person.z += Math.cos(t * person.speed * 0.7 + person.idle) * dt * 0.35;
        c.setPosition(person.x, 2.2, person.z);
        c.update(dt, 0.4);
      }
      for (const [i, g] of guards.entries()) {
        const post = layout.guards[i]?.patrol;
        if (!post) continue;
        const ang = t * 0.12 + i;
        const target = post[Math.floor((Math.floor(t * 0.12 + i) % 3)) % post.length];
        const dx = target.x - g.root.position.x, dz = target.z - g.root.position.z;
        const d = Math.hypot(dx, dz) || 1;
        g.setPosition(g.root.position.x + (dx / d) * dt * 1.2, 2.2, g.root.position.z + (dz / d) * dt * 1.2);
        g.setRotation(Math.atan2(dx, dz));
        g.update(dt, 0.6);
      }
      for (const n of npcDefs) n.character.update(dt, 0, Math.sin(t + n.x) > 0.9 ? 1 : 0);
      for (const c of guards) c.update(dt, 0.2);
      if (night != null) api.setNight(night);
    },
    get isDisposed() { return disposedFlag; },
    dispose() {
      disposedFlag = true;
      root.dispose(false, false);
      for (const l of lights) l.dispose();
    },
  };
  return api;
}

export { NATION_FLAG };
