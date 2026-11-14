// Procedural 3D models: ships, characters, islands, ports, interiors, ruins.
// Everything is built from three.js primitives and shared procedural textures.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  woodTexture, deckTexture, sailTexture, stoneTexture, roofTexture, plasterTexture,
  thatchTexture, cobbleTexture, sandTexture, flagTexture, parchmentTexture,
} from './textures.js';
import { mulberry32, hashString } from '../core/rng.js';

const matCache = new Map();
function m(key, make) {
  if (!matCache.has(key)) matCache.set(key, make());
  return matCache.get(key);
}
export function materials() {
  return {
    hull: m('hull', () => new THREE.MeshStandardMaterial({ map: woodTexture(), color: 0x9a7550, roughness: 0.82, metalness: 0.02, side: THREE.DoubleSide })),
    hullDark: m('hullDark', () => new THREE.MeshStandardMaterial({ map: woodTexture(), color: 0x5a3c28, roughness: 0.88, side: THREE.DoubleSide })),
    deck: m('deck', () => new THREE.MeshStandardMaterial({ map: deckTexture(), color: 0xc0a070, roughness: 0.86, side: THREE.DoubleSide })),
    sail: m('sail', () => new THREE.MeshStandardMaterial({ map: sailTexture(), color: 0xf0e8d2, roughness: 0.92, side: THREE.DoubleSide, transparent: true, opacity: 0.97 })),
    sailFurled: m('sailFurled', () => new THREE.MeshStandardMaterial({ color: 0xd8cbb0, roughness: 0.95 })),
    mast: m('mast', () => new THREE.MeshStandardMaterial({ map: woodTexture(), color: 0x6b4a2f, roughness: 0.8 })),
    rope: m('rope', () => new THREE.LineBasicMaterial({ color: 0x2a2018, transparent: true, opacity: 0.75 })),
    iron: m('iron', () => new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: 0.45, metalness: 0.85 })),
    gold: m('gold', () => new THREE.MeshStandardMaterial({ color: 0xd4a843, roughness: 0.3, metalness: 0.9 })),
    stone: m('stone', () => new THREE.MeshStandardMaterial({ map: stoneTexture(), color: 0xd0c4a8, roughness: 0.92 })),
    stoneDark: m('stoneDark', () => new THREE.MeshStandardMaterial({ map: stoneTexture('#8f8570'), color: 0x9a9078, roughness: 0.95 })),
    plaster: m('plaster', () => new THREE.MeshStandardMaterial({ map: plasterTexture(), color: 0xe6d8ba, roughness: 0.9 })),
    plasterPink: m('plasterPink', () => new THREE.MeshStandardMaterial({ map: plasterTexture('#d9a68a'), color: 0xd9a68a, roughness: 0.9 })),
    plasterBlue: m('plasterBlue', () => new THREE.MeshStandardMaterial({ map: plasterTexture('#a8c0c8'), color: 0xa8c0c8, roughness: 0.9 })),
    plasterYellow: m('plasterYellow', () => new THREE.MeshStandardMaterial({ map: plasterTexture('#e0c878'), color: 0xe0c878, roughness: 0.9 })),
    roof: m('roof', () => new THREE.MeshStandardMaterial({ map: roofTexture('spanish'), roughness: 0.9 })),
    roofDark: m('roofDark', () => new THREE.MeshStandardMaterial({ map: roofTexture('english'), roughness: 0.9 })),
    roofDutch: m('roofDutch', () => new THREE.MeshStandardMaterial({ map: roofTexture('dutch'), roughness: 0.9 })),
    thatch: m('thatch', () => new THREE.MeshStandardMaterial({ map: thatchTexture(), roughness: 1 })),
    cobble: m('cobble', () => new THREE.MeshStandardMaterial({ map: cobbleTexture(), roughness: 0.95 })),
    sand: m('sand', () => new THREE.MeshStandardMaterial({ map: sandTexture(), color: 0xe0cc9a, roughness: 1 })),
    grass: m('grass', () => new THREE.MeshStandardMaterial({ color: 0x54743c, roughness: 1 })),
    rock: m('rock', () => new THREE.MeshStandardMaterial({ color: 0x6a6558, roughness: 1, flatShading: true })),
    palmTrunk: m('palmTrunk', () => new THREE.MeshStandardMaterial({ color: 0x6e5235, roughness: 1 })),
    palmLeaf: m('palmLeaf', () => new THREE.MeshStandardMaterial({ color: 0x3f6b34, roughness: 0.9, side: THREE.DoubleSide })),
    glass: m('glass', () => new THREE.MeshStandardMaterial({ color: 0x2a3a44, roughness: 0.15, metalness: 0.4, emissive: 0x1a2a30, emissiveIntensity: 0.4 })),
    window: m('window', () => new THREE.MeshStandardMaterial({ color: 0x1b262c, roughness: 0.2, metalness: 0.2, emissive: 0xffc871, emissiveIntensity: 0.0 })),
    clothRed: m('clothRed', () => new THREE.MeshStandardMaterial({ color: 0x8e2f34, roughness: 0.9 })),
    clothBlue: m('clothBlue', () => new THREE.MeshStandardMaterial({ color: 0x2f4a78, roughness: 0.9 })),
    clothGreen: m('clothGreen', () => new THREE.MeshStandardMaterial({ color: 0x3f6b45, roughness: 0.9 })),
    clothCream: m('clothCream', () => new THREE.MeshStandardMaterial({ color: 0xd8c9a8, roughness: 0.95 })),
    skin: m('skin', () => new THREE.MeshStandardMaterial({ color: 0xc9966a, roughness: 0.8 })),
    skinDark: m('skinDark', () => new THREE.MeshStandardMaterial({ color: 0x8a5a3a, roughness: 0.8 })),
    hair: m('hair', () => new THREE.MeshStandardMaterial({ color: 0x2a1b12, roughness: 0.9 })),
    leather: m('leather', () => new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 0.75 })),
    steel: m('steel', () => new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.25, metalness: 0.95 })),
    lantern: m('lantern', () => new THREE.MeshStandardMaterial({ color: 0xffd08a, emissive: 0xffa040, emissiveIntensity: 2.2 })),
    jade: m('jade', () => new THREE.MeshStandardMaterial({ color: 0x2f6b4a, roughness: 0.4, metalness: 0.1 })),
    gunport: m('gunport', () => new THREE.MeshBasicMaterial({ color: 0x0a0806 })),
  };
}
export function buildMaterials() { return materials(); }

