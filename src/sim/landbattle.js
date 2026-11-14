// Real-time land battle: squad-level command against a town garrison and fort.
// Squads move, engage, take casualties and break; siege guns batter the walls.
// The player can bombard from the ship or lead the landing party ashore.
import { clamp } from '../core/rng.js';

let squadSeq = 0;

export const SQUAD_TYPES = {
  boarders: { name: 'Boarders', soldiers: 24, damage: 1.2, morale: 70, speed: 5.5, color: '#c9463f' },
  marines: { name: 'Marines', soldiers: 18, damage: 1.5, morale: 80, speed: 4.6, color: '#4a6fbf' },
  gunners: { name: 'Gunners', soldiers: 14, damage: 2.0, morale: 55, speed: 3.8, color: '#d8b13c' },
  militia: { name: 'Garrison', soldiers: 22, damage: 1.0, morale: 55, speed: 4.2, color: '#8a8a8a' },
};

export class LandBattle {
  constructor({ world, port = null, difficulty = 1, rng = Math.random } = {}) {
    this.world = world;
    this.port = port;
    this.rng = typeof rng === 'function' ? { next: rng, float: (a, b) => a + rng() * (b - a) } : rng;
    this.difficulty = difficulty;
    this.time = 0;
    this.status = 'active';
    this.selected = 0;
    this.bombardCooldown = 0;
    this.fort = { hp: 300 + (port?.defense || 2) * 120, maxHp: 300 + (port?.defense || 2) * 120, guns: (port?.defense || 2) * 2, fireTimer: 3 };
    const crew = world?.ship?.crew || 40;
    const nSquads = clamp(Math.floor(crew / 14), 2, 4);
    this.playerSquads = [];
    for (let i = 0; i < nSquads; i++) {
      const type = i === 0 ? 'boarders' : i === 1 ? 'marines' : 'gunners';
      const spec = SQUAD_TYPES[type];
      this.playerSquads.push(makeSquad('player', spec, -40 + i * 10, 40 - i * 4, i));
    }
    this.enemySquads = [];
    const garrison = clamp(Math.floor((port?.garrison || 60) / 22), 2, 5);
    for (let i = 0; i < garrison; i++) {
      this.enemySquads.push(makeSquad('enemy', SQUAD_TYPES.militia, -20 + i * 9, -24 - i * 3, i));
    }
    this.log = [];
  }

  squads(side = null) {
    const all = [...this.playerSquads, ...this.enemySquads];
    return side ? all.filter((s) => s.side === side) : all;
  }
  alive(side) { return this.squads(side).filter((s) => s.status === 'active'); }
  select(index) { if (this.playerSquads[index]) this.selected = index; return this.playerSquads[this.selected]; }

  order(type, { squadId = null, x = null, z = null, targetId = null } = {}) {
    const squad = squadId != null ? this.playerSquads.find((s) => s.id === squadId) : this.playerSquads[this.selected];
    if (!squad || squad.status !== 'active') return { ok: false };
    squad.order = { type, x, z, targetId };
    if (type === 'charge') {
      const target = this.enemySquads.find((s) => s.id === targetId) || this.nearestEnemy(squad);
      if (target) { squad.order.x = target.x; squad.order.z = target.z; squad.order.targetId = target.id; }
    }
    this.log.push({ t: this.time, text: `${squad.name}: ${type}` });
    return { ok: true, squad };
  }

  nearestEnemy(squad) {
    const foes = this.squads(squad.side === 'player' ? 'enemy' : 'player').filter((s) => s.status === 'active');
    return foes.sort((a, b) => dist(a, squad) - dist(b, squad))[0] || null;
  }

  bombard() {
    if (this.bombardCooldown > 0) return { ok: false, reason: 'The guns are reloading' };
    const shipGuns = this.world?.ship ? (this.world.ship.classId === 'ship_of_the_line' ? 40 : 12) : 0;
    if (!shipGuns) return { ok: false, reason: 'No ship in range' };
    this.bombardCooldown = 12;
    const dmg = Math.round((30 + shipGuns * 2) * (0.8 + this.rng.next() * 0.4));
    this.fort.hp = Math.max(0, this.fort.hp - dmg);
    this.log.push({ t: this.time, text: `Naval bombardment: ${dmg} damage to the fort` });
    this.checkOutcome();
    return { ok: true, damage: dmg };
  }

  update(dt) {
    if (this.status !== 'active') return this.events?.splice?.(0) || [];
    this.time += dt;
    this.bombardCooldown = Math.max(0, this.bombardCooldown - dt);
    for (const s of this.squads()) {
      if (s.status !== 'active') continue;
      this.updateSquad(s, dt);
    }
    // Fort guns.
    this.fort.fireTimer -= dt;
    if (this.fort.fireTimer <= 0 && this.fort.hp > 0) {
      this.fort.fireTimer = 6 + this.rng.float(0, 3);
      const targets = this.alive('player');
      if (targets.length) {
        const t = targets[Math.floor(this.rng.next() * targets.length)];
        const dmg = Math.round(this.rng.float(2, 6) * (1 + (this.port?.defense || 2) * 0.2) * this.difficulty);
        this.applyCasualties(t, dmg, 0.5);
        this.log.push({ t: this.time, text: `Fort guns hit ${t.name}` });
      }
    }
    this.checkOutcome();
    return [];
  }

