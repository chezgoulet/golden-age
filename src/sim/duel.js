// For Honor-style directional duel. Five stances, feints, parries, stamina,
// pistols, kicks and environmental throws. Pure state machine: the 3D duel
// scene feeds player input and renders its events, so the rules are testable.
import { clamp } from '../core/rng.js';

export const STANCES = ['high', 'mid', 'low', 'left', 'right'];

export class DuelState {
  constructor({
    player = {}, enemy = {}, rng = Math.random,
    difficulty = 1, weapon = null, loadout = null, pistolShots = 0, crateAvailable = true,
  } = {}) {
    this.rng = typeof rng === 'function' ? { next: rng, float: (a, b) => a + rng() * (b - a) } : rng;
    this.active = true;
    this.outcome = null;
    this.time = 0;
    this.events = [];
    this.difficulty = difficulty;
    const playerMax = 100 + (player.stamina || 0) * 100;
    const sword = loadout?.sword || (weapon && weapon.damage != null ? weapon : null);
    const firearm = loadout?.firearm || null;
    const shots = pistolShots || player.pistolShots || firearm?.shots || 0;
    this.loadout = loadout ? JSON.parse(JSON.stringify(loadout)) : null;
    this.player = {
      hp: player.hp ?? 100, maxHp: player.hp ?? 100,
      stamina: playerMax, maxStamina: playerMax,
      stance: 'mid', guard: 'mid',
      skill: player.skill ?? 5,
      pistolShots: shots,
      pistolLoaded: true,
      parryTimer: 0, dodgeTimer: 0, stagger: 0, guardBroken: 0,
      combo: 0, hits: 0, parries: 0, damageDealt: 0,
      weapon: weapon || sword || null,
      sword: sword || null,
      firearm: firearm || null,
      crate: crateAvailable,
      exhaustFlash: 0,
    };
    this.enemy = {
      hp: enemy.hp ?? 100, maxHp: enemy.hp ?? 100,
      stamina: enemy.stamina ?? 100, maxStamina: 100,
      stance: 'mid', guard: 'mid', skill: enemy.skill ?? 5,
      windup: 0, windupMax: 0, telegraphStance: null, attackQueued: false,
      stagger: 0, guardBroken: 0, actionTimer: 1.2, guardTimer: 1.5,
      name: enemy.name || 'the enemy captain', hits: 0, taunted: 0,
    };
    this.camera = { distance: 3.2, height: 1.6 };
    this.history = [];
  }

  emit(type, data = {}) {
    const e = { type, time: this.time, ...data };
    this.events.push(e);
    if (this.events.length > 64) this.events.shift();
    return e;
  }

  get parryWindowOpen() { return this.player.parryTimer > 0; }

  setGuard(stance) {
    if (!STANCES.includes(stance)) return;
    this.player.guard = stance;
    this.player.stance = stance;
  }

  // ---- Enemy AI ----
  update(dt) {
    if (!this.active) return this.events.splice(0);
    this.time += dt;
    const p = this.player, e = this.enemy;
    p.parryTimer = Math.max(0, p.parryTimer - dt);
    p.dodgeTimer = Math.max(0, p.dodgeTimer - dt);
    p.stagger = Math.max(0, p.stagger - dt);
    p.guardBroken = Math.max(0, p.guardBroken - dt);
    p.exhaustFlash = Math.max(0, p.exhaustFlash - dt);
    e.stagger = Math.max(0, e.stagger - dt);
    e.guardBroken = Math.max(0, e.guardBroken - dt);
    const regen = 8 * dt * (1 + (p.skill - 5) * 0.06);
    p.stamina = clamp(p.stamina + regen, 0, p.maxStamina);
    e.stamina = clamp(e.stamina + 6 * dt, 0, e.maxStamina);
    e.taunted = Math.max(0, e.taunted - dt);

    if (!e.attackQueued && e.stagger <= 0) {
      e.actionTimer -= dt;
      e.guardTimer -= dt;
      if (e.guardTimer <= 0) {
        e.guardTimer = this.rng.float(1.0, 2.2);
        e.guard = STANCES[Math.floor(this.rng.next() * STANCES.length)];
        e.stance = e.guard;
      }
      if (e.actionTimer <= 0) {
        const aggression = 0.45 + e.skill * 0.05 + this.difficulty * 0.06;
        if (this.rng.next() < aggression) {
          this.beginEnemyAttack();
        } else {
          e.actionTimer = this.rng.float(0.5, 1.4);
        }
      }
    }
    // Resolve a telegraphed attack.
    if (e.attackQueued) {
      e.windup -= dt;
      if (e.windup <= 0) this.resolveEnemyAttack();
    }
    if (p.hp <= 0 && this.active) this.finish('loss');
    if (e.hp <= 0 && this.active) this.finish('win');
    return this.events.splice(0);
  }

  beginEnemyAttack() {
    const e = this.enemy;
    const stance = STANCES[Math.floor(this.rng.next() * STANCES.length)];
    e.attackQueued = true;
    e.telegraphStance = stance;
    e.windupMax = clamp(1.05 - e.skill * 0.04 - this.difficulty * 0.05, 0.45, 1.1);
    e.windup = e.windupMax;
    e.stamina = Math.max(0, e.stamina - 12);
    this.emit('telegraph', { stance, windup: e.windupMax });
  }