// Merge every static mesh under a root by material, transforming geometry into
// root space. This cuts hundreds of draw calls per town/ship down to a handful.
export function mergeStaticMeshes(root, { skip = [] } = {}) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map();
  const remove = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || skip.includes(o) || o.userData.noMerge) return;
    if (Array.isArray(o.material) || !o.material || !o.geometry?.attributes?.position) return;
    const sig = Object.keys(o.geometry.attributes).sort().join(',') + '|' + (o.geometry.index ? 'i' : 'n');
    const key = o.material.uuid + '|' + sig;
    if (!groups.has(key)) groups.set(key, { material: o.material, geos: [], cast: false, receive: false });
    const g = o.geometry.clone();
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    g.applyMatrix4(m);
    const entry = groups.get(key);
    entry.geos.push(g);
    entry.cast = entry.cast || o.castShadow;
    entry.receive = entry.receive || o.receiveShadow;
    remove.push(o);
  });
  for (const o of remove) o.parent?.remove(o);
  for (const { material, geos, cast, receive } of groups.values()) {
    if (!geos.length) continue;
    try {
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = cast; mesh.receiveShadow = receive;
      mesh.userData.merged = true;
      root.add(mesh);
    } catch (e) { console.warn('merge failed', e); }
  }
  return root;
}

