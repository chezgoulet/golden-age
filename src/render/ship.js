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

export function buildShipMesh(scene, classId, { nation = 'England', nameKey = 'a' } = {}) {
  const cls = SHIP_BY_ID.get(classId) || SHIP_BY_ID.get('sloop');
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
  const sailMat = new Mat(`sailMat_${nameKey}`, scene);
  sailMat.diffuseTexture = sailTexture(scene, nation);
  sailMat.diffuseColor = new Color3(1, 1, 1);
  sailMat.backFaceCulling = false;
  sailMat.emissiveColor = new Color3(0.045, 0.04, 0.03);
  sailMat.roughness = 0.96;
  sailMat.metallic = 0;
  sailMat.environmentIntensity = 0.35;
  try { sailMat.twoSidedLighting = true; } catch { /* optional */ }

  const mastCount = cls.masts || 1;
  const deckY = 2.12 + (cls.length / 20 - 1) * 0.45;
  const mastHeight = cls.length * (cls.rig === 'Square' ? 1.25 : 1.05);
  const sails = [];
  const masts = [];
  const mastInfo = [];
  for (let i = 0; i < mastCount; i++) {
    const z = (i / Math.max(1, mastCount - 1) - 0.5) * cls.length * 0.55;
    const isMizzen = i === mastCount - 1 && mastCount >= 3;
    const h = mastHeight * (isMizzen ? 0.8 : 1) * (i === 0 ? 1.08 : 1);
    const mast = MeshBuilder.CreateCylinder(`mast_${i}_${nameKey}`, { height: h, diameterTop: 0.24, diameterBottom: 0.52, tessellation: 8 }, scene);
    mast.material = wood;
    mast.position.set(0, deckY + h / 2 - 0.4, z);
    mast.parent = root;
    masts.push(mast);
    mastInfo.push({ z, h });
    // Crow's nest platform near the top of taller masts.
    if (h > 18) {
      const nest = MeshBuilder.CreateCylinder(`nest_${i}_${nameKey}`, { height: 0.28, diameterTop: 1.15, diameterBottom: 0.82, tessellation: 8 }, scene);
      nest.material = wood;
      nest.position.set(0, deckY + h * 0.76, z);
      nest.parent = root;
    }
    // Yards and sails (square rig) or fore-and-aft/lateen sails.
    const square = !['Lateen'].includes(cls.rig);
    const levels = square ? (h > 26 ? 3 : 2) : 1;
    for (let l = 0; l < levels; l++) {
      const y = deckY + h * (0.42 + l * 0.22);
      const w = cls.beam * (0.95 - l * 0.12);
      if (square) {
        const yard = MeshBuilder.CreateCylinder(`yard_${i}_${l}_${nameKey}`, { height: w * 1.04, diameter: 0.15, tessellation: 6 }, scene);
        yard.material = wood; yard.rotation.z = Math.PI / 2;
        yard.position.set(0, y, z); yard.parent = root;
        const sail = makeSailMesh(`sail_${i}_${l}_${nameKey}`, scene, w * 1.05, h * 0.245, w * 0.10, 6, 4);
        sail.material = sailMat;
        sail.position.set(0, y - h * 0.11, z + 0.18);
        sail.metadata = { baseZ: z + 0.18 };
        sail.parent = root;
        sails.push(sail);
      } else {
        const boom = MeshBuilder.CreateCylinder(`boom_${i}_${nameKey}`, { height: cls.beam * 1.28, diameter: 0.13, tessellation: 5 }, scene);
        boom.material = wood;
        boom.rotation.z = Math.PI / 2;
        boom.rotation.y = Math.PI / 2 - 0.35;
        boom.position.set(0, y - h * 0.52, z + 0.2);
        boom.parent = root;
        const sail = makeSailMesh(`sailLat_${i}_${nameKey}`, scene, cls.beam * 1.25, h * 0.68, cls.beam * 0.12, 5, 6);
        sail.material = sailMat;
        sail.position.set(0, y - h * 0.2, z + 0.2);
        sail.metadata = { baseZ: z + 0.2 };
        sail.rotation.y = Math.PI / 2 - 0.35;
        sail.parent = root;
        sails.push(sail);
      }
    }
  }
  // Bowsprit and a triangular jib on multi-masted square rigs.
  const bowsprit = MeshBuilder.CreateCylinder(`bowsprit_${nameKey}`, { height: cls.length * 0.45, diameterTop: 0.08, diameterBottom: 0.2, tessellation: 6 }, scene);
  bowsprit.material = wood;
  bowsprit.rotation.x = Math.PI / 2.15;
  bowsprit.position.set(0, deckY + 0.4, cls.length * 0.52);
  bowsprit.parent = root;
  const front = mastInfo.reduce((best, m) => (!best || m.z > best.z ? m : best), null);
  if (front && mastCount >= 2 && cls.rig !== 'Lateen') {
    const top = new Vector3(0, deckY + front.h * 0.72, front.z + cls.beam * 0.12);
    const bow = new Vector3(0, deckY + 0.95, cls.length * 0.61);
    const foot = new Vector3(0, deckY + 0.55, front.z + cls.length * 0.12);
    const jib = makeJibMesh(`sailJib_${nameKey}`, scene, top, bow, foot, cls.beam * 0.08);
    jib.material = sailMat;
    jib.parent = root;
    sails.push(jib);
  }

  // Stern castle and quarterdeck.
  const castle = MeshBuilder.CreateBox(`castle_${nameKey}`, { width: cls.beam * 0.82, height: cls.length * 0.06, depth: cls.length * 0.22 }, scene);
  castle.material = hullMaterial(scene, nation);
  castle.position.set(0, deckY + cls.length * 0.03, -cls.length * 0.28);
  castle.parent = root;

  // Painted wale rails along both sides for a stronger silhouette.
  for (const side of [-1, 1]) {
    const rail = MeshBuilder.CreateBox(`rail_${side}_${nameKey}`, { width: 0.16, height: 0.22, depth: cls.length * 0.52 }, scene);
    rail.material = wood;
    rail.position.set(side * cls.beam * 0.455, deckY * 0.82, -cls.length * 0.02);
    rail.parent = root;
  }

  // Guns and dark gun ports.
  const gunMat = new Mat(`gunMat_${nameKey}`, scene);
  gunMat.diffuseColor = new Color3(0.09, 0.09, 0.1); gunMat.specularColor = new Color3(0.3, 0.3, 0.3);
  gunMat.roughness = 0.4; gunMat.metallic = 0.75;
  const portMat = new Mat(`gunPort_${nameKey}`, scene);
  portMat.diffuseColor = Color3.FromHexString('#1b130d'); portMat.roughness = 0.86;
  const gunCount = Math.min(12, Math.max(2, Math.round((cls.maxGuns || 4) / 2)));
  for (let i = 0; i < gunCount; i++) {
    for (const side of [-1, 1]) {
      const z = (i / Math.max(1, gunCount - 1) - 0.5) * cls.length * 0.6;
      const port = MeshBuilder.CreateBox(`port_${i}_${side}_${nameKey}`, { width: 0.1, height: 0.62, depth: 0.86 }, scene);
      port.material = portMat;
      port.position.set(side * cls.beam * 0.455, deckY * 0.72, z);
      port.parent = root;
      const g = MeshBuilder.CreateCylinder(`gun_${i}_${side}_${nameKey}`, { height: cls.length * 0.075, diameter: 0.18, tessellation: 6 }, scene);
      g.material = gunMat;
      g.rotation.z = Math.PI / 2;
      g.position.set(side * cls.beam * 0.49, deckY * 0.72, z);
      g.parent = root;
    }
  }
  // Rigging: stays and shrouds.
  const rigMat = new Mat(`rigMat_${nameKey}`, scene);
  rigMat.diffuseColor = Color3.FromHexString('#2a1d12'); rigMat.roughness = 0.85;
  for (const m of mastInfo) {
    rigLine(scene, `rig_stay_${m.z.toFixed(1)}_${nameKey}`, new Vector3(0, deckY + m.h * 0.93, m.z), new Vector3(0, deckY + 0.85, cls.length * 0.60), 0.055, rigMat, root);
    rigLine(scene, `rig_back_${m.z.toFixed(1)}_${nameKey}`, new Vector3(0, deckY + m.h * 0.9, m.z), new Vector3(0, deckY + 0.7, -cls.length * 0.52), 0.05, rigMat, root);
    for (const side of [-1, 1]) {
      rigLine(scene, `rig_shroud_${m.z.toFixed(1)}_${side}_${nameKey}`, new Vector3(0, deckY + m.h * 0.68, m.z), new Vector3(side * cls.beam * 0.42, deckY + 0.1, m.z - cls.beam * 0.18), 0.045, rigMat, root);
      rigLine(scene, `rig_shroud2_${m.z.toFixed(1)}_${side}_${nameKey}`, new Vector3(0, deckY + m.h * 0.68, m.z), new Vector3(side * cls.beam * 0.40, deckY + 0.1, m.z + cls.beam * 0.12), 0.042, rigMat, root);
    }
  }

  // Figurehead at the bow.
  const goldMat = new Mat(`figureMat_${nameKey}`, scene);
  goldMat.diffuseColor = Color3.FromHexString('#c9a24a'); goldMat.roughness = 0.36; goldMat.metallic = 0.55;
  const figure = MeshBuilder.CreateSphere(`figurehead_${nameKey}`, { diameter: 0.46, segments: 8 }, scene);
  figure.material = goldMat;
  figure.scaling.set(0.9, 1.35, 1.7);
  figure.position.set(0, deckY * 0.72, cls.length * 0.56);
  figure.parent = root;

  // Lanterns.
  const lm = new Mat(`lanternMat_${nameKey}`, scene);
  lm.emissiveColor = new Color3(1, 0.68, 0.28); lm.diffuseColor = new Color3(1, 0.78, 0.4);
  lm.roughness = 0.5;
  const lantern = MeshBuilder.CreateSphere(`lantern_${nameKey}`, { diameter: 0.4, segments: 6 }, scene);
  lantern.material = lm;
  lantern.position.set(0, deckY + cls.length * 0.1, -cls.length * 0.38);
  lantern.parent = root;
  for (const side of [-1, 1]) {
    const sideLantern = MeshBuilder.CreateSphere(`lanternSide_${side}_${nameKey}`, { diameter: 0.26, segments: 6 }, scene);
    sideLantern.material = lm;
    sideLantern.position.set(side * cls.beam * 0.32, deckY + cls.length * 0.075, -cls.length * 0.35);
    sideLantern.parent = root;
  }

  // Flag.
  const flagMat = new Mat(`flagMat_${nameKey}`, scene);
  flagMat.diffuseTexture = flagTexture(scene, nation, nameKey);
  flagMat.diffuseColor = new Color3(1, 1, 1);
  flagMat.backFaceCulling = false;
  flagMat.emissiveColor = new Color3(0.16, 0.16, 0.16);
  flagMat.roughness = 0.9;
  const flag = MeshBuilder.CreatePlane(`flag_${nameKey}`, { width: cls.length * 0.15, height: cls.length * 0.075, sideOrientation: Mesh.DOUBLESIDE }, scene);
  flag.material = flagMat;
  flag.position.set(cls.length * 0.075, deckY + mastHeight - 1.2, -cls.length * 0.2);
  flag.parent = root;
  // Pennant at the masthead.
  const pennant = MeshBuilder.CreatePlane(`pennant_${nameKey}`, { width: cls.length * 0.055, height: cls.length * 0.17, sideOrientation: Mesh.DOUBLESIDE }, scene);
  pennant.material = flagMat;
  pennant.position.set(0.2, deckY + mastHeight - 0.4, 0);
  pennant.parent = root;

  // Crew.
  const crewMat = new Mat(`crewMat_${nameKey}`, scene);
  crewMat.diffuseColor = Color3.FromHexString('#4a3a2a');
  crewMat.roughness = 0.9;
  const crew = [];
  const crewCount = Math.min(14, Math.max(2, Math.round((cls.maxCrew || 20) / 22)));
  for (let i = 0; i < crewCount; i++) {
    const c = MeshBuilder.CreateCapsule(`crew_${i}_${nameKey}`, { height: 0.9, radius: 0.16, tessellation: 5 }, scene);
    c.material = crewMat;
    c.position.set((i % 2 ? 1 : -1) * (0.4 + (i % 3) * 0.3), deckY + 0.35, (Math.floor(i / 3) / Math.max(1, crewCount / 3) - 0.5) * cls.length * 0.5);
    c.parent = root;
    crew.push(c);
  }

  // Merge static ship parts (hull, castle, guns, masts, crew, lantern, rigging)
  // into a small number of draw objects; only sails/flag/pennant stay separate
  // for animation. This recovers ~2-3 fps at 1080p on mid-range GPUs.
  const staticParts = root.getChildMeshes().filter((m) => !m.name.startsWith('sail') && !m.name.startsWith('flag') && !m.name.startsWith('pennant'));
  try {
    const mergedParts = Mesh.MergeMeshes(staticParts.filter((m) => m.getTotalVertices() > 0), true, true, undefined, false, true);
    if (mergedParts) {
      mergedParts.name = `shipStatic_${nameKey}`;
      mergedParts.parent = root;
      mergedParts.isPickable = true;
      mergedParts.receiveShadows = true;
    }
  } catch (err) { console.warn('[ship] static merge failed', err?.message || err); }

  return {
    root, hull, sails, masts, flag, pennant, crew, cls,
    setNation(n) {
      root.getChildMeshes().forEach((m) => { if (m.name.startsWith('hull')) m.material = hullMaterial(scene, n); });
      flagMat.diffuseTexture = flagTexture(scene, n, nameKey);
      sailMat.diffuseTexture = sailTexture(scene, n);
    },
    update(dt, { sailState = 2, sinking = false, time = 0, windDir = 0, heel = 0 }) {
      for (const s of sails) {
        s.scaling.y = 0.15 + [0.1, 0.65, 1][sailState] * 0.85;
        s.rotation.z = Math.sin(time * 2.2 + s.position.z) * 0.02 * (windDir ? 1 : 0.3) - heel * 0.1;
        // Subtle billow pulse on the curved sail geometry.
        if (s.metadata?.baseZ != null) {
          const sway = Math.sin(time * 1.6 + s.metadata.baseZ * 0.7) * 0.035;
          s.position.z = s.metadata.baseZ + sway * 0.02;
        }
      }
      flag.rotation.y = Math.sin(time * 4.4) * 0.35;
      flag.rotation.z = Math.sin(time * 3.1 + 0.6) * 0.05;
      pennant.rotation.z = Math.sin(time * 6) * 0.2;
      pennant.rotation.y = Math.sin(time * 5.2) * 0.12;
      if (sinking) root.position.y -= dt * 1.2;
    },
    dispose() { root.dispose(false, true); },
  };
}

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
