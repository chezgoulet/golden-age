import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  NullEngine, Scene, TransformNode, Vector3, Quaternion, Matrix, StandardMaterial, VertexBuffer, MeshBuilder, Mesh,
} from '@babylonjs/core';
import {
  ROLE_CFG, roleConfig, buildRiggedRegalia, buildRiggedHeadwear,
} from '../src/render/character.js';

const ROOT = process.cwd();

// Rest-pose bone positions of the 65-bone Quaternius rig in rig-root space
// (root faces +Z after the model's 180-degree facing correction).
const REST = {
  pelvis: [0, 0.958, -0.014],
  spine_02: [0, 1.178, -0.006],
  spine_03: [0, 1.311, -0.007],
  neck_01: [0, 1.52, -0.041],
  Head: [0, 1.6, -0.017],
  clavicle_l: [0.019, 1.472, 0.034],
  clavicle_r: [-0.019, 1.472, 0.034],
  upperarm_l: [0.184, 1.425, -0.055],
  upperarm_r: [-0.184, 1.425, -0.055],
  lowerarm_l: [0.466, 1.425, -0.068],
  lowerarm_r: [-0.466, 1.425, -0.068],
  hand_l: [0.735, 1.425, -0.037],
  hand_r: [-0.735, 1.425, -0.037],
};

// Hanging arm joint positions from the idle clip (after the facing flip).
// Torso shells that wrap the torso hide/enclose these.
const IDLE_ARM_POINTS = {
  male: [
    [0.169, 1.33, -0.006], [0.275, 1.075, -0.068], [0.322, 0.822, 0.015],
    [-0.165, 1.338, -0.117], [-0.225, 1.096, -0.25], [-0.294, 0.844, -0.176],
  ],
  female: [
    [0.132, 1.314, -0.006], [0.222, 1.091, -0.053], [0.258, 0.893, 0.014],
    [-0.128, 1.32, -0.092], [-0.18, 1.108, -0.203], [-0.235, 0.912, -0.142],
  ],
};

function glbJson(file) {
  const buf = fs.readFileSync(file);
  expect(buf.toString('ascii', 0, 4)).toBe('glTF');
  const chunkLen = buf.readUInt32LE(12);
  return JSON.parse(buf.toString('utf8', 20, 20 + chunkLen));
}

function makeFakeRig(scene, uid, cfg) {
  const gMats = {};
  for (const key of ['coat', 'trim', 'hat', 'leather', 'darkLeather', 'linen', 'steel', 'gold', 'hair', 'dress']) {
    const m = new StandardMaterial(`${key}_${uid}`, scene);
    gMats[key] = m;
  }
  const attachedTo = new Map();
  const restPos = (name) => {
    const r = REST[name] || [0, 1, 0];
    return new Vector3(r[0], r[1], r[2]);
  };
  // Keep nodes in rig-root rest space (the test inspects rest-pose geometry).
  const attachToBone = (node, boneName, posRoot, quatRoot = Quaternion.Identity(), scaleRoot = 1) => {
    node.parent = null;
    if (!node.rotationQuaternion) node.rotationQuaternion = Quaternion.Identity();
    node.scaling.setAll(scaleRoot);
    node.position.copyFrom(posRoot);
    node.rotationQuaternion.copyFrom(quatRoot || Quaternion.Identity());
    node.computeWorldMatrix(true);
    attachedTo.set(node, boneName);
    return true;
  };
  const addMesh = (mesh, parent, p = null, r = null) => {
    if (p) mesh.position.set(p[0], p[1], p[2]);
    if (r) mesh.rotation.set(r[0], r[1], r[2]);
    mesh.parent = parent;
    mesh.metadata = { ...(mesh.metadata || {}), gear: true };
    return mesh;
  };
  const hatNode = new TransformNode(`hat_${uid}`, scene);
  const headRest = restPos('Head');
  return {
    uid, cfg, minimal: false, kind: 'test', gMats, restPos, attachToBone, addMesh, hatNode, headRest, attachedTo,
  };
}

