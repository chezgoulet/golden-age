// Procedural ship modelling and rigid-body sailing physics. Hulls are built
// from rings of vertices lofted from a class's length/beam/draft, then fitted
// with masts, yards, billowing sails, rigging, gun ports, trim, lanterns,
// flags and crew. Physics is driven by buoyancy samples from the FFT ocean,
// wind point-of-sail, inertia and rudder response, so ships lean and pitch
// with real waves.
import {
  MeshBuilder, Mesh, VertexData, Color3, Vector3, Matrix,
  TransformNode, DynamicTexture, Texture, Quaternion,
} from '@babylonjs/core';
import { Mat, woodPlankTexture, woodGrainTexture, sailTexture, proceduralTexture } from './materials.js';
import { SHIP_BY_ID } from '../sim/content.js';
import { clamp, damp } from '../core/rng.js';
import { assetsLoaded, instantiateModel } from './assets.js';
import { createCharacter } from './character.js';

const NATION_COLORS = {
  England: '#c9463f', France: '#4a6fbf', Spain: '#d8b13c', Netherlands: '#e08a3c',
  Pirate: '#2a2a2a', Native: '#5f8a4c',
};

const HULL_STYLE = {
  England: { base: '#5b3d27', plank: '#7d5a37', grain: '#2e1e12', accent: '#a63a32' },
  France: { base: '#51483a', plank: '#6f6450', grain: '#29231b', accent: '#3b5c9e' },
  Spain: { base: '#604126', plank: '#88623b', grain: '#302112', accent: '#caa33d' },
  Netherlands: { base: '#583a27', plank: '#7c5738', grain: '#2d1e12', accent: '#d17931' },
  Pirate: { base: '#342a22', plank: '#4d3b2c', grain: '#19130e', accent: '#8d2f29' },
  Native: { base: '#5c3d27', plank: '#805c3b', grain: '#2b1c10', accent: '#557c42' },
};

function flagTexture(scene, nation, key) {
  return proceduralTexture(scene, `flag_${nation}`, 128, 64, (ctx, w, h) => {
    const color = NATION_COLORS[nation] || '#666';
    ctx.fillStyle = color; ctx.fillRect(0, 0, w, h);
    // Cloth shading folds.
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0.14)'); g.addColorStop(0.5, 'rgba(0,0,0,0.04)'); g.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    if (nation === 'England') { ctx.fillRect(0, 28, w, 8); ctx.fillRect(58, 0, 12, 64); ctx.fillStyle = color; ctx.fillRect(62, 0, 4, 64); ctx.fillRect(0, 30, w, 4); }
    else if (nation === 'France') { ctx.fillStyle = 'rgba(240,225,180,0.9)'; ctx.beginPath(); ctx.arc(64, 32, 16, 0, 7); ctx.fill(); ctx.fillStyle = '#3b5c9e'; ctx.beginPath(); ctx.arc(64, 32, 9, 0, 7); ctx.fill(); }
    else if (nation === 'Spain') { ctx.fillStyle = '#8a2a2a'; ctx.fillRect(8, 14, 112, 36); ctx.fillStyle = '#e8c26a'; ctx.fillRect(20, 24, 88, 16); ctx.fillStyle = '#8a2a2a'; ctx.fillRect(58, 24, 12, 16); }
    else if (nation === 'Netherlands') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 22, w, 20); ctx.fillStyle = '#2a4a8a'; ctx.fillRect(0, 44, w, 20); }
    else if (nation === 'Pirate') { ctx.fillStyle = '#eee'; ctx.beginPath(); ctx.arc(64, 26, 10, 0, 7); ctx.fill(); ctx.fillRect(52, 38, 24, 5); ctx.fillStyle = '#1a1a1a'; ctx.beginPath(); ctx.arc(60, 26, 2.4, 0, 7); ctx.arc(68, 26, 2.4, 0, 7); ctx.fill(); }
    else if (nation === 'Native') { ctx.fillStyle = '#2f4a2a'; ctx.fillRect(0, 52, w, 12); ctx.fillStyle = '#d8b13c'; ctx.fillRect(54, 18, 20, 20); }
    ctx.strokeStyle = 'rgba(25,18,12,0.35)'; ctx.lineWidth = 3; ctx.strokeRect(1.5, 1.5, 125, 61);
  });
}

function makeHullVertexData(cls) {
  const L = cls.length, B = cls.beam, D = cls.draft;
  const stations = 16;
  const ring = 12;
  const positions = [], indices = [], normals = [], uvs = [];
  const widthAt = (t) => {
    // 0 = stern, 1 = bow
    const bow = Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5);
    const stern = 0.55 + 0.45 * Math.min(1, t * 4);
    return B / 2 * (t > 0.75 ? (1 - (t - 0.75) * 2.4) * bow : stern);
  };
  const deckAt = (t) => (cls.rig === 'Square' ? 1.0 + 0.5 * (1 - t) : 0.8) + 0.15 * Math.sin(t * Math.PI);
  const deckBase = 2.12 + (cls.length / 20 - 1) * 0.45;
  const deckMid = deckAt(0.5);
  for (let s = 0; s <= stations; s++) {
    const t = s / stations;
    const w = Math.max(0.08, widthAt(t));
    const deck = deckBase * (deckAt(t) / deckMid);
    const keel = -D * (0.55 + 0.45 * Math.sin(t * Math.PI));
    const z = (t - 0.42) * L;
    for (let r = 0; r < ring; r++) {
      const a = (r / ring) * Math.PI * 2;
      const sx = Math.cos(a), sy = Math.sin(a);
      const px = sx * w;
      const py = sy > 0 ? sy * deck * 0.55 + deck * 0.45 : keel * -sy * 0.9 + deck * 0.45;
      positions.push(px, py, z);
      normals.push(sx * 0.82, sy * 0.82, t > 0.75 ? 0.25 : 0.08);
      uvs.push(r / ring, t * 3);
    }
  }
  for (let s = 0; s < stations; s++) {
    for (let r = 0; r < ring; r++) {
      const a = s * ring + r;
      const b = s * ring + ((r + 1) % ring);
      const c = (s + 1) * ring + r;
      const d = (s + 1) * ring + ((r + 1) % ring);
      indices.push(a, c, b, b, c, d);
    }
  }
  // Deck cap.
  const deckIndex = positions.length / 3;
  positions.push(0, deckBase * 0.98, (0.5 - 0.42) * L);
  normals.push(0, 1, 0); uvs.push(0.5, 0.5);
  const start = stations * ring;
  for (let r = 0; r < ring; r++) {
    indices.push(deckIndex, start + r, start + ((r + 1) % ring));
  }
  const vd = new VertexData();
  vd.positions = positions; vd.indices = indices; vd.normals = normals; vd.uvs = uvs;
  return vd;
}

function hullMaterial(scene, nation) {
  const style = HULL_STYLE[nation] || HULL_STYLE.England;
  const m = new Mat(`hull_${nation}`, scene);
  m.diffuseTexture = woodPlankTexture(scene, `hull_${nation}`, style);
  m.diffuseColor = new Color3(1, 1, 1);
  m.roughness = 0.58;
  m.metallic = 0;
  m.environmentIntensity = 0.55;
  return m;
}

function makeSailMesh(name, scene, width, height, billow, segX = 6, segY = 4) {
  const positions = [], uvs = [], indices = [];
  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY;
    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const x = (u - 0.5) * width;
      const y = (v - 0.5) * height;
      const bulge = Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * billow + Math.sin(v * Math.PI) * billow * 0.35;
      positions.push(x, y, bulge);
      uvs.push(u, 1 - v);
    }
  }
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * (segX + 1) + ix;
      const b = a + 1;
      const c = a + segX + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const normals = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = positions; vd.indices = indices; vd.normals = normals; vd.uvs = uvs;
  vd.applyToMesh(mesh);
  return mesh;
}