// ---------------------------------------------------------------- ships
function hullWidthProfile(t, bowSharp = 1) {
  const base = Math.pow(Math.sin(Math.PI * Math.min(1, 0.055 + t * 0.945)), 0.42);
  const bowTaper = 1 - Math.pow(t, 7) * 0.72 * bowSharp;
  const sternTaper = 1 - Math.pow(1 - t, 8) * 0.18;
  return Math.max(0.08, base * bowTaper * sternTaper);
}
function hullGeometry(L, B, D) {
  const sections = 18;
  const ringFrac = [[-1, 0.72], [-1, 0.12], [-0.84, -D * 0.38], [-0.36, -D * 0.86], [0, -D], [0.36, -D * 0.86], [0.84, -D * 0.38], [1, 0.12], [1, 0.72]];
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let s = 0; s <= sections; s++) {
    const t = s / sections;
    const z = L * 0.5 - t * L;
    const w = (B / 2) * hullWidthProfile(t);
    for (let r = 0; r < ringFrac.length; r++) {
      const [xf, y] = ringFrac[r];
      positions.push(xf * w, y, z);
      uvs.push(t * 4, (r / ringFrac.length) * 2);
    }
  }
  const N = ringFrac.length;
  for (let s = 0; s < sections; s++) {
    for (let r = 0; r < N - 1; r++) {
      const a = s * N + r, b = a + 1, c = (s + 1) * N + r, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  // End caps
  const startCenter = positions.length / 3;
  positions.push(0, 0.2, L * 0.5); uvs.push(0, 0);
  const endCenter = positions.length / 3;
  positions.push(0, 0.2, -L * 0.5); uvs.push(1, 0);
  for (let r = 0; r < N - 1; r++) {
    indices.push(startCenter, r, r + 1);
    const base = sections * N;
    indices.push(endCenter, base + r + 1, base + r);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
function loftedDeck(L, B, y = 0.62, taper = 0.9) {
  const sections = 18;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let s = 0; s <= sections; s++) {
    const t = s / sections;
    const z = L * 0.5 - t * L;
    const w = (B / 2) * hullWidthProfile(t) * taper;
    positions.push(-w, y, z, w, y, z);
    uvs.push(0, t * 4, 1, t * 4);
  }
  for (let s = 0; s < sections; s++) {
    const a = s * 2, b = a + 1, c = a + 2, d = a + 3;
    indices.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
function triangleSail(w, h, mat) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0); shape.lineTo(w, 0); shape.lineTo(0, h); shape.lineTo(0, 0);
  const geo = new THREE.ShapeGeometry(shape, 8);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}
function squareSail(w, h, mat, billow = 0.12) {
  const geo = new THREE.PlaneGeometry(w, h, 8, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    pos.setZ(i, Math.cos((x / w) * Math.PI) * -0.5 * billow * w + Math.sin((y / h + 0.5) * Math.PI) * billow * 0.2);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}
function crewFigure(mat, skinMat, scale = 1) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * scale, 0.22 * scale, 0.85 * scale, 6), mat);
  body.position.y = 0.85 * scale;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14 * scale, 8, 6), skinMat);
  head.position.y = 1.42 * scale;
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.2 * scale, 0.16 * scale, 6), mat);
  hat.position.y = 1.56 * scale;
  g.add(body, head, hat);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  return g;
}
export function buildCrewInstances(count, navy, mats) {
  const bodyGeo = new THREE.CylinderGeometry(0.15, 0.2, 0.8, 5);
  bodyGeo.translate(0, 0.4, 0);
  const headGeo = new THREE.SphereGeometry(0.14, 6, 5);
  headGeo.translate(0, 1.0, 0);
  const merged = mergeGeometries([bodyGeo, headGeo]);
  const mat = new THREE.MeshStandardMaterial({ color: navy ? 0x33455c : 0x6a5a48, roughness: 0.9 });
  const inst = new THREE.InstancedMesh(merged, mat, count);
  inst.castShadow = true;
  inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const colors = [0x33455c, 0x6a5a48, 0x8a3a32, 0x3f5a45, 0x5a4a6a, 0x8a7a5a];
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) c.setHex(colors[i % colors.length]), inst.setColorAt(i, c);
  return inst;
}
export function buildShipModel(def, opts = {}) {
  const mats = materials();
  const group = new THREE.Group();
  const L = def.length, B = def.beam, D = def.draft;
  const hull = new THREE.Mesh(hullGeometry(L, B, D), mats.hull);
  hull.castShadow = true; hull.receiveShadow = true;
  group.add(hull);
  const deck = new THREE.Mesh(loftedDeck(L, B, 0.68, 0.96), mats.deck);
  deck.receiveShadow = true;
  group.add(deck);
  // Rails
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.TorusGeometry(L * 0.32, 0.055, 4, 12, Math.PI), mats.hullDark);
    rail.rotation.x = Math.PI / 2; rail.rotation.z = Math.PI / 2;
    rail.position.set(side * B * 0.36, 0.72, 0);
    rail.scale.z = 0.35;
    group.add(rail);
  }
  // Stern castle / quarterdeck
  if (L > 18) {
    const q = new THREE.Mesh(new THREE.BoxGeometry(B * 0.66, 0.7, L * 0.22), mats.hullDark);
    q.position.set(0, 0.95, L * 0.31);
    q.castShadow = true; group.add(q);
    const qd = new THREE.Mesh(new THREE.BoxGeometry(B * 0.7, 0.08, L * 0.24), mats.deck);
    qd.position.set(0, 1.33, L * 0.31); group.add(qd);
    // stern windows
    for (let i = -1; i <= 1; i++) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.4), mats.glass);
      win.position.set(i * B * 0.2, 1.0, L * 0.5 + 0.02);
      group.add(win);
    }
  }
  if (L > 26) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(B * 0.6, 0.45, L * 0.16), mats.hullDark);
    f.position.set(0, 0.86, -L * 0.4); f.castShadow = true; group.add(f);
  }
  // Gunports + cannons
  const gunCount = Math.min(16, Math.floor(def.maxGuns / 2));
  for (let i = 0; i < gunCount; i++) {
    for (const side of [-1, 1]) {
      const z = -L * 0.22 + (i / Math.max(1, gunCount - 1)) * L * 0.42;
      const port = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3), mats.gunport);
      port.position.set(side * (B * 0.49), 0.18, z);
      port.rotation.y = side * Math.PI / 2;
      group.add(port);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.55, 6), mats.iron);
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(side * (B * 0.5 + 0.2), 0.18, z);
      group.add(barrel);
    }
  }
  // Masts / rig
  const mastCount = def.masts || 2;
  const mastZ = mastCount === 1 ? [0] : mastCount === 2 ? [L * 0.15, -L * 0.2] : [L * 0.22, 0, -L * 0.24];
  const mastH = Math.max(6, L * 0.7);
  const sails = [];
  const rigLines = [];
  const mastGroups = [];
  for (let i = 0; i < mastCount; i++) {
    const mg = new THREE.Group();
    const h = mastH * (i === 1 ? 1.12 : 1);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.17, h, 6), mats.mast);
    mast.position.y = h / 2 + 0.7;
    mg.add(mast);
    // crow's nest
    const nest = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.22, 8, 1, true), mats.hullDark);
    nest.position.y = h * 0.82 + 0.7; mg.add(nest);
    const rig = def.rig || 'Square';
    if (rig === 'Square' || rig === 'Brig' || rig === 'Snow' || rig === 'Barque' || rig === 'Brigantine') {
      const yards = 2;
      for (let yrd = 0; yrd < yards; yrd++) {
        const yh = h * (0.55 + yrd * 0.27) + 0.7;
        const w = B * (1.1 - yrd * 0.2) * (i === 0 ? 1.1 : 1);
        const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, w, 5), mats.mast);
        yard.rotation.z = Math.PI / 2;
        yard.position.set(0, yh, 0);
        mg.add(yard);
        const sail = squareSail(w * 0.92, h * 0.24, mats.sail, 0.16);
        sail.userData.noMerge = true;
        sail.position.set(0, yh - h * 0.12, -0.18);
        sail.rotation.y = 0;
        mg.add(sail);
        sails.push(sail);
        // yard rigging
        for (const s of [-1, 1]) {
          rigLines.push(new THREE.Vector3(0, yh, 0), new THREE.Vector3(s * B * 0.42, 0.75, L * 0.1));
        }
      }
    } else {
      // Lateen / Bermuda / Sloop: triangular main + jib
      const sail = triangleSail(B * 0.85, h * 0.65, mats.sail);
      sail.userData.noMerge = true;
      sail.position.set(0, 1.2, 0);
      sail.rotation.y = Math.PI / 2;
      mg.add(sail);
      sails.push(sail);
      const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, h * 0.62, 5), mats.mast);
      boom.position.set(0, 1.2 + h * 0.3, B * 0.42);
      boom.rotation.x = Math.PI / 2; mg.add(boom);
      if (i === 0) {
        const jib = triangleSail(B * 0.55, h * 0.42, mats.sail);
        jib.userData.noMerge = true;
        jib.position.set(0, 1.2, -B * 0.35);
        jib.rotation.y = -Math.PI / 2;
        mg.add(jib); sails.push(jib);
      }
    }
    mg.position.z = mastZ[i];
    group.add(mg);
    mastGroups.push(mg);
    // stays
    rigLines.push(new THREE.Vector3(0, h + 0.7, mastZ[i]), new THREE.Vector3(0, 0.9, -L * 0.5));
    rigLines.push(new THREE.Vector3(0, h + 0.7, mastZ[i]), new THREE.Vector3(0, 0.9, L * 0.48));
    for (const s of [-1, 1]) rigLines.push(new THREE.Vector3(0, h * 0.55, mastZ[i]), new THREE.Vector3(s * B * 0.46, 0.8, mastZ[i]));
  }
  if (rigLines.length) {
    const lineGeo = new THREE.BufferGeometry().setFromPoints(rigLines);
    const lines = new THREE.LineSegments(lineGeo, mats.rope);
    group.add(lines);
  }
  // Flags
  const flags = [];
  const flagMat = new THREE.MeshStandardMaterial({ map: flagTexture(opts.nation || 'Pirate'), side: THREE.DoubleSide, roughness: 0.9 });
  const flagGeo = new THREE.PlaneGeometry(1.6, 0.9, 8, 4);
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.position.set(0, mastH * 0.95 + 2.0, L * 0.46);
  flag.userData.phase = 0;
  flag.userData.noMerge = true;
  group.add(flag); flags.push(flag);
  const jack = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5, 6, 3), flagMat);
  jack.position.set(0, mastH * 0.75 + 1.2, -L * 0.47);
  jack.userData.phase = 1.7;
  jack.userData.noMerge = true;
  group.add(jack); flags.push(jack);
  // Figurehead
  if (L > 20) {
    const fig = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), mats.gold);
    fig.position.set(0, 0.55, -L * 0.51);
    group.add(fig);
  }
  // Lanterns
  for (const s of [-1, 1]) {
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 5), mats.lantern);
    lantern.position.set(s * B * 0.3, 1.5, L * 0.43);
    group.add(lantern);
  }
  // Crew
  const crewCount = Math.min(28, Math.max(4, Math.round((def.maxCrew || 20) / 8)));
  const crew = buildCrewInstances(crewCount, opts.navy, mats);
  const rng = mulberry32(hashString(def.id));
  const crewData = [];
  for (let i = 0; i < crewCount; i++) {
    crewData.push({
      x: (rng() - 0.5) * B * 0.6, z: (rng() - 0.5) * L * 0.6,
      phase: rng() * Math.PI * 2, scale: 0.85 + rng() * 0.25,
    });
  }
  group.add(crew);
  group.userData = { def, sails, flags, crew, crewData, mastGroups, mats, hull, damage: 0, sailSetting: 1 };
  hull.userData.noMerge = true;
  // Lights must not be merged away; they are not meshes, but keep the lantern lights.
  mergeStaticMeshes(group);
  group.scale.setScalar(opts.scale || 1);
  return group;
}
export function updateShipModel(model, dt, time, state = {}) {
  const ud = model.userData;
  if (!ud) return;
  const sailSetting = state.sailSetting ?? 1;
  ud.sailSetting += ((sailSetting) - ud.sailSetting) * Math.min(1, dt * 2);
  for (const s of ud.sails) {
    s.visible = ud.sailSetting > 0.06;
    s.scale.y = 0.15 + ud.sailSetting * 0.85;
    if (state.flutter) s.rotation.x = Math.sin(time * 4 + s.position.y) * 0.02 * state.flutter;
  }
  for (const f of ud.flags) {
    const pos = f.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      pos.setZ(i, Math.sin(x * 3 + time * 6 + (f.userData.phase || 0)) * 0.1 * (x + 1));
    }
    pos.needsUpdate = true;
    f.rotation.y = Math.sin(time * 1.3) * 0.08;
  }
  if (ud.crew) {
    const dummy = new THREE.Object3D();
    for (let i = 0; i < ud.crewData.length; i++) {
      const c = ud.crewData[i];
      dummy.position.set(c.x + Math.sin(time * 0.4 + c.phase) * 0.05, 0.72 + Math.sin(time * 2 + c.phase) * 0.03, c.z);
      dummy.rotation.y = c.phase + Math.sin(time * 0.3 + c.phase) * 0.2;
      dummy.scale.setScalar(c.scale * (state.crewRatio ?? 1));
      dummy.updateMatrix();
      ud.crew.setMatrixAt(i, dummy.matrix);
    }
    ud.crew.instanceMatrix.needsUpdate = true;
  }
  // Damage tinting
  const hullPct = state.hullPct ?? 1;
  if (ud.hull) {
    ud.hull.material = hullPct < 0.35 ? ud.mats.hullDark : ud.mats.hull;
    ud.hull.rotation.z = hullPct < 0.2 ? Math.sin(time * 2) * 0.02 : 0;
  }
}

