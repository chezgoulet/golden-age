// Every port is a real 3D place. Islands are generated from deterministic
// seeded noise, towns are laid out around a harbour plaza and styled by nation
// (English brick, French mansard, Spanish arcades and tile, Dutch stepped
// gables, native thatch, mission chapels, pirate shacks). Buildings, docks,
// forts, NPCs and night lighting are all built here. The layout object is also
// used by stealth (obstacles, guard posts) and by interactions.
import {
  MeshBuilder, Mesh, VertexData, VertexBuffer, Color3, Vector3, TransformNode, Matrix, Quaternion,
  DynamicTexture, Texture, PointLight, Color4,
} from '@babylonjs/core';
import {
  Mat, plasterTexture, stoneTexture, roofTileTexture, thatchTexture, woodPlankTexture,
  woodGrainTexture, foliageTexture, grassTexture, windowTexture, cobbleTexture, awningTexture,
} from './materials.js';
import { RNG, hashString, clamp } from '../core/rng.js';
import { createCharacter, createCrowd } from './character.js';
import { instantiateModel, assetsLoaded } from './assets.js';
import { createTownFauna } from './fauna.js';
import { townProfile, ROLE_BEHAVIOUR, NATION_UNIFORMS, DRESS_TIERS } from '../sim/towns.js';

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

function hasNoMergeAncestor(m, stopAt) {
  let n = m;
  while (n && n !== stopAt) {
    if (n.metadata?.noMerge) return true;
    n = n.parent;
  }
  return false;
}

// Collapse the static town geometry into a handful of merged meshes. Pieces
// whose only material difference is albedo colour (untextured produce/ropes/
// flags, Quaternius colour materials, or building walls/roofs sharing one
// procedural texture) are merged into a vertex-coloured batch using a cloned
// white material; everything else groups by shared material object. This cuts
// the 1080p high-town static batches dramatically without changing colours.
function bakedColorKey(m) {
  const mat = m.material;
  if (!mat || typeof mat.needAlphaBlending !== 'function') return null;
  if (mat.needAlphaBlending() || mat.needAlphaTesting?.() || mat.useAlphaFromAlbedoTexture) return null;
  if ((mat.alpha ?? 1) < 0.999 || mat.backFaceCulling === false) return null;
  if (mat.emissiveTexture) return null;
  const e = mat.emissiveColor;
  if (e && Math.max(e.r, e.g, e.b) > 0.05) return null;
  const col = mat.albedoColor || mat.diffuseColor;
  if (!col || typeof col.r !== 'number') return null;
  const tex = (t) => (t ? (t.uniqueId ?? t.url ?? t.name ?? 0) : 0);
  const rBucket = Math.round((mat.roughness ?? 0.76) / 0.15);
  const mBucket = Math.round((mat.metallic ?? 0) * 10);
  const tBucket = Math.round((mat.transparencyMode ?? 0));
  const kinds = (m.getVerticesDataKinds?.() || []).slice().sort().join(',');
  return ['vc', kinds, tex(mat.albedoTexture), tex(mat.bumpTexture), tex(mat.metallicTexture), mBucket, rBucket, tBucket, mat.twoSidedLighting ? 1 : 0].join('|');
}

function bakeVertexColors(m, mat) {
  const col = mat.albedoColor || mat.diffuseColor || new Color3(1, 1, 1);
  const pos = m.getVerticesData(VertexBuffer.PositionKind);
  const n = pos ? pos.length / 3 : 0;
  const colors = new Float32Array(n * 4);
  // Write (not multiply) the material colour: cloned Quaternius meshes share
  // geometry across town builds and ports, so the bake must be idempotent.
  // (Models with genuine COLOR_0 — the alpha-tested foliage/trees — stay out
  // of the baked batches via the alpha/double-sided eligibility checks.)
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    colors[o] = col.r; colors[o + 1] = col.g; colors[o + 2] = col.b; colors[o + 3] = 1;
  }
  m.setVerticesData(VertexBuffer.ColorKind, colors, false, 4);
}