function makeJibMesh(name, scene, top, bow, foot, billow = 0.25) {
  // Triangle in world-ish local space, recentred on its centroid so existing
  // sail scaling animation behaves sensibly.
  const cx = (top.x + bow.x + foot.x) / 3;
  const cy = (top.y + bow.y + foot.y) / 3;
  const cz = (top.z + bow.z + foot.z) / 3;
  const p = [top, bow, foot].map((v) => new Vector3(v.x - cx + billow * 0.5, v.y - cy, v.z - cz));
  const positions = [], uvs = [], indices = [0, 1, 2];
  p.forEach((v, i) => { positions.push(v.x, v.y, v.z); uvs.push(i === 0 ? 0.5 : i === 1 ? 1 : 0, i === 0 ? 0 : 1); });
  const normals = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = positions; vd.indices = indices; vd.normals = normals; vd.uvs = uvs;
  vd.applyToMesh(mesh);
  mesh.position.set(cx, cy, cz);
  return mesh;
}

function rigLine(scene, name, a, b, diameter, material, root) {
  const dir = b.subtract(a);
  const len = dir.length();
  if (len < 0.05) return null;
  const cyl = MeshBuilder.CreateCylinder(name, { height: len, diameter, tessellation: 4 }, scene);
  cyl.material = material;
  cyl.position.copyFrom(a.add(b).scale(0.5));
  const d = dir.scale(1 / len);
  const axis = Vector3.Cross(new Vector3(0, 1, 0), d);
  if (axis.lengthSquared() > 1e-6) {
    axis.normalize();
    cyl.rotationQuaternion = Quaternion.RotationAxis(axis, Math.acos(clamp(d.y, -1, 1)));
  } else if (d.y < 0) {
    cyl.rotation.z = Math.PI;
  }
  cyl.parent = root;
  return cyl;
}

function hullHalfWidthAt(cls, z) {
  const t = clamp(z / cls.length + 0.42, 0, 1);
  const B = cls.beam;
  const bow = Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5);
  const stern = 0.55 + 0.45 * Math.min(1, t * 4);
  return B / 2 * (t > 0.75 ? Math.max(0.05, (1 - (t - 0.75) * 2.4)) * bow : stern);
}

function makeLateenMesh(name, scene, tack, peak, clew, billow = 0.4) {
  // Triangular lateen sail; centroid origin so scaling/rotation behaves.
  const c = new Vector3((tack.x + peak.x + clew.x) / 3, (tack.y + peak.y + clew.y) / 3, (tack.z + peak.z + clew.z) / 3);
  const pts = [tack, peak, clew].map((v) => new Vector3(v.x - c.x, v.y - c.y, v.z - c.z));
  const positions = [], uvs = [], indices = [];
  const seg = 5;
  // Grid as fan from centroid for billow.
  positions.push(0, 0, billow); uvs.push(0.5, 0.5);
  for (let i = 0; i < 3; i++) {
    const a = pts[i], b = pts[(i + 1) % 3];
    for (let k = 0; k <= seg; k++) {
      const t = k / seg;
      const x = b.x + (a.x - b.x) * t, y = b.y + (a.y - b.y) * t, z = b.z + (a.z - b.z) * t;
      positions.push(x, y, z); uvs.push(0.5 + x * 0.8, 0.5 + y * 0.6);
    }
  }
  for (let i = 0; i < 3; i++) {
    const base = 1 + i * (seg + 1);
    for (let k = 0; k < seg; k++) indices.push(0, base + k, base + k + 1);
  }
  const normals = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = positions; vd.indices = indices; vd.normals = normals; vd.uvs = uvs;
  vd.applyToMesh(mesh);
  mesh.position.set(c.x, c.y, c.z);
  return mesh;
}

function enhancedFlagTexture(scene, nation, key) {
  // Share the improved emblem texture per nation; richer heraldry and folds.
  return proceduralTexture(scene, `flagv2_${nation}`, 256, 128, (ctx, w, h) => {
    const colors = {
      England: ['#e9e2d2', '#b22f2f', '#1f3f7a'], France: ['#1f3f88', '#e9dfc2', '#b58a3a'],
      Spain: ['#b32626', '#e8c253', '#8a1f1f'], Netherlands: ['#d86f24', '#f1e9d8', '#254c8a'],
      Pirate: ['#161616', '#e8e2d4', '#9d2c2c'], Native: ['#4d7a3e', '#d9b34a', '#7a3b2a'],
    }[nation] || ['#8a8a8a', '#d8d8d8', '#333333'];
    ctx.fillStyle = colors[0]; ctx.fillRect(0, 0, w, h);
    if (nation === 'England') {
      ctx.fillStyle = colors[1]; ctx.fillRect(w * 0.42, 0, w * 0.16, h); ctx.fillRect(0, h * 0.4, w, h * 0.2);
      ctx.fillStyle = colors[2]; ctx.fillRect(w * 0.47, h * 0.32, w * 0.06, h * 0.36); ctx.fillRect(w * 0.36, h * 0.45, w * 0.28, h * 0.1);
    } else if (nation === 'France') {
      ctx.fillStyle = colors[1]; ctx.beginPath();
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, r = i % 2 ? 14 : 32; ctx.lineTo(w / 2 + Math.cos(a) * r * 0.7, h / 2 + Math.sin(a) * r); }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = colors[2]; ctx.lineWidth = 5; ctx.strokeRect(8, 8, w - 16, h - 16);
    } else if (nation === 'Spain') {
      ctx.fillStyle = colors[1]; ctx.fillRect(0, h * 0.28, w, h * 0.44);
      ctx.fillStyle = colors[2]; ctx.fillRect(12, h * 0.38, w * 0.22, h * 0.24); ctx.fillRect(w * 0.66, h * 0.38, w * 0.22, h * 0.24);
      ctx.fillStyle = colors[1]; ctx.fillRect(w * 0.72, h * 0.44, w * 0.1, h * 0.12); ctx.fillRect(w * 0.18, h * 0.44, w * 0.1, h * 0.12);
    } else if (nation === 'Netherlands') {
      ctx.fillStyle = colors[1]; ctx.fillRect(0, h / 3, w, h / 3);
      ctx.fillStyle = colors[2]; ctx.fillRect(0, 2 * h / 3, w, h / 3);
      ctx.fillStyle = '#2c5a9c'; ctx.beginPath(); ctx.arc(w * 0.5, h * 0.5, 14, 0, 7); ctx.fill();
    } else if (nation === 'Pirate') {
      // Skull and crossed bones.
      ctx.fillStyle = colors[1];
      ctx.beginPath(); ctx.arc(w * 0.5, h * 0.42, 24, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(w * 0.5 - 14, h * 0.52, 28, 20);
      ctx.save(); ctx.translate(w * 0.5, h * 0.55); ctx.strokeStyle = colors[1]; ctx.lineWidth = 9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-44, -30); ctx.lineTo(44, 30); ctx.moveTo(44, -30); ctx.lineTo(-44, 30); ctx.stroke(); ctx.restore();
      ctx.fillStyle = colors[0]; ctx.beginPath(); ctx.arc(w * 0.5 - 9, h * 0.42, 6, 0, 7); ctx.arc(w * 0.5 + 9, h * 0.42, 6, 0, 7); ctx.fill();
      ctx.fillRect(w * 0.5 - 5, h * 0.58, 3, 12); ctx.fillRect(w * 0.5 + 3, h * 0.58, 3, 12);
    } else {
      ctx.fillStyle = colors[1]; ctx.beginPath(); ctx.arc(w * 0.5, h * 0.5, 26, 0, 7); ctx.fill();
      ctx.fillStyle = colors[2]; ctx.fillRect(w * 0.2, h * 0.44, w * 0.6, 6); ctx.fillRect(w * 0.5 - 3, h * 0.2, 6, h * 0.6);
    }
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(0.5, 'rgba(0,0,0,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(25,18,12,0.45)'; ctx.lineWidth = 5; ctx.strokeRect(2.5, 2.5, w - 5, h - 5);
  });
}