// ---------------------------------------------------------------- characters
export function buildCharacter(opts = {}) {
  const mats = materials();
  const skin = opts.skinDark ? mats.skinDark : mats.skin;
  const coat = opts.coat === 'red' ? mats.clothRed : opts.coat === 'blue' ? mats.clothBlue : opts.coat === 'green' ? mats.clothGreen : mats.clothCream;
  const g = new THREE.Group();
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.24, 0.62, 8), coat);
  torso.position.y = 1.1; torso.castShadow = true; g.add(torso);
  const hips = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.18, 8), mats.leather);
  hips.position.y = 0.8; g.add(hips);
  const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.78, 6), mats.leather);
  legL.position.set(-0.1, 0.4, 0); legL.castShadow = true; g.add(legL);
  const legR = legL.clone(); legR.position.x = 0.1; g.add(legR);
  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.6, 6), coat);
  armL.position.set(-0.28, 1.13, 0); armL.castShadow = true; g.add(armL);
  const armR = armL.clone(); armR.position.x = 0.28; g.add(armR);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8), skin);
  head.position.y = 1.58; head.castShadow = true; g.add(head);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.13, 3), opts.pirateHat ? mats.hullDark : mats.hair);
  hat.position.y = 1.72; hat.rotation.y = Math.PI / 6; g.add(hat);
  if (opts.dress) {
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.0, 12, 1, true), coat);
    skirt.position.y = 0.55; g.add(skirt);
    torso.visible = true;
    hat.visible = false;
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), mats.hair);
    hair.position.y = 1.62; hair.scale.set(1, 1.1, 1); g.add(hair);
  }
  if (opts.sword) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.85, 0.012), mats.steel);
    blade.position.set(0, 0.35, 0);
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 5), mats.gold);
    hilt.position.y = -0.1;
    const sword = new THREE.Group(); sword.add(blade, hilt);
    sword.rotation.z = 0.4;
    sword.position.set(0.3, 1.05, 0.1);
    g.add(sword);
    g.userData.sword = sword;
  }
  g.userData = { ...g.userData, armL, armR, legL, legR, head, torso, hat, skirt: g.children.find((c) => c.geometry?.type === 'ConeGeometry' && c !== hat) };
  if (opts.static) { mergeStaticMeshes(g); g.userData.static = true; }
  g.scale.setScalar(opts.scale || 1);
  return g;
}
export function animateCharacter(char, dt, time, opts = {}) {
  const ud = char.userData;
  if (!ud || ud.static) return;
  const speed = opts.speed ?? 0;
  const t = time * (6 + speed * 4);
  if (ud.legL) { ud.legL.rotation.x = Math.sin(t) * 0.5 * Math.min(1, speed); ud.legR.rotation.x = -Math.sin(t) * 0.5 * Math.min(1, speed); }
  if (ud.armL) { ud.armL.rotation.x = -Math.sin(t) * 0.4 * Math.min(1, speed); ud.armR.rotation.x = Math.sin(t) * 0.4 * Math.min(1, speed); }
  if (opts.combat) {
    const phase = opts.phase || 'idle';
    if (ud.armR) {
      if (phase === 'windup') ud.armR.rotation.x = -2.2;
      else if (phase === 'strike') ud.armR.rotation.x = 0.9;
      else ud.armR.rotation.x = -0.5;
    }
  }
  char.position.y = opts.baseY ?? char.position.y;
}

