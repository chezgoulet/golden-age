// The seamless sea: islands, port silhouettes, player and AI ships, cannon
// projectiles, floating loot, wakes, weather and the third-person sea camera.
import * as THREE from 'three';
import { PORT_DEFS, PORT_LIST, SHIP_DEFS, NATIONS, LOST_CITIES, DAUGHTERS } from '../game/data.js';
import { buildShipModel, updateShipModel, buildIsland, buildTown, buildLostCity, buildBarrel, buildCrate, makeNameSprite, materials } from '../render/models.js';
import { clamp, damp, lerp, wrapAngle } from '../core/rng.js';
import { bus } from '../core/events.js';

const KM = 1000;
const SHIP_VIS_RANGE = 3000;
const PORT_VIS_RANGE = 26000;

export class Seascape {
  constructor(scene, game) {
    this.scene = scene;
    this.game = game;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.portMeshes = new Map();
    this.farIslands = new Map();
    this.aiMeshes = new Map();
    this.projectiles = [];
    this.effects = [];
    this.pickups = [];
    this.treasureMarkers = [];
    this.cityMeshes = new Map();
    this.playerModel = null;
    this.playerShip = null;
    this._lastSync = 0;
    this._wakeTimer = 0;
    this._buildQueue = [];
    this.muzzleLight = new THREE.PointLight(0xffb060, 0, 60);
    scene.add(this.muzzleLight);
    this._initFarIslands();
    this._initLostCities();
  }
  _initFarIslands() {
    const mats = materials();
    for (const port of PORT_LIST) {
      const g = new THREE.Group();
      const rx = port.island.rx, rz = port.island.rz;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.15, 1, 10), new THREE.MeshStandardMaterial({ color: 0x4f6a3d, roughness: 1 }));
      base.scale.set(rx * 1.1, port.island.height * 0.45, rz * 1.1);
      base.position.y = port.island.height * 0.1;
      g.add(base);
      const beach = new THREE.Mesh(new THREE.CylinderGeometry(1.16, 1.24, 0.6, 12), mats.sand);
      beach.scale.set(rx, 1, rz);
      beach.position.y = 0.1;
      g.add(beach);
      g.position.set(port.coords.x * KM, 0.2, port.coords.z * KM);
      g.visible = false;
      this.group.add(g);
      this.farIslands.set(port.id, g);
    }
  }
  _initLostCities() {
    for (const city of LOST_CITIES) {
      const marker = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.RingGeometry(30, 38, 32), new THREE.MeshBasicMaterial({ color: 0xe8c26a, transparent: true, opacity: 0.25, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      marker.add(ring);
      marker.position.set(city.coords.x * KM, 1.5, city.coords.z * KM);
      marker.visible = false;
      this.group.add(marker);
      this.cityMeshes.set(city.id, { marker, ruins: null });
    }
  }
  setPlayerShip(runtime) {
    if (this.playerModel) { this.group.remove(this.playerModel); }
    this.playerShip = runtime;
    const model = buildShipModel(runtime.def, { nation: runtime.state.nation || 'Pirate' });
    model.position.set(runtime.x * KM, 0, runtime.z * KM);
    this.group.add(model);
    this.playerModel = model;
  }
  ensurePort(portId) {
    if (this.portMeshes.has(portId)) return this.portMeshes.get(portId);
    const port = this.game.world.ports[portId];
    if (!port) return null;
    const island = buildIsland(port, { detail: true });
    const townData = buildTown(port);
    const town = townData.group;
    town.visible = false;
    town.position.y = 2.5;
    const holder = new THREE.Group();
    holder.add(island);
    holder.add(town);
    holder.position.set(port.coords.x * KM, 0, port.coords.z * KM);
    this.group.add(holder);
    this.portMeshes.set(portId, { holder, island, town, data: townData, port });
    const far = this.farIslands.get(portId);
    if (far) far.visible = false;
    return this.portMeshes.get(portId);
  }
  showPortTown(portId, visible) {
    const entry = this.portMeshes.get(portId);
    if (entry) entry.town.visible = visible;
  }
  getTownData(portId) {
    const entry = this.ensurePort(portId);
    return entry?.data || null;
  }
  ensureShip(ship) {
    if (this.aiMeshes.has(ship.id)) return this.aiMeshes.get(ship.id);
    const def = SHIP_DEFS[ship.shipId] || SHIP_DEFS.sloop;
    const model = buildShipModel(def, { nation: ship.nation, navy: ship.kind === 'warship' });
    model.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    const label = makeNameSprite(`${ship.name}`, NATIONS[ship.nation]?.color || '#e8c26a');
    label.position.y = def.length * 0.8 + 6;
    model.add(label);
    const glow = new THREE.Mesh(new THREE.RingGeometry(1, 1.4, 24), new THREE.MeshBasicMaterial({ color: 0xe8c26a, transparent: true, opacity: 0.4, side: THREE.DoubleSide }));
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 1.6;
    glow.visible = false;
    model.add(glow);
    const entry = { model, ship, label, glow, sinkTimer: 0, dead: false };
    this.group.add(model);
    this.aiMeshes.set(ship.id, entry);
    return entry;
  }
  removeShip(ship) {
    const entry = this.aiMeshes.get(ship.id);
    if (!entry) return;
    this.group.remove(entry.model);
    this.aiMeshes.delete(ship.id);
  }
  syncShips(dt) {
    const world = this.game.world;
    const playerShip = this.playerShip;
    for (const ship of world.aiShips) {
      if (!ship.alive) {
        const entry = this.aiMeshes.get(ship.id);
        if (entry && !entry.dead) {
          entry.dead = true;
          entry.sinkTimer = 0;
          entry.ship.alive = false;
          this.spawnSplash(ship.x * KM, 0, ship.z * KM, 30, 0x9ec8d8);
          this.game.sound?.play('sink', { position: ship, distance: this.shipDistance(ship) });
        }
        continue;
      }
      const dist = Math.hypot((ship.x - playerShip.x), (ship.z - playerShip.z));
      if (dist > SHIP_VIS_RANGE / 1000) {
        const entry = this.aiMeshes.get(ship.id);
        if (entry) entry.model.visible = false;
        continue;
      }
      const entry = this.ensureShip(ship);
      entry.model.visible = true;
      const def = SHIP_DEFS[ship.shipId] || SHIP_DEFS.sloop;
      entry.model.position.set(ship.x * KM, 0, ship.z * KM);
      const ocean = this.game.ocean;
      const h = ocean ? ocean.heightAt(ship.x, ship.z) : 0;
      entry.model.position.y = h * 0.75 + def.draft * 0.45;
      entry.model.rotation.y = -ship.heading;
      entry.model.rotation.z = Math.sin(world.time * 0.8 + ship.x * 5) * 0.03;
      entry.model.rotation.x = Math.sin(world.time * 0.6 + ship.z * 4) * 0.02;
      updateShipModel(entry.model, dt, world.time, { sailSetting: ship.state === 'flee' ? 1 : 0.8, hullPct: ship.hull / ship.hullMax, crewRatio: clamp(ship.crew / ship.crewMax, 0.2, 1) });
      entry.label.visible = dist < 2.5;
      // hostile highlight
      const hostile = world.atWar(ship.nation, world.player.nation) || ship.nation === 'Pirate' || ship.kind === 'pirate';
      entry.glow.visible = dist < 0.35 && hostile;
      entry.glow.material.opacity = 0.25 + Math.sin(world.time * 4) * 0.15;
      if (entry.dead) {
        entry.sinkTimer += dt;
        entry.model.position.y -= dt * 1.6;
        entry.model.rotation.z += dt * 0.12;
        if (entry.sinkTimer > 6) this.removeShip(ship);
      }
    }
    // Cull far ships
    for (const [id, entry] of this.aiMeshes) {
      if (!world.aiShips.find((s) => s.id === id && s.alive) && !entry.dead) {
        entry.dead = true; entry.sinkTimer = 0;
      }
    }
  }
  updatePorts(dt) {
    const ps = this.playerShip;
    if (!ps) return;
    for (const port of PORT_LIST) {
      const dist = Math.hypot(port.coords.x - ps.x, port.coords.z - ps.z) * KM;
      const far = this.farIslands.get(port.id);
      if (far) far.visible = dist < PORT_VIS_RANGE && !this.portMeshes.has(port.id);
      if (dist < 3500 && !this.portMeshes.has(port.id)) {
        this.ensurePort(port.id);
      } else if (dist > 4200 && this.portMeshes.has(port.id)) {
        const entry = this.portMeshes.get(port.id);
        // Keep alive, just hide town; islands are cheap.
        entry.town.visible = false;
        if (dist > 9000) {
          this.group.remove(entry.holder);
          this.portMeshes.delete(port.id);
          const f = this.farIslands.get(port.id);
          if (f) f.visible = true;
        }
      }
      if (this.portMeshes.has(port.id)) {
        const entry = this.portMeshes.get(port.id);
        entry.town.visible = dist < 1800;
      }
    }
    // Treasure markers
    for (const marker of this.treasureMarkers) this.group.remove(marker);
    this.treasureMarkers = [];
    for (const id of this.game.world.treasure.ownedMaps) {
      const t = this.game.world.treasureDefs?.[id];
      if (!t || this.game.world.treasure.dug.includes(id)) continue;
      const marker = new THREE.Group();
      const x = new THREE.Mesh(new THREE.BoxGeometry(4, 0.2, 1.2), new THREE.MeshBasicMaterial({ color: 0xe8c26a }));
      const x2 = x.clone(); x2.rotation.y = Math.PI / 2;
      marker.add(x, x2);
      marker.position.set(t.coords.x * KM, 0.8, t.coords.z * KM);
      this.group.add(marker);
      this.treasureMarkers.push(marker);
    }
    // Lost city markers
    for (const city of LOST_CITIES) {
      const entry = this.cityMeshes.get(city.id);
      if (!entry) continue;
      const dist = Math.hypot(city.coords.x - ps.x, city.coords.z - ps.z) * KM;
      entry.marker.visible = dist < 6000 && this.game.world.treasure.citiesFound.includes(city.id);
    }
  }
  enterLostCity(cityId) {
    const entry = this.cityMeshes.get(cityId);
    if (!entry || entry.ruins) return entry?.ruins || null;
    const city = LOST_CITIES.find((c) => c.id === cityId);
    const ruins = buildLostCity(city);
    ruins.position.set(city.coords.x * KM, 1.2, city.coords.z * KM);
    this.group.add(ruins);
    entry.ruins = ruins;
    return ruins;
  }
  spawnProjectile(opts) {
    const geo = new THREE.SphereGeometry(opts.radius || 0.22, 6, 5);
    const mat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.5, metalness: 0.6, emissive: 0x220000 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(opts.x, opts.y, opts.z);
    this.group.add(mesh);
    this.projectiles.push({
      mesh, vx: opts.vx, vy: opts.vy, vz: opts.vz, owner: opts.owner,
      damage: opts.damage, shot: opts.shot, target: opts.target, life: 0,
      maxLife: opts.maxLife || 6, fromPlayer: opts.fromPlayer, trail: [],
    });
    this.spawnMuzzleFlash(opts.x, opts.y, opts.z);
    return mesh;
  }
  spawnMuzzleFlash(x, y, z) {
    this.muzzleLight.position.set(x, y, z);
    this.muzzleLight.intensity = 30;
    this.spawnSmoke(x, y, z, 6, 0xffd0a0);
  }
  spawnSmoke(x, y, z, count = 8, color = 0x9a9a9a) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const vel = [];
    for (let i = 0; i < count; i++) {
      pos[i * 3] = x + (Math.random() - 0.5) * 2;
      pos[i * 3 + 1] = y + Math.random() * 2;
      pos[i * 3 + 2] = z + (Math.random() - 0.5) * 2;
      vel.push(new THREE.Vector3((Math.random() - 0.5) * 3, 1 + Math.random() * 2.5, (Math.random() - 0.5) * 3));
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color, size: 2.2, transparent: true, opacity: 0.55, depthWrite: false, sizeAttenuation: true });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.group.add(pts);
    this.effects.push({ pts, vel, life: 0, maxLife: 1.4, kind: 'smoke' });
  }
  spawnSplash(x, y, z, count = 24, color = 0xbfe0e8) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const vel = [];
    for (let i = 0; i < count; i++) {
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 6;
      vel.push(new THREE.Vector3(Math.cos(a) * sp, 4 + Math.random() * 8, Math.sin(a) * sp));
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color, size: 1.6, transparent: true, opacity: 0.8, depthWrite: false });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.group.add(pts);
    this.effects.push({ pts, vel, life: 0, maxLife: 1.6, kind: 'splash' });
  }
  spawnPickup(x, z, type = 'cargo', value = 1) {
    const mesh = type === 'crew' ? buildCrate(0, 0, 0, 0.5) : buildBarrel(0, 0, 0);
    mesh.position.set(x * KM, 0.5, z * KM);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 6), new THREE.MeshBasicMaterial({ color: 0xe8c26a, transparent: true, opacity: 0.18 }));
    mesh.add(glow);
    this.group.add(mesh);
    this.pickups.push({ mesh, type, value, x, z, bob: Math.random() * 6 });
    return mesh;
  }
  updateProjectiles(dt) {
    const world = this.game.world;
    const ocean = this.game.ocean;
    const hitTargets = [];
    for (const p of this.projectiles) {
      p.life += dt;
      p.vy -= 9.81 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      const sea = ocean ? ocean.heightAt(p.mesh.position.x / KM, p.mesh.position.z / KM) : 0;
      p.mesh.rotation.x += dt * 10;
      let hit = null;
      if (!p.fromPlayer) {
        const ps = this.playerShip;
        const d = Math.hypot(p.mesh.position.x - ps.x * KM, p.mesh.position.z - ps.z * KM);
        if (d < ps.def.length * 0.45 && Math.abs(p.mesh.position.y - (ps.y + 2)) < 6) hit = { kind: 'player' };
      } else if (p.target) {
        const target = world.aiShips.find((s) => s.id === p.target && s.alive);
        if (target) {
          const def = SHIP_DEFS[target.shipId] || SHIP_DEFS.sloop;
          const d = Math.hypot(p.mesh.position.x - target.x * KM, p.mesh.position.z - target.z * KM);
          if (d < def.length * 0.5 && p.mesh.position.y < 9 && p.mesh.position.y > -3) hit = { kind: 'ship', ship: target };
        }
      }
      if (!hit) {
        for (const s of world.aiShips) {
          if (!s.alive || s.id === p.target) continue;
          const d = Math.hypot(p.mesh.position.x - s.x * KM, p.mesh.position.z - s.z * KM);
          const def = SHIP_DEFS[s.shipId] || SHIP_DEFS.sloop;
          if (d < def.length * 0.45 && p.mesh.position.y < 8 && p.mesh.position.y > -3) { hit = { kind: 'ship', ship: s }; break; }
        }
      }
      if (hit) {
        p.mesh.visible = false;
        p.dead = true;
        this.spawnSplash(p.mesh.position.x, p.mesh.position.y, p.mesh.position.z, p.shot === 'chain' ? 10 : 22);
        hitTargets.push({ p, hit });
      } else if (p.mesh.position.y < sea - 0.4 || p.life > p.maxLife) {
        this.spawnSplash(p.mesh.position.x, Math.max(sea, 0.2), p.mesh.position.z, 14);
        p.dead = true;
        p.mesh.visible = false;
      }
    }
    for (const { p, hit } of hitTargets) {
      if (hit.kind === 'player') this.game.naval?.playerHit(p);
      else this.game.naval?.shipHit(hit.ship, p);
    }
    this.projectiles = this.projectiles.filter((p) => {
      if (p.dead) this.group.remove(p.mesh);
      return !p.dead;
    });
  }
  updateEffects(dt) {
    for (const eff of this.effects) {
      eff.life += dt;
      const pos = eff.pts.geometry.attributes.position.array;
      for (let i = 0; i < eff.vel.length; i++) {
        pos[i * 3] += eff.vel[i].x * dt;
        pos[i * 3 + 1] += eff.vel[i].y * dt;
        pos[i * 3 + 2] += eff.vel[i].z * dt;
        if (eff.kind === 'splash') eff.vel[i].y -= 12 * dt;
        else eff.vel[i].y += 0.6 * dt;
      }
      eff.pts.geometry.attributes.position.needsUpdate = true;
      eff.pts.material.opacity = 0.8 * (1 - eff.life / eff.maxLife);
      if (eff.life >= eff.maxLife) { this.group.remove(eff.pts); eff.dead = true; }
    }
    this.effects = this.effects.filter((e) => !e.dead);
    this.muzzleLight.intensity *= 0.72;
  }
  updatePickups(dt) {
    const ps = this.playerShip;
    const ocean = this.game.ocean;
    for (const p of this.pickups) {
      p.bob += dt;
      const h = ocean ? ocean.heightAt(p.x, p.z) : 0;
      p.mesh.position.y = h + 0.6 + Math.sin(p.bob * 2) * 0.25;
      p.mesh.rotation.z = Math.sin(p.bob) * 0.1;
      const d = Math.hypot(p.mesh.position.x - ps.x * KM, p.mesh.position.z - ps.z * KM);
      if (d < 30) {
        this.game.collectPickup(p);
        p.dead = true;
      }
    }
    for (const p of this.pickups) if (p.dead) this.group.remove(p.mesh);
    this.pickups = this.pickups.filter((p) => !p.dead);
  }
  spawnWake(x, z, heading, speed) {
    const geo = new THREE.PlaneGeometry(3, 8);
    const mat = new THREE.MeshBasicMaterial({ color: 0xcfe8ee, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = -heading;
    m.position.set(x * KM, 0.4, z * KM);
    this.group.add(m);
    this.effects.push({ pts: m, life: 0, maxLife: 3, kind: 'wake', vel: [] });
    // wake fade handled separately
  }
  updateWake(dt) {
    for (const eff of this.effects) {
      if (eff.kind !== 'wake') continue;
      eff.life += dt;
      eff.pts.material.opacity = 0.28 * (1 - eff.life / eff.maxLife);
      eff.pts.scale.x = 1 + eff.life * 0.6;
      eff.pts.scale.y = 1 + eff.life * 0.6;
      if (eff.life >= eff.maxLife) { this.group.remove(eff.pts); eff.dead = true; }
    }
  }
  update(dt) {
    const world = this.game.world;
    const ps = this.playerShip;
    this.syncShips(dt);
    this.updatePorts(dt);
    this.updateProjectiles(dt);
    this.updateEffects(dt);
    this.updatePickups(dt);
    if (ps) {
      if (this.playerModel) {
        this.playerModel.visible = this.game.mode === 'sea';
        this.playerModel.position.set(ps.x * KM, ps.y + ps.def.draft * 0.55, ps.z * KM);
        this.playerModel.rotation.order = 'YXZ';
        this.playerModel.rotation.y = -ps.heading;
        this.playerModel.rotation.x = ps.pitch;
        this.playerModel.rotation.z = ps.roll;
        updateShipModel(this.playerModel, dt, world.time, {
          sailSetting: ps.sail, hullPct: ps.hullPct, crewRatio: clamp(ps.state.crew / ps.def.maxCrew, 0.15, 1), flutter: ps.sail,
        });
        if (this.game.mode === 'sea' && ps.speed > 1.5) {
          this._wakeTimer += dt;
          if (this._wakeTimer > 0.35) {
            this._wakeTimer = 0;
            this.spawnWake(ps.x - Math.sin(ps.heading) * ps.def.length * 0.5 / KM, ps.z + Math.cos(ps.heading) * ps.def.length * 0.5 / KM, ps.heading, ps.speed);
          }
        }
      }
    }
    this.updateWake(dt);
    // Camera for sea / boarding
    if (this.game.mode === 'sea') this.updateSeaCamera(dt);
    if (this.game.mode === 'boarding' || this.game.mode === 'duel') this.updateDeckCamera(dt);
  }
  updateSeaCamera(dt) {
    const game = this.game;
    const ps = this.playerShip;
    if (!ps) return;
    const cam = game.cameraRig;
    const input = game.input;
    let { yaw, pitch, distance } = cam;
    if (game.inputEnabled) {
      const look = input.lookDelta();
      yaw -= look.dx * 0.0025;
      pitch = clamp(pitch + look.dy * 0.002, -0.18, 1.0);
      if (input.consume('map')) game.ui.openMap();
    }
    // auto-centre behind ship while sailing
    const targetYaw = -ps.heading + 0.32;
    if (ps.speed > 2 && !game.aiming) yaw = lerpAngle(yaw, targetYaw, 1 - Math.exp(-0.6 * dt));
    cam.yaw = yaw; cam.pitch = pitch; cam.distance = distance;
    const d = distance * (1 + pitch * 0.3);
    const target = new THREE.Vector3(ps.x * KM, ps.y + ps.def.length * 0.45 + 3, ps.z * KM);
    const offset = new THREE.Vector3(
      -Math.sin(yaw) * d * Math.cos(pitch),
      d * Math.sin(pitch) + 2,
      -Math.cos(yaw) * d * Math.cos(pitch));
    const desired = target.clone().add(offset);
    const oceanH = game.ocean ? game.ocean.heightAt(desired.x / KM, desired.z / KM) : 0;
    desired.y = Math.max(desired.y, oceanH + 3.5);
    game.camera.position.lerp(desired, 1 - Math.exp(-6 * dt));
    game.camera.lookAt(target);
    // NOTE: never write camera.rotation after lookAt(); Euler XYZ can flip up.
  }
  updateDeckCamera(dt) {
    // Deck combat camera: over-the-shoulder of the player fighter.
    const game = this.game;
    const fighter = game.duel?.active ? game.duel.playerModel : game.boarding?.playerModel;
    const arena = game.duel?.active ? game.duel.group : game.boarding?.group;
    if (!fighter || !arena) return;
    const target = fighter.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1.6, 0));
    const enemy = game.duel?.active ? game.duel.enemyModel : game.boarding?.enemyModel;
    let yaw = game.cameraRig.yaw;
    const input = game.input;
    if (game.inputEnabled) { const look = input.lookDelta(); yaw -= look.dx * 0.002; }
    const behind = new THREE.Vector3(Math.sin(yaw) * 7.5, 3.4, Math.cos(yaw) * 7.5);
    const desired = target.clone().add(behind);
    game.camera.position.lerp(desired, 1 - Math.exp(-5 * dt));
    const lookAt = enemy ? target.clone().lerp(enemy.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1.5, 0)), 0.3) : target;
    game.camera.lookAt(lookAt);
  }
  reset() {
    for (const [id] of this.aiMeshes) this.removeShip({ id });
    for (const [id, entry] of this.portMeshes) this.group.remove(entry.holder);
    this.portMeshes.clear();
    for (const entry of this.effects) this.group.remove(entry.pts);
    this.effects = [];
    for (const p of this.projectiles) this.group.remove(p.mesh);
    this.projectiles = [];
    for (const p of this.pickups) this.group.remove(p.mesh);
    this.pickups = [];
    for (const m of this.treasureMarkers) this.group.remove(m);
    this.treasureMarkers = [];
    for (const [, w] of this.cityMeshes) if (w.ruins) this.group.remove(w.ruins);
    if (this.playerModel) this.group.remove(this.playerModel);
    this.playerModel = null;
    for (const [, f] of this.farIslands) f.visible = false;
  }
  shipDistance(ship) {
    if (!this.playerShip) return 9999;
    return Math.hypot(ship.x - this.playerShip.x, ship.z - this.playerShip.z);
  }
}
function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
