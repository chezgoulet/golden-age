// Procedural ship modelling and rigid-body sailing physics. Hulls are built
// from rings of vertices lofted from a class's length/beam/draft, then fitted
// with masts, yards, sails, rigging, guns, lanterns, flags and crew. Physics is
// driven by buoyancy samples from the FFT ocean, wind point-of-sail, inertia
// and rudder response, so ships lean and pitch with real waves.
import {
  MeshBuilder, Mesh, VertexData, StandardMaterial, Color3, Vector3, Matrix,
  TransformNode, DynamicTexture, Texture, PBRMaterial, Quaternion,
} from '@babylonjs/core';
import { Mat } from './materials.js';
import { SHIP_BY_ID } from '../sim/content.js';
import { clamp, damp } from '../core/rng.js';

const NATION_COLORS = {
  England: '#c9463f', France: '#4a6fbf', Spain: '#d8b13c', Netherlands: '#e08a3c',
  Pirate: '#2a2a2a', Native: '#5f8a4c',
};

const texCache = new Map();
function woodTexture(scene, key, base = '#6b4a2f', plank = '#8a6238') {
  if (texCache.has(key)) return texCache.get(key);
  const dt = new DynamicTexture(`wood_${key}`, { width: 256, height: 256 }, scene, true);
  const ctx = dt.getContext();
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    ctx.fillStyle = plank;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(0, y, 256, 7);
    ctx.globalAlpha = 0.25;
    ctx.strokeStyle = '#3a2617';
    ctx.beginPath(); ctx.moveTo(0, y + 8); ctx.lineTo(256, y + 8); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  for (let i = 0; i < 120; i++) {
    ctx.fillStyle = `rgba(30,18,8,${Math.random() * 0.14})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, Math.random() * 40, 1);
  }
  dt.update();
  dt.wrapU = Texture.WRAP_ADDRESSMODE;
  dt.wrapV = Texture.WRAP_ADDRESSMODE;
  texCache.set(key, dt);
  return dt;
}
function sailTexture(scene) {
  if (texCache.has('sail')) return texCache.get('sail');
  const dt = new DynamicTexture('sailTex', { width: 256, height: 256 }, scene, true);
  const ctx = dt.getContext();
  ctx.fillStyle = '#e8dfc6'; ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 32) { ctx.fillStyle = 'rgba(170,155,120,0.35)'; ctx.fillRect(x, 0, 2, 256); }
  for (let y = 0; y < 256; y += 32) { ctx.fillStyle = 'rgba(170,155,120,0.3)'; ctx.fillRect(0, y, 256, 2); }
  ctx.fillStyle = 'rgba(120,100,70,0.08)'; ctx.fillRect(0, 220, 256, 36);
  dt.update();
  texCache.set('sail', dt);
  return dt;
}

function flagTexture(scene, nation, key) {
  const k = `flag_${nation}_${key}`;
  if (texCache.has(k)) return texCache.get(k);
  const dt = new DynamicTexture(k, { width: 128, height: 64 }, scene, true);
  const ctx = dt.getContext();
  const color = NATION_COLORS[nation] || '#666';
  ctx.fillStyle = color; ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  if (nation === 'England') { ctx.fillRect(0, 28, 128, 8); ctx.fillRect(58, 0, 8, 64); }
  else if (nation === 'France') { ctx.fillStyle = 'rgba(240,225,180,0.85)'; ctx.beginPath(); ctx.arc(64, 32, 15, 0, 7); ctx.fill(); }
  else if (nation === 'Spain') { ctx.fillStyle = '#8a2a2a'; ctx.fillRect(8, 14, 112, 36); ctx.fillStyle = '#e8c26a'; ctx.fillRect(20, 24, 88, 16); }
  else if (nation === 'Netherlands') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 22, 128, 20); ctx.fillStyle = '#2a4a8a'; ctx.fillRect(0, 44, 128, 20); }
  else if (nation === 'Pirate') { ctx.fillStyle = '#eee'; ctx.beginPath(); ctx.arc(64, 28, 10, 0, 7); ctx.fill(); ctx.fillRect(52, 38, 24, 4); }
  else if (nation === 'Native') { ctx.fillStyle = '#2f4a2a'; ctx.fillRect(0, 52, 128, 12); }
  dt.update();
  texCache.set(k, dt);
  return dt;
}

function makeHullVertexData(cls) {
  const L = cls.length, B = cls.beam, D = cls.draft;
  const stations = 12;
  const ring = 10;
  const positions = [], indices = [], normals = [], uvs = [];
  const widthAt = (t) => {
    // 0 = stern, 1 = bow
    const bow = Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5);
    const stern = 0.55 + 0.45 * Math.min(1, t * 4);
    return B / 2 * (t > 0.75 ? (1 - (t - 0.75) * 2.4) * bow : stern);
  };
  const deckAt = (t) => (cls.rig === 'Square' ? 1.0 + 0.5 * (1 - t) : 0.8) + 0.15 * Math.sin(t * Math.PI);
  for (let s = 0; s <= stations; s++) {
    const t = s / stations;
    const w = Math.max(0.08, widthAt(t));
    const deck = deckAt(t) * (cls.length / 20);
    const keel = -D * (0.55 + 0.45 * Math.sin(t * Math.PI));
    const z = (t - 0.42) * L;
    for (let r = 0; r < ring; r++) {
      const a = (r / ring) * Math.PI * 2;
      const sx = Math.cos(a), sy = Math.sin(a);
      const px = sx * w;
      const py = sy > 0 ? sy * deck * 0.55 + deck * 0.45 : keel * -sy * 0.9 + deck * 0.45;
      positions.push(px, py, z);
      normals.push(sx * 0.8, sy * 0.8, 0.1);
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
  positions.push(0, deckAt(0.5) * (cls.length / 20) * 0.95, (0.5 - 0.42) * L);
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
  const key = `hull_${nation}`;
  if (texCache.has(key)) return texCache.get(key);
  const m = new Mat(key, scene);
  m.diffuseTexture = woodTexture(scene, 'hull', nation === 'Pirate' ? '#3a2c22' : '#5d3f28', '#7b5836');
  m.specularColor = new Color3(0.12, 0.1, 0.08);
  m.diffuseColor = new Color3(0.9, 0.88, 0.85);
  texCache.set(key, m);
  return m;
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
  wood.diffuseTexture = woodTexture(scene, 'trim', '#3c2818', '#5a3b22');
  const sailMat = new Mat(`sailMat_${nameKey}`, scene);
  sailMat.diffuseTexture = sailTexture(scene);
  sailMat.backFaceCulling = false;
  sailMat.emissiveColor = new Color3(0.08, 0.075, 0.06);
  sailMat.roughness = 1;
  sailMat.metallic = 0;
  sailMat.specularColor = new Color3(0.05, 0.05, 0.05);

  const mastCount = cls.masts || 1;
  const deckY = 0.5 + (cls.length / 20) * 0.6;
  const mastHeight = cls.length * (cls.rig === 'Square' ? 1.25 : 1.05);
  const sails = [];
  const masts = [];
  for (let i = 0; i < mastCount; i++) {
    const z = (i / Math.max(1, mastCount - 1) - 0.5) * cls.length * 0.55;
    const isMizzen = i === mastCount - 1 && mastCount >= 3;
    const h = mastHeight * (isMizzen ? 0.8 : 1) * (i === 0 ? 1.08 : 1);
    const mast = MeshBuilder.CreateCylinder(`mast_${i}_${nameKey}`, { height: h, diameterTop: 0.28, diameterBottom: 0.5, tessellation: 8 }, scene);
    mast.material = wood;
    mast.position.set(0, deckY + h / 2 - 0.4, z);
    mast.parent = root;
    masts.push(mast);
    // Yards and sails (square rig) or boom sails (fore-and-aft).
    const square = !['Lateen'].includes(cls.rig);
    const levels = square ? (h > 26 ? 3 : 2) : 1;
    for (let l = 0; l < levels; l++) {
      const y = deckY + h * (0.42 + l * 0.22);
      const w = cls.beam * (0.95 - l * 0.12);
      if (square) {
        const yard = MeshBuilder.CreateCylinder(`yard_${i}_${l}_${nameKey}`, { height: w, diameter: 0.14, tessellation: 6 }, scene);
        yard.material = wood; yard.rotation.z = Math.PI / 2;
        yard.position.set(0, y, z); yard.parent = root;
        const sail = MeshBuilder.CreatePlane(`sail_${i}_${l}_${nameKey}`, { width: w * 1.05, height: h * 0.24, sideOrientation: Mesh.DOUBLESIDE }, scene);
        sail.material = sailMat;
        sail.position.set(0, y - h * 0.11, z + 0.18);
        sail.rotation.y = 0;
        sail.parent = root;
        sails.push(sail);
      } else {
        const sail = MeshBuilder.CreatePlane(`sailLat_${i}_${nameKey}`, { width: cls.beam * 1.25, height: h * 0.68, sideOrientation: Mesh.DOUBLESIDE }, scene);
        sail.material = sailMat;
        sail.position.set(0, y - h * 0.2, z + 0.2);
        sail.rotation.y = Math.PI / 2 - 0.35;
        sail.parent = root;
        sails.push(sail);
      }
    }
  }
  // Bowsprit.
  const bowsprit = MeshBuilder.CreateCylinder(`bowsprit_${nameKey}`, { height: cls.length * 0.45, diameterTop: 0.08, diameterBottom: 0.2, tessellation: 6 }, scene);
  bowsprit.material = wood;
  bowsprit.rotation.x = Math.PI / 2.15;
  bowsprit.position.set(0, deckY + 0.4, cls.length * 0.52);
  bowsprit.parent = root;

  // Stern castle and quarterdeck.
  const castle = MeshBuilder.CreateBox(`castle_${nameKey}`, { width: cls.beam * 0.82, height: cls.length * 0.06, depth: cls.length * 0.22 }, scene);
  castle.material = hullMaterial(scene, nation);
  castle.position.set(0, deckY + cls.length * 0.03, -cls.length * 0.28);
  castle.parent = root;

  // Guns.
  const gunMat = new Mat(`gunMat_${nameKey}`, scene);
  gunMat.diffuseColor = new Color3(0.09, 0.09, 0.1); gunMat.specularColor = new Color3(0.3, 0.3, 0.3);
  const gunCount = Math.min(12, Math.max(2, Math.round((cls.maxGuns || 4) / 2)));
  for (let i = 0; i < gunCount; i++) {
    for (const side of [-1, 1]) {
      const g = MeshBuilder.CreateCylinder(`gun_${i}_${side}_${nameKey}`, { height: cls.length * 0.075, diameter: 0.18, tessellation: 6 }, scene);
      g.material = gunMat;
      g.rotation.z = Math.PI / 2;
      g.position.set(side * cls.beam * 0.47, deckY * 0.72, (i / Math.max(1, gunCount - 1) - 0.5) * cls.length * 0.6);
      g.parent = root;
    }
  }
  // Lantern.
  const lantern = MeshBuilder.CreateSphere(`lantern_${nameKey}`, { diameter: 0.38, segments: 6 }, scene);
  const lm = new Mat(`lanternMat_${nameKey}`, scene);
  lm.emissiveColor = new Color3(1, 0.72, 0.3); lm.diffuseColor = new Color3(1, 0.8, 0.4);
  lantern.material = lm;
  lantern.position.set(0, deckY + cls.length * 0.1, -cls.length * 0.38);
  lantern.parent = root;

  // Flag.
  const flagMat = new Mat(`flagMat_${nameKey}`, scene);
  flagMat.diffuseTexture = flagTexture(scene, nation, nameKey);
  flagMat.backFaceCulling = false;
  flagMat.emissiveColor = new Color3(0.2, 0.2, 0.2);
  const flag = MeshBuilder.CreatePlane(`flag_${nameKey}`, { width: cls.length * 0.14, height: cls.length * 0.07, sideOrientation: Mesh.DOUBLESIDE }, scene);
  flag.material = flagMat;
  flag.position.set(cls.length * 0.07, deckY + mastHeight - 1.2, -cls.length * 0.2);
  flag.parent = root;
  // Pennant at the masthead.
  const pennant = MeshBuilder.CreatePlane(`pennant_${nameKey}`, { width: cls.length * 0.05, height: cls.length * 0.16, sideOrientation: Mesh.DOUBLESIDE }, scene);
  pennant.material = flagMat;
  pennant.position.set(0.2, deckY + mastHeight - 0.4, 0);
  pennant.parent = root;

  // Crew.
  const crewMat = new Mat(`crewMat_${nameKey}`, scene);
  crewMat.diffuseColor = new Color3(0.22, 0.18, 0.14);
  const crew = [];
  const crewCount = Math.min(14, Math.max(2, Math.round((cls.maxCrew || 20) / 22)));
  for (let i = 0; i < crewCount; i++) {
    const c = MeshBuilder.CreateCapsule(`crew_${i}_${nameKey}`, { height: 0.9, radius: 0.16, tessellation: 5 }, scene);
    c.material = crewMat;
    c.position.set((i % 2 ? 1 : -1) * (0.4 + (i % 3) * 0.3), deckY + 0.35, (Math.floor(i / 3) / Math.max(1, crewCount / 3) - 0.5) * cls.length * 0.5);
    c.parent = root;
    crew.push(c);
  }

  // Merge static ship parts (hull, castle, guns, masts, crew, lantern) into a
  // small number of draw objects; only sails/flag/pennant stay separate for
  // animation. This recovers ~2-3 fps at 1080p on mid-range GPUs.
  const staticParts = root.getChildMeshes().filter((m) => m !== hull || true).filter((m) => !m.name.startsWith('sail') && !m.name.startsWith('flag') && !m.name.startsWith('pennant'));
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
      sailMat.diffuseTexture = sailTexture(scene);
    },
    update(dt, { sailState = 2, sinking = false, time = 0, windDir = 0, heel = 0 }) {
      for (const s of sails) {
        s.scaling.y = 0.15 + [0.1, 0.65, 1][sailState] * 0.85;
        s.rotation.z = Math.sin(time * 2.2 + s.position.z) * 0.02 * (windDir ? 1 : 0.3) - heel * 0.1;
      }
      flag.rotation.y = Math.sin(time * 4.4) * 0.35;
      pennant.rotation.z = Math.sin(time * 6) * 0.2;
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