// ---------------------------------------------------------------- islands & towns
export function buildIsland(port, opts = {}) {
  const rng = mulberry32(hashString(port.id + 'island'));
  const rx = port.island?.rx || 300, rz = port.island?.rz || 220;
  const height = (port.island?.height || 12);
  const rings = 26, seg = 48;
  const positions = [], colors = [], indices = [], uvs = [];
  const c = new THREE.Color();
  for (let r = 0; r <= rings; r++) {
    const rT = r / rings;
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      const wob = 1 + Math.sin(a * 3 + rng() * 0.4) * 0.08 + Math.sin(a * 7) * 0.04;
      const x = Math.cos(a) * rx * rT * wob;
      const z = Math.sin(a) * rz * rT * wob;
      let y = islandHeightAt(port, x, z);
      positions.push(x, y, z);
      uvs.push(x * 0.02, z * 0.02);
      if (y < 0.6) c.setHex(0xe0c894);
      else if (y < 2.9) c.setHex(0xcdbb82);
      else if (y < height * 0.55) c.setHex(0x6b8f4c);
      else c.setHex(0x557a3a);
      colors.push(c.r, c.g, c.b);
    }
  }
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < seg; s++) {
      const a = r * (seg + 1) + s, b = a + 1, cc = a + seg + 1, d = cc + 1;
      indices.push(a, cc, b, b, cc, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.add(mesh);
  // Trees
  const treeCount = opts.detail === false ? 0 : 10 + Math.floor(rng() * 14);
  for (let i = 0; i < treeCount; i++) {
    const a = rng() * Math.PI * 2, rr = 0.25 + rng() * 0.5;
    const x = Math.cos(a) * rx * rr, z = Math.sin(a) * rz * rr;
    const y = islandHeightAt(port, x, z);
    if (y < 1) continue;
    group.add(buildPalm(x, y, z, 0.7 + rng() * 0.6));
  }
  // Rocks on beach
  for (let i = 0; i < 5; i++) {
    const a = rng() * Math.PI * 2;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2 + rng() * 2.2, 0), materials().rock);
    rock.position.set(Math.cos(a) * rx * 0.88, 0.2, Math.sin(a) * rz * 0.88);
    rock.scale.y = 0.6; group.add(rock);
  }
  group.userData.island = { rx, rz, height, portId: port.id };
  mergeStaticMeshes(group);
  return group;
}
export function islandHeightAt(port, x, z) {
  const rx = port.island?.rx || 300, rz = port.island?.rz || 220;
  const r = Math.hypot(x / rx, z / rz);
  if (r > 0.94) return -3;
  const height = port.island?.height || 12;
  const land = Math.pow(Math.max(0, 1 - r / 0.9), 0.8);
  let h = land * height + Math.sin(x * 0.03) * land * 1.5 + Math.sin(z * 0.04) * land * 0.8;
  // A flat harbour shelf on the southern side where the town and dock stand.
  const shelf = Math.max(0, Math.min(1, Math.min((78 - Math.abs(x)) / 26, (z + 52) / 24, (108 - z) / 22)));
  h = h * (1 - shelf) + 2.5 * shelf;
  return Math.max(-3, h);
}
export function buildPalm(x, y, z, scale = 1) {
  const mats = materials();
  const g = new THREE.Group();
  const h = 4.5 * scale;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.26, h, 6), mats.palmTrunk);
  trunk.position.y = h / 2; trunk.rotation.z = (Math.random() - 0.5) * 0.25; trunk.castShadow = true;
  g.add(trunk);
  for (let i = 0; i < 7; i++) {
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(3.2 * scale, 0.7 * scale, 4, 1), mats.palmLeaf);
    leaf.position.y = h * 0.98;
    leaf.rotation.y = (i / 7) * Math.PI * 2;
    leaf.rotation.z = -0.4;
    leaf.translateX(1.2 * scale);
    leaf.castShadow = true;
    g.add(leaf);
  }
  g.position.set(x, y, z);
  return g;
}
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
function prismRoof(w, d, h, mat, x = 0, y = 0, z = 0) {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0); shape.lineTo(w / 2, 0); shape.lineTo(0, h); shape.lineTo(-w / 2, 0);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  geo.translate(0, 0, -d / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
function windowMesh(w, h) {
  const mats = materials();
  const g = new THREE.Group();
  const frame = box(w + 0.12, h + 0.12, 0.08, mats.hullDark);
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mats.window);
  pane.position.z = 0.05;
  g.add(frame, pane);
  return g;
}
export function buildHouse(style = 'spanish', w = 7, h = 4, d = 6, opts = {}) {
  const mats = materials();
  const g = new THREE.Group();
  const wallMat = style === 'spanish' ? (opts.color === 'pink' ? mats.plasterPink : opts.color === 'blue' ? mats.plasterBlue : mats.plaster)
    : style === 'dutch' ? mats.plasterBlue : style === 'english' ? mats.plaster : mats.plaster;
  const walls = box(w, h, d, wallMat, 0, h / 2, 0);
  g.add(walls);
  if (style === 'native') {
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.8, h * 0.7, 8), mats.thatch);
    roof.position.y = h + h * 0.3; roof.castShadow = true; g.add(roof);
    return g;
  }
  if (style === 'dutch') {
    // stepped gable
    const gable = new THREE.Mesh(new THREE.ShapeGeometry((() => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h * 0.2); s.lineTo(w * 0.3, h * 0.2); s.lineTo(w * 0.3, h * 0.4); s.lineTo(w * 0.12, h * 0.4); s.lineTo(w * 0.12, h * 0.6); s.lineTo(-w * 0.12, h * 0.6); s.lineTo(-w * 0.12, h * 0.4); s.lineTo(-w * 0.3, h * 0.4); s.lineTo(-w * 0.3, h * 0.2); s.lineTo(-w / 2, h * 0.2); s.lineTo(-w / 2, 0); return s; })()), wallMat);
    gable.position.set(0, h, d / 2 + 0.01); g.add(gable);
    const roof = prismRoof(w, d, h * 0.45, mats.roofDutch, 0, h, 0); roof.rotation.y = Math.PI / 2; g.add(roof);
  } else {
    const roof = prismRoof(w + 0.6, d + 0.6, style === 'spanish' ? h * 0.35 : h * 0.55, style === 'english' ? mats.roofDark : mats.roof, 0, h, 0);
    roof.rotation.y = Math.PI / 2;
    g.add(roof);
  }
  // Door
  const door = box(1.1, 2.0, 0.1, mats.hullDark, 0, 1.0, d / 2 + 0.03);
  g.add(door);
  // Windows
  const count = Math.max(1, Math.floor(w / 3));
  for (let i = 0; i < count; i++) {
    const win = windowMesh(0.7, 1.0);
    win.position.set(-w * 0.3 + i * (w * 0.6 / Math.max(1, count - 1 || 1)), h * 0.6, d / 2 + 0.05);
    g.add(win);
  }
  for (let i = 0; i < count; i++) {
    const win = windowMesh(0.7, 1.0);
    win.position.set(-w * 0.3 + i * (w * 0.6 / Math.max(1, count - 1 || 1)), h * 0.6, -d / 2 - 0.05);
    win.rotation.y = Math.PI;
    g.add(win);
  }
  if (style === 'spanish') {
    // Balcony
    const balc = box(w * 0.5, 0.12, 0.8, mats.hullDark, 0, h * 0.62, d / 2 + 0.4);
    g.add(balc);
    for (let i = 0; i < 5; i++) {
      const bar = box(0.05, 0.5, 0.05, mats.iron, -w * 0.22 + i * w * 0.11, h * 0.62 + 0.25, d / 2 + 0.75);
      g.add(bar);
    }
  }
  g.userData = { w, h, d };
  return g;
}
export function buildTavern(style) {
  const mats = materials();
  const g = new THREE.Group();
  const building = buildHouse(style, 9, 4.5, 8, { color: 'pink' });
  g.add(building);
  // Sign
  const sign = box(1.6, 1.0, 0.1, mats.hullDark, 4.0, 3.0, 4.2);
  g.add(sign);
  const bracket = box(0.08, 0.08, 1.2, mats.iron, 3.3, 3.5, 4.0);
  g.add(bracket);
  // Barrels
  for (let i = 0; i < 3; i++) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.8, 8), mats.hullDark);
    barrel.position.set(4.4 + i * 0.8, 0.4, 3.2);
    g.add(barrel);
  }
  return g;
}
export function buildMarket() {
  const mats = materials();
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const stall = new THREE.Group();
    const table = box(2.4, 0.2, 1.0, mats.deck, 0, 0.9, 0);
    stall.add(table);
    for (const s of [-1, 1]) {
      const post = box(0.08, 2.4, 0.08, mats.mast, s * 1.1, 1.2, -0.4);
      stall.add(post);
    }
    const canopy = box(2.6, 0.08, 1.4, [mats.clothRed, mats.clothCream, mats.clothBlue, mats.clothGreen][i], 0, 2.4, 0);
    canopy.rotation.z = 0.04;
    stall.add(canopy);
    // produce
    for (let j = 0; j < 6; j++) {
      const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.09, 5, 4), j % 2 ? mats.roof : mats.grass);
      fruit.position.set(-0.9 + j * 0.35, 1.03, 0.1);
      stall.add(fruit);
    }
    stall.position.set(-2 + i * 3.2, 0, 0);
    g.add(stall);
  }
  return g;
}
export function buildChurch(style) {
  const mats = materials();
  const g = new THREE.Group();
  const nave = box(8, 6, 14, mats.stone, 0, 3, 0);
  g.add(nave);
  const roof = prismRoof(8.4, 14, 4, mats.roof, 0, 6, 0);
  roof.rotation.y = Math.PI / 2; g.add(roof);
  const tower = box(3, 10, 3, mats.stone, 0, 5, -8);
  g.add(tower);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(2.2, 4, 4), mats.roofDark);
  spire.position.set(0, 12, -8); spire.rotation.y = Math.PI / 4; g.add(spire);
  const cross = box(0.12, 1.2, 0.12, mats.gold, 0, 14.6, -8);
  const cross2 = box(0.7, 0.12, 0.12, mats.gold, 0, 14.9, -8);
  g.add(cross, cross2);
  // Arched door
  const door = box(1.6, 2.8, 0.1, mats.hullDark, 0, 1.4, 7.05);
  g.add(door);
  const rose = new THREE.Mesh(new THREE.CircleGeometry(0.7, 12), mats.window);
  rose.position.set(0, 4.4, 7.06); g.add(rose);
  g.rotation.y = 0;
  return g;
}
export function buildFort(level = 2) {
  const mats = materials();
  const g = new THREE.Group();
  const base = box(16, 5, 12, mats.stoneDark, 0, 2.5, 0);
  g.add(base);
  const parapet = box(17, 0.8, 13, mats.stone, 0, 5.4, 0);
  g.add(parapet);
  const crenels = 10;
  for (let i = 0; i < crenels; i++) {
    const c = box(1.0, 0.8, 0.6, mats.stone, -8 + i * 1.75, 6.1, 6.2);
    g.add(c);
    const c2 = box(1.0, 0.8, 0.6, mats.stone, -8 + i * 1.75, 6.1, -6.2);
    g.add(c2);
  }
  for (let i = 0; i < level * 2; i++) {
    const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 1.2, 6), mats.iron);
    cannon.rotation.x = Math.PI / 2;
    cannon.position.set(-5 + i * 2, 5.8, 6.0);
    g.add(cannon);
  }
  const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 6, 5), mats.mast);
  flagPole.position.set(6, 8, 0); g.add(flagPole);
  return g;
}
export function buildDock(length = 18) {
  const mats = materials();
  const g = new THREE.Group();
  const deck = box(3.2, 0.2, length, mats.deck, 0, 1.0, length / 2);
  g.add(deck);
  for (let i = 0; i < Math.floor(length / 3); i++) {
    for (const s of [-1, 1]) {
      const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.2, 6), mats.mast);
      pile.position.set(s * 1.4, -0.5, i * 3 + 1.5);
      g.add(pile);
    }
  }
  return g;
}
export function buildShipwright() {
  const mats = materials();
  const g = new THREE.Group();
  const shed = buildHouse('english', 10, 5, 8);
  g.add(shed);
  const frame = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.08, 4, 8, Math.PI), mats.mast);
    rib.rotation.z = Math.PI; rib.position.set(-2 + i * 0.8, 1.6, -7);
    frame.add(rib);
  }
  g.add(frame);
  const crane = box(0.2, 7, 0.2, mats.mast, 4, 3.5, -7);
  g.add(crane);
  const arm = box(5, 0.2, 0.2, mats.mast, 1.6, 7, -7);
  g.add(arm);
  return g;
}
export function buildGovernorHouse() {
  const mats = materials();
  const g = new THREE.Group();
  const b = buildHouse('spanish', 14, 7, 10, { color: 'blue' });
  g.add(b);
  // colonnade
  for (let i = 0; i < 5; i++) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 4, 8), mats.stone);
    col.position.set(-5 + i * 2.5, 2, 6.2);
    g.add(col);
  }
  const awning = box(12, 0.3, 3, mats.roof, 0, 4.2, 6.0);
  g.add(awning);
  const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 5, 5), mats.mast);
  flagPole.position.set(0, 9.5, 0); g.add(flagPole);
  return g;
}
export function buildTown(port, opts = {}) {
  const style = port.style || 'spanish';
  const mats = materials();
  const town = new THREE.Group();
  const interactables = [];
  const npcs = [];
  const rng = mulberry32(hashString(port.id + 'town'));
  // Quay / plaza ground
  const cobbleMap = mats.cobble.map.clone();
  cobbleMap.needsUpdate = true;
  cobbleMap.repeat.set(30, 30);
  const plazaMat = new THREE.MeshStandardMaterial({ map: cobbleMap, color: 0xb8b2a2, roughness: 0.95 });
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(46, 48), plazaMat);
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.22; plaza.receiveShadow = true;
  town.add(plaza);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(10, 60), plazaMat);
  road.rotation.x = -Math.PI / 2; road.position.set(0, 0.23, -20); road.receiveShadow = true;
  town.add(road);
  // Buildings around plaza. Villages, missions, havens and colonial ports each
  // get their own set of institutions.
  const isVillage = port.type === 'village';
  const isMission = port.type === 'mission';
  const isHaven = !!port.isHaven || port.type === 'haven';
  let buildings;
  if (isVillage) {
    buildings = [
      { id: 'elder', build: () => buildHouse('native', 7, 3.4, 7), x: 14, z: -8, label: 'Village Elder', type: 'governor' },
      { id: 'market', build: () => buildMarket(), x: -12, z: 0, label: 'Trading Post', type: 'market' },
      { id: 'tavern', build: () => buildHouse('native', 8, 3, 6), x: -22, z: 16, label: 'Long House', type: 'tavern' },
    ];
  } else if (isMission) {
    buildings = [
      { id: 'church', build: () => buildChurch(style), x: 0, z: -22, label: 'Mission Church', type: 'church' },
      { id: 'governor', build: () => buildHouse('spanish', 9, 4, 8), x: 18, z: -10, label: 'Father Superior', type: 'governor' },
      { id: 'market', build: () => buildMarket(), x: -14, z: 2, label: 'Mission Store', type: 'market' },
    ];
  } else if (isHaven) {
    buildings = [
      { id: 'tavern', build: () => buildTavern(style), x: -18, z: -4, label: 'Pirate Tavern', type: 'tavern' },
      { id: 'market', build: () => buildMarket(), x: 16, z: 0, label: 'Black Market', type: 'market' },
      { id: 'shipwright', build: () => buildShipwright(), x: -26, z: 16, label: 'Careening Yard', type: 'shipwright' },
    ];
    for (let i = 0; i < 4; i++) {
      const shack = buildHouse(style === 'haven' ? 'native' : style, 4.5, 2.4, 4.5);
      shack.position.set(-12 + i * 7, 0.2, 22 + (i % 2) * 4);
      town.add(shack);
    }
  } else {
    buildings = [
      { id: 'tavern', build: () => buildTavern(style), x: -18, z: -6, label: 'Tavern', type: 'tavern' },
      { id: 'market', build: () => buildMarket(), x: 14, z: -2, label: 'Market', type: 'market' },
      { id: 'shipwright', build: () => buildShipwright(), x: -26, z: 14, label: 'Shipwright', type: 'shipwright' },
      { id: 'governor', build: () => buildGovernorHouse(), x: 20, z: -18, label: "Governor's House", type: 'governor' },
      { id: 'church', build: () => buildChurch(style), x: 0, z: -26, label: 'Church', type: 'church' },
    ];
  }
  if (port.defense >= 3 && !isVillage) {
    const fort = buildFort(port.defense);
    fort.position.set(-34, 8, -30);
    town.add(fort);
  }
  for (const b of buildings) {
    const model = b.build();
    model.position.set(b.x, 0.22, b.z);
    model.rotation.y = Math.atan2(-b.x, -b.z) + Math.PI;
    town.add(model);
    interactables.push({ id: b.id, type: b.type, label: b.label, position: new THREE.Vector3(b.x, 1.2, b.z + 5), radius: 4.5 });
  }
  // Docks
  const dock = buildDock(22);
  dock.position.set(0, 0, 34);
  town.add(dock);
  interactables.push({ id: 'dock', type: 'dock', label: 'Return to your ship', position: new THREE.Vector3(0, 1.4, 52), radius: 4.5 });
  // Market extras
  for (let i = 0; i < 3; i++) {
    const crate = box(0.8, 0.8, 0.8, mats.deck, 10 + i * 1.2, 0.6, 6);
    town.add(crate);
  }
  // Palms around plaza
  for (let i = 0; i < 9; i++) {
    const a = rng() * Math.PI * 2, r = 30 + rng() * 14;
    town.add(buildPalm(Math.cos(a) * r, 0.2, Math.sin(a) * r, 0.8 + rng() * 0.4));
  }
  // Merge all static town geometry before adding animated people.
  mergeStaticMeshes(town);
  // NPCs
  const npcTypes = [
    { id: 'tavern_keeper', label: 'Tavern Keeper', pos: [-18, -1], coat: 'red' },
    { id: 'merchant', label: 'Merchant', pos: [14, 1], coat: 'green' },
    { id: 'shipwright_npc', label: 'Shipwright', pos: [-24, 16], coat: 'blue' },
    { id: 'governor_npc', label: 'Governor', pos: [20, -13], coat: 'blue' },
    { id: 'townsfolk', label: 'Townsfolk', pos: [4, 8], coat: 'cream' },
    { id: 'guard', label: 'Guard', pos: [-6, 12], coat: 'red' },
    { id: 'daughter_npc', label: port.daughterId ? "Governor's Daughter" : 'Lady', pos: [24, -10], coat: 'cream', dress: true },
  ];
  if (port.daughterId) npcTypes[6].label = `Lady ${port.daughterId.charAt(0).toUpperCase() + port.daughterId.slice(1)}`;
  for (const n of npcTypes) {
    const char = buildCharacter({ coat: n.coat, dress: n.dress, sword: n.id === 'guard', pirateHat: n.id === 'guard', static: true });
    char.position.set(n.pos[0], 0.22, n.pos[1]);
    char.rotation.y = rng() * Math.PI * 2;
    town.add(char);
    npcs.push({ ...n, model: char, phase: rng() * 10 });
    interactables.push({ id: n.id, type: n.id, label: n.label, position: new THREE.Vector3(n.pos[0], 1.2, n.pos[1]), radius: 2.4 });
  }
  // Ship anchored offshore
  return { group: town, interactables, npcs, plaza };
}