  resolveEnemyAttack() {
    const p = this.player, e = this.enemy;
    e.attackQueued = false;
    const stance = e.telegraphStance;
    let result;
    if (p.dodgeTimer > 0) {
      result = 'dodged';
      this.emit('dodged', { stance });
    } else if (p.parryTimer > 0) {
      result = 'parried';
      p.parries++;
      e.stagger = 1.1;
      e.stamina = Math.max(0, e.stamina - 22);
      p.stamina = Math.max(0, p.stamina - 10);
      this.emit('parried', { stance, perfect: p.parryTimer > 0.18 });
      if (p.parryTimer > 0.22) {
        e.hp = Math.max(0, e.hp - 8);
        this.emit('riposte', { damage: 8 });
      }
    } else if (p.guard === stance && p.guardBroken <= 0) {
      result = 'blocked';
      p.stamina = Math.max(0, p.stamina - 14);
      this.emit('blocked', { stance });
      if (p.stamina <= 0) { p.guardBroken = 1.2; this.emit('guardBroken'); }
    } else {
      result = 'hit';
      const dmg = this.enemyDamage();
      p.hp = Math.max(0, p.hp - dmg);
      e.hits++;
      this.emit('hit', { damage: dmg, stance, hp: p.hp });
    }
    e.actionTimer = this.rng.float(0.7, 1.9);
    e.telegraphStance = null;
    this.history.push({ t: this.time, attacker: 'enemy', result, stance });
    return result;
  }

  enemyDamage() {
    const base = 9 + this.enemy.skill * 1.2;
    return Math.round(base * (0.8 + this.rng.next() * 0.4) * this.difficulty);
  }

  // ---- Player actions ----
  spendStamina(n) {
    const p = this.player;
    if (p.stamina < n) { p.exhaustFlash = 0.4; this.emit('exhausted'); return false; }
    p.stamina -= n;
    return true;
  }

  attack(stance = this.player.stance) {
    if (!this.active || this.player.stagger > 0) return null;
    const sw = this.player.sword || this.player.weapon || {};
    const speed = clamp(1 + (sw.attackSpeed || 0), 0.65, 1.6);
    if (!this.spendStamina(Math.max(8, 14 / speed))) return null;
    this.player.stance = stance;
    const e = this.enemy;
    const blocked = e.guard === stance && e.guardBroken <= 0 && e.stagger <= 0 && e.attackQueued === false;
    let damage = 0;
    let result;
    if (blocked) {
      result = 'blocked';
      // Heavy weapons rattle a guard even when parried.
      const guardChip = 10 + (sw.stagger || 0) * 8;
      e.stamina = Math.max(0, e.stamina - guardChip);
      if ((sw.stagger || 0) > 0 && e.stamina <= 0) e.guardBroken = 0.8;
      this.emit('enemyBlocked', { stance });
    } else {
      result = 'hit';
      const skillBonus = 1 + (this.player.skill - 5) * 0.05;
      const weaponBonus = 1 + (sw.damage || 0);
      damage = Math.round((11 + this.player.skill * 0.8) * skillBonus * weaponBonus * (0.85 + this.rng.next() * 0.35) * (e.stagger > 0 ? 1.6 : 1));
      e.hp = Math.max(0, e.hp - damage);
      this.player.hits++;
      this.player.combo++;
      this.player.damageDealt += damage;
      if ((sw.stagger || 0) > 0 && this.rng.next() < Math.min(0.75, 0.25 + sw.stagger)) e.stagger = Math.max(e.stagger, 0.35 + sw.stagger * 0.6);
      this.emit('enemyHit', { damage, stance, hp: e.hp, combo: this.player.combo });
      if (e.stagger > 0) e.stagger = Math.max(0, e.stagger - 0.4);
    }
    this.history.push({ t: this.time, attacker: 'player', result, stance });
    if (e.hp <= 0) this.finish('win');
    return result;
  }

  parry() {
    if (!this.active || this.player.stagger > 0) return false;
    if (!this.spendStamina(8)) return false;
    const sw = this.player.sword || this.player.weapon || {};
    const window = clamp(0.42 + (sw.parryWindow || 0), 0.35, 0.9);
    this.player.parryTimer = window;
    this.emit('parryWindow', { duration: window });
    return true;
  }

  dodge() {
    if (!this.active) return false;
    if (!this.spendStamina(16)) return false;
    this.player.dodgeTimer = 0.5;
    this.emit('dodge');
    return true;
  }

  feint() {
    if (!this.active) return false;
    if (!this.spendStamina(10)) return false;
    // Feinting forces the enemy to commit: their guard opens and they lose stamina.
    const e = this.enemy;
    if (e.guardBroken <= 0) {
      e.guardBroken = 1.1;
      e.stamina = Math.max(0, e.stamina - 16);
      this.emit('feint', { opened: true });
    } else {
      this.emit('feint', { opened: false });
    }
    return true;
  }