export function buildShipMesh(scene, classId, { nation = 'England', nameKey = 'a', quality = 'high' } = {}) {
  const cls = SHIP_BY_ID.get(classId) || SHIP_BY_ID.get('sloop');
  const rig = cls.rig || 'Square';
  const isCanoe = classId === 'war_canoe';
  const isLateen = rig === 'Lateen';
  const isSquare = !['Lateen', 'Sloop', 'Ketch', 'Schooner', 'Lugger', 'Brig', 'Brigantine', 'Bermuda'].includes(rig) && !isCanoe;
  const sizeTier = cls.length < 18 ? 0 : cls.length < 34 ? 1 : 2;
  const style = HULL_STYLE[nation] || HULL_STYLE.England;
  const root = new TransformNode(`ship_${classId}_${nameKey}`, scene);
  const hull = new Mesh(`hull_${classId}_${nameKey}`, scene);
  makeHullVertexData(cls).applyToMesh(hull);
  hull.material = hullMaterial(scene, nation);
  hull.parent = root;
  hull.receiveShadows = true;
  hull.isPickable = true;

  const wood = new Mat(`woodTrim_${nation}_${nameKey}`, scene);
  wood.diffuseTexture = woodPlankTexture(scene, 'trim', { base: '#3c2818', plank: '#5a3b22', grain: '#1d120a' });
  wood.diffuseColor = new Color3(1, 1, 1);
  wood.roughness = 0.66;
  wood.environmentIntensity = 0.45;
  const darkWood = new Mat(`darkWood_${nameKey}`, scene);
  darkWood.diffuseColor = Color3.FromHexString('#2b1b11'); darkWood.roughness = 0.8;
  const accentMat = new Mat(`accent_${nameKey}`, scene);
  accentMat.diffuseColor = Color3.FromHexString(style.accent); accentMat.roughness = 0.6;
  const sailMat = new Mat(`sailMat_${nameKey}`, scene);
  sailMat.diffuseTexture = sailTexture(scene, nation);
  sailMat.diffuseColor = new Color3(1, 1, 1);
  sailMat.backFaceCulling = false;
  sailMat.emissiveColor = new Color3(0.05, 0.045, 0.035);
  sailMat.roughness = 0.96;
  sailMat.metallic = 0;
  sailMat.environmentIntensity = 0.35;
  try { sailMat.twoSidedLighting = true; } catch { /* optional */ }

  const mastCount = cls.masts || 1;
  const deckY = 2.12 + (cls.length / 20 - 1) * 0.45;
  const mastHeight = cls.length * (isSquare ? 1.22 : isCanoe ? 0.5 : 1.05);
  const sails = [];
  const masts = [];
  const mastInfo = [];
  const mastZSpan = cls.length * (isCanoe ? 0.15 : 0.55);
  for (let i = 0; i < mastCount; i++) {
    const z = mastCount === 1 ? (cls.length * 0.06) : (i / (mastCount - 1) - 0.5) * mastZSpan;
    const isMizzen = i === mastCount - 1 && mastCount >= 3;
    const h = mastHeight * (isMizzen ? 0.8 : 1) * (i === 0 ? 1.08 : 1);
    const mast = MeshBuilder.CreateCylinder(`mast_${i}_${nameKey}`, { height: h, diameterTop: 0.2, diameterBottom: 0.5, tessellation: 8 }, scene);
    mast.material = wood;
    mast.position.set(0, deckY + h / 2 - 0.4, z);
    mast.parent = root;
    masts.push(mast);
    mastInfo.push({ z, h, i });
    // Iron mast bands / wooldings.
    for (let b = 1; b <= 3; b++) {
      const band = MeshBuilder.CreateTorus(`mastBand_${i}_${b}_${nameKey}`, { diameter: 0.46 - b * 0.06, thickness: 0.055, tessellation: 8 }, scene);
      band.material = darkWood; band.position.set(0, deckY + h * (0.22 + b * 0.17), z); band.parent = root;
    }
    if (h > 15 && !isCanoe) {
      const nest = MeshBuilder.CreateCylinder(`nest_${i}_${nameKey}`, { height: 0.3, diameterTop: 1.15, diameterBottom: 0.82, tessellation: 8 }, scene);
      nest.material = wood; nest.position.set(0, deckY + h * 0.72, z); nest.parent = root;
      const rail = MeshBuilder.CreateTorus(`nestRail_${i}_${nameKey}`, { diameter: 1.1, thickness: 0.07, tessellation: 10 }, scene);
      rail.material = darkWood; rail.position.set(0, deckY + h * 0.72 + 0.38, z); rail.parent = root;
    }
    if (isCanoe) {
      // Painted war canoe: short mast, woven lateen sail, carved prow/stern.
      const yard = MeshBuilder.CreateCylinder(`canoeYard_${nameKey}`, { height: cls.length * 0.8, diameter: 0.12, tessellation: 6 }, scene);
      yard.material = wood; yard.rotation.z = 1.16; yard.position.set(0, deckY + h * 0.88, z); yard.parent = root;
      const sail = makeLateenMesh(`sailCanoe_${nameKey}`, scene, new Vector3(0, deckY + h * 0.35, z + cls.length * 0.12), new Vector3(0, deckY + h * 1.25, z + cls.length * 0.34), new Vector3(0, deckY + h * 0.62, z - cls.length * 0.3), 0.35);
      sail.material = sailMat; sail.parent = root; sails.push(sail);
      continue;
    }
    if (isLateen) {
      const yard = MeshBuilder.CreateCylinder(`lateenYard_${i}_${nameKey}`, { height: h * 1.18, diameter: 0.13, tessellation: 6 }, scene);
      yard.material = wood; yard.rotation.z = 1.05; yard.rotation.x = 0.05;
      yard.position.set(0, deckY + h * 0.78, z); yard.parent = root;
      const tack = new Vector3(0, deckY + h * 0.28, z - cls.beam * 0.62);
      const peak = new Vector3(0, deckY + h * 1.26, z + cls.beam * 0.42);
      const clew = new Vector3(0, deckY + h * 0.34, z + cls.beam * 0.98);
      const sail = makeLateenMesh(`sailLateen_${i}_${nameKey}`, scene, tack, peak, clew, cls.beam * 0.14);
      sail.material = sailMat; sail.parent = root; sails.push(sail);
      continue;
    }
    const square = isSquare || cls.rig === 'Brig' || cls.rig === 'Brigantine';
    const levels = square ? (h > 26 ? 3 : 2) : 1;
    for (let l = 0; l < levels; l++) {
      const y = deckY + h * (0.4 + l * 0.21);
      const w = cls.beam * (1.04 - l * 0.13) * (l === 2 ? 0.85 : 1);
      if (square) {
        const yard = MeshBuilder.CreateCylinder(`yard_${i}_${l}_${nameKey}`, { height: w * 1.08, diameter: 0.17 - l * 0.02, tessellation: 6 }, scene);
        yard.material = wood; yard.rotation.z = Math.PI / 2;
        yard.position.set(0, y, z); yard.parent = root;
        const sail = makeSailMesh(`sail_${i}_${l}_${nameKey}`, scene, w * 1.02, h * 0.25, w * 0.12, 7, 5);
        sail.material = sailMat;
        sail.position.set(0, y - h * 0.115, z + 0.22);
        sail.metadata = { baseZ: z + 0.22, baseY: y - h * 0.115, phase: i * 1.7 + l * 0.9, kind: 'square' };
        sail.parent = root;
        sails.push(sail);
        // Reef band ribbon across the sail foot.
        if (l === 0 && sizeTier >= 1) {
          const reef = MeshBuilder.CreateBox(`reef_${i}_${l}_${nameKey}`, { width: w * 0.95, height: 0.06, depth: 0.04 }, scene);
          reef.material = accentMat; reef.position.set(0, y - h * 0.115 - h * 0.105, z + 0.25); reef.parent = root;
        }
      } else {
        const boomLen = cls.beam * 1.3;
        const gaff = MeshBuilder.CreateCylinder(`gaff_${i}_${nameKey}`, { height: boomLen * 0.82, diameter: 0.12, tessellation: 5 }, scene);
        gaff.material = wood; gaff.rotation.z = Math.PI / 2 - 0.5; gaff.rotation.y = 0.06;
        gaff.position.set(0, y - h * 0.12, z - 0.45); gaff.parent = root;
        const boom = MeshBuilder.CreateCylinder(`boom_${i}_${nameKey}`, { height: boomLen, diameter: 0.13, tessellation: 5 }, scene);
        boom.material = wood; boom.rotation.z = Math.PI / 2; boom.rotation.y = 0.05;
        boom.position.set(0, y - h * 0.56, z + 0.2); boom.parent = root;
        const sail = makeSailMesh(`sailLat_${i}_${nameKey}`, scene, cls.beam * 1.22, h * 0.66, cls.beam * 0.15, 6, 6);
        sail.material = sailMat;
        sail.position.set(0, y - h * 0.2, z + 0.2);
        sail.rotation.y = 0.05;
        sail.metadata = { baseZ: z + 0.2, baseY: y - h * 0.2, phase: i * 1.4, kind: 'gaff' };
        sail.parent = root;
        sails.push(sail);
      }
    }
  }
  // ---- Bowsprit, jibs and sail-plan extras ----
  const bowspritLen = cls.length * (isCanoe ? 0.12 : 0.46);
  const bowsprit = MeshBuilder.CreateCylinder(`bowsprit_${nameKey}`, { height: bowspritLen, diameterTop: 0.07, diameterBottom: 0.22, tessellation: 7 }, scene);
  bowsprit.material = wood;
  bowsprit.rotation.x = Math.PI / 2.15;
  bowsprit.position.set(0, deckY + 0.4, cls.length * 0.5 + bowspritLen * 0.28);
  bowsprit.parent = root;
  if (!isCanoe) {
    const jibBoom = MeshBuilder.CreateCylinder(`jibBoom_${nameKey}`, { height: bowspritLen * 0.7, diameterTop: 0.045, diameterBottom: 0.09, tessellation: 5 }, scene);
    jibBoom.material = wood; jibBoom.rotation.x = Math.PI / 2.1; jibBoom.position.set(0, deckY + 0.95, cls.length * 0.62 + bowspritLen * 0.22); jibBoom.parent = root;
  }
  const front = mastInfo.reduce((best, m) => (!best || m.z > best.z ? m : best), null);
  if (front && !isCanoe && !isLateen) {
    const jibCount = sizeTier >= 1 ? 2 : 1;
    for (let j = 0; j < jibCount; j++) {
      const top = new Vector3(0, deckY + front.h * (0.7 - j * 0.2), front.z + cls.beam * (0.12 + j * 0.08));
      const bow = new Vector3(0, deckY + (j === 0 ? 0.95 : 0.4), cls.length * (0.58 + j * 0.06));
      const foot = new Vector3(0, deckY + 0.55, front.z + cls.length * (0.12 - j * 0.02));
      const jib = makeJibMesh(`sailJib_${nameKey}_${j}`, scene, top, bow, foot, cls.beam * 0.09);
      jib.material = sailMat;
      jib.metadata = { phase: 2.3 + j, kind: 'jib' };
      jib.parent = root;
      sails.push(jib);
    }
    // Spanker gaff at the stern on three-masted square rigs.
    if (mastCount >= 2 && isSquare) {
      const spanker = makeSailMesh(`sailSpanker_${nameKey}`, scene, cls.beam * 1.05, cls.length * 0.24, cls.beam * 0.1, 5, 4);
      spanker.material = sailMat; spanker.position.set(0, deckY + cls.length * 0.1, -cls.length * 0.42); spanker.rotation.y = Math.PI / 2;
      spanker.metadata = { baseZ: -cls.length * 0.42, baseY: deckY + cls.length * 0.1, phase: 3.3, kind: 'gaff' };
      spanker.parent = root; sails.push(spanker);
    }
  }

  // ---- Hull details: wales, gun stripe, keel, castles, stern gallery ----
  const keel = MeshBuilder.CreateBox(`keel_${nameKey}`, { width: 0.34, height: 0.5, depth: cls.length * 0.94 }, scene);
  keel.material = darkWood; keel.position.set(0, -cls.draft * 0.52, -cls.length * 0.03); keel.parent = root;
  const gunStripe = MeshBuilder.CreateBox(`gunStripe_${nameKey}`, { width: cls.beam * 0.9, height: 0.55, depth: cls.length * 0.6 }, scene);
  gunStripe.material = accentMat; gunStripe.position.set(0, deckY * 0.73, -cls.length * 0.02); gunStripe.parent = root;
  for (const side of [-1, 1]) {
    for (const [ry, th, mat] of [[deckY * 0.84, 0.16, accentMat], [deckY * 0.62, 0.22, darkWood], [deckY * 0.95, 0.12, wood]]) {
      const rail = MeshBuilder.CreateBox(`wale_${side}_${ry.toFixed(1)}_${nameKey}`, { width: 0.18, height: th, depth: cls.length * 0.68 }, scene);
      rail.material = mat;
      rail.position.set(side * (hullHalfWidthAt(cls, 0) * 0.94 + 0.03), ry, -cls.length * 0.02);
      rail.parent = root;
    }
  }
  if (!isCanoe) {
    // Stern castle / poop deck.
    const castle = MeshBuilder.CreateBox(`castle_${nameKey}`, { width: cls.beam * 0.8, height: cls.length * 0.07, depth: cls.length * 0.23 }, scene);
    castle.material = hullMaterial(scene, nation);
    castle.position.set(0, deckY + cls.length * 0.032, -cls.length * 0.29);
    castle.parent = root;
    const poopRail = MeshBuilder.CreateBox(`poopRail_${nameKey}`, { width: cls.beam * 0.84, height: 0.3, depth: 0.22 }, scene);
    poopRail.material = accentMat; poopRail.position.set(0, deckY + cls.length * 0.032 + 0.55, -cls.length * 0.175); poopRail.parent = root;
    // Forecastle for larger square-riggers.
    if (sizeTier >= 1) {
      const fore = MeshBuilder.CreateBox(`forecastle_${nameKey}`, { width: cls.beam * 0.62, height: cls.length * 0.035, depth: cls.length * 0.13 }, scene);
      fore.material = hullMaterial(scene, nation); fore.position.set(0, deckY + cls.length * 0.017, cls.length * 0.29); fore.parent = root;
    }
    // Stern transom panel with glowing gallery windows and gilded trim.
    const transom = MeshBuilder.CreateBox(`transom_${nameKey}`, { width: cls.beam * 0.82, height: deckY * 0.55, depth: 0.3 }, scene);
    transom.material = accentMat; transom.position.set(0, deckY * 0.82, -cls.length * 0.44); transom.parent = root;
    const goldMat = new Mat(`figureMat_${nameKey}`, scene);
    goldMat.diffuseColor = Color3.FromHexString('#c9a24a'); goldMat.roughness = 0.34; goldMat.metallic = 0.62; goldMat.environmentIntensity = 0.85;
    const winMat = new Mat(`sternWin_${nameKey}`, scene);
    winMat.diffuseColor = new Color3(1, 0.82, 0.48); winMat.emissiveColor = new Color3(1, 0.68, 0.3).scale(0.95); winMat.roughness = 0.3;
    const winCount = 3 + Math.min(3, sizeTier * 2);
    for (let w = 0; w < winCount; w++) {
      const wx = (w - (winCount - 1) / 2) * (cls.beam * 0.5 / winCount);
      const sw = MeshBuilder.CreateSphere(`sternWindow_${w}_${nameKey}`, { diameter: 0.42, segments: 7 }, scene);
      sw.material = winMat; sw.scaling.set(0.95, 1.25, 0.35); sw.position.set(wx, deckY * 0.95, -cls.length * 0.445); sw.parent = root;
      const frame = MeshBuilder.CreateTorus(`sternFrame_${w}_${nameKey}`, { diameter: 0.48, thickness: 0.07, tessellation: 10 }, scene);
      frame.material = goldMat; frame.position.set(wx, deckY * 0.95, -cls.length * 0.452); frame.scaling.set(0.95, 1.25, 0.6); frame.parent = root;
    }
    const sternTrim = MeshBuilder.CreateBox(`sternTrim_${nameKey}`, { width: cls.beam * 0.86, height: 0.18, depth: 0.34 }, scene);
    sternTrim.material = goldMat; sternTrim.position.set(0, deckY * 0.58, -cls.length * 0.446); sternTrim.parent = root;
    // Quarter galleries.
    for (const side of [-1, 1]) {
      const gal = MeshBuilder.CreateBox(`gallery_${side}_${nameKey}`, { width: 0.45, height: deckY * 0.32, depth: cls.length * 0.1 }, scene);
      gal.material = accentMat; gal.position.set(side * cls.beam * 0.43, deckY * 0.96, -cls.length * 0.34); gal.parent = root;
      const galTrim = MeshBuilder.CreateBox(`galleryTrim_${side}_${nameKey}`, { width: 0.5, height: 0.12, depth: cls.length * 0.105 }, scene);
      galTrim.material = goldMat; galTrim.position.set(side * cls.beam * 0.435, deckY * 0.96 + deckY * 0.16, -cls.length * 0.34); galTrim.parent = root;
    }
  }

  // ---- Gun ports with hinged lids and cannon barrels ----
  const gunMat = new Mat(`gunMat_${nameKey}`, scene);
  gunMat.diffuseColor = new Color3(0.09, 0.09, 0.1); gunMat.specularColor = new Color3(0.3, 0.3, 0.3);
  gunMat.roughness = 0.4; gunMat.metallic = 0.75;
  const portMat = new Mat(`gunPort_${nameKey}`, scene);
  portMat.diffuseColor = Color3.FromHexString('#1b130d'); portMat.roughness = 0.86;
  if (!isCanoe) {
    const cols = Math.min(sizeTier === 2 ? 10 : sizeTier === 1 ? 7 : 5, Math.max(2, Math.round((cls.maxGuns || 4) / 2)));
    const rows = sizeTier === 2 && (cls.maxGuns || 0) >= 30 ? 2 : 1;
    for (let row = 0; row < rows; row++) {
      const gy = deckY * (row === 0 ? 0.64 : 0.79);
      for (let i = 0; i < cols; i++) {
        const z = (i / Math.max(1, cols - 1) - 0.5) * cls.length * 0.58;
        const hw = hullHalfWidthAt(cls, z);
        for (const side of [-1, 1]) {
          const px = side * (hw * 0.98 + 0.03);
          const port = MeshBuilder.CreateBox(`port_${row}_${i}_${side}_${nameKey}`, { width: 0.14, height: 0.64, depth: 0.88 }, scene);
          port.material = portMat; port.position.set(px, gy, z); port.parent = root;
          const frameT = MeshBuilder.CreateBox(`portFrame_${row}_${i}_${side}_${nameKey}`, { width: 0.16, height: 0.08, depth: 1.02 }, scene);
          frameT.material = accentMat; frameT.position.set(px, gy + 0.36, z); frameT.parent = root;
          const frameB = MeshBuilder.CreateBox(`portFrameB_${row}_${i}_${side}_${nameKey}`, { width: 0.16, height: 0.08, depth: 1.02 }, scene);
          frameB.material = accentMat; frameB.position.set(px, gy - 0.36, z); frameB.parent = root;
          const lid = MeshBuilder.CreateBox(`portLid_${row}_${i}_${side}_${nameKey}`, { width: 0.09, height: 0.62, depth: 0.9 }, scene);
          lid.material = accentMat;
          lid.position.set(px + side * 0.2, gy + 0.32, z); lid.rotation.z = side * 1.05; lid.parent = root;
          const g = MeshBuilder.CreateCylinder(`gun_${row}_${i}_${side}_${nameKey}`, { height: cls.length * 0.07, diameterTop: 0.17, diameterBottom: 0.24, tessellation: 7 }, scene);
          g.material = gunMat; g.rotation.z = Math.PI / 2;
          g.position.set(px + side * (cls.length * 0.032), gy, z); g.parent = root;
          const muzzle = MeshBuilder.CreateTorus(`muzzle_${row}_${i}_${side}_${nameKey}`, { diameter: 0.25, thickness: 0.055, tessellation: 8 }, scene);
          muzzle.material = gunMat; muzzle.rotation.z = Math.PI / 2; muzzle.position.set(px + side * (cls.length * 0.067), gy, z); muzzle.parent = root;
        }
      }
    }
  }

  // ---- Rigging: stays, shrouds, ratlines, bowsprit lines ----
  const rigMat = new Mat(`rigMat_${nameKey}`, scene);
  rigMat.diffuseColor = Color3.FromHexString('#2a1d12'); rigMat.roughness = 0.85;
  for (let mi = 0; mi < mastInfo.length; mi++) {
    const m = mastInfo[mi];
    const nextM = mastInfo[mi + 1];
    rigLine(scene, `rig_stay_${mi}_${nameKey}`, new Vector3(0, deckY + m.h * 0.9, m.z), new Vector3(0, deckY + 0.85, cls.length * 0.58), 0.055, rigMat, root);
    if (nextM) rigLine(scene, `rig_between_${mi}_${nameKey}`, new Vector3(0, deckY + m.h * 0.88, m.z), new Vector3(0, deckY + nextM.h * 0.55, nextM.z), 0.05, rigMat, root);
    rigLine(scene, `rig_back_${mi}_${nameKey}`, new Vector3(0, deckY + m.h * 0.88, m.z), new Vector3(0, deckY + 0.7, -cls.length * 0.5), 0.05, rigMat, root);
    if (m.z > 0) rigLine(scene, `rig_bow_${mi}_${nameKey}`, new Vector3(0, deckY + m.h * 0.92, m.z), new Vector3(0, deckY + 0.75, cls.length * 0.52 + bowspritLen * 0.55), 0.045, rigMat, root);
    for (const side of [-1, 1]) {
      const top = new Vector3(0, deckY + m.h * 0.7, m.z);
      const footZ = m.z - cls.beam * 0.24;
      const feet = [];
      for (let s = 0; s < 3; s++) {
        const foot = new Vector3(side * (hullHalfWidthAt(cls, footZ + s * 0.9) * 0.93), deckY + 0.1, footZ + s * 0.9);
        feet.push(foot);
        rigLine(scene, `rig_shroud_${mi}_${side}_${s}_${nameKey}`, top, foot, 0.042, rigMat, root);
      }
      // Ratlines between the three shrouds (rope ladder).
      if (!isCanoe) {
        for (let r = 1; r <= 5; r++) {
          const tt = 0.2 + r * 0.13;
          const aT = new Vector3(top.x + (feet[0].x - top.x) * tt, top.y + (feet[0].y - top.y) * tt, top.z + (feet[0].z - top.z) * tt);
          const bT = new Vector3(top.x + (feet[2].x - top.x) * tt, top.y + (feet[2].y - top.y) * tt, top.z + (feet[2].z - top.z) * tt);
          rigLine(scene, `ratline_${mi}_${side}_${r}_${nameKey}`, aT, bT, 0.022, rigMat, root);
        }
      }
    }
  }

  // ---- Figurehead, stern lanterns, deck furniture ----
  const goldMat = root.getChildMeshes().find((m) => m.name.startsWith('sternTrim'))?.material || new Mat(`goldX_${nameKey}`, scene);
  if (!goldMat.diffuseColor) goldMat.diffuseColor = Color3.FromHexString('#c9a24a');
  if (isCanoe) {
    // Carved war-canoe prow and stern posts with feathers and shell eyes.
    for (const [pz, dir] of [[cls.length * 0.54, 1], [-cls.length * 0.54, -1]]) {
      const post = MeshBuilder.CreateCylinder(`canoePost_${dir}_${nameKey}`, { height: cls.length * 0.34, diameterTop: 0.12, diameterBottom: 0.28, tessellation: 6 }, scene);
      post.material = wood; post.position.set(0, deckY + 0.55, pz); post.rotation.x = -dir * 0.55; post.parent = root;
      const crest = MeshBuilder.CreateTorus(`canoeCrest_${dir}_${nameKey}`, { diameter: 0.85, thickness: 0.16, tessellation: 10 }, scene);
      crest.material = accentMat; crest.position.set(0, deckY + 1.5, pz + dir * 0.74); crest.rotation.y = sideRot(dir); crest.parent = root;
      for (let f = 0; f < 3; f++) {
        const feather = MeshBuilder.CreateBox(`canoeFeather_${dir}_${f}_${nameKey}`, { width: 0.1, height: 0.8, depth: 0.05 }, scene);
        feather.material = accentMat; feather.position.set((f - 1) * 0.2, deckY + 2.1, pz + dir * 0.8); feather.rotation.z = (f - 1) * 0.3; feather.parent = root;
      }
    }
    for (const side of [-1, 1]) for (let p = 0; p < 4; p++) {
      const paddle = MeshBuilder.CreateCylinder(`paddle_${side}_${p}_${nameKey}`, { height: cls.length * 0.5, diameter: 0.09, tessellation: 5 }, scene);
      paddle.material = wood; paddle.position.set(side * (cls.beam * 0.42), deckY + 0.25, -2 + p * 1.4); paddle.rotation.x = Math.PI / 2; paddle.parent = root;
      const blade = MeshBuilder.CreateBox(`paddleBlade_${side}_${p}_${nameKey}`, { width: 0.05, height: 0.34, depth: 0.75 }, scene);
      blade.material = wood; blade.position.set(side * cls.beam * 0.42, 0.05, -cls.length * 0.12 + p * 1.4); blade.parent = root;
    }
  } else {
    const fig = MeshBuilder.CreateSphere(`figurehead_${nameKey}`, { diameter: 0.52, segments: 8 }, scene);
    fig.material = goldMat; fig.scaling.set(0.85, 1.4, 1.85); fig.position.set(0, deckY * 0.72, cls.length * 0.55); fig.parent = root;
    const figNeck = MeshBuilder.CreateCylinder(`figureheadNeck_${nameKey}`, { height: 1.1, diameterTop: 0.2, diameterBottom: 0.46, tessellation: 7 }, scene);
    figNeck.material = goldMat; figNeck.rotation.x = 0.8; figNeck.position.set(0, deckY * 0.86, cls.length * 0.52); figNeck.parent = root;
    for (const side of [-1, 1]) {
      const wing = MeshBuilder.CreateBox(`figureWing_${side}_${nameKey}`, { width: 1.1, height: 0.12, depth: 0.48 }, scene);
      wing.material = goldMat; wing.position.set(side * 0.38, deckY * 0.92, cls.length * 0.48); wing.rotation.z = side * 0.35; wing.parent = root;
    }
    // Ship's wheel and capstan on deck.
    const wheelPost = MeshBuilder.CreateCylinder(`wheelPost_${nameKey}`, { height: 1.05, diameter: 0.18, tessellation: 6 }, scene);
    wheelPost.material = wood; wheelPost.position.set(0, deckY + 0.55, -cls.length * 0.27); wheelPost.parent = root;
    const wheel = MeshBuilder.CreateTorus(`shipWheel_${nameKey}`, { diameter: 0.86, thickness: 0.07, tessellation: 12 }, scene);
    wheel.material = wood; wheel.rotation.x = Math.PI / 2; wheel.position.set(0, deckY + 1.1, -cls.length * 0.255); wheel.parent = root;
    for (let sp = 0; sp < 4; sp++) {
      const spoke = MeshBuilder.CreateCylinder(`wheelSpoke_${sp}_${nameKey}`, { height: 1.15, diameter: 0.055, tessellation: 5 }, scene);
      spoke.material = wood; spoke.rotation.z = (sp / 4) * Math.PI; spoke.position.set(0, deckY + 1.1, -cls.length * 0.255); spoke.parent = root;
    }
    const capstan = MeshBuilder.CreateCylinder(`capstan_${nameKey}`, { height: 1.0, diameterTop: 0.46, diameterBottom: 0.72, tessellation: 8 }, scene);
    capstan.material = wood; capstan.position.set(0, deckY + 0.45, cls.length * 0.12); capstan.parent = root;
    // Deck hatches (kept off the centreline so duels have a clear stage).
    for (const [hx, hz] of [[-cls.beam * 0.29, -cls.length * 0.16], [cls.beam * 0.29, cls.length * 0.04]]) {
      const hatch = MeshBuilder.CreateBox(`hatch_${nameKey}`, { width: cls.beam * 0.2, height: 0.16, depth: 1.1 }, scene);
      hatch.material = wood; hatch.position.set(hx, deckY + 0.1, hz); hatch.parent = root;
      const rim = MeshBuilder.CreateBox(`hatchRim_${nameKey}`, { width: cls.beam * 0.22, height: 0.22, depth: 1.2 }, scene);
      rim.material = darkWood; rim.position.set(hx, deckY + 0.08, hz); rim.parent = root;
    }
  }
  // Lanterns: warm emissive glass + iron caps.
  const lm = new Mat(`lanternMat_${nameKey}`, scene);
  lm.emissiveColor = new Color3(1, 0.68, 0.28).scale(0.95); lm.diffuseColor = new Color3(1, 0.78, 0.4);
  lm.roughness = 0.5;
  const lanternSpots = isCanoe ? [[0, deckY + 1.9, -cls.length * 0.35, 0.32]] : [
    [0, deckY + cls.length * 0.1 + 0.35, -cls.length * 0.39, 0.46],
    [-cls.beam * 0.3, deckY + cls.length * 0.085, -cls.length * 0.37, 0.3],
    [cls.beam * 0.3, deckY + cls.length * 0.085, -cls.length * 0.37, 0.3],
  ];
  for (const [lx, ly, lz, d] of lanternSpots) {
    const lantern = MeshBuilder.CreateSphere(`lantern_${nameKey}`, { diameter: d, segments: 7 }, scene);
    lantern.material = lm; lantern.position.set(lx, ly, lz); lantern.parent = root;
    const lcap = MeshBuilder.CreateCylinder(`lanternCap_${nameKey}`, { height: d * 0.38, diameterTop: 0.05, diameterBottom: d * 0.85, tessellation: 6 }, scene);
    lcap.material = darkWood; lcap.position.set(lx, ly + d * 0.62, lz); lcap.parent = root;
    const lbase = MeshBuilder.CreateCylinder(`lanternBase_${nameKey}`, { height: 0.1, diameter: d * 0.85, tessellation: 6 }, scene);
    lbase.material = darkWood; lbase.position.set(lx, ly - d * 0.55, lz); lbase.parent = root;
  }

  // ---- Flags and pennants ----
  const flagMat = new Mat(`flagMat_${nameKey}`, scene);
  flagMat.diffuseTexture = enhancedFlagTexture(scene, nation, nameKey);
  flagMat.diffuseColor = new Color3(1, 1, 1);
  flagMat.backFaceCulling = false;
  flagMat.emissiveColor = new Color3(0.16, 0.16, 0.16);
  flagMat.roughness = 0.9;
  const flag = MeshBuilder.CreatePlane(`flag_${nameKey}`, { width: cls.length * 0.17, height: cls.length * 0.085, sideOrientation: Mesh.DOUBLESIDE }, scene);
  flag.material = flagMat;
  flag.position.set(cls.length * 0.085, deckY + mastHeight * 1.02 - 1.0, -cls.length * 0.2);
  flag.parent = root;
  const pennants = [];
  const pennant = MeshBuilder.CreatePlane(`pennant_${nameKey}`, { width: cls.length * 0.075, height: cls.length * 0.2, sideOrientation: Mesh.DOUBLESIDE }, scene);
  pennant.material = flagMat;
  pennant.position.set(cls.length * 0.02, deckY + mastHeight * 1.02 - 0.1, mastInfo[0]?.z || 0);
  pennant.parent = root;
  pennants.push(pennant);
  if (mastInfo.length > 1) {
    const p2 = MeshBuilder.CreatePlane(`pennant2_${nameKey}`, { width: cls.length * 0.06, height: cls.length * 0.15, sideOrientation: Mesh.DOUBLESIDE }, scene);
    p2.material = flagMat; p2.position.set(cls.length * 0.015, deckY + mastInfo[1].h * 1.02, mastInfo[1].z); p2.parent = root;
    pennants.push(p2);
  }
  // Signal flags on the fore stay for larger ships.
  if (sizeTier === 2 && !isCanoe) {
    const cols = [style.accent, '#e8d8b0', '#2c4d7c', '#b03a32', '#d9b24a'];
    for (let sf = 0; sf < 5; sf++) {
      const sfMesh = MeshBuilder.CreatePlane(`signal_${sf}_${nameKey}`, { width: 0.52, height: 0.38, sideOrientation: Mesh.DOUBLESIDE }, scene);
      const sm = new Mat(`signalMat_${sf}_${nameKey}`, scene);
      sm.diffuseColor = Color3.FromHexString(cols[sf % cols.length]); sm.backFaceCulling = false; sm.emissiveColor = sm.diffuseColor.scale(0.25);
      sfMesh.material = sm;
      sfMesh.position.set(0.05 * (sf - 2), deckY + mastHeight * 0.64 - sf * 0.25, (front?.z || 0) + cls.length * 0.12 - sf * 0.45);
      sfMesh.rotation.y = 0.1;
      sfMesh.parent = root;
      pennants.push(sfMesh);
    }
  }

  // ---- Merge static ship parts (hull, castle, guns, masts, rigging, details) ----
  const staticParts = root.getChildMeshes().filter((m) => !m.name.startsWith('sail') && !m.name.startsWith('flag') && !m.name.startsWith('pennant') && !m.name.startsWith('signal_') && m !== hull);
  try {
    const mergedParts = Mesh.MergeMeshes(staticParts.filter((m) => m.getTotalVertices() > 0), true, true, undefined, false, true);
    if (mergedParts) {
      mergedParts.name = `shipStatic_${nameKey}`;
      mergedParts.parent = root;
      mergedParts.isPickable = true;
      mergedParts.receiveShadows = true;
    }
  } catch (err) { console.warn('[ship] static merge failed', err?.message || err); }

  // ---- Deck clutter props from Quaternius (shared materials, not merged) ----
  if (assetsLoaded() && quality !== 'low' && !isCanoe) {
    const propSpots = [
      ['barrel', cls.beam * 0.36, deckY + 0.05, -cls.length * 0.1],
      ['crate', -cls.beam * 0.36, deckY + 0.05, -cls.length * 0.16],
      ['barrel', -cls.beam * 0.35, deckY + 0.05, cls.length * 0.18],
      ['crate', cls.beam * 0.35, deckY + 0.05, cls.length * 0.22],
    ];
    if (sizeTier >= 1) propSpots.push(['cannon', 0, deckY + 0.06, cls.length * 0.36], ['crate', -cls.beam * 0.28, deckY + 0.05, cls.length * 0.02]);
    for (let pi = 0; pi < propSpots.length; pi++) {
      const [kind, x, y, z] = propSpots[pi];
      const inst = instantiateModel(scene, kind, { name: `${nameKey}_${kind}${pi}`, scale: 0.85, yaw: pi * 0.7 });
      if (inst) { inst.root.parent = root; inst.root.position.set(x, y, z); }
    }
  }

  // ---- Rigged deck crew (rigged Quaternius sailors with UAL work/idle loops) ----
  const crew = [];
  if (assetsLoaded() && quality !== 'low' && !isCanoe) {
    const nCrew = sizeTier === 2 ? 5 : sizeTier === 1 ? 4 : 3;
    const states = ['workCarry', 'railLean', 'workFix', 'armsFolded', 'talk'];
    const spots = [
      [cls.beam * 0.33, deckY - 0.02, -cls.length * 0.2, 0.35],
      [-cls.beam * 0.33, deckY - 0.02, cls.length * 0.08, -0.3],
      [cls.beam * 0.31, deckY - 0.02, cls.length * 0.28, 0.2],
      [-cls.beam * 0.31, deckY - 0.02, -cls.length * 0.28, -0.2],
      [cls.beam * 0.26, deckY - 0.02, cls.length * 0.34, 0.6],
    ];
    for (let c = 0; c < nCrew; c++) {
      try {
        const ch = createCharacter(scene, { kind: c === 0 ? 'sailor' : 'crew', name: `${nameKey}_crew${c}`, female: c === 2 && cls.length > 24, scale: 0.95 });
        const [sx, sy, sz, ry] = spots[c];
        ch.setPosition(sx, sy, sz); ch.setRotation(ry); ch.root.parent = root;
        ch.setBaseState?.(c === 4 ? 'talk' : states[c % states.length]);
        ch.root.getChildMeshes().forEach((m) => { m.metadata = { ...(m.metadata || {}), crew: true }; });
        crew.push(ch);
      } catch (err) { /* optional */ }
    }
  }

  return {
    root, hull, sails, masts, flag, pennant, pennants, crew, cls, rig,
    setNation(n) {
      hull.material = hullMaterial(scene, n);
      flagMat.diffuseTexture = enhancedFlagTexture(scene, n, nameKey);
      sailMat.diffuseTexture = sailTexture(scene, n);
    },
    update(dt, { sailState = 2, sinking = false, time = 0, windDir = 0, heel = 0 } = {}) {
      const windSway = windDir ? 1 : 0.35;
      for (const s of sails) {
        const meta = s.metadata || {};
        const billow = 0.15 + [0.1, 0.65, 1][sailState] * 0.85 * (1 + Math.sin(time * 1.7 + (meta.phase || 0)) * 0.06);
        s.scaling.y = billow;
        if (meta.kind === 'square') {
          s.scaling.z = 0.88 + Math.sin(time * 2.1 + (meta.phase || 0)) * 0.14;
          s.rotation.y = Math.sin(time * 0.7 + (meta.phase || 0)) * 0.07 * windSway;
          s.rotation.z = -heel * 0.28 + Math.sin(time * 1.8 + (meta.phase || 0)) * 0.022;
          if (meta.baseZ != null) s.position.z = meta.baseZ + Math.sin(time * 1.4 + (meta.phase || 0)) * 0.07 + [0, 0.35, 0.8][sailState] * 0.08;
        } else if (meta.kind === 'gaff') {
          s.scaling.z = 0.9 + Math.sin(time * 1.9 + (meta.phase || 0)) * 0.16;
          s.rotation.z = Math.sin(time * 2.2 + (meta.phase || 0)) * 0.03 - heel * 0.18;
          s.rotation.y = 0.05 + Math.sin(time * 1.1 + (meta.phase || 0)) * 0.06 * windSway + [0, 0.18, 0.4][sailState];
        } else if (meta.kind === 'jib') {
          s.scaling.x = billow; s.scaling.z = 0.9 + Math.sin(time * 2.4 + (meta.phase || 0)) * 0.12;
          s.rotation.z = Math.sin(time * 2.0 + (meta.phase || 0)) * 0.025;
          s.rotation.x = Math.sin(time * 1.5 + (meta.phase || 0)) * 0.02;
        } else {
          s.scaling.x = billow; s.scaling.z = 0.9 + Math.sin(time * 2.0 + (meta.phase || 0)) * 0.14;
          s.rotation.y = Math.sin(time * 1.1 + (meta.phase || 0)) * 0.05;
        }
      }
      flag.rotation.y = Math.sin(time * 4.4) * 0.35 + 0.18;
      flag.rotation.z = Math.sin(time * 3.1 + 0.6) * 0.06;
      flag.scaling.x = 0.94 + Math.sin(time * 5.2) * 0.08;
      for (let pi = 0; pi < pennants.length; pi++) {
        const pn = pennants[pi];
        pn.rotation.z = Math.sin(time * 6 + pi * 1.7) * 0.22;
        pn.rotation.y = Math.sin(time * 5.2 + pi) * 0.28 + 0.12;
      }
      for (const ch of crew) ch.update(dt, 0, 0);
      if (sinking) root.position.y -= dt * 1.2;
    },
    dispose() {
      for (const ch of crew) { try { ch.dispose(); } catch { /* ignore */ } }
      try { root.dispose(false, false); } catch { /* ignore */ }
    },
  };
}