// ---------------------------------------------------------------- interiors
export function buildTavernInterior() {
  const mats = materials();
  const g = new THREE.Group();
  const floor = box(14, 0.2, 12, mats.deck, 0, 0, 0); g.add(floor);
  const wallMat = mats.plasterPink;
  g.add(box(14, 5, 0.3, wallMat, 0, 2.5, -6));
  g.add(box(14, 5, 0.3, wallMat, 0, 2.5, 6));
  g.add(box(0.3, 5, 12, wallMat, -7, 2.5, 0));
  g.add(box(0.3, 5, 12, wallMat, 7, 2.5, 0));
  const ceiling = box(14, 0.2, 12, mats.hullDark, 0, 5, 0); g.add(ceiling);
  // bar
  const bar = box(8, 1.1, 1.0, mats.deck, 0, 0.55, -4); g.add(bar);
  for (let i = 0; i < 5; i++) {
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.28, 0.8, 8), mats.hullDark);
    stool.position.set(-3 + i * 1.5, 0.4, -2.6); g.add(stool);
  }
  // tables
  for (let i = 0; i < 3; i++) {
    const table = box(1.6, 0.15, 1.0, mats.deck, -4 + i * 4, 0.9, 1.5); g.add(table);
    for (const dx of [-0.7, 0.7]) { const leg = box(0.1, 0.9, 1.0, mats.hullDark, -4 + i * 4 + dx, 0.45, 1.5); g.add(leg); }
  }
  for (const x of [-4, 0, 4]) {
    const candle = new THREE.PointLight(0xffb060, 1.2, 9);
    candle.position.set(x, 2.8, 0); g.add(candle);
  }
  // bottles
  for (let i = 0; i < 12; i++) {
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.35, 6), i % 3 ? mats.clothGreen : mats.hullDark);
    bottle.position.set(-3 + i * 0.55, 1.3, -3.8); g.add(bottle);
  }
  const door = box(1.6, 3.0, 0.1, mats.hullDark, 0, 1.5, 6.05); g.add(door);
  return g;
}
export function buildBallroom() {
  const mats = materials();
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.CircleGeometry(13, 40), new THREE.MeshStandardMaterial({ color: 0x9a7a52, roughness: 0.35, metalness: 0.1 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const danceRing = new THREE.Mesh(new THREE.RingGeometry(5, 6.2, 48), new THREE.MeshStandardMaterial({ color: 0xcaa96a, roughness: 0.3, metalness: 0.3 }));
  danceRing.rotation.x = -Math.PI / 2; danceRing.position.y = 0.02; g.add(danceRing);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 10, 10), mats.plaster);
    col.position.set(Math.cos(a) * 12, 5, Math.sin(a) * 12); g.add(col);
    const base = box(1.4, 0.4, 1.4, mats.stone, Math.cos(a) * 12, 0.2, Math.sin(a) * 12); g.add(base);
  }
  // walls with mirrors/windows
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const wall = box(9, 10, 0.4, mats.plasterBlue, Math.cos(a) * 14, 5, Math.sin(a) * 14);
    wall.rotation.y = -a + Math.PI / 2; g.add(wall);
    if (i % 2 === 0) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 4.2), new THREE.MeshStandardMaterial({ color: 0x101820, emissive: 0x3a5a70, emissiveIntensity: 0.6 }));
      win.position.set(Math.cos(a) * 13.7, 5.4, Math.sin(a) * 13.7);
      win.rotation.y = -a - Math.PI / 2; g.add(win);
    }
  }
  // chandelier
  const chand = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.1, 6, 24), mats.gold);
  ring.rotation.x = Math.PI / 2; chand.add(ring);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.35, 5), mats.clothCream);
    candle.position.set(Math.cos(a) * 1.6, 0.2, Math.sin(a) * 1.6); chand.add(candle);
    const light = new THREE.PointLight(0xffc070, 0.7, 18);
    light.position.set(Math.cos(a) * 1.6, 0.4, Math.sin(a) * 1.6); chand.add(light);
  }
  chand.position.y = 7; g.add(chand);
  // musicians corner
  for (let i = 0; i < 3; i++) {
    const mus = buildCharacter({ coat: i % 2 ? 'blue' : 'red' });
    mus.position.set(-8 + i * 1.4, 0.1, -9); mus.rotation.y = 0.4;
    g.add(mus);
  }
  // long table and punch bowl
  const table = box(14, 0.25, 1.4, mats.deck, 0, 1.0, 8); g.add(table);
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 8), mats.gold);
  bowl.position.set(0, 1.4, 8); g.add(bowl);
  g.userData = { chandelier: chand };
  return g;
}
export function buildDuelDeck(shipDef) {
  // Deck arena used for boarding actions: a simplified clear deck with rails.
  const mats = materials();
  const g = new THREE.Group();
  const L = shipDef.length * 0.8, B = shipDef.beam;
  const floor = box(B, 0.2, L, mats.deck, 0, 0, 0); floor.receiveShadow = true; g.add(floor);
  for (const s of [-1, 1]) {
    g.add(box(0.2, 1.0, L, mats.hullDark, s * B / 2, 0.5, 0));
    g.add(box(B, 0.9, 0.2, mats.hullDark, 0, 0.45, s * L / 2));
  }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 9, 8), mats.mast);
  mast.position.set(0, 4.5, 0); g.add(mast);
  const mast2 = mast.clone(); mast2.position.z = L * 0.3; g.add(mast2);
  // crates and barrels for cover
  for (let i = 0; i < 5; i++) {
    const crate = box(0.9, 0.9, 0.9, mats.deck, (i % 2 ? 1 : -1) * B * 0.3, 0.55, -L * 0.3 + i * L * 0.13);
    g.add(crate);
  }
  const lantern = new THREE.PointLight(0xffb060, 2, 20); lantern.position.set(0, 3.5, 0); g.add(lantern);
  return g;
}
export function buildLostCity(city) {
  const mats = materials();
  const g = new THREE.Group();
  // plaza
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(28, 24), new THREE.MeshStandardMaterial({ color: 0x9a9370, roughness: 1 }));
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.05; plaza.receiveShadow = true; g.add(plaza);
  // stepped pyramid
  const steps = 9;
  for (let i = 0; i < steps; i++) {
    const w = 26 - i * 2.4;
    const h = 1.6;
    const step = box(w, h, w, i % 2 ? mats.stone : mats.stoneDark, 0, 0.5 + i * h, -8);
    g.add(step);
  }
  const temple = box(6, 3.5, 6, mats.stoneDark, 0, steps * 1.6 + 1.4, -8);
  g.add(temple);
  const doorGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.4), new THREE.MeshStandardMaterial({ color: 0xffa040, emissive: 0xff8a20, emissiveIntensity: 1.4 }));
  doorGlow.position.set(0, steps * 1.6 + 1.2, -4.98); g.add(doorGlow);
  // stairs
  for (let i = 0; i < steps * 2; i++) {
    const st = box(4, 0.9, 1.0, mats.stone, 0, 0.45 + i * 0.75, 5.5 - i * 0.65);
    g.add(st);
  }
  // statues
  for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      const statue = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.0, 4.5, 8), mats.stoneDark);
      statue.position.set(side * 10, 2.3, 4 + i * 7); g.add(statue);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.8, 8, 6), mats.stone);
      head.position.set(side * 10, 4.9, 4 + i * 7); g.add(head);
    }
  }
  // braziers
  for (const side of [-1, 1]) {
    const brazier = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.3, 1.2, 8), mats.iron);
    brazier.position.set(side * 7, 0.7, 12); g.add(brazier);
    const light = new THREE.PointLight(0xff9040, 5, 22); light.position.set(side * 7, 1.8, 12); g.add(light);
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.3, 6, 5), mats.lantern);
    flame.position.set(side * 7, 1.7, 12); g.add(flame);
  }
  // jungle ring
  const rng = mulberry32(hashString(city.id));
  for (let i = 0; i < 24; i++) {
    const a = rng() * Math.PI * 2;
    const r = 30 + rng() * 26;
    if (Math.abs(Math.sin(a)) < 0.15) continue;
    const tree = buildPalm(Math.cos(a) * r, 0.1, Math.sin(a) * r, 0.9 + rng() * 0.8);
    tree.scale.y = 1.3;
    g.add(tree);
  }
  // treasure altar
  const altar = box(2.4, 1.2, 2.4, mats.stone, 0, 0.7, -1.5);
  g.add(altar);
  const chest = new THREE.Group();
  const chestBase = box(1.3, 0.8, 0.8, mats.hullDark, 0, 0.4, 0);
  const chestLid = box(1.3, 0.35, 0.8, mats.gold, 0, 0.9, 0);
  chest.add(chestBase, chestLid);
  chest.position.set(0, 1.3, -1.5);
  g.add(chest);
  const treasureLight = new THREE.PointLight(0xffd080, 4, 18);
  treasureLight.position.set(0, 2.5, -1.5); g.add(treasureLight);
  g.userData = { city, chest, altar, spawn: new THREE.Vector3(0, 0.1, 20) };
  return g;
}