function worldGeometry(mesh) {
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
  const idx = mesh.getIndices();
  if (!pos || !idx) return null;
  const wm = mesh.computeWorldMatrix(true);
  const verts = [];
  for (let i = 0; i < pos.length; i += 3) {
    const v = Vector3.TransformCoordinates(new Vector3(pos[i], pos[i + 1], pos[i + 2]), wm);
    verts.push(v);
  }
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const v of verts) {
    min.minimizeInPlace(v);
    max.maximizeInPlace(v);
  }
  // Deduplicate coincident faces (double-sided builders duplicate reversed
  // triangles; ray parity needs one surface per geometric face).
  const seen = new Set();
  const tris = [];
  const key = (v) => `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`;
  for (let i = 0; i < idx.length; i += 3) {
    const a = verts[idx[i]], b = verts[idx[i + 1]], c = verts[idx[i + 2]];
    const k = [key(a), key(b), key(c)].sort().join('|');
    if (seen.has(k)) continue;
    seen.add(k);
    tris.push([a, b, c]);
  }
  return { verts, tris, min, max, wm };
}

// Ray/triangle parity test for a point inside a garment mesh. An open shell
// cannot contain a point in every direction; a closed coat/gown shell does.
const RAY_DIRS = [
  [1, 0.13, 0.07], [-1, 0.09, 0.11], [0.08, 0.17, 1], [0.11, -0.12, -1],
  [0.7, 0.8, 0.2], [-0.6, 0.75, -0.35], [0.55, -0.7, 0.45], [-0.65, -0.6, -0.3],
].map((d) => new Vector3(d[0], d[1], d[2]).normalize());

function rayHitsTriangle(origin, dir, a, b, c) {
  const EPS = 1e-6;
  const e1 = b.subtract(a), e2 = c.subtract(a);
  const p = Vector3.Cross(dir, e2);
  const det = Vector3.Dot(e1, p);
  if (Math.abs(det) < EPS) return false;
  const inv = 1 / det;
  const tvec = origin.subtract(a);
  const u = Vector3.Dot(tvec, p) * inv;
  if (u < 0 || u > 1) return false;
  const q = Vector3.Cross(tvec, e1);
  const v = Vector3.Dot(dir, q) * inv;
  if (v < 0 || u + v > 1) return false;
  const t = Vector3.Dot(e2, q) * inv;
  return t > 1e-4;
}

function enclosedByMesh(point, geom) {
  const m = 0.015;
  if (point.x < geom.min.x - m || point.x > geom.max.x + m ||
      point.y < geom.min.y - m || point.y > geom.max.y + m ||
      point.z < geom.min.z - m || point.z > geom.max.z + m) return false;
  let allOdd = true;
  for (const dir of RAY_DIRS) {
    let hits = 0;
    for (const [a, b, c] of geom.tris) {
      if (rayHitsTriangle(point, dir, a, b, c)) hits++;
    }
    if (hits % 2 === 0) { allOdd = false; break; }
  }
  return allOdd;
}

function torsoRingCoverage(geom, slices = [1.32, 1.20, 1.02]) {
  // Cross-section angular coverage around the vertical torso axis at several
  // heights. A closed cylinder/sphere coat shell forms a near-complete ring
  // (small max angular gap); open/cutaway panels leave a large gap.
  let worstMinGap = 360, maxR = 0;
  for (const ySlice of slices) {
    const pts = [];
    const addPt = (a, b) => {
      const da = a.y - ySlice, db = b.y - ySlice;
      if ((da < 0 && db < 0) || (da > 0 && db > 0) || Math.abs(da - db) < 1e-9) return;
      const t = da / (da - db);
      pts.push([a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t]);
    };
    for (const [a, b, c] of geom.tris) {
      addPt(a, b); addPt(b, c); addPt(c, a);
    }
    if (pts.length < 6) continue;
    const angles = [];
    for (const [x, z] of pts) {
      const r = Math.hypot(x, z + 0.006);
      if (r > maxR) maxR = r;
      if (r >= 0.04) angles.push(Math.atan2(z + 0.006, x));
    }
    if (angles.length < 6) continue;
    angles.sort((a, b) => a - b);
    let maxGap = angles[0] + Math.PI * 2 - angles[angles.length - 1];
    for (let i = 1; i < angles.length; i++) maxGap = Math.max(maxGap, angles[i] - angles[i - 1]);
    const gapDeg = maxGap * 180 / Math.PI;
    worstMinGap = Math.min(worstMinGap, gapDeg);
  }
  return { maxGapDeg: worstMinGap, maxR };
}

