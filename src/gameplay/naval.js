// Real-time naval combat: broadsides, shot selection, reload, AI gunnery,
// damage and capture/boarding triggers.
import * as THREE from 'three';
import { SHIP_DEFS, GOODS_BY_ID } from '../game/data.js';
import { clamp, dist2 } from '../core/rng.js';

const KM = 1000;
export const SHOT_TYPES = {
  round: { name: 'Round shot', hull: 1, sail: 0.15, crew: 0.35, range: 520, color: 0x1a1a1a },
  chain: { name: 'Chain shot', hull: 0.2, sail: 1.5, crew: 0.15, range: 380, color: 0x555555 },
  grape: { name: 'Grape shot', hull: 0.1, sail: 0.1, crew: 1.6, range: 200, color: 0x6b3a2a },
};

export class NavalCombat {
  constructor(game) {
    this.game = game;
    this.shot = 'round';
    this.target = null;
    this.enemyFireTimers = new Map();
    this.lastHit = 0;
    this.aiming = false;
    this.hits = 0;
    this.damageDealt = 0;
    this.battleLog = [];
    this.sinkingQueue = [];
  }
  setShot(type) {
    if (SHOT_TYPES[type]) {
      this.shot = type;
      this.game.ui.setShot(type);
    }
  }
  findTarget() {
    const game = this.game;
    const ps = game.playerShip;
    let best = null, bestScore = Infinity;
    for (const ship of game.world.aiShips) {
      if (!ship.alive) continue;
      const dist = Math.hypot(ship.x - ps.x, ship.z - ps.z) * KM;
      if (dist > 900) continue;
      const hostile = game.world.atWar(ship.nation, game.world.player.nation) || ship.nation === 'Pirate' || ship.kind === 'pirate' || ship.aggro > 0 || ship.nemesisId;
      if (!hostile) continue;
      const inFront = Math.cos(angleDiff(ps.heading, Math.atan2(ship.x - ps.x, -(ship.z - ps.z)))) > 0.2;
      const score = dist - (inFront ? 140 : 0) + (ship.nemesisId ? -120 : 0);
      if (score < bestScore) { bestScore = score; best = ship; }
    }
    this.target = best;
    return best;
  }
  update(dt) {
    const game = this.game;
    const ps = game.playerShip;
    if (!ps) return;
    const inp = game.input;
    if (inp.consume('attackHigh')) this.setShot('round');
    if (inp.consume('attackMid')) this.setShot('chain');
    if (inp.consume('attackLow')) this.setShot('grape');
    this.target = this.findTarget();
    game.ui.setTarget(this.target, ps);
    game.ui.setReload(ps.reload);
    game.ui.setShot(this.shot);
    const hostileNear = game.world.aiShips.some((s) => s.alive && Math.hypot(s.x - ps.x, s.z - ps.z) * KM < 700 &&
      (game.world.atWar(s.nation, game.world.player.nation) || s.nation === 'Pirate' || s.aggro > 0));
    game.ui.setCombat(hostileNear);
    if (inp.isDown('fire') || inp.consume('fire')) {
      this.fireBroadside();
    }
    // Player's escorting prizes fire on the player's target
    for (const ship of game.world.aiShips) {
      if (!ship.alive || ship.kind !== 'escort' || !this.target) continue;
      const timer = (this.enemyFireTimers.get(ship.id) || 4) - dt;
      const dist = Math.hypot(ship.x - this.target.x, ship.z - this.target.z) * 1000;
      if (timer <= 0 && dist < 500) {
        this.enemyFireTimers.set(ship.id, 8 + Math.random() * 4);
        const def = SHIP_DEFS[ship.shipId] || SHIP_DEFS.sloop;
        const origin = new THREE.Vector3(ship.x * 1000, 4, ship.z * 1000);
        const aim = new THREE.Vector3(this.target.x * 1000, 3, this.target.z * 1000);
        const dir = aim.sub(origin).normalize();
        for (let i = 0; i < 3; i++) {
          game.seascape.spawnProjectile({ x: origin.x, y: origin.y + i, z: origin.z, vx: dir.x * 90 + (Math.random() - 0.5) * 4, vy: dir.y * 90 + 6, vz: dir.z * 90 + (Math.random() - 0.5) * 4, damage: 6 + def.maxGuns * 0.3, shot: 'round', owner: ship.id, fromPlayer: true, target: this.target.id, maxLife: 5 });
        }
      } else this.enemyFireTimers.set(ship.id, Math.max(0.1, timer));
    }
    // AI fire
    for (const ship of game.world.aiShips) {
      if (!ship.alive) continue;
      const dist = Math.hypot(ship.x - ps.x, ship.z - ps.z) * KM;
      if (dist > 700) continue;
      const hostile = game.world.atWar(ship.nation, game.world.player.nation) || ship.nation === 'Pirate' || ship.aggro > 0 || ship.nemesisId;
      if (!hostile) continue;
      let timer = this.enemyFireTimers.get(ship.id) || 2 + Math.random() * 4;
      timer -= dt;
      const def = SHIP_DEFS[ship.shipId] || SHIP_DEFS.sloop;
      if (timer <= 0 && dist < def.speed * 40 + 140) {
        timer = 7 + Math.random() * 5;
        this.aiFire(ship, dist);
      }
      this.enemyFireTimers.set(ship.id, timer);
      // Enemy attempts to close to boarding range
      if (dist < 60 && ship.crew > ps.state.crew * 0.5 && Math.random() < dt * 0.2) {
        // grapple opportunity handled by player
      }
    }
    // Boarding prompt
    if (this.target) {
      const def = SHIP_DEFS[this.target.shipId] || SHIP_DEFS.sloop;
      const dist = Math.hypot(this.target.x - ps.x, this.target.z - ps.z) * KM;
      if (dist < 45 && this.target.alive) {
        game.ui.prompt(`${this.target.hull < this.target.hullMax * 0.5 ? 'E — Board' : 'E — Board (they still fight hard)'} ${this.target.name}`);
        if (inp.consume('interact')) game.startBoarding(this.target);
      }
    }
    // Sink queue
    for (const t of this.sinkingQueue) {
      t.t += dt;
      if (t.t > 1.2 && !t.done) {
        t.done = true;
        this.finishSink(t.ship);
      }
    }
    this.sinkingQueue = this.sinkingQueue.filter((t) => !t.done);
  }
  fireBroadside() {
    const game = this.game;
    const ps = game.playerShip;
    const target = this.target;
    const def = ps.def;
    const reloadReady = ps.reload.port <= 0 || ps.reload.starboard <= 0;
    if (!reloadReady) {
      game.ui.prompt('Reloading…');
      return false;
    }
    let side = null;
    if (target) {
      const toTarget = new THREE.Vector2(target.x - ps.x, target.z - ps.z);
      const right = new THREE.Vector2(Math.cos(ps.heading), Math.sin(ps.heading));
      side = toTarget.dot(right) > 0 ? 'starboard' : 'port';
    } else {
      side = ps.reload.port < ps.reload.starboard ? 'port' : 'starboard';
    }
    if (!ps.fire(side)) { game.ui.prompt('Reloading…'); return false; }
    ps.reload[side] = ps.reloadTime * (1 - clamp(game.skills().reload, 0, 0.55));
    game.sound?.play('broadside', { volume: 1 });
    game.cameraShake = Math.max(game.cameraShake || 0, 0.6);
    ps.state.gunpowder = Math.max(0, (ps.state.gunpowder ?? 100) - 2);
    const shot = SHOT_TYPES[this.shot];
    const n = Math.max(1, Math.min(8, Math.round(def.maxGuns / 5)));
    const dirRight = new THREE.Vector3(Math.cos(ps.heading), 0, Math.sin(ps.heading)).multiplyScalar(side === 'starboard' ? 1 : -1);
    const fwd = new THREE.Vector3(Math.sin(ps.heading), 0, -Math.cos(ps.heading));
    for (let i = 0; i < n; i++) {
      const origin = new THREE.Vector3(
        ps.x * KM + dirRight.x * def.beam * 0.5 + fwd.x * (i - n / 2) * def.length * 0.06,
        3.2 + Math.random() * 1.4,
        ps.z * KM + dirRight.z * def.beam * 0.5 + fwd.z * (i - n / 2) * def.length * 0.06);
      let aim = new THREE.Vector3(
        ps.x * KM + dirRight.x * 260 + fwd.x * (i - n / 2) * 8,
        2.0 + Math.random() * 5,
        ps.z * KM + dirRight.z * 260 + fwd.z * (i - n / 2) * 8);
      if (target) {
        const tx = target.x * KM, tz = target.z * KM;
        const dist = Math.hypot(tx - origin.x, tz - origin.z);
        const t = dist / 95;
        aim.set(tx + (Math.random() - 0.5) * 9, 2.4 + (Math.random() - 0.5) * 2.5, tz + (Math.random() - 0.5) * 9);
        // Compensate for gravity over the time of flight.
        aim.y += 0.5 * 9.81 * t * t * 0.92;
      }
      const dir = aim.sub(origin).normalize();
      const speed = 95;
      game.seascape.spawnProjectile({
        x: origin.x, y: origin.y, z: origin.z,
        vx: dir.x * speed, vy: dir.y * speed + 0.2, vz: dir.z * speed,
        damage: (8 + def.maxGuns * 0.5) * shot.hull * (1 + game.skills().damage) * (game.world.player.specialty === 'Gunnery' ? 1.15 : 1),
        shot: this.shot, owner: 'player', fromPlayer: true,
        target: target ? target.id : null, radius: this.shot === 'round' ? 0.25 : 0.18, maxLife: 5,
      });
    }
    this.hits++;
    return true;
  }
  aiFire(ship, dist) {
    const game = this.game;
    const ps = game.playerShip;
    const def = SHIP_DEFS[ship.shipId] || SHIP_DEFS.sloop;
    const n = Math.max(1, Math.min(5, Math.round(def.maxGuns / 7)));
    const accuracy = clamp(1 - dist / 900, 0.25, 0.9) * (0.7 + Math.random() * 0.5) * (game.world.difficulty === 'hard' ? 1.15 : game.world.difficulty === 'easy' ? 0.8 : 1);
    for (let i = 0; i < n; i++) {
      const angle = ship.heading + (Math.random() - 0.5) * 1.2;
      const origin = new THREE.Vector3(ship.x * KM + Math.sin(angle) * def.beam, 3.5, ship.z * KM - Math.cos(angle) * def.beam);
      const target = new THREE.Vector3(
        ps.x * KM + (Math.random() - 0.5) * (1 - accuracy) * 60,
        ps.y + 2 + (Math.random() - 0.5) * (1 - accuracy) * 8,
        ps.z * KM + (Math.random() - 0.5) * (1 - accuracy) * 60);
      const dir = target.sub(origin);
      const d = dir.length();
      const t = d / 90;
      const vx = dir.x / t, vz = dir.z / t;
      game.seascape.spawnProjectile({
        x: origin.x, y: origin.y, z: origin.z, vx, vy: dir.y / t + 0.5 * 9.81 * t * 0.9, vz,
        damage: (6 + def.maxGuns * 0.45) * (game.world.difficulty === 'hard' ? 1.3 : game.world.difficulty === 'easy' ? 0.7 : 1),
        shot: 'round', owner: ship.id, fromPlayer: false, radius: 0.24, maxLife: 5,
      });
    }
    game.sound?.play('enemyfire', { volume: clamp(1 - dist / 800, 0.1, 0.8) });
    game.ui.toast(`${ship.name} fires!`, 'warn');
  }
  shipHit(ship, projectile) {
    if (!ship.alive) return;
    const shot = SHOT_TYPES[projectile.shot] || SHOT_TYPES.round;
    const def = SHIP_DEFS[ship.shipId] || SHIP_DEFS.sloop;
    const dmg = projectile.damage;
    ship.hull = Math.max(0, ship.hull - dmg * shot.hull);
    ship.sails = Math.max(0, (ship.sails ?? 100) - dmg * shot.sail * 1.6);
    const killed = Math.round(dmg * shot.crew * 0.45);
    ship.crew = Math.max(0, ship.crew - killed);
    this.damageDealt += dmg;
    ship.aggro = 1;
    if (Math.random() < 0.18) this.game.seascape.spawnPickup(ship.x, ship.z, Math.random() < 0.5 ? 'cargo' : 'crew', 1);
    this.game.sound?.play('hit');
    this.game.ui.hitMarker(projectile.shot, dmg, killed);
    if (ship.hull <= 0 && ship.alive) this.queueSink(ship);
  }
  playerHit(projectile) {
    const game = this.game;
    const ps = game.playerShip;
    const dmg = projectile.damage;
    ps.damageHull(dmg);
    const killed = Math.max(1, Math.round(dmg * 0.12));
    ps.killCrew(killed);
    game.world.stats.crewLost = (game.world.stats.crewLost || 0) + killed;
    game.ui.hitMarker('incoming', dmg, killed);
    game.cameraShake = Math.max(game.cameraShake || 0, 0.9);
    game.sound?.play('hit');
    if (ps.hullPct <= 0.02) game.onPlayerShipSunk();
  }
  queueSink(ship) {
    this.sinkingQueue.push({ ship, t: 0, done: false });
    ship.alive = false;
    ship.hull = 0;
    this.game.sound?.play('sink');
    this.game.ui.banner(`${ship.name} is sinking!`);
  }
  finishSink(ship) {
    const game = this.game;
    const def = SHIP_DEFS[ship.shipId] || SHIP_DEFS.sloop;
    game.world.player.stats.shipsSunk++;
    game.addFame(ship.nemesisId ? 8 : 1, `sank the ${def.name} ${ship.name}`);
    if (ship.nation === 'Pirate') {
      game.changeReputation('England', 1);
      game.changeReputation('France', 1);
      game.changeReputation('Spain', 1);
      game.changeReputation('Netherlands', 1);
    } else {
      game.changeReputation(ship.nation, -7);
      for (const n of ['England', 'France', 'Spain', 'Netherlands']) if (n !== ship.nation && game.world.atWar(n, ship.nation)) game.changeReputation(n, 3);
    }
    const lootGold = Math.round((ship.gold || 200) * 0.35);
    game.world.player.gold += lootGold;
    game.world.player.goldEarned += lootGold;
    game.ui.toast(`+${lootGold} gold salvaged from ${ship.name}`, 'good');
    for (const [good, qty] of Object.entries(ship.cargo || {})) {
      if (Math.random() < 0.5) game.addCargo(good, Math.round(qty * 0.4));
    }
    if (ship.nemesisId) game.onNemesisDefeated(ship.nemesisId);
    game.playerShip.crew = Math.min(game.playerShip.crewCap, game.playerShip.state.crew + 2);
    game.quests?.onKill?.(ship);
    game.seascape.removeShip(ship);
    const idx = game.world.aiShips.indexOf(ship);
    if (idx >= 0) game.world.aiShips.splice(idx, 1);
  }
}
function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
