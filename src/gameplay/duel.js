// For Honor-style directional swordfighting: left / high / right / low stances,
// feints, parries, stamina, kicks, pistols and environmental stumbles.
import * as THREE from 'three';
import { buildCharacter, animateCharacter, materials } from '../render/models.js';
import { clamp } from '../core/rng.js';
import { SHIP_DEFS } from '../game/data.js';

export const STANCES = [
  { id: 'left', label: 'Left', key: 'U', icon: '↙' },
  { id: 'high', label: 'High', key: 'I', icon: '↑' },
  { id: 'right', label: 'Right', key: 'O', icon: '↗' },
  { id: 'low', label: 'Low', key: 'K', icon: '↓' },
];
const STANCE_ACTIONS = { left: 'attackLeft', high: 'attackHigh', right: 'attackRight', low: 'attackLow' };

export class Duel {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.group.visible = false;
    this.active = false;
    this.playerModel = null;
    this.enemyModel = null;
    this.player = null;
    this.enemy = null;
    this.state = 'idle';
    this.timer = 0;
    this.telegraph = null;
    this.telegraphTimer = 0;
    this.playerAttack = null;
    this.enemyStagger = 0;
    this.playerStagger = 0;
    this.combo = 0;
    this.pistolShots = 1;
    this.kickCooldown = 0;
    this.dodgeTimer = 0;
    this.lastResult = null;
    this.onWin = null;
    this.onLose = null;
    this.help = 'U/I/O/K attack a stance · same direction parries · N feint · B kick · P pistol · V dodge';
  }
  start(opts) {
    const game = this.game;
    const def = SHIP_DEFS[game.flagship().defId] || SHIP_DEFS.sloop;
    this.group.clear();
    // deck
    const arena = buildArena(def);
    this.group.add(arena);
    this.playerModel = buildCharacter({ coat: 'cream', sword: true, pirateHat: false });
    this.playerModel.position.set(0, 0.15, 3.2);
    this.playerModel.rotation.y = 0;
    this.enemyModel = buildCharacter({ coat: opts.enemyCoat || 'red', sword: true, pirateHat: true, skinDark: opts.skinDark });
    this.enemyModel.position.set(0, 0.15, -3.2);
    this.enemyModel.rotation.y = Math.PI;
    this.playerModel.visible = true;
    this.enemyModel.visible = true;
    this.enemyModel.scale.setScalar(1.02);
    this.group.add(this.playerModel, this.enemyModel);
    // place at the fight location (deck at sea or a yard in town)
    const ps = game.playerShip;
    const pos = opts.position || { x: ps.x * 1000, z: ps.z * 1000 };
    const y = opts.position ? 0.6 : ((game.ocean?.heightAt(ps.x, ps.z) || 0) + 2.4);
    this.group.position.set(pos.x, y, pos.z);
    this.group.rotation.y = opts.heading != null ? opts.heading : -ps.heading;
    this.group.visible = true;
    this.active = true;
    this.state = 'intro';
    this.timer = 0;
    this.player = {
      name: game.world.player.name, hp: 100, maxHp: 100,
      stamina: 100, stance: 'mid', guard: 'mid', parryWindow: 0,
      damageMul: 1 + game.skills().damage, staminaRegen: 12 + game.skills().stamina * 20,
    };
    this.enemy = {
      name: opts.name || 'Enemy Captain', hp: opts.hp || 100, maxHp: opts.hp || 100,
      stamina: 100, stance: 'mid', guard: opts.guard || 'high',
      damage: opts.damage || 13, aggression: opts.aggression || 1,
      portrait: opts.portrait || 'red', skill: opts.skill || 1,
    };
    this.pistolShots = 1 + (game.skills().pistol || 0) + (game.hasItem('brace_pistols') ? 1 : 0);
    this.onWin = opts.onWin; this.onLose = opts.onLose;
    this.combo = 0;
    this.help = opts.help || this.help;
    game.mode = 'duel';
    game.ui.showDuel(this);
    game.ui.setControls(this.help);
    game.ui.banner(opts.banner || 'En Garde!');
    game.sound?.play('duel_start');
    game.cameraRig.yaw = 0;
  }
  update(dt) {
    if (!this.active) return;
    const game = this.game;
    const inp = game.input;
    this.timer += dt;
    this.telegraphTimer -= dt;
    this.enemyStagger = Math.max(0, this.enemyStagger - dt);
    this.playerStagger = Math.max(0, this.playerStagger - dt);
    this.kickCooldown = Math.max(0, this.kickCooldown - dt);
    this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
    if (this.state === 'intro' && this.timer > 1.1) { this.state = 'fight'; this.timer = 0; this.scheduleTelegraph(); }
    if (this.state === 'end') {
      if (this.timer > 2.2) this.finish();
      this.animate(dt);
      return;
    }
    if (this.state === 'fight') {
      // stamina regen
      this.player.stamina = Math.min(100, this.player.stamina + this.player.staminaRegen * dt);
      this.enemy.stamina = Math.min(100, this.enemy.stamina + 9 * dt);
      // stances
      for (const s of STANCES) {
        if (inp.consume(STANCE_ACTIONS[s.id])) this.stanceInput(s.id);
      }
      if (inp.consume('parry')) this.parryInput();
      if (inp.consume('feint')) this.feint();
      if (inp.consume('kick')) this.kick();
      if (inp.consume('pistol')) this.pistol();
      if (inp.consume('dodge')) this.dodge();
      // telegraph resolution
      if (this.telegraph) {
        this.telegraph.timer -= dt;
        if (this.telegraph.timer <= 0) {
          if (this.telegraph.parried) {
            this.enemyStagger = 1.1;
            this.combo++;
            game.sound?.play('parry');
            game.ui.toast('Parried! Strike now.', 'good');
          } else if (this.telegraph.dodged) {
            game.ui.toast('Evaded.', 'good');
          } else {
            const dmg = this.enemy.damage * (0.8 + Math.random() * 0.4) * (this.telegraph.stance === this.player.guard ? 0.55 : 1);
            this.player.hp = Math.max(0, this.player.hp - dmg);
            game.ui.toast(`${this.enemy.name} strikes ${this.telegraph.stance}! −${Math.round(dmg)}`, 'bad');
            game.sound?.play('hit');
            game.cameraShake = 0.5;
            this.combo = 0;
          }
          this.telegraph = null;
          this.scheduleTelegraph();
          if (this.player.hp <= 0) this.endDuel(false);
        }
      } else if (this.telegraphTimer <= 0) {
        this.scheduleTelegraph();
      }
      // Player attack windup
      if (this.playerAttack) {
        this.playerAttack.timer -= dt;
        if (this.playerAttack.timer <= 0) {
          this.resolvePlayerAttack();
          this.playerAttack = null;
        }
      }
    }
    this.animate(dt);
    game.ui.updateDuel(this);
  }
  scheduleTelegraph() {
    if (this.state !== 'fight') return;
    const stalk = this.enemy.aggression;
    this.telegraphTimer = (1.5 + Math.random() * 1.4) / stalk;
    const stances = STANCES.map((s) => s.id);
    const stance = stances[Math.floor(Math.random() * stances.length)];
    this.telegraph = { stance, timer: Math.max(0.45, 0.78 - this.enemy.aggression * 0.08), parried: false, dodged: false };
    this.enemy.stance = stance;
    this.game.sound?.play('telegraph');
  }
  stanceInput(stance) {
    // If a telegraph is live and matches, parry; otherwise attack in that stance.
    if (this.telegraph && this.telegraph.stance === stance && this.telegraph.timer > 0) {
      const needed = 10 + (this.enemy.aggression || 1) * 4;
      if (this.player.stamina >= needed) {
        this.player.stamina -= needed;
        this.telegraph.parried = true;
        this.player.parriedThis = true;
        this.game.ui.flashStance(stance, 'parry');
        this.game.sound?.play('clang');
        return;
      }
    }
    if (this.playerAttack || this.playerStagger > 0) return;
    if (this.player.stamina < 12) { this.game.ui.toast('Too winded to attack.', 'warn'); return; }
    this.player.stamina -= 16;
    this.player.stance = stance;
    this.playerAttack = { stance, timer: 0.22 };
    this.game.ui.flashStance(stance, 'attack');
    // interrupt telegraph? no: trading blows
  }
  resolvePlayerAttack() {
    const game = this.game;
    const atk = this.playerAttack;
    if (!atk) return;
    const enemyGuard = this.enemy.guard;
    const staggered = this.enemyStagger > 0;
    if (enemyGuard === atk.stance && !staggered) {
      this.enemy.stamina = Math.max(0, this.enemy.stamina - 8);
      game.sound?.play('blocked');
      game.ui.toast(`${this.enemy.name} blocks.`, 'warn');
      this.combo = 0;
      return;
    }
    let dmg = (11 + Math.random() * 8) * this.player.damageMul * (staggered ? 1.7 : 1);
    dmg *= 1 + Math.min(0.5, this.combo * 0.08);
    this.enemy.hp = Math.max(0, this.enemy.hp - dmg);
    this.combo++;
    game.sound?.play('hit_flesh');
    game.ui.hitMarker('duel', dmg, 0);
    game.cameraShake = 0.35;
    // Enemy changes guard after taking a hit
    const guards = STANCES.map((s) => s.id);
    this.enemy.guard = guards[Math.floor(Math.random() * guards.length)];
    if (this.enemy.hp <= 0) this.endDuel(true);
    else if (this.enemy.hp < this.enemy.maxHp * 0.25 && Math.random() < 0.25) {
      game.ui.toast(`${this.enemy.name} is bleeding and desperate.`, 'good');
    }
  }
  parryInput() {
    if (this.player.stamina < 8) return;
    this.player.stamina -= 8;
    this.player.parryWindow = 0.4;
    if (this.telegraph) {
      const needed = 10;
      this.telegraph.parried = true;
      this.enemyStagger = 0.9;
      this.game.ui.toast('Perfect parry!', 'good');
    }
  }
  feint() {
    if (this.player.stamina < 10) return;
    this.player.stamina -= 10;
    this.combo = 0;
    const guards = STANCES.map((s) => s.id);
    this.enemy.guard = guards[Math.floor(Math.random() * guards.length)];
    this.game.ui.toast('Feint — his guard shifts.', 'info');
    this.game.sound?.play('whoosh');
  }
  kick() {
    if (this.kickCooldown > 0 || this.player.stamina < 20) return;
    this.kickCooldown = 1.5;
    this.player.stamina -= 20;
    this.enemyStagger = Math.max(this.enemyStagger, 1.0);
    this.enemy.hp = Math.max(0, this.enemy.hp - 5 * (1 + (this.game.skills().kick || 0)));
    this.game.ui.toast('Kick connects — he staggers!', 'good');
    this.game.sound?.play('kick');
    if (this.enemy.hp <= 0) this.endDuel(true);
  }
  pistol() {
    if (this.pistolShots <= 0) { this.game.ui.toast('No powder left.', 'warn'); return; }
    this.pistolShots--;
    const dmg = 26;
    this.enemy.hp = Math.max(0, this.enemy.hp - dmg);
    this.game.ui.hitMarker('pistol', dmg, 0);
    this.game.ui.toast('Pistol shot!', 'good');
    this.game.sound?.play('pistol');
    if (this.enemy.hp <= 0) this.endDuel(true);
  }
  dodge() {
    if (this.player.stamina < 14) return;
    this.player.stamina -= 14;
    this.dodgeTimer = 0.45;
    if (this.telegraph) this.telegraph.dodged = true;
    this.game.sound?.play('whoosh');
  }
  endDuel(won) {
    if (this.state === 'end') return;
    this.state = 'end';
    this.timer = 0;
    this.lastResult = won;
    this.playerModel.visible = true;
    if (won) {
      this.enemyModel.rotation.z = Math.PI / 2;
      this.enemyModel.position.y = 0.3;
      this.game.ui.banner('Victory');
      this.game.sound?.play('victory');
    } else {
      this.playerModel.rotation.z = Math.PI / 2;
      this.playerModel.position.y = 0.3;
      this.game.ui.banner('Defeated');
      this.game.sound?.play('defeat');
    }
    this.game.ui.hideDuel();
  }
  finish() {
    this.active = false;
    this.group.visible = false;
    this.state = 'idle';
    if (this.lastResult) { this.lastResult = null; this.onWin?.(); } else this.onLose?.();
  }
  animate(dt) {
    const t = this.game.world.time;
    animateCharacter(this.playerModel, dt, t, { speed: 0, combat: true, phase: this.playerAttack ? 'strike' : this.telegraph ? 'idle' : 'idle' });
    animateCharacter(this.enemyModel, dt, t, { speed: 0, combat: true, phase: this.state === 'end' ? 'idle' : this.telegraph ? 'windup' : 'idle' });
    const dodge = this.dodgeTimer > 0 ? 0.6 : 0;
    if (this.playerModel) {
      this.playerModel.position.z = 3.2 + dodge;
      this.playerModel.rotation.y = this.player?.stance === 'left' ? 0.3 : this.player?.stance === 'right' ? -0.3 : 0;
    }
    if (this.enemyModel) {
      this.enemyModel.rotation.y = Math.PI + (this.enemy?.guard === 'left' ? -0.25 : this.enemy?.guard === 'right' ? 0.25 : 0);
    }
  }
}
function buildArena(def) {
  const mats = materials();
  const g = new THREE.Group();
  const L = Math.max(14, def.length * 0.7), B = Math.max(7, def.beam * 0.9);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(B, 0.24, L), mats.deck);
  floor.receiveShadow = true; g.add(floor);
  for (const s of [-1, 1]) {
    g.add(makeBox(0.22, 1.0, L, mats.hullDark, s * B / 2, 0.5, 0));
    g.add(makeBox(B, 0.9, 0.22, mats.hullDark, 0, 0.45, s * L / 2));
  }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.36, 10, 8), mats.mast);
  mast.position.set(0, 5, -L * 0.1); g.add(mast);
  for (let i = 0; i < 4; i++) {
    const crate = makeBox(0.9, 0.9, 0.9, mats.deck, (i % 2 ? 1 : -1) * B * 0.36, 0.55, -L * 0.28 + i * L * 0.18);
    g.add(crate);
  }
  for (const s of [-1, 1]) {
    const lantern = new THREE.PointLight(0xffb060, 4, 22);
    lantern.position.set(s * B * 0.32, 3.2, L * 0.3);
    g.add(lantern);
  }
  const moon = new THREE.DirectionalLight(0xb8c8e8, 0.6);
  moon.position.set(5, 20, 8); g.add(moon);
  return g;
}
function makeBox(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