describe('rigged character period garments keep the body and arms visible', () => {
  let engine, scene;
  afterAll(() => { try { scene?.dispose(); engine?.dispose(); } catch { /* ignore */ } });

  function inspectRole(kind, female) {
    if (!engine) { engine = new NullEngine(); scene = new Scene(engine); }
    const cfg = roleConfig(kind, female);
    const rig = makeFakeRig(scene, `t_${kind}_${female ? 'f' : 'm'}`, cfg);
    const start = scene.meshes.length;
    buildRiggedRegalia(scene, rig);
    const created = scene.meshes.slice(start);
    const garments = [];
    for (const mesh of created) {
      if (!mesh.getTotalVertices || !mesh.getTotalVertices()) continue;
      const meta = mesh.metadata || {};
      const name = mesh.name || '';
      // Sleeves/cuffs are meant to wrap the arms; everything else must stay
      // clear of the hanging arm corridor and must not form a closed shell.
      if (meta.armBone || /sleeve|cuff/i.test(name)) continue;
      const geom = worldGeometry(mesh);
      if (!geom) continue;
      garments.push({ mesh, geom });
    }
    return { cfg, rig, garments };
  }

  it('has no closed torso shell enclosing the hanging arms for any role', () => {
    for (const kind of Object.keys(ROLE_CFG)) {
      for (const female of [undefined, true]) {
        const { cfg, garments } = inspectRole(kind, female);
        const armPts = (cfg.female ? IDLE_ARM_POINTS.female : IDLE_ARM_POINTS.male).map((p) => new Vector3(...p));
        for (const { mesh, geom } of garments) {
          const cov = torsoRingCoverage(geom);
          const accessory = /waist|belt|buckle|necklace|collar/i.test(mesh.name || '');
          if (!accessory && cov.maxR > 0.14 && cov.maxGapDeg < 359) {
            expect(cov.maxGapDeg, `${kind}${female ? ':f' : ''} ${mesh.name} wraps the torso (max angular gap ${cov.maxGapDeg.toFixed(0)}deg)`).toBeGreaterThanOrEqual(55);
          }
          for (const p of armPts) {
            expect(enclosedByMesh(p, geom), `${kind}${female ? ':f' : ''} ${mesh.name} encloses the arm at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`).toBe(false);
          }
        }
        // A coat/robe/gown role must actually build visible open garment panels.
        if ((cfg.regalia || []).some((r) => ['coat', 'robe', 'gown', 'sash', 'apron'].includes(r))) {
          expect(garments.length, `${kind} garments`).toBeGreaterThan(0);
          expect(garments.some((g) => g.mesh.metadata?.openShell), `${kind} has open garment panels`).toBe(true);
        }
      }
    }
  });

  it('detector would catch a closed cylinder or shoulder-sphere coat shell', () => {
    if (!engine) { engine = new NullEngine(); scene = new Scene(engine); }
    const shell = MeshBuilder.CreateCylinder('regressionCoatShell', {
      height: 0.62, diameterTop: 0.36, diameterBottom: 0.45, tessellation: 12, sideOrientation: Mesh.DOUBLESIDE,
    }, scene);
    shell.position.set(0, 1.19, 0);
    const geom = worldGeometry(shell);
    const cov = torsoRingCoverage(geom);
    expect(cov.maxGapDeg).toBeLessThan(40);
    expect(cov.maxR).toBeGreaterThan(0.155);
    const armPt = new Vector3(...IDLE_ARM_POINTS.male[0]);
    expect(enclosedByMesh(armPt, geom)).toBe(true);
    shell.dispose(false, false);
  });

  it('attaches coat sleeves and cuffs to the arm bones instead of a torso shell', () => {
    const { rig } = inspectRole('captain', undefined);
    const start = scene.meshes.length;
    const cfg = roleConfig('captain');
    const r2 = makeFakeRig(scene, 'sleeve_check', cfg);
    buildRiggedRegalia(scene, r2);
    const created = scene.meshes.slice(start);
    const armMeshes = created.filter((m) => m.metadata?.armBone);
    expect(armMeshes.length).toBeGreaterThanOrEqual(6);
    for (const m of armMeshes) expect(['l', 'r'].some((s) => m.metadata.armBone.endsWith(`_${s}`))).toBe(true);
    expect(rig).toBeTruthy();
  });

  it('sits bandanas, caps and hats on the head instead of floating above it', () => {
    if (!engine) { engine = new NullEngine(); scene = new Scene(engine); }
    const cfg = roleConfig('pirate');
    const rig = makeFakeRig(scene, 'hat_check', cfg);
    const headPts = REST.Head;
    const seen = new Set();
    const widths = { bandana: 0.32, wrap: 0.32, cap: 0.34, tricorn: 0.72, bicorne: 0.86, straw: 0.68, fancy: 0.5, feather: 0.42, priest: 0.36, ragged: 0.42 };
    for (const kind of Object.keys(ROLE_CFG)) {
      const rc = roleConfig(kind);
      const ht = rc.hat;
      if (!ht || seen.has(ht)) continue;
      seen.add(ht);
      const r = makeFakeRig(scene, `hat_${ht}`, rc);
      const start = scene.meshes.length;
      const hatNode = buildRiggedHeadwear(scene, {
        uid: r.uid, cfg: rc, hatType: ht, minimal: false, gMats: r.gMats,
        attachToBone: r.attachToBone, addMesh: r.addMesh, headRest: r.headRest,
      });
      expect(hatNode, ht).toBeTruthy();
      expect(r.attachedTo.get(hatNode), `${ht} attached to Head`).toBe('Head');
      const hatMeshes = scene.meshes.slice(start).filter((m) => m.getTotalVertices() && m.getTotalVertices());
      expect(hatMeshes.length, ht).toBeGreaterThan(0);
      let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
      for (const m of hatMeshes) {
        m.computeWorldMatrix(true);
        const g = worldGeometry(m);
        minY = Math.min(minY, g.min.y); maxY = Math.max(maxY, g.max.y);
        minX = Math.min(minX, g.min.x); maxX = Math.max(maxX, g.max.x);
      }
      const width = maxX - minX;
      expect(width, `${ht} width ${width.toFixed(2)}`).toBeLessThanOrEqual(widths[ht] || 0.75);
      // The lowest edge must reach down to the head/hair zone (not hover above).
      expect(minY, `${ht} sits too high (min y ${minY.toFixed(2)})`).toBeLessThanOrEqual(headPts[1] + 0.24);
      expect(maxY, `${ht} missing crown`).toBeGreaterThan(headPts[1] + 0.10);
      // Bandana/wrap torus must be snug to the head, not a halo wider than it.
      const band = hatMeshes.find((m) => /bandana|headband/i.test(m.name));
      if (band) {
        const g = worldGeometry(band);
        expect(g.max.x - g.min.x, `${ht} band width`).toBeLessThanOrEqual(0.31);
        expect(g.max.y - g.min.y, `${ht} band sits flat on brow`).toBeLessThanOrEqual(0.12);
      }
    }
  });
});