  updateSquad(s, dt) {
    const foes = this.squads(s.side === 'player' ? 'enemy' : 'player').filter((x) => x.status === 'active');
    let target = s.order.targetId ? foes.find((f) => f.id === s.order.targetId) : null;
    if (!target) target = this.nearestEnemy(s);
    const targetDist = target ? dist(s, target) : Infinity;

    if (s.order.type === 'hold' && s.order.x == null) {
      // Hold position, fire if in range.
      if (target && targetDist < s.range) this.exchangeFire(s, target, dt);
      return;
    }
    if (s.order.type === 'move' || s.order.type === 'charge' || s.order.x != null) {
      const tx = s.order.x ?? target?.x, tz = s.order.z ?? target?.z;
      if (tx != null) {
        const d = Math.hypot(tx - s.x, tz - s.z);
        if (d > 2.5) this.moveToward(s, tx, tz, dt);
      }
    }
    if (target && targetDist < s.range) this.exchangeFire(s, target, dt);
    if (s.order.type === 'charge' && target && targetDist < 4) {
      // Melee shock.
      s.meleeTimer = (s.meleeTimer || 0) - dt;
      if (s.meleeTimer <= 0) {
        s.meleeTimer = 1.4;
        const dmg = Math.round(2 + s.soldiers * 0.12);
        this.applyCasualties(target, dmg, 2);
        this.log.push({ t: this.time, text: `${s.name} charges ${target.name}` });
      }
    }
  }

  moveToward(s, tx, tz, dt) {
    const d = Math.hypot(tx - s.x, tz - s.z) || 1;
    s.heading = Math.atan2(tx - s.x, tz - s.z);
    s.x += (tx - s.x) / d * s.speed * dt;
    s.z += (tz - s.z) / d * s.speed * dt;
  }

  exchangeFire(s, target, dt) {
    s.fireTimer = (s.fireTimer || 0) - dt;
    if (s.fireTimer > 0) return;
    s.fireTimer = 2.2;
    const power = s.soldiers * s.damage * (0.5 + s.morale / 100) * (0.85 + this.rng.next() * 0.3);
    const defense = target.soldiers * 0.35 + 1;
    const casualties = Math.max(0, Math.round(power / defense * 0.5));
    this.applyCasualties(target, casualties, 1);
    this.log.push({ t: this.time, text: `${s.name} fires on ${target.name} (${casualties})` });
  }

  applyCasualties(squad, n, moraleHit = 1) {
    squad.soldiers = Math.max(0, squad.soldiers - n);
    squad.morale = clamp(squad.morale - n * 0.9 * moraleHit / this.difficulty, 0, 100);
    if (squad.soldiers <= 0 || squad.morale <= 0) {
      squad.status = 'routed';
      squad.soldiers = Math.max(0, squad.soldiers);
      this.log.push({ t: this.time, text: `${squad.name} breaks and runs` });
    }
  }

  checkOutcome() {
    const playerAlive = this.alive('player').length;
    const enemyAlive = this.alive('enemy').length;
    if (this.fort.hp <= 0 && enemyAlive === 0) { this.status = 'victory'; this.result = 'The town is taken.'; }
    else if (this.fort.hp <= 0) { this.status = 'victory'; this.result = 'The fort is breached; the garrison throws down its arms.'; }
    else if (playerAlive === 0) { this.status = 'defeat'; this.result = 'Your landing party is broken. Back to the boats.'; }
    else if (enemyAlive === 0) { this.status = 'victory'; this.result = 'The garrison breaks. The fort opens its gates.'; }
  }

  summary() {
    return {
      status: this.status,
      result: this.result,
      fortHp: Math.round(this.fort.hp),
      fortMax: this.fort.maxHp,
      playerSquads: this.playerSquads.map((s) => ({ name: s.name, soldiers: s.soldiers, morale: Math.round(s.morale), status: s.status })),
      enemySquads: this.enemySquads.map((s) => ({ name: s.name, soldiers: s.soldiers, morale: Math.round(s.morale), status: s.status })),
    };
  }
}

function makeSquad(side, spec, x, z, i) {
  squadSeq++;
  return {
    id: `sq_${squadSeq}`, side, name: `${spec.name} ${String.fromCharCode(65 + i)}`,
    x, z, heading: 0, soldiers: spec.soldiers, maxSoldiers: spec.soldiers,
    morale: spec.morale, damage: spec.damage, speed: spec.speed, range: side === 'player' ? 34 : 30,
    color: spec.color, status: 'active', order: { type: 'hold' }, fireTimer: 0,
  };
}

function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