  kick() {
    if (!this.active) return false;
    if (!this.spendStamina(18)) return false;
    const e = this.enemy;
    if (e.attackQueued && e.windup < 0.25) {
      this.emit('kick', { connected: false });
      return false;
    }
    const connected = this.rng.next() < 0.55 + (this.player.skill - 5) * 0.05;
    if (connected) {
      e.stagger = Math.max(e.stagger, 0.8);
      e.hp = Math.max(0, e.hp - Math.round(4 + this.player.skill * 0.4));
      this.emit('kick', { connected: true });
      if (e.hp <= 0) this.finish('win');
    } else {
      this.player.stagger = 0.5;
      this.emit('kick', { connected: false });
    }
    return connected;
  }

  pistol() {
    const p = this.player;
    if (!this.active || p.pistolShots <= 0 || !p.pistolLoaded) {
      this.emit('pistol', { fired: false });
      return false;
    }
    p.pistolShots--;
    p.pistolLoaded = false;
    const fa = p.firearm || {};
    const dmg = Math.round((26 + this.rng.next() * 12) * (1 + (fa.damage || 0)));
    this.enemy.hp = Math.max(0, this.enemy.hp - dmg);
    if ((fa.stagger || 0) > 0) this.enemy.stagger = Math.max(this.enemy.stagger, 0.5 + fa.stagger * 0.5);
    this.emit('pistol', { fired: true, damage: dmg, stagger: fa.stagger || 0 });
    if (this.enemy.hp <= 0) this.finish('win');
    return true;
  }

  reloadPistol() {
    const p = this.player;
    if (p.pistolShots <= 0) return false;
    p.pistolLoaded = true;
    this.emit('reload', { shots: p.pistolShots });
    return true;
  }

  // Refill the piece between exchanges (kept separate from the single reload
  // so old duel scripts remain deterministic).
  reloadFirearm() {
    const p = this.player;
    const fa = p.firearm || {};
    if (!p.firearm) return false;
    p.pistolShots = Math.max(p.pistolShots, (fa.shots || 1) - (p.pistolLoaded ? 0 : 0));
    if (!p.pistolLoaded) { p.pistolShots = Math.max(0, p.pistolShots - 1); p.pistolLoaded = true; }
    this.emit('reload', { shots: p.pistolShots });
    return true;
  }

  throwCrate() {
    const p = this.player;
    if (!this.active || !p.crate) return false;
    p.crate = false;
    const connected = this.rng.next() < 0.6;
    if (connected) {
      this.enemy.stagger = 1.2;
      this.enemy.hp = Math.max(0, this.enemy.hp - 14);
      this.emit('crate', { connected: true });
      if (this.enemy.hp <= 0) this.finish('win');
    } else this.emit('crate', { connected: false });
    return connected;
  }

  taunt() {
    const e = this.enemy;
    e.stamina = Math.max(0, e.stamina - 14 - (this.player.skill - 5) * 2);
    this.emit('taunt');
    return true;
  }

  serialize() {
    return {
      active: this.active, outcome: this.outcome, time: this.time, difficulty: this.difficulty,
      loadout: this.loadout ? JSON.parse(JSON.stringify(this.loadout)) : null,
      player: JSON.parse(JSON.stringify(this.player)),
      enemy: JSON.parse(JSON.stringify(this.enemy)),
      history: JSON.parse(JSON.stringify(this.history)),
    };
  }

  static from(data, { rng = Math.random, difficulty = 1 } = {}) {
    if (!data) return null;
    const d = new DuelState({
      rng,
      difficulty: data.difficulty ?? difficulty,
      player: { skill: data.player?.skill ?? 5, hp: data.player?.maxHp ?? 100 },
      enemy: { skill: data.enemy?.skill ?? 5, hp: data.enemy?.maxHp ?? 100, name: data.enemy?.name },
    });
    Object.assign(d.player, data.player || {});
    Object.assign(d.enemy, data.enemy || {});
    if (data.loadout) d.loadout = JSON.parse(JSON.stringify(data.loadout));
    d.active = !!data.active;
    d.outcome = data.outcome || null;
    d.time = data.time || 0;
    d.history = data.history || [];
    return d;
  }

  finish(outcome) {
    if (!this.active) return;
    this.active = false;
    this.outcome = outcome;
    this.emit(outcome === 'win' ? 'victory' : 'defeat', { time: this.time });
    if (outcome === 'win') this.enemy.hp = 0; else this.player.hp = 0;
  }
}

// Skill helper shared by boarding and duels.
export function duelRating(player, modifiers = {}) {
  return 4 + (player.skillPoints || 0) * 0.2 + (modifiers.damage || 0) * 20 + (player.skills?.length || 0) * 0.15;
}

export function captainSkillFor(entity) {
  const base = { pirate: 6, navy: 6.5, nemesis: 9, legend: 9.5, merchant: 3.5, smuggler: 4.5 }[entity?.kind] || 5;
  return clamp(base + (entity?.tier || 0), 1, 10);
}