describe('Quaternius outfit GLBs include heads and visible hands', () => {
  it('every joined outfit carries skin/eye/hair primitives and reaches head height', () => {
    const dir = path.join(ROOT, 'public/assets/quaternius/characters/outfits');
    for (const outfit of ['Male_Peasant', 'Female_Peasant', 'Male_Ranger', 'Female_Ranger']) {
      const j = glbJson(path.join(dir, `${outfit}.glb`));
      const mats = (j.materials || []).map((m) => m.name).join('|');
      expect(mats, outfit).toMatch(/Superhero/);
      expect(mats, outfit).toMatch(/Eyes/);
      expect(mats, outfit).toMatch(/Hair/);
      let top = -Infinity, maxAbsX = 0;
      for (const mesh of j.meshes || []) {
        for (const prim of mesh.primitives || []) {
          const acc = j.accessors[prim.attributes.POSITION];
          top = Math.max(top, acc.max[1]);
          maxAbsX = Math.max(maxAbsX, Math.abs(acc.max[0]), Math.abs(acc.min[0]));
        }
      }
      expect(top, `${outfit} head height`).toBeGreaterThan(1.70);
      expect(maxAbsX, `${outfit} hand span`).toBeGreaterThan(0.60);
    }
    expect(fs.existsSync(path.join(ROOT, 'public/assets/quaternius/licenses/UniversalBaseCharacters_License_Standard.txt'))).toBe(true);
    expect(fs.readFileSync(path.join(ROOT, 'CREDITS.md'), 'utf8')).toContain('Universal Base Characters');
  });
});