function mergeStaticTown(root, portId, extraMaterials = []) {
  const targets = root.getChildMeshes().filter((m) => m.getTotalVertices() > 0 && m.material && m.isEnabled()
    && !m.skeleton && !hasNoMergeAncestor(m, root) && !m.name.startsWith('island_') && !m.name.startsWith('merged_'));
  if (targets.length < 2) return [];
  const groups = new Map();
  for (const m of targets) {
    const baked = bakedColorKey(m);
    const key = baked || `m:${m.material?.uniqueId ?? m.material?.name ?? 'mat'}`;
    if (!groups.has(key)) groups.set(key, { baked: !!baked, list: [] });
    groups.get(key).list.push(m);
  }
  const mergedList = [];
  let mergedCount = 0;
  const bakedGeoms = new Map(); // geometry uniqueId -> baked colour signature
  for (const { baked, list } of groups.values()) {
    if (list.length < 2) continue;
    const firstMat = list[0].material;
    const addedColors = [];
    if (baked) {
      for (const m of list) {
        const col = m.material.albedoColor || m.material.diffuseColor || new Color3(1, 1, 1);
        const colKey = [col.r, col.g, col.b, m.material.alpha ?? 1].map((v) => Math.round(v * 10000) / 10000).join(',');
        const gk = m.geometry?.uniqueId ?? `u${m.uniqueId}`;
        const prev = bakedGeoms.get(gk);
        if (prev) {
          if (prev.colKey !== colKey) console.warn('[mergeStaticTown] shared geometry colour conflict', portId, m.name, prev.colKey, colKey);
          continue; // shared geometry already coloured once in this build
        }
        bakedGeoms.set(gk, { colKey });
        const had = m.isVerticesDataPresent(VertexBuffer.ColorKind);
        const existing = had ? m.getVerticesData(VertexBuffer.ColorKind) : null;
        const existingCopy = existing ? existing.slice() : null;
        bakeVertexColors(m, m.material);
        addedColors.push({ m, had, existingCopy });
      }
    }
    try {
      const merged = Mesh.MergeMeshes(list, false, true, undefined, false, false);
      if (!merged) {
        if (baked) {
          for (const { m, had, existingCopy } of addedColors) {
            try { if (had && existingCopy) m.setVerticesData(VertexBuffer.ColorKind, existingCopy, false, 4); else m.removeVerticesData(VertexBuffer.ColorKind); } catch { /* ignore */ }
          }
          for (const { m } of addedColors) {
            const gk = m.geometry?.uniqueId ?? `u${m.uniqueId}`;
            bakedGeoms.delete(gk);
          }
        }
        continue;
      }
      let mat = firstMat;
      if (baked) {
        if (firstMat instanceof Mat) {
          // Fresh white Mat sharing the source GPU textures. Cloning a Mat
          // subclass (with its texture-less auto material hooks) can leave the
          // clone not-ready; constructing and copying keeps it render-ready.
          mat = new Mat(`mergedVC_${portId}_${mergedCount}`, firstMat.getScene?.() || root.getScene?.());
          mat.albedoColor = new Color3(1, 1, 1);
          mat.emissiveColor = new Color3(0, 0, 0);
          mat.albedoTexture = firstMat.albedoTexture || null;
          mat.bumpTexture = firstMat.bumpTexture || null;
          if (firstMat.metallicTexture) {
            mat.metallicTexture = firstMat.metallicTexture;
            mat.useRoughnessFromMetallicTextureAlpha = firstMat.useRoughnessFromMetallicTextureAlpha;
            mat.useRoughnessFromMetallicTextureGreen = firstMat.useRoughnessFromMetallicTextureGreen;
            mat.useMetallnessFromMetallicTextureBlue = firstMat.useMetallnessFromMetallicTextureBlue;
            mat.useAmbientOcclusionFromMetallicTextureRed = firstMat.useAmbientOcclusionFromMetallicTextureRed;
          }
          mat.roughness = firstMat.roughness;
          mat.metallic = firstMat.metallic;
          mat.environmentIntensity = firstMat.environmentIntensity;
          mat.backFaceCulling = firstMat.backFaceCulling;
          mat.sideOrientation = firstMat.sideOrientation;
          mat.alpha = 1;
        } else {
          try { mat = firstMat.clone(`${firstMat.name}_vc_${mergedCount}`) || firstMat; } catch { mat = firstMat; }
          mat.albedoColor = new Color3(1, 1, 1);
          mat.emissiveColor = new Color3(0, 0, 0);
          mat.alpha = 1;
        }
        mat.metadata = { ...(mat.metadata || {}), vertexColorMerged: true };
        extraMaterials.push(mat);
      }
      merged.material = mat;
      for (const m of list) { try { m.dispose(false, false); } catch { /* ignore */ } }
      merged.name = `merged_${portId}_${mergedCount++}`;
      merged.parent = root;
      merged.isPickable = false;
      merged.receiveShadows = true;
      if (baked) { merged.useVertexColors = true; merged.hasVertexAlpha = false; }
      merged.metadata = { noMerge: true };
      mergedList.push(merged);
    } catch (err) {
      if (baked) {
        for (const { m, had, existingCopy } of addedColors) {
          try { if (had && existingCopy) m.setVerticesData(VertexBuffer.ColorKind, existingCopy, false, 4); else m.removeVerticesData(VertexBuffer.ColorKind); } catch { /* ignore */ }
        }
        for (const { m } of addedColors) {
          const gk = m.geometry?.uniqueId ?? `u${m.uniqueId}`;
          bakedGeoms.delete(gk);
        }
      }
      // Leave this material group unmerged; correctness beats draw-call count.
    }
  }
  return mergedList;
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
  for (let i = 0; i < 36 + size * 6; i++) {
    const a = rng.float(0, Math.PI * 2);
    const r = rng.float(plateau + 4, islandRadius * 0.74);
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
  for (let i = 0; i < 28 + size * 4; i++) {
    const a = deco.float(0, Math.PI * 2);
    const r = deco.float(18, plateau * 0.96);
    const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.95 - 4;
    if (buildings.some((b) => Math.abs(x - b.x) < b.w / 2 + 1.6 && Math.abs(z - b.z) < b.d / 2 + 1.6)) continue;
    bushes.push({ x, z, s: deco.float(0.75, 1.7), c: deco.int(0, 1) });
  }
  const lanterns = [
    { x: -9, z: 27 }, { x: 9, z: 24 }, { x: -38, z: 4 }, { x: 22, z: 10 },
    { x: -6, z: 46 }, { x: 6, z: 46 }, { x: 30, z: -12 }, { x: -26, z: -34 },
    { x: -18, z: -8 }, { x: 34, z: 24 }, { x: -44, z: 28 }, { x: 14, z: -44 },
    { x: -12, z: 38 }, { x: 42, z: 4 },
  ];
  // Vegetation belts, geology and shoreline flotsam (separate RNG stream).
  const placedOK = (x, z, pad = 2.2) => {
    if (Math.abs(x) < 8 && z > -2 && z < 80) return false; // road & dock corridor
    if (buildings.some((b) => !b.open && Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad)) return false;
    if (Math.abs(x) < 24 && Math.abs(z - 12) < 16) return false; // market square
    return true;
  };
  const trees = [];
  for (let i = 0; i < 48 + size * 8; i++) {
    const a = deco.float(0, Math.PI * 2), r = deco.float(plateau * 0.55, islandRadius * 0.98);
    const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.92 - 6;
    const h = islandHeightAt({ plateau, islandRadius }, x, z);
    if (h < 0.75 || (Math.abs(x) < 18 && z > 0)) continue;
    if (r < plateau && buildings.some((b) => !b.open && Math.abs(x - b.x) < b.w / 2 + 3.2 && Math.abs(z - b.z) < b.d / 2 + 3.2)) continue;
    if (Math.abs(x) < 6 && z > -2) continue;
    trees.push({ x, z, s: deco.float(0.8, 1.45), type: deco.pick(['palm', 'palm', 'broad', 'broad', 'palm', 'bush']), yaw: deco.float(0, 6.28) });
  }
  // Leafy broadleaf trees around the town green, kept clear of doors, lanes and
  // the market so they frame the plaza without blocking interactions.
  let townTreeTarget = Math.min(14, 7 + size * 2);
  let townTrees = 0;
  for (let i = 0; i < 140 && townTrees < townTreeTarget; i++) {
    const a = deco.float(0, Math.PI * 2), r = deco.float(26, plateau * 0.9);
    const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.9;
    if (!placedOK(x, z, 4.4)) continue;
    if (Math.hypot(x, z - 6) < 24) continue; // keep the central plaza open
    if (islandHeightAt({ plateau, islandRadius }, x, z) < 2.1) continue;
    trees.push({ x, z, s: deco.float(0.78, 1.12), type: 'broad', town: true, yaw: deco.float(0, 6.28) });
    townTrees++;
  }
  const ferns = [];
  for (let i = 0; i < 46 + size * 5; i++) {
    const a = deco.float(0, Math.PI * 2), r = deco.float(14, plateau * 0.99);
    const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.9 - 2;
    if (!placedOK(x, z, 1.4)) continue;
    if (islandHeightAt({ plateau, islandRadius }, x, z) < 0.9) continue;
    ferns.push({ x, z, s: deco.float(0.7, 1.35), yaw: deco.float(0, 6.28), kind: deco.pick(['fern', 'bush', 'flower_bush', 'fern', 'flower_bush']) });
  }
  const grassTufts = [];
  for (let i = 0; i < 44 + size * 6; i++) {
    const a = deco.float(0, Math.PI * 2), r = deco.float(12, islandRadius * 0.84);
    const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.9;
    if (Math.abs(x) < 7 && z > 0) continue;
    if (islandHeightAt({ plateau, islandRadius }, x, z) < 0.7) continue;
    if (buildings.some((b) => !b.open && Math.abs(x - b.x) < b.w / 2 + 0.8 && Math.abs(z - b.z) < b.d / 2 + 0.8)) continue;
    grassTufts.push({ x, z, s: deco.float(0.7, 1.4) });
  }
  const rocks = [];
  for (let i = 0; i < 10 + size * 2; i++) {
    const a = deco.float(0, Math.PI * 2);
    const side = Math.sin(a) > 0.55 ? 0.8 : deco.float(0.7, 1.02);
    const r = islandRadius * side * deco.float(0.82, 1.04);
    const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.92;
    const y = islandHeightAt({ plateau, islandRadius }, x, z);
    if (y > 2.0 || (Math.abs(x) < 14 && z > 0)) continue;
    rocks.push({ x, z, s: deco.float(0.9, 2.6), yaw: deco.float(0, 6.28), kind: deco.pick(['rock_a', 'rock_b', 'rock_moss', 'rock_b']) });
  }
  const seaStacks = [];
  for (let i = 0; i < 3; i++) {
    const a = deco.float(0.1, Math.PI - 0.1) + (i % 2 ? Math.PI : 0);
    const r = islandRadius * deco.float(1.16, 1.34);
    seaStacks.push({ x: Math.cos(a) * r, z: Math.sin(a) * r * 0.95, s: deco.float(1.8, 3.4), yaw: deco.float(0, 6.28), kind: deco.pick(['rock_a', 'rock_b']) });
  }
  const flotsam = [];
  for (let i = 0; i < 5; i++) {
    const sx = deco.next() < 0.5 ? -1 : 1;
    const x = sx * deco.float(15, 38), z = deco.float(64, 88);
    flotsam.push({ x, z, kind: deco.pick(['boat', 'barrel', 'crate', 'anchor', 'driftwood', 'driftwood']), yaw: deco.float(0, 6.28), s: deco.float(0.8, 1.2) });
  }
  // Scenic hillside paths linking plaza to fort, church, shipwright and shore.
  const paths = [];
  const pathTo = (target, via = null) => {
    const pts = [{ x: 0, z: 6 }];
    if (via) pts.push(via);
    pts.push(target);
    paths.push(pts);
  };
  if (!isVillage && !isMission) {
    pathTo({ x: -34, z: -26 }, { x: -20, z: -6 });
    pathTo({ x: -58, z: -50 }, { x: -24, z: -24 });
    pathTo({ x: 44, z: 34 }, { x: 20, z: 36 });
    pathTo({ x: 30, z: 0 }, { x: 16, z: 12 });
  }
  const layout = {
    portId: port.id, name: port.name, style, isVillage, isMission, isHaven,
    islandRadius, plateau, buildings, points, palms, props, guards, bushes, lanterns,
    trees, ferns, grassTufts, rocks, seaStacks, flotsam, paths,
    houses: buildings.filter((b) => b.house),
    obstacles: buildings.filter((b) => !b.open && b.h > 2).map((b) => ({ x: b.x, z: b.z, w: b.w + 1, d: b.d + 1 })),
  };
  layout.heightAt = (x, z) => islandHeightAt(layout, x, z);
  return layout;
}

function smoothStep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Coastal topography: a level town plateau, a carved harbour inlet in front of
// the dock, a ring of rolling grassy dunes and ridges, wide sandy beaches and a
// shelving seabed. Deterministic per layout so gameplay positions stay put.
export function islandHeightAt(layout, x, z) {
  const P = layout.plateau, R = layout.islandRadius;
  const r = Math.hypot(x, z);
  const a = Math.atan2(z, x);
  const edge = R * (1 + Math.sin(a * 3 + 1) * 0.07 + Math.sin(a * 5) * 0.045 + Math.sin(a * 7 + 2) * 0.025);
  // Harbour inlet: a sheltered bay cut into the plateau where the dock reaches water.
  const inlet = smoothStep(50, 74, z) * (1 - smoothStep(14, 36, Math.abs(x)));
  const base = 2.2 - inlet * 4.35;
  if (r < P) return base;
  const dockCorridor = Math.exp(-Math.pow(x / 18, 2)) * (z > 0 ? 1 : 0.15);
  const ridge = 0.5 + 0.5 * Math.sin(a * 3 + Math.sin(a * 5) * 1.3 + 0.8);
  const hillH = (1 - 0.86 * dockCorridor) * (3.2 + R * 0.034) * (0.32 + 0.68 * ridge);
  const t = (r - P) / Math.max(1, edge - P);
  if (t < 0.34) {
    const k = t / 0.34;
    return base + hillH * Math.sin(k * Math.PI * 0.5) + Math.sin(a * 6 + k * 4) * 0.32 * k;
  }
  if (t < 0.58) {
    const k = smoothStep(0, 1, (t - 0.34) / 0.24);
    const top = base + hillH;
    return top * (1 - k) + 1.05 * k;
  }
  if (t < 0.78) {
    const k = (t - 0.58) / 0.2;
    return 1.05 * (1 - k) + 0.32 * k + Math.sin(a * 11 + k * 5) * 0.06 + Math.sin(x * 0.17) * 0.04;
  }
  const k = clamp((t - 0.78) / 0.22, 0, 1);
  const y = 0.32 * (1 - k) - 2.7 * Math.sin(k * Math.PI * 0.5);
  if (r > edge * 1.35) return Math.max(-11, y - (r - edge * 1.35) * 0.14);
  return y;
}

// Ground height used for walking: deck planks are solid, terrain varies
// smoothly from beach to hills. Keeps the player's feet on the surface.
export function walkHeightAt(layout, x, z) {
  if (Math.abs(x) < 5.4 && z > 38 && z < 84) return 1.62;
  if (Math.abs(x) >= 5.4 && Math.abs(x) <= 19.4 && z >= 44 && z <= 61) return 2.26; // stone quays
  const h = islandHeightAt(layout, x, z);
  return Math.max(0.28, h);
}

function islandMesh(scene, layout, style) {
  const rings = 44, seg = 88;
  const R = layout.islandRadius * 1.45;
  const positions = [], indices = [], colors = [], uvs = [];
  const sand = new Color4(0.84, 0.75, 0.53, 1);
  const wetSand = new Color4(0.55, 0.49, 0.36, 1);
  const grass = new Color4(0.34, 0.52, 0.23, 1);
  const lush = new Color4(0.22, 0.42, 0.18, 1);
  const darkGrass = new Color4(0.13, 0.28, 0.12, 1);
  const rock = new Color4(0.46, 0.43, 0.38, 1);
  const dry = new Color4(0.55, 0.52, 0.3, 1);
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const r = Math.pow(t, 0.92) * R;
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const wobble = 1 + Math.sin(a * 3 + 1) * 0.07 + Math.sin(a * 5) * 0.045 + Math.sin(a * 7 + 2) * 0.025;
      const x = Math.cos(a) * r * wobble;
      const z = Math.sin(a) * r * wobble;
      const y = islandHeightAt(layout, x, z);
      const y1 = islandHeightAt(layout, x + 1.5, z), y2 = islandHeightAt(layout, x, z + 1.5);
      const slope = Math.hypot(y1 - y, y2 - y) / 1.5;
      positions.push(x, y, z);
      uvs.push((x / 22), (z / 22));
      const n = 0.5 + 0.5 * Math.sin(x * 0.09 + Math.sin(z * 0.07) * 2.1) * Math.cos(z * 0.11 + a);
      let c;
      if (y < 0.05) c = Color4.Lerp(wetSand, sand, clamp((y + 1.2) / 1.25, 0, 1));
      else if (y < 0.48) c = sand;
      else if (y < 1.05) c = Color4.Lerp(sand, grass, smoothStep(0.48, 1.05, y));
      else if (y < 2.25) c = Color4.Lerp(grass, layout.isVillage ? Color4.Lerp(grass, darkGrass, 0.5) : lush, smoothStep(1.05, 2.25, y));
      else c = Color4.Lerp(lush, Color4.Lerp(darkGrass, dry, n * 0.55), clamp(n + (y - 2.2) * 0.08, 0, 1));
      if (slope > 0.72 && y > 0.9) c = Color4.Lerp(c, rock, clamp((slope - 0.72) * 2.2, 0, 0.85));
      if (y > 4.2) c = Color4.Lerp(c, rock, clamp((y - 4.2) * 0.13, 0, 0.5));
      if (layout.isHaven) c = Color4.Lerp(c, darkGrass, 0.12);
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
  mat.diffuseColor = new Color3(0.97, 0.97, 0.93);
  mat.diffuseTexture = grassTexture(scene);
  mat.roughness = 0.93;
  mat.metallic = 0;
  mat.environmentIntensity = 0.35;
  mesh.material = mat;
  mesh.receiveShadows = true;
  return mesh;
}

const SIMPLE_MAT_CACHE = new Map();
function mat(scene, name, hex, gloss = 0.08, opts = {}) {
  // Unlit/texture-free decorative materials (produce, blooms, rope, flags) are
  // cached by colour so identical parts can merge into single draw calls.
  const textured = !!(opts.texture || opts.roughness != null || opts.metallic != null || opts.emissive);
  const cacheKey = textured ? null : `${scene.uid || 0}|${hex}|${gloss}`;
  if (cacheKey && SIMPLE_MAT_CACHE.has(cacheKey)) return SIMPLE_MAT_CACHE.get(cacheKey);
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
  if (cacheKey) SIMPLE_MAT_CACHE.set(cacheKey, m);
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
  const profile = layout.profile || null;
  if (b.open) {
    // Market square: stall count, shabbiness and produce reflect town wealth.
    // A poor port has one or two patched stalls; a wealthy one has a full row
    // with heaped produce, sacks and hanging lanterns.
    const stallCount = Math.max(1, Math.min(7, profile?.stalls ?? 4));
    const extraSpots = [[-15, 8], [15, 7], [0, 12]];
    for (let i = 0; i < stallCount; i++) {
      const sx = i < 4 ? b.x + (i - 1.5) * 5.2 + (i > 1 ? 0.4 : -0.2) : extraSpots[i - 4][0];
      const sz = i < 4 ? b.z + (i % 2 ? 2 : -2) : extraSpots[i - 4][1];
      const stall = MeshBuilder.CreateBox(`stall${i}`, { width: 4.2, height: 1.1, depth: 2.6 }, scene);
      stall.material = mats.wood; stall.position.set(sx, 2.2 + 0.55, sz); stall.parent = root;
      const canopy = MeshBuilder.CreateBox(`canopy${i}`, { width: 5.2, height: 0.14, depth: 3.6 }, scene);
      canopy.material = i % 2 ? mats.awningAlt : mats.awning;
      canopy.position.set(sx, 2.2 + 2.9, sz); canopy.rotation.z = (profile?.poor ? 0.2 : 0.12) + (i % 3 - 1) * 0.03; canopy.parent = root;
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
      // Heaped goods on the counter: produce spheres / cloth bolts, richer with wealth.
      const goodsCount = 3 + (profile?.wealth || 2);
      const produceCols = ['#c9452f', '#e0a537', '#6b9b3d', '#8c3b63', '#d8c28a', '#a85a2c'];
      for (let g = 0; g < goodsCount; g++) {
        const isBolt = g % 4 === 0;
        const gm = MeshBuilder.CreateSphere(`stallGood${i}_${g}`, { diameter: isBolt ? 0.34 : 0.22, segments: 6 }, scene);
        if (isBolt) gm.scaling.set(2.2, 0.55, 0.9);
        gm.material = mat(scene, `goods_${g % produceCols.length}`, produceCols[g % produceCols.length], 0.14);
        gm.position.set(sx - 1.2 + (g % 5) * 0.56, 2.2 + 1.17 + (isBolt ? 0.08 : 0), sz - 0.25 + (g % 2) * 0.35);
        gm.parent = root;
      }
      // Hanging lantern from the stall corner (only where the town can afford oil).
      if (stallCount >= 3 || i === 0) {
        const lamp = MeshBuilder.CreateSphere(`stallLamp${i}`, { diameter: 0.26, segments: 6 }, scene);
        lamp.material = mats.lantern;
        lamp.position.set(sx - 2.05, 2.2 + 2.45, sz + 1.4);
        lamp.parent = root;
        if (i === 0) nightLights.push(new Vector3(sx - 2, 4.5, sz + 1.5));
      }
    }
    // Quaternius market stall models add recognisable period clutter where available.
    if (assetsLoaded()) {
      for (let i = 0; i < Math.min(2, Math.max(1, Math.floor(stallCount / 2))); i++) {
        const inst = instantiateModel(scene, 'market_stall', { name: `${layout.portId}_mkt${i}`, scale: 0.95 + i * 0.1, yaw: i ? Math.PI + 0.2 : 0.15 });
        if (inst) { inst.root.parent = root; inst.root.position.set(b.x + 13.5 - i * 27, 2.2, b.z - 4.5 + i * 3); }
      }
    }
    // A plaza fountain for rich ports, a cracked well for modest ones.
    if (profile && profile.wealth >= 3) {
      const basin = MeshBuilder.CreateCylinder('fountainBasin', { height: 0.7, diameter: 4.6, tessellation: 18 }, scene);
      basin.material = mats.stone; basin.position.set(0, 2.55, 6); basin.parent = root;
      const water = MeshBuilder.CreateCylinder('fountainWater', { height: 0.08, diameter: 4.0, tessellation: 18 }, scene);
      const wm = mat(scene, 'fountainWater', '#3f7d8f', 0.55); wm.emissiveColor = new Color3(0.05, 0.13, 0.15);
      water.material = wm; water.position.set(0, 2.94, 6); water.parent = root;
      const pedestal = MeshBuilder.CreateCylinder('fountainPedestal', { height: 1.5, diameterTop: 0.5, diameterBottom: 0.85, tessellation: 10 }, scene);
      pedestal.material = mats.stone; pedestal.position.set(0, 3.65, 6); pedestal.parent = root;
      const bowl = MeshBuilder.CreateCylinder('fountainBowl', { height: 0.24, diameterTop: 1.5, diameterBottom: 0.5, tessellation: 12 }, scene);
      bowl.material = mats.stone; bowl.position.set(0, 4.35, 6); bowl.parent = root;
      const statue = MeshBuilder.CreateSphere('fountainFinial', { diameter: 0.55, segments: 8 }, scene);
      statue.material = mats.trim; statue.position.set(0, 4.85, 6); statue.parent = root;
      nightLights.push(new Vector3(0, 4.5, 8));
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
  // Nation-specific roof/storey accents.
  if (layout.style === 'dutch' && !b.tower && b.roof !== 'flat' && b.roof !== 'thatch') {
    for (let st = 0; st < 3; st++) {
      const wStep = b.w * (0.56 - st * 0.15);
      const stepTop = MeshBuilder.CreateBox('dutchGable', { width: wStep, height: 0.75, depth: 0.55 }, scene);
      stepTop.material = mats.trim;
      stepTop.position.set(b.x, 2.2 + b.h + Math.min(b.w, b.d) * 0.22 + st * 0.62, b.z + b.d / 2 - 0.12);
      stepTop.parent = root;
    }
  }
  if (layout.style === 'french' && !b.tower && b.roof !== 'flat' && b.roof !== 'thatch' && b.h > 3.5) {
    const dormer = MeshBuilder.CreateBox('dormer', { width: 1.7, height: 1.5, depth: 1.5 }, scene);
    dormer.material = mats.wall; dormer.position.set(b.x, 2.2 + b.h + 1.1, b.z + b.d * 0.3); dormer.parent = root;
    const dormerRoof = MeshBuilder.CreateCylinder('dormerRoof', { height: 0.9, diameterTop: 0.1, diameterBottom: 2.4, tessellation: 4 }, scene);
    dormerRoof.rotation.y = Math.PI / 4; dormerRoof.material = mats.roof; dormerRoof.position.set(b.x, 2.2 + b.h + 2.2, b.z + b.d * 0.3); dormerRoof.parent = root;
  }
  if (layout.style === 'spanish' && !b.house && !b.tower && !b.fort && !b.bars) {
    // Shaded arcade along the front for the tavern, market buildings and offices.
    const cols = Math.max(3, Math.floor(b.w / 3.1));
    for (let c = 0; c <= cols; c++) {
      const cx = b.x - b.w / 2 + 0.6 + c * ((b.w - 1.2) / cols);
      const col = MeshBuilder.CreateCylinder('arcadeCol', { height: 2.7, diameter: 0.3, tessellation: 8 }, scene);
      col.material = mats.trim; col.position.set(cx, 2.2 + 1.35, b.z + b.d / 2 + 1.1); col.parent = root;
    }
    const beam = MeshBuilder.CreateBox('arcadeBeam', { width: b.w + 0.3, height: 0.28, depth: 0.45 }, scene);
    beam.material = mats.wood; beam.position.set(b.x, 2.2 + 2.78, b.z + b.d / 2 + 1.1); beam.parent = root;
    const arcadeRoof = MeshBuilder.CreateBox('arcadeRoof', { width: b.w + 0.6, height: 0.12, depth: 2.5 }, scene);
    arcadeRoof.material = mats.roof2 || mats.roof; arcadeRoof.position.set(b.x, 2.2 + 3.1, b.z + b.d / 2 + 0.75); arcadeRoof.rotation.x = 0.16; arcadeRoof.parent = root;
  }
  if (layout.style === 'english' && !b.house && !b.tower) {
    // White stone quoins on English civic buildings.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const quoin = MeshBuilder.CreateBox('quoin', { width: 0.45, height: b.h, depth: 0.45 }, scene);
      quoin.material = mats.trim;
      quoin.position.set(b.x + sx * (b.w / 2), 2.2 + b.h / 2, b.z + sz * (b.d / 2));
      quoin.parent = root;
    }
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
    // Shutters + sills; wealthy houses get flower boxes, poor ones get patched boards.
    const hsh = Math.abs(hashString(`${b.id}:${Math.round(wx * 10)}:${Math.round(wy * 10)}:${Math.round(wz * 10)}`));
    const richTown = (profile?.wealth || 2) >= 3;
    const poorTown = (profile?.wealth || 2) <= 1;
    for (const side of [-1, 1]) {
      const shut = MeshBuilder.CreateBox('shutter', { width: sw * 0.36, height: sh * 1.02, depth: 0.06 }, scene);
      shut.material = b.timber ? mats.wood : (hsh % 3 === 0 ? mats.awningAlt : mats.wood);
      const off = side * (sw * 0.72);
      shut.position.set(wx + Math.cos(ry) * off, wy, wz - Math.sin(ry) * off);
      shut.rotation.y = ry;
      shut.parent = root;
    }
    if (richTown && hsh % 3 !== 0 && Math.abs(ry) < 0.1) {
      const box = MeshBuilder.CreateBox('flowerBox', { width: sw * 1.08, height: 0.2, depth: 0.26 }, scene);
      box.material = mats.wood; box.position.set(wx, wy - sh / 2 - 0.12, wz + 0.16); box.parent = root;
      const bloom = MeshBuilder.CreateSphere('flowerBloom', { diameter: sw * 0.8, segments: 6 }, scene);
      bloom.material = mat(scene, `bloom_${hsh % 3}`, ['#c84a5a', '#e0b04a', '#8d6ac9'][hsh % 3], 0.06); bloom.scaling.set(1.2, 0.42, 0.5);
      bloom.position.set(wx, wy - sh / 2 + 0.04, wz + 0.17); bloom.parent = root;
    } else if (poorTown && hsh % 4 === 0 && Math.abs(ry) < 0.1) {
      const plank = MeshBuilder.CreateBox('windowBoard', { width: sw * 1.15, height: 0.16, depth: 0.07 }, scene);
      plank.material = mats.wood2; plank.position.set(wx, wy + (hsh % 2 ? 0.12 : -0.14), wz + 0.06); plank.rotation.z = (hsh % 2 ? 1 : -1) * 0.16; plank.parent = root;
    }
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
    dispose() { root.dispose(false, false); },
  };
}

export function buildPortVisuals(scene, port, { quality = 'high', deferPeople = false, profile = null, camera = null } = {}) {
  const layout = generateTownLayout(port);
  const prof = profile || townProfile(port);
  layout.profile = prof;
  layout.nation = prof.owner || port.nation;
  const root = new TransformNode(`port_${port.id}`, scene);
  let disposedFlag = false;
  const baseStyle = styleFor(port);
  const wealth = prof.wealth;
  const wealthTag = prof.poor ? 'poor' : wealth === 4 ? 'opulent' : wealth === 3 ? 'rich' : 'modest';
  // Wealth reshapes the town palette: patched and weathered when poor, limewashed
  // and gilt-trimmed when rich.
  const style = {
    ...baseStyle,
    wall: mixHex(baseStyle.wall, wealth >= 3 ? '#f4ead8' : '#5f584c', wealth >= 3 ? 0.18 : wealth <= 1 ? 0.24 : 0),
    wall2: shadeHex(baseStyle.wall2, wealth <= 1 ? -0.2 : wealth >= 3 ? 0.08 : 0),
    roof: shadeHex(baseStyle.roof, wealth <= 1 ? -0.16 : wealth >= 3 ? 0.08 : 0),
    trim: wealth >= 3 ? mixHex(baseStyle.trim, '#e8c26a', 0.22) : wealth <= 1 ? mixHex(baseStyle.trim, '#7e7462', 0.35) : baseStyle.trim,
    road: shadeHex(baseStyle.road, wealth <= 1 ? -0.22 : wealth >= 3 ? 0.06 : 0),
    awning: wealth <= 1 ? mixHex(baseStyle.awning, '#6e6253', 0.5) : wealth >= 4 ? mixHex(baseStyle.awning, '#e8c26a', 0.18) : baseStyle.awning,
  };
  const key = layout.style;
  const woodTex = woodPlankTexture(scene, 'townwood', { base: '#5a4128', plank: '#7a5a36', grain: '#2e1e12' });
  const woodTex2 = woodPlankTexture(scene, 'towndock', { base: '#7a6246', plank: '#98805c', grain: '#3a2a19' });
  const cobble = cobbleTexture(scene, `${key}_${wealthTag}`, style.road);
  cobble.uScale = 10; cobble.vScale = 10;
  const lightsCfg = prof.lights;
  const mats = {
    wall: sharedMat(`${key}_${wealthTag}_wall`, () => mat(scene, `wall_${key}_${wealthTag}`, style.wall, 0.07, { texture: plasterTexture(scene), roughness: 0.86, environmentIntensity: 0.5 })),
    wall2: sharedMat(`${key}_${wealthTag}_wall2`, () => mat(scene, `wall2_${key}_${wealthTag}`, style.wall2, 0.07, { texture: plasterTexture(scene), roughness: 0.88, environmentIntensity: 0.45 })),
    wall3: sharedMat(`${key}_${wealthTag}_wall3`, () => mat(scene, `wall3_${key}_${wealthTag}`, mixHex(style.wall, style.trim, 0.32), 0.07, { texture: plasterTexture(scene), roughness: 0.84, environmentIntensity: 0.5 })),
    roof: sharedMat(`${key}_${wealthTag}_roof`, () => mat(scene, `roof_${key}_${wealthTag}`, style.roof, 0.07, { texture: roofTileTexture(scene), roughness: 0.8, environmentIntensity: 0.45 })),
    roof2: sharedMat(`${key}_${wealthTag}_roof2`, () => mat(scene, `roof2_${key}_${wealthTag}`, shadeHex(style.roof, -0.15), 0.07, { texture: roofTileTexture(scene), roughness: 0.82, environmentIntensity: 0.45 })),
    trim: sharedMat(`${key}_${wealthTag}_trim`, () => mat(scene, `trim_${key}_${wealthTag}`, style.trim, 0.18, { texture: plasterTexture(scene), roughness: 0.62, environmentIntensity: 0.55 })),
    stone: sharedMat(`stone_${wealthTag}`, () => mat(scene, `townStone_${wealthTag}`, shadeHex('#8a8272', wealth <= 1 ? -0.14 : 0), 0.05, { texture: stoneTexture(scene), roughness: 0.9, environmentIntensity: 0.45 })),
    wood: sharedMat('wood', () => mat(scene, 'townWood', '#5a4128', 0.04, { texture: woodTex, tintWhite: true, roughness: 0.72, environmentIntensity: 0.45 })),
    wood2: sharedMat('wood2', () => mat(scene, 'townWood2', '#7a5a36', 0.04, { texture: woodTex2, tintWhite: true, roughness: 0.74, environmentIntensity: 0.45 })),
    thatch: sharedMat('thatch', () => mat(scene, 'townThatch', '#8a7442', 0.02, { texture: thatchTexture(scene), roughness: 0.96, environmentIntensity: 0.35 })),
    awning: sharedMat(`${key}_${wealthTag}_awning`, () => mat(scene, `awn_${key}_${wealthTag}`, style.awning, 0.04, { texture: awningTexture(scene, `${key}_${wealthTag}`, style.awning), tintWhite: true, roughness: 0.82, environmentIntensity: 0.4 })),
    awningAlt: sharedMat(`${key}_${wealthTag}_awning2`, () => mat(scene, `awn2_${key}_${wealthTag}`, style.awning, 0.04, { texture: awningTexture(scene, `${key}2_${wealthTag}`, shadeHex(style.awning, -0.3)), tintWhite: true, roughness: 0.82, environmentIntensity: 0.4 })),
    iron: sharedMat('iron', () => mat(scene, 'townIron', '#2c2c30', 0.6, { roughness: 0.42, metallic: 0.72, environmentIntensity: 0.6 })),
    dirt: sharedMat(`dirt_${wealthTag}`, () => mat(scene, `townDirt_${wealthTag}`, shadeHex('#9a835e', wealth <= 1 ? -0.18 : 0.04), 0.03, { texture: woodGrainTexture(scene), roughness: 0.96, environmentIntensity: 0.3 })),
    window: sharedMat(`window_${wealthTag}`, () => {
      const dt = windowTexture(scene);
      const m = new Mat(`townWindow_${wealthTag}`, scene);
      m.diffuseColor = new Color3(1, 1, 1);
      m.diffuseTexture = dt;
      m.emissiveTexture = dt;
      m.emissiveColor = new Color3(1, 0.82, 0.5).scale(0.16 * (0.6 + lightsCfg.windowsLit));
      m.roughness = 0.28;
      m.metallic = 0;
      m.environmentIntensity = 0.7;
      return m;
    }),
    lantern: sharedMat(`lantern_${wealthTag}`, () => {
      const m = new Mat(`townLantern_${wealthTag}`, scene);
      const c = Color3.FromHexString(lightsCfg.color);
      m.diffuseColor = c.scale(0.9);
      m.emissiveColor = c.scale(0.55 + lightsCfg.intensity * 0.35);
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
    road: sharedMat(`${key}_${wealthTag}_road`, () => {
      const m = mat(scene, `road_${key}_${wealthTag}`, style.road, 0.04, { texture: cobble, tintWhite: true, roughness: 0.9, environmentIntensity: 0.4 });
      return m;
    }),
  };
  const timings = {}; let _t = performance.now();
  const nightLights = [];
  const island = islandMesh(scene, layout, style);
  timings.island = performance.now() - _t; _t = performance.now();
  island.parent = root;

  // ---- Plaza, harbour road, ramps and scenic paths ----
  const plazaR = layout.plateau * 0.36;
  const plaza = MeshBuilder.CreateCylinder(`plaza_${port.id}`, { height: 0.18, diameter: plazaR * 2, tessellation: 48 }, scene);
  plaza.material = mats.road; plaza.position.y = 2.2; plaza.parent = root;
  const plazaRing = MeshBuilder.CreateTorus(`plazaRing_${port.id}`, { diameter: plazaR * 2 - 0.6, thickness: 0.32, tessellation: 40 }, scene);
  plazaRing.material = mats.stone; plazaRing.position.y = 2.3; plazaRing.scaling.y = 0.28; plazaRing.parent = root;
  const plazaInner = MeshBuilder.CreateTorus(`plazaInner_${port.id}`, { diameter: plazaR * 1.15, thickness: 0.22, tessellation: 32 }, scene);
  plazaInner.material = mats.trim; plazaInner.position.y = 2.31; plazaInner.scaling.y = 0.22; plazaInner.parent = root;
  const road = MeshBuilder.CreateBox(`road_${port.id}`, { width: 9, height: 0.2, depth: 36 }, scene);
  road.material = mats.road; road.position.set(0, 2.2, 25); road.parent = root; // z 7..43
  // Wide plaza-to-market lane.
  const lane = MeshBuilder.CreateBox('marketLane', { width: 22, height: 0.12, depth: 4.2 }, scene);
  lane.material = mats.road; lane.rotation.y = -0.25; lane.position.set(-14, 2.22, 10); lane.parent = root;
  // Ramp from the cobbled road down to the dock planks.
  const ramp = MeshBuilder.CreateBox('dockRamp', { width: 6.2, height: 0.22, depth: 5.6 }, scene);
  ramp.material = mats.road; ramp.position.set(0, 1.86, 45.5); ramp.rotation.x = -0.135; ramp.parent = root;
  // Stone harbour quays flanking the pier, with sea walls and bollards.
  for (const s of [-1, 1]) {
    const quay = MeshBuilder.CreateBox('quayApron', { width: 13.5, height: 0.7, depth: 17 }, scene);
    quay.material = mats.road; quay.position.set(s * 12.6, 1.9, 52.5); quay.parent = root;
    const seaWall = MeshBuilder.CreateBox('quayWall', { width: 13.6, height: 3.6, depth: 0.9 }, scene);
    seaWall.material = mats.stone; seaWall.position.set(s * 12.6, 0.2, 61.2); seaWall.parent = root;
    for (let k = 0; k < 4; k++) {
      const post = MeshBuilder.CreateCylinder('quayBollard', { height: 0.75, diameter: 0.44, tessellation: 7 }, scene);
      post.material = mats.wood; post.position.set(s * (6.6 + k * 3.6), 2.58, 60.5); post.parent = root;
    }
    const edgeRail = MeshBuilder.CreateBox('quayRail', { width: 11.8, height: 0.16, depth: 0.16 }, scene);
    edgeRail.material = mats.wood; edgeRail.position.set(s * 12.2, 3.0, 60.6); edgeRail.parent = root;
    for (let k = 0; k < 4; k++) {
      const rp = MeshBuilder.CreateCylinder('quayRailPost', { height: 0.95, diameter: 0.16, tessellation: 5 }, scene);
      rp.material = mats.wood; rp.position.set(s * (6.6 + k * 3.6), 2.7, 60.6); rp.parent = root;
    }
  }
  // Scenic paths to landmarks.
  for (const pts of layout.paths || []) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
      const seg = MeshBuilder.CreateBox('townPath', { width: 2.1, height: 0.06, depth: len + 0.6 }, scene);
      seg.material = mats.dirt;
      seg.position.set((a.x + b.x) / 2, 2.235, (a.z + b.z) / 2);
      seg.rotation.y = Math.atan2(dx, dz);
      seg.parent = root;
    }
  }

  // ---- Dock: weathered planks, piles, ropes, lanterns, cargo and moored boats ----
  const dock = new TransformNode(`dock_${port.id}`, scene);
  const planks = MeshBuilder.CreateBox('dockplanx', { width: 9, height: 0.35, depth: 38 }, scene);
  planks.material = mats.wood2; planks.position.set(0, 1.4, 63); planks.parent = dock;
  for (let i = 0; i < 18; i++) {
    const slat = MeshBuilder.CreateBox('dockSlat', { width: 9.1, height: 0.06, depth: 0.12 }, scene);
    slat.material = mats.wood; slat.position.set(0, 1.6, 44.6 + i * 2.15); slat.parent = dock;
  }
  for (let i = 0; i < 9; i++) {
    for (const s of [-1, 1]) {
      const pile = MeshBuilder.CreateCylinder('pile', { height: 5.6, diameter: 0.36, tessellation: 6 }, scene);
      pile.material = mats.wood; pile.position.set(s * 4.2, -0.9, 45 + i * 4.5); pile.parent = dock;
      if (i % 2 === 0) {
        const bollard = MeshBuilder.CreateCylinder('bollard', { height: 0.72, diameter: 0.44, tessellation: 7 }, scene);
        bollard.material = mats.wood; bollard.position.set(s * 4.0, 1.98, 45 + i * 4.5); bollard.parent = dock;
        const rope = MeshBuilder.CreateTorus('ropeCoil', { diameter: 0.72, thickness: 0.09, tessellation: 10 }, scene);
        rope.material = mat(scene, 'rope', '#b49a6a', 0.02); rope.position.set(s * 3.55, 1.68, 45 + i * 4.5); rope.parent = dock;
      }
    }
  }
  // Mooring lines along the dock edges.
  for (const s of [-1, 1]) {
    const line = MeshBuilder.CreateCylinder('mooringLine', { height: 35, diameter: 0.07, tessellation: 5 }, scene);
    line.rotation.x = Math.PI / 2; line.material = mat(scene, 'ropeDark', '#6e5a3e', 0.02);
    line.position.set(s * 4.15, 2.48, 62); line.parent = dock;
  }
  // Cargo piles scale with wealth; poor ports have a couple of battered crates.
  const cargoN = Math.max(2, Math.min(9, wealth * 2 + (prof.isHaven ? 1 : 0)));
  const cargoSpots = [[-2.7, 53], [2.5, 57], [2.2, 61], [-2.9, 66], [2.8, 71], [-2.5, 75], [1.8, 78], [-3.0, 49], [3.0, 49]];
  for (let i = 0; i < cargoN; i++) {
    const [dx, dz] = cargoSpots[i];
    const kind = i % 3 === 0 ? 'barrel' : i % 3 === 1 ? 'crate' : (wealth >= 3 ? 'crate' : 'barrel');
    const inst = assetsLoaded() ? instantiateModel(scene, kind, { name: `${port.id}_cargo${i}`, scale: 0.9 + (i % 3) * 0.1, yaw: i * 0.7 }) : null;
    if (inst) { inst.root.parent = dock; inst.root.position.set(dx, 1.6, dz); }
    else {
      const m = kind === 'crate' ? MeshBuilder.CreateBox('dockCrate', { size: 0.95 }, scene) : MeshBuilder.CreateCylinder('dockBarrel', { height: 1.05, diameterTop: 0.72, diameterBottom: 0.86, tessellation: 9 }, scene);
      m.material = mats.wood2; m.position.set(dx, 2.2, dz); m.rotation.y = i * 0.6; m.parent = dock;
    }
    if (i % 2 === 0) nightLights.push(new Vector3(dx, 3, dz));
  }
  // Dock lantern posts at the head and foot of the pier.
  for (const dz of [46, 81]) for (const s of [-1, 1]) {
    const post = MeshBuilder.CreateCylinder('dockLampPost', { height: 3.4, diameter: 0.16, tessellation: 6 }, scene);
    post.material = mats.wood; post.position.set(s * 4.4, 3.2, dz); post.parent = dock;
    const arm = MeshBuilder.CreateBox('dockLampArm', { width: 0.9, height: 0.1, depth: 0.1 }, scene);
    arm.material = mats.wood; arm.position.set(s * 4.0, 4.78, dz); arm.parent = dock;
    const lamp = MeshBuilder.CreateSphere('dockLamp', { diameter: 0.42, segments: 6 }, scene);
    lamp.material = mats.lantern; lamp.position.set(s * 3.65, 4.55, dz); lamp.parent = dock;
    const cap = MeshBuilder.CreateCylinder('dockLampCap', { height: 0.16, diameterTop: 0.06, diameterBottom: 0.42, tessellation: 6 }, scene);
    cap.material = mats.iron; cap.position.set(s * 3.65, 4.8, dz); cap.parent = dock;
    nightLights.push(new Vector3(s * 3.65, 4.4, dz));
  }
  // Mooring anchor and a pair of moored boats (more for a rich port/haven).
  if (assetsLoaded()) {
    const anchor = instantiateModel(scene, 'anchor', { name: `${port.id}_anchor`, scale: 1.1, yaw: 0.5 });
    if (anchor) { anchor.root.parent = dock; anchor.root.position.set(-3.3, 1.61, 59); }
    const boats = prof.isHaven || wealth >= 3 ? 2 : 1;
    for (let i = 0; i < boats; i++) {
      const boat = instantiateModel(scene, 'boat', { name: `${port.id}_moored${i}`, scale: 1.25, yaw: 0.08 + i * 0.22 });
      if (boat) { boat.root.parent = dock; boat.root.position.set(7.8 + i * 4.2, 0.12, 62 - i * 9); boat.root.rotation.z = 0.03; }
    }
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
  // Lantern posts around the plaza and harbour road, driven by town wealth/defence.
  for (const l of (layout.lanterns || []).slice(0, Math.max(3, lightsCfg ? prof.lanternCount : 8))) {
    const base = MeshBuilder.CreateCylinder('lampBase', { height: 0.32, diameter: 0.46, tessellation: 8 }, scene);
    base.material = mats.iron; base.position.set(l.x, 2.36, l.z); base.parent = root;
    const post = MeshBuilder.CreateCylinder('lampPost', { height: 3.3, diameter: 0.14, tessellation: 6 }, scene);
    post.material = mats.wood; post.position.set(l.x, 2.2 + 1.65, l.z); post.parent = root;
    const arm = MeshBuilder.CreateBox('lampArm', { width: 0.56, height: 0.08, depth: 0.08 }, scene);
    arm.material = mats.iron; arm.position.set(l.x, 2.2 + 3.26, l.z); arm.parent = root;
    const lamp = MeshBuilder.CreateSphere('lamp', { diameter: 0.42, segments: 6 }, scene);
    lamp.material = mats.lantern; lamp.position.set(l.x, 2.2 + 3.12, l.z); lamp.parent = root;
    const cap = MeshBuilder.CreateCylinder('lampCap', { height: 0.18, diameterTop: 0.06, diameterBottom: 0.46, tessellation: 6 }, scene);
    cap.material = mats.iron; cap.position.set(l.x, 2.2 + 3.38, l.z); cap.parent = root;
    nightLights.push(new Vector3(l.x, 4.4, l.z));
  }
  // Coastal battery / palisade details outward from the fort for defended ports.
  if (!layout.isVillage && !layout.isMission && prof.defense >= 3) {
    const fort = layout.buildings.find((b) => b.type === 'fort');
    if (fort) {
      for (let i = 0; i < Math.min(4, prof.defense - 1); i++) {
        const c = MeshBuilder.CreateCylinder('coastalGun', { height: 2.7, diameterTop: 0.4, diameterBottom: 0.58, tessellation: 8 }, scene);
        c.rotation.x = Math.PI / 2; c.material = mats.iron; c.position.set(fort.x + 4 + i * 1.8, 7.8, fort.z + fort.d / 2 + 1.5); c.parent = root;
        const carriage = MeshBuilder.CreateBox('gunCarriage', { width: 0.9, height: 0.5, depth: 1.2 }, scene);
        carriage.material = mats.wood; carriage.position.set(c.position.x, 7.4, c.position.z - 0.4); carriage.parent = root;
      }
    }
  }

  // ---- Island dressing: palms, broadleaf trees, ferns, flowers, grass, rocks, flotsam ----
  const dressRoot = new TransformNode(`dress_${port.id}`, scene);
  dressRoot.parent = root;
  let palmsPlanted = 0;
  const useModels = assetsLoaded() && quality !== 'low';
  if (useModels) {
    const palmKinds = ['palm_a', 'palm_b', 'palm_c', 'palm_d'];
    for (let i = 0; i < layout.palms.length; i++) {
      const p = layout.palms[i];
      const y = islandHeightAt(layout, p.x, p.z);
      if (y < 0.35) continue;
      const kind = palmKinds[i % palmKinds.length];
      const inst = instantiateModel(scene, kind, { name: `${port.id}_palm${i}`, fit: p.h * 0.95, yaw: (i * 1.37) % 6.28 });
      if (inst) {
        inst.root.parent = dressRoot;
        inst.root.position.set(p.x, y - 0.12, p.z);
        inst.root.rotation.z = p.lean * 0.45;
        palmsPlanted++;
      }
    }
    for (let i = 0; i < (layout.trees || []).length; i++) {
      const tr = layout.trees[i];
      const y = islandHeightAt(layout, tr.x, tr.z);
      if (y < 0.55) continue;
      // Lush Quaternius common trees in the inland belt, palms along the
      // coast/town and a few bamboo clumps for variety.
      const kind = tr.type === 'broad'
        ? (!tr.town && i % 5 === 0 ? 'bamboo' : ['tree_a', 'tree_b', 'tree_c'][i % 3])
        : ['palm_a', 'palm_d', 'palm_c', 'palm_b'][i % 4];
      const fit = kind === 'bamboo' ? 5.2 * tr.s : kind.startsWith('tree_') ? (kind === 'tree_b' ? 9.6 : 8.4) * tr.s : 9.0 * tr.s;
      const inst = instantiateModel(scene, kind, { name: `${port.id}_tree${i}`, fit, yaw: tr.yaw });
      if (inst) {
        inst.root.parent = dressRoot; inst.root.position.set(tr.x, y - 0.1, tr.z);
        if (kind === 'palm_d' || kind === 'palm_b') inst.root.rotation.z = Math.sin(tr.yaw) * 0.1;
      }
    }
    for (let i = 0; i < (layout.ferns || []).length; i++) {
      const f = layout.ferns[i];
      const y = islandHeightAt(layout, f.x, f.z);
      if (y < 0.6) continue;
      const fit = f.kind === 'fern' ? 2.5 * f.s : f.kind === 'flower_bush' ? 1.65 * f.s : 1.55 * f.s;
      const inst = instantiateModel(scene, f.kind, { name: `${port.id}_fern${i}`, fit, yaw: f.yaw });
      if (inst) { inst.root.parent = dressRoot; inst.root.position.set(f.x, y - 0.04, f.z); }
    }
    for (let i = 0; i < (layout.bushes || []).length; i++) {
      const b = layout.bushes[i];
      const y = islandHeightAt(layout, b.x, b.z);
      if (y < 0.55) continue;
      const kind = i % 3 === 0 ? 'flower_bush' : 'bush';
      const inst = instantiateModel(scene, kind, { name: `${port.id}_bush${i}`, fit: (kind === 'flower_bush' ? 1.2 : 1.35) * b.s, yaw: b.c * 2.1 });
      if (inst) { inst.root.parent = dressRoot; inst.root.position.set(b.x, y - 0.03, b.z); }
    }
    for (let i = 0; i < (layout.rocks || []).length; i++) {
      const r = layout.rocks[i];
      const y = islandHeightAt(layout, r.x, r.z);
      const kind = r.kind;
      const fit = (kind === 'rock_b' ? 3.4 : kind === 'rock_a' ? 2.2 : 1.7) * r.s;
      const inst = instantiateModel(scene, kind, { name: `${port.id}_rock${i}`, fit, yaw: r.yaw });
      if (inst) { inst.root.parent = dressRoot; inst.root.position.set(r.x, y - 0.25 * r.s, r.z); }
    }
    for (let i = 0; i < (layout.seaStacks || []).length; i++) {
      const st = layout.seaStacks[i];
      const inst = instantiateModel(scene, st.kind, { name: `${port.id}_stack${i}`, fit: 5.5 * st.s, yaw: st.yaw });
      if (inst) { inst.root.parent = dressRoot; inst.root.position.set(st.x, -0.5, st.z); }
    }
    for (let i = 0; i < (layout.flotsam || []).length; i++) {
      const fl = layout.flotsam[i];
      const y = Math.max(0.12, islandHeightAt(layout, fl.x, fl.z));
      if (fl.kind === 'driftwood') {
        const log = MeshBuilder.CreateCylinder('driftwood', { height: 2.6 * fl.s, diameterTop: 0.18, diameterBottom: 0.3, tessellation: 6 }, scene);
        log.rotation.z = 1.45 + (i % 3) * 0.12; log.rotation.y = fl.yaw; log.material = mats.wood2; log.position.set(fl.x, y + 0.16, fl.z); log.parent = dressRoot;
      } else {
        const inst = instantiateModel(scene, fl.kind, { name: `${port.id}_flotsam${i}`, scale: fl.s, yaw: fl.yaw });
        if (inst) { inst.root.parent = dressRoot; inst.root.position.set(fl.x, y, fl.z); }
      }
    }
  } else {
    // Procedural fallback (quality-low / assets unavailable): thin-instanced palms + bushes.
    const trunkGeo = MeshBuilder.CreateCylinder('palmTrunk', { height: 1, diameterTop: 0.04, diameterBottom: 0.09, tessellation: 5 }, scene);
    trunkGeo.material = mats.wood; trunkGeo.isPickable = false;
    const leafParts = [];
    for (let i = 0; i < 6; i++) {
      const leaf = MeshBuilder.CreatePlane('palmLeafPart', { width: 1, height: 0.22, sideOrientation: Mesh.DOUBLESIDE }, scene);
      leaf.rotation.y = (i / 6) * Math.PI * 2; leaf.rotation.z = 0.5; leaf.position.y = Math.cos((i / 6) * Math.PI * 2) * 0.18; leafParts.push(leaf);
    }
    const crownGeo = Mesh.MergeMeshes(leafParts, true, true, undefined, false, true);
    crownGeo.material = mats.leaf; crownGeo.isPickable = false;
    for (const p of layout.palms) {
      const y = islandHeightAt(layout, p.x, p.z); if (y < 0.35) continue;
      trunkGeo.thinInstanceAdd(Matrix.Compose(new Vector3(1, p.h, 1), Quaternion.RotationYawPitchRoll(0, 0, p.lean), new Vector3(p.x, y + p.h / 2, p.z)));
      crownGeo.thinInstanceAdd(Matrix.Compose(new Vector3(p.h * 0.42, p.h * 0.42, p.h * 0.42), Quaternion.RotationYawPitchRoll(p.lean * 2, p.h, 0), new Vector3(p.x, y + p.h - 0.3, p.z)));
      palmsPlanted++;
    }
    trunkGeo.thinInstanceRefreshBoundingInfo(false); crownGeo.thinInstanceRefreshBoundingInfo(false);
    trunkGeo.parent = dressRoot; crownGeo.parent = dressRoot;
    const bushBase = MeshBuilder.CreateSphere('bushBase', { diameter: 1.7, segments: 6 }, scene);
    bushBase.material = mats.leaf; bushBase.isPickable = false; let bc = 0;
    for (const b of layout.bushes || []) {
      const y = islandHeightAt(layout, b.x, b.z); if (y < 0.55) continue;
      bushBase.thinInstanceAdd(Matrix.Compose(new Vector3(b.s, b.s * 0.7, b.s), Quaternion.RotationYawPitchRoll(b.c * 0.7, b.c * 2.1, 0), new Vector3(b.x, y + 0.35 * b.s, b.z))); bc++;
    }
    if (bc) { bushBase.thinInstanceRefreshBoundingInfo(false); bushBase.parent = dressRoot; } else bushBase.dispose();
  }
  // Cheap instanced grass tufts everywhere (also works on low quality).
  if ((layout.grassTufts || []).length) {
    const parts = [];
    for (let i = 0; i < 3; i++) {
      const p = MeshBuilder.CreatePlane('grassBlade', { width: 0.5, height: 0.75, sideOrientation: Mesh.DOUBLESIDE }, scene);
      p.position.y = 0.37; p.rotation.y = (i / 3) * Math.PI; parts.push(p);
    }
    const tuft = Mesh.MergeMeshes(parts, true, true, undefined, false, true);
    const grassMat = mat(scene, `grassTuft_${key}`, '#4e7d30', 0.02); grassMat.backFaceCulling = false;
    grassMat.emissiveColor = new Color3(0.02, 0.04, 0.015);
    tuft.material = grassMat; tuft.isPickable = false;
    for (const gt of layout.grassTufts) {
      const y = islandHeightAt(layout, gt.x, gt.z); if (y < 0.65) continue;
      tuft.thinInstanceAdd(Matrix.Compose(new Vector3(gt.s, gt.s, gt.s), Quaternion.RotationYawPitchRoll(gt.x, 0, 0), new Vector3(gt.x, y, gt.z)));
    }
    tuft.thinInstanceRefreshBoundingInfo(false); tuft.parent = dressRoot;
  }
  timings.palms = performance.now() - _t; _t = performance.now();

  // ---- Props, well, flotsam, war barricades, bunting and banners ----
  const buildProp = (p) => {
    let inst = null;
    if (assetsLoaded() && quality !== 'low') {
      const kind = p.type === 'barrel' ? 'barrel' : p.type === 'cannon' ? 'cannon' : 'crate';
      inst = instantiateModel(scene, kind, { name: `${port.id}_prop_${p.type}_${Math.round(p.x)}_${Math.round(p.z)}`, scale: 0.92 + ((Math.abs(p.x * 7 + p.z * 3) % 5) * 0.04), yaw: (p.x + p.z) % 6.28 });
      if (inst) { inst.root.parent = root; inst.root.position.set(p.x, 2.24, p.z); return inst; }
    }
    let m;
    if (p.type === 'barrel') m = MeshBuilder.CreateCylinder('barrel', { height: 1.2, diameterTop: 0.82, diameterBottom: 0.98, tessellation: 10 }, scene);
    else if (p.type === 'cannon') { m = MeshBuilder.CreateCylinder('cannon', { height: 1.8, diameter: 0.4, tessellation: 8 }, scene); m.rotation.x = Math.PI / 2; }
    else m = MeshBuilder.CreateBox('crate', { size: 1 }, scene);
    m.material = p.type === 'cannon' ? mats.iron : mats.wood2;
    m.position.set(p.x, 2.7, p.z); m.parent = root;
    return m;
  };
  const deferredProps = [];
  if (deferPeople) deferredProps.push(...layout.props);
  else for (const p of layout.props) buildProp(p);
  timings.props = performance.now() - _t; _t = performance.now();
  if (!layout.isVillage) {
    if (assetsLoaded() && quality !== 'low') {
      const wellInst = instantiateModel(scene, 'well', { name: `${port.id}_well`, fit: 2.8, yaw: 0.2 });
      if (wellInst) { wellInst.root.parent = root; wellInst.root.position.set(-10, 2.24, 18); }
    } else {
      const well = MeshBuilder.CreateCylinder('well', { height: 1.2, diameter: 3, tessellation: 12 }, scene);
      well.material = mats.stone; well.position.set(-10, 2.8, 18); well.parent = root;
      for (const wx of [-11.2, -8.8]) {
        const wp = MeshBuilder.CreateCylinder('wellPost', { height: 2.4, diameter: 0.16, tessellation: 5 }, scene);
        wp.material = mats.wood; wp.position.set(wx, 4.4, 18); wp.parent = root;
      }
      const wb = MeshBuilder.CreateBox('wellBeam', { width: 3.0, height: 0.18, depth: 0.18 }, scene);
      wb.material = mats.wood; wb.position.set(-10, 5.55, 18); wb.parent = root;
    }
  }
  if (!layout.isVillage && !layout.isMission) {
    for (let i = 0; i < 5; i++) {
      const wall = MeshBuilder.CreateBox('townwall', { width: 14, height: 4, depth: 1.6 }, scene);
      wall.material = mats.stone; wall.position.set(-50 + i * 25, 4.2, -72); wall.parent = root;
      if (i % 2 === 0) {
        const merlon = MeshBuilder.CreateBox('wallMerlon', { width: 2.2, height: 1.1, depth: 1.7 }, scene);
        merlon.material = mats.stone; merlon.position.set(-55 + i * 25, 6.7, -72); merlon.parent = root;
      }
    }
  }
  // War footing: barricades across the approach as well as checkpoints. Leave
  // a walkable centre gap so the player is never trapped.
  if (prof.warVisual.barricades > 0) {
    const barZ = [40, 20, 2].slice(0, Math.min(3, prof.warVisual.barricades));
    for (let bi = 0; bi < barZ.length; bi++) {
      for (const s of [-1, 1]) {
        const bx = s * (3.2 + (bi % 2) * 0.8), bz = barZ[bi];
        const beam = MeshBuilder.CreateBox('barricade', { width: 2.9, height: 0.24, depth: 0.24 }, scene);
        beam.material = mats.wood; beam.position.set(bx, 2.95, bz); beam.rotation.z = s * 0.42; beam.rotation.y = s * 0.12; beam.parent = root;
        const beam2 = MeshBuilder.CreateBox('barricade2', { width: 2.9, height: 0.24, depth: 0.24 }, scene);
        beam2.material = mats.wood; beam2.position.set(bx, 2.95, bz + 0.25); beam2.rotation.z = -s * 0.42; beam2.rotation.y = -s * 0.12; beam2.parent = root;
        const crate = MeshBuilder.CreateBox('barricadeCrate', { width: 1.15, height: 0.95, depth: 1.05 }, scene);
        crate.material = mats.wood2; crate.position.set(bx + s * 0.6, 2.72, bz - 0.2); crate.rotation.y = s * 0.3; crate.parent = root;
      }
    }
  }
  // Poor ports: rubble, puddles and a broken cart. Rich ports: benches & planters.
  if (prof.poor && !layout.isVillage) {
    for (let i = 0; i < 4; i++) {
      const px = -22 + i * 13 + (i % 2) * 4, pz = 16 + (i % 3) * 9;
      const puddle = MeshBuilder.CreateCylinder('puddle', { height: 0.025, diameter: 2.2 + (i % 2), tessellation: 12 }, scene);
      const pm = mat(scene, 'puddleMat', '#3e4b4a', 0.5); pm.roughness = 0.16; pm.environmentIntensity = 1.0; puddle.material = pm;
      puddle.position.set(px, 2.32, pz); puddle.scaling.x = 1.4; puddle.parent = root;
      const rubble = MeshBuilder.CreateBox('rubble', { width: 0.7 + i * 0.1, height: 0.28, depth: 0.5 }, scene);
      rubble.material = mats.stone; rubble.position.set(px - 3.2, 2.42, pz + 1.5); rubble.rotation.y = i; rubble.parent = root;
    }
    if (assetsLoaded()) {
      const cart = instantiateModel(scene, 'cart', { name: `${port.id}_brokenCart`, fit: 2.2, yaw: 0.7 });
      if (cart) { cart.root.parent = root; cart.root.position.set(-16, 2.28, 28); cart.root.rotation.z = 0.2; }
    }
  } else if (prof.wealth >= 3 && !layout.isVillage) {
    for (const [bx, bz, ry] of [[-12, 5, 0.2], [12, 5, -0.2], [-7, 18, 1.4], [7, 18, -1.4]]) {
      const bench = MeshBuilder.CreateBox('bench', { width: 2.2, height: 0.16, depth: 0.55 }, scene);
      bench.material = mats.wood; bench.position.set(bx, 2.72, bz); bench.rotation.y = ry; bench.parent = root;
      const back = MeshBuilder.CreateBox('benchBack', { width: 2.2, height: 0.6, depth: 0.12 }, scene);
      back.material = mats.wood; back.position.set(bx, 3.05, bz - 0.24); back.rotation.y = ry; back.parent = root;
    }
    for (const [px, pz] of [[-15, -10], [15, -10], [-18, 24], [18, 24]]) {
      const planter = MeshBuilder.CreateCylinder('planter', { height: 0.7, diameter: 1.15, tessellation: 10 }, scene);
      planter.material = mats.stone; planter.position.set(px, 2.55, pz); planter.parent = root;
      const shrub = MeshBuilder.CreateSphere('planterShrub', { diameter: 1.05, segments: 7 }, scene);
      shrub.material = mats.leaf; shrub.position.set(px, 3.2, pz); shrub.parent = root;
    }
  }
  // Bunting strings across the plaza / market for rich or wartime towns.
  const pennantMeshes = [];
  if (lightsCfg.bunting) {
    const flagCols = [prof.ownerColors.coat, prof.ownerColors.trim, '#f3e7cf', '#7b2f35'];
    const spans = [
      [[-9, 2.2 + 4.4, 27], [9, 2.2 + 4.4, 24]],
      [[-38, 2.2 + 4.2, 4], [-9, 2.2 + 4.4, 27]],
      [[22, 2.2 + 4.2, 10], [9, 2.2 + 4.4, 24]],
    ];
    let pi = 0;
    for (const [a, b] of spans) {
      const ax = a[0], ay = a[1], az = a[2], bx = b[0], by = b[1], bz = b[2];
      const rope = MeshBuilder.CreateCylinder('buntingRope', { height: Math.hypot(bx - ax, by - ay, bz - az), diameter: 0.045, tessellation: 4 }, scene);
      rope.material = mats.iron;
      rope.position.set((ax + bx) / 2, (ay + by) / 2 - 0.35, (az + bz) / 2);
      // Orient rope along span via quaternion from +Y.
      const dir = new Vector3(bx - ax, by - ay, bz - az).normalize();
      const axis = Vector3.Cross(new Vector3(0, 1, 0), dir);
      if (axis.lengthSquared() > 1e-5) rope.rotationQuaternion = Quaternion.RotationAxis(axis.normalize(), Math.acos(clamp(dir.y, -1, 1)));
      rope.parent = root;
      for (let k = 1; k <= 8; k++) {
        const t = k / 9;
        const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        const y = ay + (by - ay) * t - Math.sin(t * Math.PI) * 1.15;
        const fm = mat(scene, `pennant_${flagCols[pi % flagCols.length]}`, flagCols[pi % flagCols.length], 0.05);
        const p = MeshBuilder.CreateCylinder(`pennant${pi}`, { height: 0.04, diameterTop: 0.44, diameterBottom: 0.03, tessellation: 3 }, scene);
        p.material = fm; p.position.set(x, y - 0.28, z); p.rotation.y = pi * 0.7; p.scaling.z = 1.3; p.parent = root;
        pennantMeshes.push(p);
        pi++;
      }
    }
  }
  // Cloth banners with nation/port heraldry around the plaza and dock.
  const bannerMeshes = [];
  const bannerSpots = [[-7.2, 4.2, 31, 0], [7.2, 4.5, 31, 1], [-11, -8, 0, 2], [12, 8, 0, 3]].slice(0, Math.max(1, lightsCfg.banners));
  bannerSpots.forEach(([bx, bz, _rz, idx], bi) => {
    const pole = MeshBuilder.CreateCylinder('bannerPole', { height: 5.6, diameter: 0.13, tessellation: 6 }, scene);
    pole.material = mats.wood; pole.position.set(bx, 2.2 + 2.8, bz); pole.parent = root;
    const dt = new DynamicTexture(`bannerTex_${port.id}_${bi}`, { width: 256, height: 384 }, scene, true);
    const ctx = dt.getContext();
    const baseCol = prof.ownerColors.coat, trim = prof.ownerColors.trim;
    ctx.fillStyle = baseCol; ctx.fillRect(0, 0, 256, 384);
    ctx.strokeStyle = trim; ctx.lineWidth = 14; ctx.strokeRect(12, 12, 232, 360);
    ctx.fillStyle = trim; ctx.beginPath();
    if (idx % 2 === 0) { ctx.arc(128, 130, 54, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = baseCol; ctx.beginPath(); ctx.arc(128, 130, 30, 0, Math.PI * 2); ctx.fill(); }
    else { ctx.moveTo(128, 66); ctx.lineTo(196, 182); ctx.lineTo(60, 182); ctx.closePath(); ctx.fill(); ctx.fillStyle = baseCol; ctx.beginPath(); ctx.arc(128, 140, 22, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = trim; ctx.font = 'bold 34px Georgia'; ctx.textAlign = 'center';
    ctx.fillText(String(port.name).toUpperCase().slice(0, 12), 128, 268);
    ctx.font = 'bold 24px Georgia';
    ctx.fillText(prof.atWar ? 'WAR FOOTING' : prof.isHaven ? 'FREE HAVEN' : prof.owner.toUpperCase(), 128, 318);
    // Pennant cut at the bottom.
    ctx.fillStyle = 'rgba(0,0,0,0)'; ctx.clearRect(0, 360, 130, 24); ctx.clearRect(130, 360, 130, 24);
    dt.update();
    const bm = new Mat(`bannerMat_${port.id}_${bi}`, scene);
    bm.diffuseTexture = dt; bm.emissiveColor = new Color3(0.18, 0.18, 0.18); bm.backFaceCulling = false;
    bm.roughness = 0.9; bm.metadata = { noMerge: true };
    const cloth = MeshBuilder.CreatePlane(`bannerCloth_${bi}`, { width: 1.55, height: 2.35, sideOrientation: Mesh.DOUBLESIDE }, scene);
    cloth.material = bm; cloth.position.set(bx + 0.85, 2.2 + 4.25, bz); cloth.rotation.y = 0.12 + bi * 0.08; cloth.parent = root;
    cloth.metadata = { noMerge: true };
    bannerMeshes.push({ mesh: cloth, phase: bi * 1.3 });
  });

  // Merge static town geometry by material (characters/fauna/banners/island
  // opt out via metadata.noMerge). Cuts draw calls dramatically.
  const townMadeMats = [];
  const mergedStatic = mergeStaticTown(root, port.id, townMadeMats);
  timings.merge = performance.now() - _t; _t = performance.now();

  timings.walls = performance.now() - _t; _t = performance.now();
  // ---- Living population: key NPCs, nation/wealth-driven ambient crowd, patrols & fauna ----
  const lodRecords = [];
  const animRecords = [];
  let lodClock = 0;
  let animClock = 0.25; // apply animation LOD on the first update
  const lodDist = quality === 'high' ? 7 : quality === 'medium' ? 5 : 0;
  const collectGear = (rec) => {
    const ch = rec.character;
    if (!ch?.root) return rec;
    rec.gearNodes = ch.root.getChildMeshes().filter((m) => !m.skeleton && m.getTotalVertices() > 0).map((m) => ({ m, on: m.isEnabled() }));
    if (lodDist > 0 && rec.gearNodes.length) lodRecords.push(rec);
    if (quality !== 'low') { rec._animActive = true; animRecords.push(rec); }
    return rec;
  };
  const popRng = new RNG(port.id, `npcs-${prof.wealth}-${prof.defense}-${prof.owner}-${prof.atWar ? 'w' : 'p'}-${prof.ambientCount}`);
  const lights = [];
  let portVisualNight = false;
  const npcDefs = [];
  let npcs = {};
  const crowd = [];
  const guards = [];
  const peopleTasks = [];
  let peopleMade = false;
  let peopleProgress = 0;
  let peopleTotal = 0;
  const yAt = (x, z) => {
    if (Math.abs(x) < 5 && z > 42) return 1.64;
    return 2.26;
  };
  const hitsBuilding = (x, z, pad = 0.9) => (layout.obstacles || []).some((o) => Math.abs(x - o.x) < o.w / 2 + pad && Math.abs(z - o.z) < o.d / 2 + pad);
  const p = layout.points;
  const fixedList = [];
  fixedList.push(['governor', port.governor, p.governor, 0, 9, false, 'armsFolded']);
  if (port.daughterId) fixedList.push(['daughter', port.daughterName || 'The Governor\u2019s Daughter', p.governor, 6, 6, true, 'idle']);
  fixedList.push(['tavern', 'Tavern Keeper', p.tavern, 0, 7, false, 'workLantern']);
  fixedList.push(['merchant', 'Merchant', p.market, 0, 6, false, 'talk']);
  fixedList.push(['shipwright', 'Shipwright', p.shipwright, 0, 7, false, 'workChop']);
  fixedList.push(['priest', 'Priest', p.church, 0, 8, false, 'armsFolded']);
  fixedList.push(['guard', 'Jailer', p.prison, 0, 7, false, 'armsFolded']);
  if (layout.isVillage) {
    fixedList.push(['native', 'Cacique', p.chief, 0, 7, false, 'armsFolded']);
    fixedList.push(['native', 'Trader', p.market, 0, 6, true, 'talk']);
  }
  if (layout.isMission) fixedList.push(['native', 'Mission Guide', p.mission, 0, 6, false, 'talk']);

  // Quality scaling: keep every role systemic, but cap how many of the ambient
  // roster are individually rigged/animated on medium/low presets.
  // Draw-call budget: full UAL rigs everywhere are costly at 1080p high, so the
  // visible rigged roster is capped per preset while the profile still carries
  // the full simulation target (ambientTarget). Proportional caps preserve the
  // wealth/war signal (rich > poor) on every preset.
  const crowdCap = quality === 'high' ? 10 : quality === 'medium' ? 8 : 6;
  const guardCap = quality === 'high' ? 4 : quality === 'medium' ? 3 : 2;
  const richScale = clamp(prof.ambientCount / 28, 0.3, 1);
  const visibleCrowdCap = Math.max(3, Math.round(crowdCap * richScale));
  const visibleGuardCap = Math.max(1, Math.round(guardCap * clamp(prof.guards / 9, 0.25, 1)));
  // Fixed NPCs first so interactions exist as soon as the town appears.
  let fixedBatch = [];
  const pushFixedTask = (def) => {
    fixedBatch.push(def);
    if (fixedBatch.length >= 2) {
      const batch = fixedBatch; fixedBatch = [];
      peopleTasks.push(() => {
        for (const [kind, label, point, dx, dz, female, state] of batch) {
          if (!point) continue;
          const x = point.x + dx, z = point.z + dz;
          const c = createCharacter(scene, { kind, name: `${port.id}_${kind}`, female, scale: 1, quality, minimalGear: true, static: quality === 'low' });
          c.setPosition(x, yAt(x, z), z);
          c.setRotation(Math.atan2(-x, 16 - z));
          c.root.parent = root;
          c.setBaseState?.(state || 'idle');
          npcDefs.push(collectGear({ kind, label, x, z, character: c, state: state || 'idle', role: kind }));
          npcs[kind] = c;
        }
      });
    }
  };
  for (const def of fixedList) pushFixedTask(def);
  if (fixedBatch.length) { const batch = fixedBatch; fixedBatch = []; peopleTasks.push(() => { for (const [kind, label, point, dx, dz, female, state] of batch) { if (!point) continue; const x = point.x + dx, z = point.z + dz; const c = createCharacter(scene, { kind, name: `${port.id}_${kind}`, female, scale: 1, quality, minimalGear: true, static: quality === 'low' }); c.setPosition(x, yAt(x, z), z); c.setRotation(Math.atan2(-x, 16 - z)); c.root.parent = root; c.setBaseState?.(state || 'idle'); npcDefs.push(collectGear({ kind, label, x, z, character: c, state: state || 'idle', role: kind })); npcs[kind] = c; } }); }

  // Zones where ambient townsfolk gather.
  const mkB = layout.buildings.find((b) => b.type === 'market');
  const zones = {
    market: mkB ? { x: mkB.x, z: mkB.z + 3, xr: 15, zr: 12 } : { x: 0, z: 10, xr: 12, zr: 10 },
    plaza: { x: 0, z: 12, xr: 14, zr: 13 },
    road: { x: 0, z: 27, xr: 4.2, zr: 12 },
    dock: { x: 0, z: 60, xr: 3.2, zr: 16 },
    church: p.church ? { x: p.church.x + 3, z: p.church.z + 11, xr: 8, zr: 6 } : { x: -8, z: 14, xr: 8, zr: 8 },
    tavern: p.tavern ? { x: p.tavern.x - 2, z: p.tavern.z + 9, xr: 8, zr: 5 } : { x: 10, z: 14, xr: 8, zr: 6 },
    governor: p.governor ? { x: 0, z: p.governor.z + 15, xr: 11, zr: 7 } : { x: 0, z: 16, xr: 10, zr: 8 },
    shipwright: p.shipwright ? { x: p.shipwright.x - 3, z: p.shipwright.z + 9, xr: 8, zr: 6 } : { x: 16, z: 24, xr: 8, zr: 8 },
  };
  const roleZone = (role, rng) => {
    if (layout.isVillage) return rng.next() < 0.5 ? zones.market : zones.plaza;
    switch (role) {
      case 'merchant': case 'vendor': case 'pickpocket': case 'smuggler': return zones.market;
      case 'patrician': case 'courtier': case 'musician': case 'child': return rng.next() < 0.7 ? zones.plaza : zones.governor;
      case 'dockworker': case 'sailor': return rng.next() < 0.72 ? zones.dock : zones.road;
      case 'beggar': case 'refugee': return rng.next() < 0.5 ? zones.church : zones.road;
      case 'drunk': case 'tavern': case 'scoundrel': return rng.next() < 0.65 ? zones.tavern : zones.dock;
      case 'blacksmith': case 'carpenter': case 'shipwright': return zones.shipwright;
      case 'native': return rng.next() < 0.5 ? zones.market : zones.plaza;
      default: return rng.next() < 0.5 ? zones.plaza : zones.road;
    }
  };
  const sampleSpot = (zone, rng) => {
    for (let k = 0; k < 10; k++) {
      const x = zone.x + rng.float(-1, 1) * zone.xr;
      const z = zone.z + rng.float(-1, 1) * zone.zr;
      if (hitsBuilding(x, z, 1.1)) continue;
      if (walkHeightAt(layout, x, z) < 1.0) continue;
      return { x, z };
    }
    return { x: zone.x, z: zone.z };
  };
  // Guard patrol roster from the profile (war adds soldiers and checkpoints).
  const guardRoster = [];
  const gCount = Math.max(1, Math.min(prof.guards, visibleGuardCap));
  for (let i = 0; i < gCount; i++) {
    const kind = layout.isVillage ? 'native' : (prof.atWar && i % 2 === 1 ? 'soldier' : 'guard');
    const gpost = layout.guards[i % layout.guards.length];
    const isCheckpoint = prof.atWar && i < prof.warVisual.checkpoints && !layout.isVillage;
    let sx = gpost.patrol[0].x, sz = gpost.patrol[0].z;
    if (isCheckpoint) { sx = i === 0 ? 0 : -2.2; sz = i === 0 ? 37.5 : 20.5; }
    guardRoster.push({ kind, x: sx, z: sz, patrolIndex: i % layout.guards.length, stationary: isCheckpoint });
  }
  // Guard creation tasks (2 per task), before the general crowd.
  for (let b = 0; b < guardRoster.length; b += 2) {
    const batch = guardRoster.slice(b, b + 2).map((gr, j) => ({ ...gr, idx: b + j }));
    peopleTasks.push(() => {
      for (const gr of batch) {
        const c = createCharacter(scene, { kind: gr.kind, name: `${port.id}_${gr.kind}${gr.idx}`, color: layout.isVillage ? null : prof.ownerColors.coat, scale: gr.kind === 'soldier' ? 1.02 : 1, quality, minimalGear: true, static: quality === 'low' });
        c.setPosition(gr.x, yAt(gr.x, gr.z), gr.z);
        c.setRotation(popRng.float(0, 6.28));
        c.root.parent = root;
        if (gr.stationary) c.setBaseState?.(gr.kind === 'soldier' ? 'railLean' : 'armsFolded');
        guards.push(collectGear({
          character: c, kind: gr.kind, role: gr.kind, x: gr.x, z: gr.z, homeX: gr.x, homeZ: gr.z,
          patrolIndex: gr.patrolIndex, pointIndex: 0, stationary: gr.stationary, pause: popRng.float(0, 2), speed: gr.kind === 'soldier' ? 1.45 : 1.25,
          guard: true, state: gr.stationary ? 'stand' : 'patrol',
        }));
      }
    });
  }
  // Ambient crowd roster from the simulation-driven profile.
  const crowdRoster = [];
  const crowdRoles = prof.ambient.filter((r) => r !== 'guard' && r !== 'soldier').slice(0, visibleCrowdCap);
  const crowdRng = new RNG(port.id, `crowd-${prof.wealth}-${prof.defense}-${prof.owner}-${prof.atWar ? 'w' : 'p'}-${prof.ambientCount}-${prof.blockade ? 'b' : 'o'}`);
  for (let i = 0; i < crowdRoles.length; i++) {
    const role = crowdRoles[i];
    const beh = ROLE_BEHAVIOUR[role] || { state: 'idle', stationary: false };
    const zone = roleZone(role, crowdRng);
    const spot = sampleSpot(zone, crowdRng);
    const female = ['courtier', 'daughter'].includes(role) || (['vendor', 'merchant', 'musician', 'pickpocket', 'child', 'smuggler', 'tavern', 'native', 'sailor'].includes(role) && crowdRng.next() < 0.38);
    const isChild = role === 'child';
    // Dress quality: richer ports put their people in finer colours.
    let color = null;
    if (!['native', 'patriarch', 'patrician', 'courtier'].includes(role) && crowdRng.next() < 0.72) {
      const cols = prof.dressTier.colors;
      color = cols[Math.floor(crowdRng.next() * cols.length)];
    }
    const stationary = beh.stationary || role === 'beggar' || role === 'refugee' || role === 'musician' || role === 'vendor' || role === 'merchant' || role === 'drunk';
    const rng2 = new RNG(port.id, `crowd-ai-${i}`);
    crowdRoster.push({
      role, x: spot.x, z: spot.z, homeX: spot.x, homeZ: spot.z, zone, female, color,
      stationary, range: role === 'child' ? 6 : role === 'pickpocket' ? 8 : 5 + crowdRng.next() * 4,
      speed: role === 'child' ? 1.9 : role === 'dockworker' || role === 'sailor' ? 1.25 : 1.0 + crowdRng.next() * 0.35,
      state: beh.state, rng2,
    });
  }
  for (let b = 0; b < crowdRoster.length; b += 3) {
    const batch = crowdRoster.slice(b, b + 3).map((c, j) => ({ ...c, idx: b + j }));
    peopleTasks.push(() => {
      for (const cr of batch) {
        const c = createCharacter(scene, { kind: cr.role, name: `${port.id}_${cr.role}${cr.idx}`, female: cr.female, color: cr.color, scale: cr.role === 'child' ? 1 : 0.96 + (cr.idx % 3) * 0.025, quality, minimalGear: true, static: quality === 'low' });
        c.setPosition(cr.x, yAt(cr.x, cr.z), cr.z);
        c.setRotation(cr.rng2.float(0, 6.28));
        c.root.parent = root;
        if (cr.stationary) c.setBaseState?.(cr.state);
        crowd.push(collectGear({
          character: c, role: cr.role, kind: cr.role, x: cr.x, z: cr.z, homeX: cr.homeX, homeZ: cr.homeZ,
          zone: cr.zone, stationary: cr.stationary, range: cr.range, speed: cr.speed, moving: 0,
          tx: cr.x, tz: cr.z, pause: cr.rng2.float(0.2, 4), idle: cr.rng2.float(0, 10), state: cr.state,
          rng: cr.rng2, dressColor: cr.color,
        }));
      }
    });
  }
  peopleTotal = peopleTasks.length;
  // Lights + finalization task.
  peopleTasks.push(() => {
    const nl = Math.max(1, Math.min(4, Math.round(1 + prof.wealth * 0.7 + (prof.atWar ? 1 : 0))));
    for (let i = 0; i < Math.min(nl, nightLights.length); i++) {
      const l = new PointLight(`townLight_${port.id}_${i}`, nightLights[i].clone(), scene);
      l.diffuse = Color3.FromHexString(lightsCfg.color);
      l.intensity = 0;
      l.range = 58 + prof.wealth * 6;
      lights.push(l);
    }
    applyNight(portVisualNight);
  });
  const makePeople = () => {
    if (peopleMade) return;
    peopleMade = true;
    for (const p of deferredProps) { /* props were deferred; add in a task */ }
    if (deferredProps.length) {
      const propsCopy = deferredProps.splice(0);
      peopleTasks.unshift(() => { for (const pr of propsCopy) buildProp(pr); });
    }
    if (deferredHouses.length) {
      const housesCopy = deferredHouses.splice(0);
      const houseTasks = [];
      for (const b of housesCopy) houseTasks.push(() => { const node = buildBuilding(scene, b, layout, mats, nightLights); node.root.parent = root; buildingNodes.push(node); });
      peopleTasks.unshift(...houseTasks);
    }
    peopleTotal = peopleTasks.length;
    const run = () => {
      if (disposedFlag) return;
      const task = peopleTasks.shift();
      if (task) { task(); peopleProgress++; setTimeout(run, 0); }
    };
    if (deferPeople) setTimeout(run, 5000); else run();
  };
  // Fauna lives immediately so animals are visible from the first frame.
  const fauna = createTownFauna(scene, root, layout, prof, { quality });
  timings.fauna = performance.now() - _t; _t = performance.now();

  function applyNight(night) {
    portVisualNight = !!night;
    const cols = Color3.FromHexString(lightsCfg.color);
    const lit = night ? (0.75 + lightsCfg.windowsLit * 1.4) : (0.14 + lightsCfg.windowsLit * 0.08);
    mats.window.emissiveColor = cols.scale(lit);
    mats.lantern.emissiveColor = cols.scale(night ? (0.75 + lightsCfg.intensity * 0.55) : 0.32);
    for (const l of lights) l.intensity = night ? 1.15 + lightsCfg.intensity * 0.9 : 0;
  }

  const PROFILE_SIG = `${prof.owner}|${prof.wealth}|${prof.defense}|${prof.atWar ? 'w' : 'p'}|${prof.blockade ? 'b' : 'o'}|${Math.round(prof.unrest * 5)}|${prof.isHaven ? 'h' : ''}`;
  let t = 0;
  let lastNight = null;
  const api = {
    buildTimings: timings,
    root, layout, island, layoutPoints: layout.points, npcs, crowd, guards, lights, fauna,
    profile: prof, profileSignature: PROFILE_SIG, reachable: true,
    get peopleReady() { return peopleMade && peopleProgress >= peopleTotal; },
    get peopleCounts() { return { fixed: npcDefs.length, crowd: crowd.length, guards: guards.length, total: npcDefs.length + crowd.length + guards.length }; },
    townInfo() {
      return {
        portId: port.id, owner: prof.owner, wealth: prof.wealth, defense: prof.defense, wealthTier: prof.wealthTier,
        dress: prof.dress, dressId: prof.dressId, atWar: prof.atWar, warTension: prof.warTension, blockade: prof.blockade, isHaven: prof.isHaven,
        guards: prof.guards, stalls: prof.stalls, lanternCount: prof.lanternCount, ambientTarget: prof.ambientCount,
        ambient: prof.ambient, roleCounts: prof.roleCounts, traits: prof.traits, signature: PROFILE_SIG,
        people: { fixed: npcDefs.length, crowd: crowd.length, guards: guards.length, rosterFixed: fixedList.filter((d) => d[2]).length, rosterCrowd: crowdRoles.length, rosterGuards: guardRoster.length },
        crowdRoles: crowd.map((c) => c.role), guardRoles: guards.map((g) => g.role),
        fauna: fauna?.info || null, palms: palmsPlanted, bunting: pennantMeshes.length, banners: bannerMeshes.length,
        warBarricades: prof.warVisual.barricades, mergedMeshes: mergedStatic.length, quality, crowdCap: visibleCrowdCap, guardCap: visibleGuardCap, lodDist, ready: peopleMade && peopleProgress >= peopleTotal,
      };
    },
    setNight(night) { applyNight(night); },
    populatePeople: makePeople,
    update(dt, time, night) {
      t += dt;
      if (night != null && night !== lastNight) { lastNight = night; applyNight(night); }
      // Gear LOD: distant townsfolk keep their rigged body (and dress colour)
      // but drop small hat/coat/trim sub-meshes, keeping 1080p towns near 60 fps.
      if (lodDist > 0 && camera && lodRecords.length) {
        lodClock += dt;
        if (lodClock >= 0.3) {
          lodClock = 0;
          const camX = camera.position.x - root.position.x, camZ = camera.position.z - root.position.z;
          const maxD2 = lodDist * lodDist;
          for (const rec of lodRecords) {
            const dx = rec.x - camX, dz = rec.z - camZ;
            const near = dx * dx + dz * dz <= maxD2;
            for (const g of rec.gearNodes) {
              if (g.on && !!g.m.isEnabled() !== near) g.m.setEnabled(near);
            }
          }
        }
      }
      // Animation LOD: only the nearest in-view rigged townsfolk tick their
      // 65-bone UAL clips; hidden/far rigs pause their animatables. This keeps
      // the visible street alive while avoiding tens of MB/s of keyframe GC
      // churn (and keeps 1080p port pacing smooth on WebGPU).
      if (quality !== 'low' && camera && animRecords.length) {
        animClock += dt;
        if (animClock >= 0.2) {
          animClock = 0;
          const animCap = quality === 'high' ? 5 : 3;
          const cand = [];
          for (const rec of animRecords) {
            const wx = root.position.x + rec.x, wz = root.position.z + rec.z;
            const dx = wx - camera.position.x, dz = wz - camera.position.z;
            cand.push({ rec, d2: dx * dx + dz * dz });
          }
          cand.sort((a, b) => a.d2 - b.d2);
          const chosen = new Set();
          for (let i = 0; i < cand.length && i < animCap; i++) chosen.add(cand[i].rec);
          for (const rec of animRecords) {
            const on = chosen.has(rec);
            if (rec._animActive !== on) {
              rec._animActive = on;
              try { rec.character.setAnimationActive?.(on); } catch { /* ignore */ }
            }
          }
        }
      }
      // Ambient crowd.
      for (const person of crowd) {
        if (person._animActive === false) continue; // frozen until near the camera
        const c = person.character;
        if (person.stationary) {
          c.update(dt, 0, 0);
          if (person.role === 'drunk' && (Math.floor(t + person.idle) % 9 === 0)) { /* occasional sway handled by clip */ }
          continue;
        }
        person.pause -= dt;
        if (person.pause <= 0) {
          const a = person.rng.float(0, Math.PI * 2), d = person.rng.float(1.5, person.range);
          let tx = person.homeX + Math.cos(a) * d, tz = person.homeZ + Math.sin(a) * d;
          // Clamp dock walkers to the pier; reject spots inside buildings.
          if (person.zone === zones.dock) { tx = clamp(tx, -3.4, 3.4); tz = clamp(tz, 45, 80); }
          if (hitsBuilding(tx, tz, 0.8) || walkHeightAt(layout, tx, tz) < 1.0) { tx = person.homeX; tz = person.homeZ; }
          person.tx = tx; person.tz = tz;
          person.pause = person.rng.float(2.2, 6.5);
        }
        const dx = person.tx - person.x, dz = person.tz - person.z, d = Math.hypot(dx, dz);
        if (d > 0.12) {
          const step = Math.min(d, person.speed * dt);
          person.x += (dx / d) * step; person.z += (dz / d) * step;
          c.setRotation(Math.atan2(dx, dz));
          person.moving = person.speed > 1.5 ? 0.92 : 0.45;
        } else person.moving = 0;
        c.setPosition(person.x, yAt(person.x, person.z), person.z);
        if (person._animActive !== false) c.update(dt, person.moving, 0);
      }
      // Guards: patrol points, or stand at a wartime checkpoint.
      for (const g of guards) {
        if (g._animActive === false) continue; // frozen until near the camera
        const c = g.character;
        if (g.stationary) { c.update(dt, 0, 0); continue; }
        const post = layout.guards[g.patrolIndex]?.patrol || [{ x: 0, z: 10 }];
        g.pause -= dt;
        if (g.pause <= 0) {
          const target = post[g.pointIndex % post.length];
          const dx = target.x - g.x, dz = target.z - g.z, d = Math.hypot(dx, dz);
          if (d < 0.4) { g.pointIndex = (g.pointIndex + 1) % post.length; g.pause = 1.1 + (g.pointIndex % 3) * 0.4; }
          else {
            const step = Math.min(d, g.speed * dt);
            const nx = g.x + (dx / d) * step, nz = g.z + (dz / d) * step;
            if (!hitsBuilding(nx, nz, 0.7)) { g.x = nx; g.z = nz; }
            else { g.pointIndex = (g.pointIndex + 1) % post.length; }
            c.setRotation(Math.atan2(dx, dz));
            c.setPosition(g.x, 2.26, g.z);
            if (g._animActive !== false) c.update(dt, 0.62, 0);
            g.moving = true;
            continue;
          }
        }
        c.setPosition(g.x, 2.26, g.z);
        if (g._animActive !== false) c.update(dt, 0, 0);
      }
      // Key NPCs.
      for (const n of npcDefs) if (n._animActive !== false) n.character.update(dt, 0, 0);
      // Ambient life: fauna, pennants and banners.
      fauna?.update(dt, t);
      for (const b of bannerMeshes) { b.mesh.rotation.y = 0.12 + Math.sin(t * 1.4 + b.phase) * 0.16; b.mesh.rotation.z = Math.sin(t * 2.1 + b.phase) * 0.025; }
    },
    get isDisposed() { return disposedFlag; },
    dispose() {
      disposedFlag = true;
      try { fauna?.dispose(); } catch { /* ignore */ }
      root.dispose(false, false);
      for (const m of townMadeMats) { try { m.dispose(false, false); } catch { /* ignore */ } }
      for (const l of lights) l.dispose();
    },
  };
  return api;
}

export { NATION_FLAG };