// ---------------------------------------------------------------- props
export function buildBarrel(x, y, z) {
  const mats = materials();
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.9, 10), mats.hullDark);
  b.position.set(x, y + 0.45, z);
  for (const yy of [-0.3, 0, 0.3]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.03, 4, 10), mats.iron);
    band.rotation.x = Math.PI / 2; band.position.set(x, y + 0.45 + yy, z); b.add(band);
  }
  b.castShadow = true;
  return b;
}
export function buildCrate(x, y, z, s = 0.8) {
  const c = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), materials().deck);
  c.position.set(x, y + s / 2, z); c.castShadow = true;
  return c;
}
export function buildLanternPost() {
  const mats = materials();
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.2, 6), mats.iron);
  post.position.y = 1.6; g.add(post);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.45, 0.35), mats.lantern);
  lamp.position.y = 3.3; g.add(lamp);
  const light = new THREE.PointLight(0xffb060, 2.2, 14); light.position.y = 3.3; g.add(light);
  return g;
}
export function makeNameSprite(text, color = '#e8c26a') {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 96);
  ctx.font = '600 40px Georgia, serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,.55)';
  ctx.fillText(text, 258, 50);
  ctx.fillStyle = color;
  ctx.fillText(text, 256, 48);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false });
  const s = new THREE.Sprite(mat);
  s.scale.set(9, 1.7, 1);
  return s;
}
