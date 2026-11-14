// Third-person port exploration, interiors, stealth infiltration, land battles
// and lost-city traversal. No loading screens: interiors are staged in the same
// scene graph and the camera simply walks through a door.
import * as THREE from 'three';
import { buildCharacter, animateCharacter, buildTavernInterior, buildBallroom, materials, buildIsland, islandHeightAt } from '../render/models.js';
import { PORT_DEFS, DAUGHTERS, NATIONS } from '../game/data.js';
import { clamp, damp, lerp, wrapAngle } from '../core/rng.js';

const KM = 1000;
const INTERIOR_Y = -400;

export class PortScene {
  constructor(scene, game) {
    this.scene = scene;
    this.game = game;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.portId = null;
    this.townData = null;
    this.playerModel = buildCharacter({ coat: 'cream', sword: true });
    this.playerModel.visible = false;
    this.group.add(this.playerModel);
    this.playerPos = new THREE.Vector3(0, 0.3, 40);
    this.playerYaw = 0;
    this.speed = 0;
    this.cameraRig = { yaw: Math.PI, pitch: 0.18, distance: 8 };
    this.interiors = {};
    this.currentInterior = null;
    this.stealth = null;
    this.battle = null;
    this.lostCity = null;
    this.highlight = null;
    this._promptTimer = 0;
    this._buildInteriors();
  }
  _buildInteriors() {
    const tavern = buildTavernInterior();
    tavern.position.set(0, INTERIOR_Y, 0);
    tavern.visible = false;
    this.group.add(tavern);
    this.interiors.tavern = tavern;
    const ballroom = buildBallroom();
    ballroom.position.set(0, INTERIOR_Y, 0);
    ballroom.visible = false;
    this.group.add(ballroom);
    this.interiors.ballroom = ballroom;
    // Governor's salon doubles as a ballroom stage for dances; a small study for dialogue.
    const study = new THREE.Group();
    const mats = materials();
    const floor = new THREE.Mesh(new THREE.BoxGeometry(10, 0.2, 8), mats.deck); floor.position.y = 0; study.add(floor);
    for (const [x, z, w, d] of [[0, -4, 10, 0.3], [0, 4, 10, 0.3], [-5, 0, 0.3, 8], [5, 0, 0.3, 8]]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 4.5, d), mats.plasterBlue); wall.position.set(x, 2.25, z); study.add(wall);
    }
    const desk = new THREE.Mesh(new THREE.BoxGeometry(3, 1, 1.4), mats.deck); desk.position.set(0, 0.5, -2); study.add(desk);
    const chart = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.2), new THREE.MeshBasicMaterial({ color: 0xd9c49a })); chart.position.set(0, 2.6, -3.8); study.add(chart);
    const lamp = new THREE.PointLight(0xffc070, 2.5, 12); lamp.position.set(0, 3, 0); study.add(lamp);
    study.position.set(0, INTERIOR_Y, 0); study.visible = false;
    this.group.add(study);
    this.interiors.study = study;
  }
  enter(portId, opts = {}) {
    const game = this.game;
    this.portId = portId;
    const entry = game.seascape.ensurePort(portId);
    if (!entry) return false;
    this.townData = entry.data;
    game.seascape.showPortTown(portId, true);
    this.group.visible = true;
    this.playerModel.visible = true;
    this.currentInterior = null;
    for (const it of Object.values(this.interiors)) it.visible = false;
    this.groundY = 2.5;
    this.playerPos.set(0, this.groundY + 0.3, 28);
    this.playerYaw = Math.PI;
    this.cameraRig = { yaw: 0, pitch: 0.18, distance: 10 };
    this.group.position.set(0, 0, 0);
    this.portOrigin = new THREE.Vector3(portId ? game.world.ports[portId].coords.x * KM : 0, 0, game.world.ports[portId].coords.z * KM);
    this.playerModel.position.copy(this.playerPos);
    // Move the town group into a world position already; port group at origin.
    this.playerModel.visible = true;
    this.portWorldPos = this.portOrigin.clone();
    game.camera.position.set(this.portOrigin.x, this.groundY + 5, this.portOrigin.z + 40);
    game.ocean?.group.position.set(0, 0, 0);
    return true;
  }
  exit() {
    this.playerModel.visible = false;
    this.group.visible = true;
    if (this.portId) this.game.seascape.showPortTown(this.portId, false);
    this.leaveInterior(true);
    this.stealth = null;
    this.battle = null;
    this.lostCity = null;
  }
  enterInterior(name) {
    this.game.fadeTo(() => {
      this.playerModel.visible = false;
      for (const it of Object.values(this.interiors)) it.visible = false;
      const room = this.interiors[name];
      if (!room) return;
      room.visible = true;
      this.currentInterior = name;
      this.game.mode = 'interior';
      this.game.interiorName = name;
      const cam = this.game.camera;
      cam.position.set(0, INTERIOR_Y + 2.2, 9);
      cam.lookAt(0, INTERIOR_Y + 1.6, 0);
      this.game.ui.setControls(name === 'ballroom' ? 'Dance with A/S/D/W · Space to begin' : 'E to leave · WASD to look around');
    });
  }
  leaveInterior(instant = false) {
    if (!this.currentInterior) return;
    if (!instant) this.game.fadeTo(() => this._leaveInteriorNow());
    else this._leaveInteriorNow();
  }
  _leaveInteriorNow() {
    for (const it of Object.values(this.interiors)) it.visible = false;
    this.currentInterior = null;
    this.playerModel.visible = true;
    this.game.mode = 'port';
    this.game.interiorName = null;
    this.game.camera.position.set(this.portOrigin.x, 6, this.portOrigin.z + 58);
  }
  update(dt) {
    if (!this.portId) return;
    const game = this.game;
    if (this.currentInterior) { this._updateInterior(dt); return; }
    if (this.stealth) { this._updateStealth(dt); return; }
    if (this.battle) { this._updateBattle(dt); return; }
    this._updateWalk(dt);
    this._updateNPCs(dt);
    this._updateCamera(dt);
  }
  _moveInput() {
    const inp = this.game.input;
    let x = 0, z = 0;
    if (inp.isDown('forward')) z -= 1;
    if (inp.isDown('back')) z += 1;
    if (inp.isDown('left')) x -= 1;
    if (inp.isDown('right')) x += 1;
    if (inp.axis.x || inp.axis.y) { x += inp.axis.x; z += inp.axis.y; }
    const len = Math.hypot(x, z);
    if (len > 1) { x /= len; z /= len; }
    return { x, z };
  }
  _updateWalk(dt) {
    const game = this.game;
    const inp = game.input;
    const move = this._moveInput();
    const sprint = inp.isDown('sprint');
    const targetSpeed = (sprint ? 8.5 : 4.2) * (this.stealth ? 0.75 : 1);
    this.speed = damp(this.speed, Math.hypot(move.x, move.z) * targetSpeed, 8, dt);
    if (move.x || move.z) {
      const camYaw = this.cameraRig.yaw;
      const forward = new THREE.Vector3(-Math.sin(camYaw), 0, -Math.cos(camYaw));
      const right = new THREE.Vector3(Math.cos(camYaw), 0, -Math.sin(camYaw));
      const dir = forward.multiplyScalar(-move.z).add(right.multiplyScalar(move.x)).normalize();
      this.playerPos.addScaledVector(dir, this.speed * dt);
      this.playerYaw = Math.atan2(dir.x, dir.z);
      this.playerModel.rotation.y = this.playerYaw + Math.PI;
      animateCharacter(this.playerModel, dt, game.world.time, { speed: this.speed / 4 });
    } else {
      animateCharacter(this.playerModel, dt, game.world.time, { speed: 0 });
    }
    // Soft bounds: town radius and quay area
    const maxR = 62;
    const r = Math.hypot(this.playerPos.x, this.playerPos.z);
    if (r > maxR) { this.playerPos.x *= maxR / r; this.playerPos.z *= maxR / r; }
    // Building collisions
    for (const b of this.townData?.interactables || []) {
      if (b.type === 'dock') continue;
      const d = Math.hypot(this.playerPos.x - b.position.x, this.playerPos.z - (b.position.z - 5));
      if (d < 4.2) {
        const push = (4.2 - d) / (d || 1);
        this.playerPos.x += (this.playerPos.x - b.position.x) * push;
        this.playerPos.z += (this.playerPos.z - (b.position.z - 5)) * push;
      }
    }
    this.playerModel.position.copy(this.playerPos).add(this.portOrigin);
    this.playerModel.position.y = (this.groundY ?? 2.5) + 0.28 + Math.abs(Math.sin(game.world.time * 6)) * 0.02 * (this.speed > 0.5 ? 1 : 0);
    // interact prompt
    this._promptTimer += dt;
    if (this._promptTimer > 0.15) {
      this._promptTimer = 0;
      const near = this.nearest();
      if (near) game.ui.prompt(`E — ${near.label}`);
      else game.ui.prompt('');
    }
    if (!this.stealth && inp.consume('interact') && this.nearest()) game.interactPort(this.nearest());
    if (inp.consume('map')) game.ui.openMap();
    if (inp.consume('pause')) game.ui.pause();
  }
  nearest() {
    if (!this.townData) return null;
    let best = null, bestD = 1e9;
    for (const it of this.townData.interactables) {
      const d = Math.hypot(this.playerPos.x - it.position.x, this.playerPos.z - it.position.z);
      if (d < (it.radius || 3) && d < bestD) { best = it; bestD = d; }
    }
    return best;
  }
  _updateNPCs(dt) {
    const game = this.game;
    for (const npc of this.townData?.npcs || []) {
      if (!npc.model) continue;
      animateCharacter(npc.model, dt, game.world.time, { speed: 0 });
      npc.model.rotation.y = Math.sin(game.world.time * 0.3 + npc.phase) * 0.4 + (npc.model.userData.baseRot || 0);
      if (!npc.model.userData.baseRot) npc.model.userData.baseRot = npc.model.rotation.y;
    }
  }
  _updateCamera(dt) {
    const game = this.game;
    const inp = game.input;
    if (game.inputEnabled) {
      const look = inp.lookDelta();
      this.cameraRig.yaw -= look.dx * 0.0028;
      this.cameraRig.pitch = clamp(this.cameraRig.pitch + look.dy * 0.0018, -0.2, 0.8);
      this.cameraRig.distance = clamp(this.cameraRig.distance + inp.mouse.wheel * 0.7, 4, 16);
    }
    const cam = this.cameraRig;
    const target = new THREE.Vector3(this.portOrigin.x + this.playerPos.x, (this.groundY ?? 2.5) + 1.6, this.portOrigin.z + this.playerPos.z);
    const d = cam.distance;
    const desired = new THREE.Vector3(
      target.x + Math.sin(cam.yaw) * d * Math.cos(cam.pitch),
      target.y + Math.sin(cam.pitch) * d + 1.6,
      target.z + Math.cos(cam.yaw) * d * Math.cos(cam.pitch));
    desired.y = Math.max(desired.y, (this.groundY ?? 2.5) + 2.2);
    game.camera.position.lerp(desired, 1 - Math.exp(-8 * dt));
    game.camera.lookAt(target);
  }
  _updateInterior(dt) {
    const game = this.game;
    const inp = game.input;
    if (this.currentInterior === 'ballroom') {
      game.dance?.update(dt);
      return;
    }
    if (inp.consume('interact') || inp.consume('pause')) this.leaveInterior();
    // gentle look-around
    const look = inp.lookDelta();
    const cam = game.camera;
    const ang = (this._intYaw = (this._intYaw || 0) - look.dx * 0.002);
    cam.position.x = Math.sin(ang) * 2.5;
    cam.position.z = 9 + Math.cos(ang) * 0.5;
    cam.lookAt(0, INTERIOR_Y + 1.5, -1);
  }

  // ------------------------------------------------------------- stealth
  startStealth(portId, objective = 'infiltrate') {
    this.enter(portId);
    this.game.mode = 'stealth';
    this.stealth = { suspicion: 0, alert: 0, guards: [], objective, stage: 'approach', caught: false, takedowns: 0, disguise: !!this.game.world.player.equipment.disguise };
    const spots = [[-8, 10], [8, 2], [-2, -8], [18, 4], [-20, 4], [4, 22]];
    for (let i = 0; i < spots.length; i++) {
      const guard = buildCharacter({ coat: 'red', sword: true, pirateHat: true });
      const [x, z] = spots[i];
      guard.position.set(x, 0.25, z);
      guard.userData = { patrol: [[x, z], [x + (i % 2 ? 8 : -8), z - 6]], t: i * 0.3, speed: 1.5, baseRot: 0 };
      this.townData.group.add(guard);
      this.stealth.guards.push({ model: guard, x, z, hp: 3, taken: false, cone: 50, range: 17 });
    }
    this.playerPos.set(0, this.groundY + 0.3, 46);
    this.game.ui.banner('Infiltration');
    this.game.ui.toast('Stay out of the lantern light. Crouch with C. Take down guards from behind with E.', 'warn');
    this.game.ui.setControls('WASD move · C crouch · E takedown · Shift sprint');
  }
  _updateStealth(dt) {
    const game = this.game;
    const inp = game.input;
    if (this.stealth.objectiveDone) { this.stealth.suspicion = Math.max(0, this.stealth.suspicion - 20 * dt); }
    this._updateWalk(dt);
    this._updateNPCs(dt);
    this._updateCamera(dt);
    const st = this.stealth;
    const crouch = inp.isDown('crouch');
    this.playerModel.scale.y = crouch ? 0.82 : 1;
    const eff = game.skills();
    let seen = 0;
    for (const guard of st.guards) {
      if (guard.taken) continue;
      const g = guard.model.position;
      // simple patrol
      const t = st.guards.indexOf(guard);
      const target = guard.model.userData.patrol[Math.floor(game.world.time * 0.12 + t) % 2];
      const dx = target[0] - g.x, dz = target[1] - g.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.4) {
        g.x += (dx / d) * 1.4 * dt; g.z += (dz / d) * 1.4 * dt;
        guard.model.rotation.y = Math.atan2(dx, dz) + Math.PI;
      }
      const toPlayer = new THREE.Vector3(this.playerPos.x - g.x, 0, this.playerPos.z - g.z);
      const dist = toPlayer.length();
      const forward = new THREE.Vector3(Math.sin(guard.model.rotation.y + Math.PI), 0, Math.cos(guard.model.rotation.y + Math.PI));
      const facing = forward.dot(toPlayer.normalize());
      const light = game.world.clock.hour < 6 || game.world.clock.hour > 19;
      let sight = guard.range * (light ? 0.7 : 1) * (crouch ? 0.6 : 1) * (st.disguise ? 0.55 : 1) * (1 - eff.disguise);
      if (facing > 0.55 && dist < sight) seen = Math.max(seen, dist < sight * 0.5 ? 2 : 1);
      guard.dist = dist;
    }
    if (seen > 0) st.suspicion = Math.min(100, st.suspicion + seen * 34 * dt);
    else st.suspicion = Math.max(0, st.suspicion - 8 * dt);
    game.ui.setStealth(st.suspicion, st.disguise, seen > 0);
    // takedown
    if (inp.consume('takeDown')) {
      for (const guard of st.guards) {
        if (guard.taken) continue;
        const g = guard.model.position;
        const dx = g.x - this.playerPos.x, dz = g.z - this.playerPos.z;
        if (Math.hypot(dx, dz) < 2.6) {
          const behind = Math.sin(guard.model.rotation.y + Math.PI) * dx + Math.cos(guard.model.rotation.y + Math.PI) * dz < 0;
          if (behind) {
            guard.taken = true; guard.model.visible = false;
            st.takedowns++;
            game.ui.toast('Takedown — silently.', 'good');
            game.sound?.play('takedown');
          } else {
            st.suspicion = Math.min(100, st.suspicion + 45);
            game.ui.toast('He saw you!', 'bad');
          }
        }
      }
    }
    if (st.suspicion >= 100 && !st.caught) {
      st.caught = true;
      game.onStealthCaught();
    }
    // Objective: reach the governor's house
    if (st.objective === 'prison' || st.objective === 'infiltrate') {
      const gov = this.townData.interactables.find((i) => i.type === 'governor');
      if (!st.objectiveDone && gov && Math.hypot(this.playerPos.x - gov.position.x, this.playerPos.z - gov.position.z) < 6) {
        st.objectiveDone = true;
        st.suspicion = 0;
        game.onStealthObjective();
      }
    }
    if (inp.consume('map')) game.ui.openMap();
  }

  // ------------------------------------------------------------- land battle
  startLandBattle(portId, opts = {}) {
    this.enter(portId);
    this.game.mode = 'landbattle';
    const def = this.game.world.ports[portId];
    const squads = [];
    const makeSquad = (side, x, z, count, label) => {
      const group = new THREE.Group();
      for (let i = 0; i < count; i++) {
        const fig = buildCharacter({ coat: side === 'player' ? 'blue' : 'red', sword: true });
        fig.position.set((i % 3) * 1.1 - 1.1, 0, Math.floor(i / 3) * 1.1);
        group.add(fig);
      }
      group.position.set(x, 0.25, z);
      this.townData.group.add(group);
      return { side, group, x, z, count, hp: count * 3, maxHp: count * 3, morale: 100, target: null, selected: false, label, cooldown: 0 };
    };
    squads.push(makeSquad('player', -8, 18, 9, 'Your Marines'));
    squads.push(makeSquad('player', 2, 20, 9, 'Free Men'));
    squads.push(makeSquad('enemy', 0, -6, 9, 'Garrison'));
    squads.push(makeSquad('enemy', 12, -2, 6, 'Militia'));
    squads.push(makeSquad('enemy', -12, -4, 6, 'Fort Guard'));
    this.battle = { squads, fortHp: 100 + def.defense * 60, fortMax: 100 + def.defense * 60, selected: [squads[0]], time: 0, won: false, lost: false, portId };
    this.game.ui.setControls('1–3 select squad · click ground to move · click enemy to attack · F fire siege gun');
    this.game.ui.banner('Land Battle');
  }
  _updateBattle(dt) {
    const game = this.game;
    const b = this.battle;
    if (!b) return;
    b.time += dt;
    const inp = game.input;
    for (let i = 0; i < 3; i++) {
      if (inp.consume(`attack${['High', 'Mid', 'Low'][i]}`) || inp.consume(['attackLeft', 'attackMid', 'attackRight'][i])) {
        const sq = b.squads.filter((s) => s.side === 'player')[i];
        if (sq) { b.selected = [sq]; }
      }
    }
    if (inp.consume('fire')) {
      // siege gun: damages fort and nearest enemy
      b.fortHp = Math.max(0, b.fortHp - 8);
      game.seascape.spawnSplash(this.portOrigin.x, 2, this.portOrigin.z - 20, 12, 0xffb060);
      game.sound?.play('cannon');
    }
    if (inp.mousePressed(0)) {
      // pick target under cursor via ray
      const ndc = game.pointerNDC();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, game.camera);
      const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.25);
      const hit = new THREE.Vector3();
      if (ray.ray.intersectPlane(ground, hit)) {
        const wx = hit.x - this.portOrigin.x, wz = hit.z - this.portOrigin.z;
        let target = null;
        for (const sq of b.squads) {
          if (sq.side !== 'player' && Math.hypot(sq.x - wx, sq.z - wz) < 4) target = sq;
        }
        for (const sq of b.selected) { sq.target = target; sq.moveTo = target ? null : { x: wx, z: wz }; }
      }
    }
    // squad movement and combat
    for (const sq of b.squads) {
      if (sq.side === 'player' && sq.target) {
        const dx = sq.target.x - sq.x, dz = sq.target.z - sq.z;
        const d = Math.hypot(dx, dz);
        if (d > 2) { sq.x += dx / d * 2.4 * dt; sq.z += dz / d * 2.4 * dt; }
        else { sq.cooldown -= dt; if (sq.cooldown <= 0) { sq.cooldown = 1.1; sq.target.hp -= 3 + Math.random() * 2; sq.target.morale -= 4; } }
      } else if (sq.side === 'player' && sq.moveTo) {
        const dx = sq.moveTo.x - sq.x, dz = sq.moveTo.z - sq.z, d = Math.hypot(dx, dz);
        if (d > 0.4) { sq.x += dx / d * 2.6 * dt; sq.z += dz / d * 2.6 * dt; } else sq.moveTo = null;
      } else if (sq.side === 'enemy') {
        // charge nearest player squad
        const closest = b.squads.filter((s) => s.side === 'player' && s.hp > 0).sort((a, c) => Math.hypot(a.x - sq.x, a.z - sq.z) - Math.hypot(c.x - sq.x, c.z - sq.z))[0];
        if (closest) {
          const dx = closest.x - sq.x, dz = closest.z - sq.z, d = Math.hypot(dx, dz);
          if (d > 2) { sq.x += dx / d * 1.5 * dt; sq.z += dz / d * 1.5 * dt; }
          else { sq.cooldown -= dt; if (sq.cooldown <= 0) { sq.cooldown = 1.3; closest.hp -= 1.6; closest.morale -= 3; } }
        }
      }
      sq.count = Math.max(0, Math.ceil(sq.hp / 3));
      if (sq.hp <= 0 || sq.morale <= 0) {
        sq.group.visible = false;
      }
      sq.group.position.set(sq.x, 0.25, sq.z);
      sq.group.rotation.y = Math.atan2(sq.target ? sq.target.x - sq.x : 0, sq.target ? sq.target.z - sq.z : 1);
      // Animate a few soldiers
      for (let i = 0; i < sz(sq.group.children); i++) animateCharacter(sq.group.children[i], dt, game.world.time, { speed: 1 });
    }
    // Casualties sync
    if (Math.random() < dt) {
      for (const sq of b.squads) { if (sq.count < sq.group.children.length) sq.group.children[sq.count].visible = false; }
    }
    const enemyAlive = b.squads.filter((s) => s.side === 'enemy' && s.hp > 0).length;
    const playerAlive = b.squads.filter((s) => s.side === 'player' && s.hp > 0).length;
    b.fortHp = Math.max(0, b.fortHp - (b.squads.filter((s) => s.side === 'player' && Math.hypot(s.x, s.z - 0) < 14).length * 1.2 * dt));
    game.ui.setBattle(b);
    if (!b.won && (enemyAlive === 0 || b.fortHp <= 0)) { b.won = true; game.onLandBattleWon(); }
    else if (!b.lost && playerAlive === 0) { b.lost = true; game.onLandBattleLost(); }
    // camera
    const cx = this.portOrigin.x, cz = this.portOrigin.z + 4;
    game.camera.position.lerp(new THREE.Vector3(cx, 34, cz + 34), 1 - Math.exp(-2 * dt));
    game.camera.lookAt(cx, 0, cz - 2);
  }

  // ------------------------------------------------------------- lost city
  enterLostCity(cityId) {
    const game = this.game;
    const city = game.data.LOST_CITIES.find((c) => c.id === cityId);
    const ruins = game.seascape.enterLostCity(cityId);
    if (!ruins) return;
    this.lostCity = { city, ruins, traps: [], guardians: [], stage: 'explore', braziers: 0, timed: 0, chestOpen: false, health: 100 };
    this.game.mode = 'lostcity';
    this.playerModel.visible = true;
    this.portId = null;
    this.group.position.set(0, 0, 0);
    this.portOrigin = new THREE.Vector3(city.coords.x * KM, 0, city.coords.z * KM);
    this.playerPos.set(0, 1.5, 20);
    this.playerYaw = Math.PI;
    this.groundY = 0;
    this.cameraRig = { yaw: Math.PI, pitch: 0.25, distance: 10 };
    this.playerModel.position.copy(this.playerPos);
    // traps: spike circles and swinging stones
    const mats = materials();
    for (let i = 0; i < 6; i++) {
      const z = 12 - i * 4;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.25, 1.2, 5), mats.iron);
      spike.position.set(-3 + (i % 3) * 3, 1.0, z);
      ruins.add(spike);
      this.lostCity.traps.push({ mesh: spike, x: spike.position.x, z, active: true, phase: i });
    }
    // Guardians orbit the altar
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2, 0), mats.stoneDark);
      g.position.set(i ? 6 : -6, 1.5, 2);
      ruins.add(g);
      this.lostCity.guardians.push({ mesh: g, phase: i * Math.PI, hp: 2 });
    }
    game.ui.banner(city.name);
    game.ui.toast(city.desc, 'info');
    game.ui.setControls('WASD move · E examine · avoid the stones');
  }
  updateLostCity(dt) {
    const game = this.game;
    const lc = this.lostCity;
    if (!lc) return;
    const inp = game.input;
    const move = this._moveInput();
    const sprint = inp.isDown('sprint');
    const speed = sprint ? 8 : 4.4;
    if (move.x || move.z) {
      const camYaw = this.cameraRig.yaw;
      const dir = new THREE.Vector3(-Math.sin(camYaw) * -move.z + Math.cos(camYaw) * move.x, 0, -Math.cos(camYaw) * -move.z - Math.sin(camYaw) * move.x).normalize();
      this.playerPos.addScaledVector(dir, speed * dt);
      this.playerYaw = Math.atan2(dir.x, dir.z);
      this.playerModel.rotation.y = this.playerYaw + Math.PI;
      animateCharacter(this.playerModel, dt, game.world.time, { speed: 1 });
    }
    // bounds
    this.playerPos.x = clamp(this.playerPos.x, -26, 26);
    this.playerPos.z = clamp(this.playerPos.z, -18, 24);
    // Traps
    lc.timed += dt;
    for (const trap of lc.traps) {
      trap.mesh.position.y = 1.0 + Math.max(0, Math.sin(lc.timed * 2 + trap.phase) * 0.9);
      const d = Math.hypot(this.playerPos.x - trap.x, this.playerPos.z - trap.z);
      if (d < 1.1 && trap.mesh.position.y > 1.2 && lc.health > 0) {
        if (!trap.hitAt || lc.timed - trap.hitAt > 2.5) {
          trap.hitAt = lc.timed;
          lc.health -= 18;
          game.ui.toast('Stone spikes graze you!', 'bad');
          game.playerDamage(18);
        }
      }
    }
    // Guardians
    for (const g of lc.guardians) {
      if (g.dead) continue;
      const a = lc.timed * 0.6 + g.phase;
      g.mesh.position.set(Math.cos(a) * 8, 1.5 + Math.sin(a * 3) * 0.3, 2 + Math.sin(a) * 8);
      const d = Math.hypot(this.playerPos.x - g.mesh.position.x, this.playerPos.z - g.mesh.position.z);
      if (d < 1.6) { g.dead = true; game.playerDamage(12); game.ui.toast('A guardian crumbles at your touch — but not before it strikes.', 'bad'); }
    }
    if (lc.guardians.every((g) => g.dead) && !lc.chestOpen) {
      // chest opening
      lc.chestOpen = true;
      game.openLostCityChest(lc.city);
    }
    if (lc.health <= 0) { game.onLostCityDefeat(); return; }
    this.playerModel.position.copy(this.playerPos).add(this.portOrigin);
    this.playerModel.position.y = 1.45;
    // camera
    const cam = this.cameraRig;
    if (game.inputEnabled) {
      const look = inp.lookDelta();
      cam.yaw -= look.dx * 0.0028;
      cam.pitch = clamp(cam.pitch + look.dy * 0.0018, 0, 0.9);
    }
    const target = this.playerModel.position.clone().add(new THREE.Vector3(0, 1.4, 0));
    const desired = target.clone().add(new THREE.Vector3(Math.sin(cam.yaw) * 10, 5, Math.cos(cam.yaw) * 10));
    game.camera.position.lerp(desired, 1 - Math.exp(-6 * dt));
    game.camera.lookAt(target);
    this._promptTimer += dt;
    if (this._promptTimer > 0.2) {
      this._promptTimer = 0;
      if (Math.hypot(this.playerPos.x, this.playerPos.z + 1.5) < 4) game.ui.prompt('E — Examine the altar');
      else game.ui.prompt('');
    }
    if (inp.consume('interact') && Math.hypot(this.playerPos.x, this.playerPos.z + 1.5) < 4) {
      if (lc.chestOpen) game.leaveLostCity();
      else game.ui.toast('The altar is sealed by the guardians. Destroy them.', 'warn');
    }
    if (inp.consume('map')) game.ui.openMap();
  }
}
function sz(arr) { return Math.min(6, arr.length); }