function sideRot(dir) { return dir > 0 ? 0 : Math.PI; }

// ---- Sailing physics ----
export const POINTS_OF_SAIL = [
  { name: 'Into the wind', min: 0, max: 22.5, efficiency: 0.08 },
  { name: 'Close hauled', min: 22.5, max: 50, efficiency: 0.42 },
  { name: 'Close reach', min: 50, max: 80, efficiency: 0.68 },
  { name: 'Beam reach', min: 80, max: 110, efficiency: 0.9 },
  { name: 'Broad reach', min: 110, max: 150, efficiency: 1 },
  { name: 'Running', min: 150, max: 180, efficiency: 0.82 },
];

export function pointOfSail(heading, windFrom) {
  let rel = Math.abs(((heading - windFrom + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  const deg = (rel * 180) / Math.PI;
  const pos = POINTS_OF_SAIL.find((p) => deg >= p.min && deg < p.max) || POINTS_OF_SAIL[5];
  return { ...pos, deg, rel };
}

export class ShipBody {
  constructor({ x = 0, z = 0, heading = 0, classId = 'sloop', ocean = null } = {}) {
    this.cls = SHIP_BY_ID.get(classId) || SHIP_BY_ID.get('sloop');
    this.x = x; this.z = z;
    this.heading = heading;
    this.speed = 0;
    this.y = 0;
    this.vy = 0;
    this.heel = 0; this.heelV = 0;
    this.pitch = 0; this.pitchV = 0;
    this.rudder = 0;
    this.sailState = 2;
    this.ocean = ocean;
    this.wake = [];
    this.wakeTimer = 0;
  }

  setClass(classId) {
    this.cls = SHIP_BY_ID.get(classId) || this.cls;
  }

  update(dt, { wind, ocean = this.ocean, modifiers = {}, grounded = false } = {}) {
    const cls = this.cls;
    const windFrom = wind?.dir ?? 0;
    const pos = pointOfSail(this.heading, windFrom);
    const sailPower = [0, 0.5, 1][this.sailState ?? 2];
    const windForce = clamp((wind?.speed ?? 12) / 16, 0.35, 1.7);
    const hullFactor = clamp((this.hullPct ?? 1) * 0.5 + 0.5, 0.35, 1);
    const targetSpeed = cls.speed * 0.95 * pos.efficiency * sailPower * windForce * (1 + (modifiers.speed || 0)) * hullFactor;
    this.speed = damp(this.speed, targetSpeed, targetSpeed > this.speed ? 0.55 : 0.9, dt);

    const turnRate = cls.turn * (0.35 + 0.65 * clamp(this.speed / (cls.speed * 0.8), 0, 1)) * (1 + (modifiers.turn || 0));
    this.heading += this.rudder * turnRate * dt * 0.55;
    this.x += Math.sin(this.heading) * this.speed * dt;
    this.z += Math.cos(this.heading) * this.speed * dt;

    // Buoyancy: sample four corners of the hull.
    const L = cls.length, B = cls.beam;
    const sin = Math.sin(this.heading), cos = Math.cos(this.heading);
    const sample = (fwd, side) => {
      const sx = this.x + sin * fwd + cos * side;
      const sz = this.z + cos * fwd - sin * side;
      return ocean ? ocean.sampleHeight(sx, sz) : Math.sin(sx * 0.02) * 0.5;
    };
    const hBow = sample(L * 0.4, 0), hStern = sample(-L * 0.4, 0);
    const hPort = sample(0, -B * 0.5), hStar = sample(0, B * 0.5);
    const avg = (hBow + hStern + hPort + hStar) / 4;
    const targetY = avg - cls.draft * 0.12;
    const k = 18, damping = 5.5;
    this.vy += ((targetY - this.y) * k - this.vy * damping) * dt;
    this.y += this.vy * dt;
    this.y = damp(this.y, targetY, 12, dt);

    const targetPitch = Math.atan2(hBow - hStern, L * 0.8) * 0.9;
    const targetHeel = -Math.atan2(hStar - hPort, B) * 0.8 - this.rudder * this.speed * 0.012;
    this.pitch = damp(this.pitch, targetPitch, 4.5, dt);
    this.heel = damp(this.heel, clamp(targetHeel, -0.45, 0.45) + (sailPower * (wind?.speed || 10) * 0.0025), 3.2, dt);
    return { pointOfSail: pos, targetY, heel: this.heel, pitch: this.pitch };
  }

  applyTo(mesh, time = 0) {
    mesh.root.position.set(this.x, this.y, this.z);
    mesh.root.rotation.set(this.pitch, this.heading, this.heel, 'YXZ');
  }

  // Simple island collision: returns true if outside.
  collide(islands) {
    for (const isl of islands) {
      const dx = this.x - isl.x, dz = this.z - isl.z;
      const d = Math.hypot(dx, dz);
      const r = (isl.radius || 0) + this.cls.length * 0.35;
      if (d < r) {
        const nx = dx / (d || 1), nz = dz / (d || 1);
        this.x = isl.x + nx * r;
        this.z = isl.z + nz * r;
        this.speed *= 0.3;
        return true;
      }
    }
    return false;
  }
}
