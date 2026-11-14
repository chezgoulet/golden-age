// Ballroom courtship: a modern rhythm/relationship hybrid. Notes fall toward a
// beat line; successful steps build a combo, conversation choices before and
// after shift affection and can reveal map fragments or nemesis information.
import * as THREE from 'three';
import { buildCharacter, animateCharacter } from '../render/models.js';
import { DAUGHTERS } from '../game/data.js';
import { clamp } from '../core/rng.js';

const DIRECTIONS = ['left', 'up', 'right', 'down'];
const ACTION_FOR = { left: 'danceLeft', up: 'danceUp', right: 'danceRight', down: 'danceDown' };

export class Dance {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.group.visible = false;
    this.notes = [];
    this.beat = 0;
    this.beatInterval = 0.72;
    this.timer = 0;
    this.score = 0;
    this.maxScore = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.hits = 0;
    this.misses = 0;
    this.daughterId = null;
    this.onComplete = null;
    this.state = 'idle';
    this.playerModel = null;
    this.partnerModel = null;
    this.round = 0;
  }
  start(daughterId, onComplete, opts = {}) {
    const game = this.game;
    this.daughterId = daughterId;
    const daughter = DAUGHTERS[daughterId] || { name: 'the Lady', personality: 'Witty', color: '#e7c56b' };
    this.group.clear();
    this.ballroom = game.portScene?.interiors?.ballroom;
    if (this.ballroom) {
      this.ballroom.visible = true;
      this.ballroom.position.set(0, -400, 0);
    }
    // Dance floor staging in the ballroom
    this.stage = new THREE.Group();
    this.stage.position.set(0, -400, 0);
    this.group.add(this.stage);
    this.playerModel = buildCharacter({ coat: 'cream', sword: false });
    this.partnerModel = buildCharacter({ coat: 'cream', dress: true, skinDark: opts.skinDark });
    this.partnerModel.children.forEach((c) => { if (c.material && c.geometry?.type === 'ConeGeometry' && c.position.y < 1.0) c.material = new THREE.MeshStandardMaterial({ color: new THREE.Color(daughter.color), roughness: 0.85 }); });
    this.playerModel.position.set(-0.9, 0.1, 1.2);
    this.partnerModel.position.set(0.9, 0.1, 1.2);
    this.playerModel.rotation.y = Math.PI / 2;
    this.partnerModel.rotation.y = -Math.PI / 2;
    this.stage.add(this.playerModel, this.partnerModel);
    this.group.visible = true;
    game.mode = 'dance';
    game.modeBeforeDance = 'port';
    game.camera.position.set(0, -396.6, 7.2);
    game.camera.lookAt(0, -399.3, 0.5);
    // notes
    this.notes = [];
    const difficulty = daughter.personality === 'Bold' || daughter.personality === 'Fiery' ? 1.15 : 0.95;
    this.beatInterval = 0.78 / difficulty;
    const total = 24;
    for (let i = 0; i < total; i++) {
      this.notes.push({
        time: 2.0 + i * this.beatInterval,
        dir: DIRECTIONS[(i * 3 + (i % 2)) % 4],
        judged: false, result: null,
      });
    }
    this.timer = 0;
    this.score = 0; this.maxScore = total; this.combo = 0; this.bestCombo = 0;
    this.hits = 0; this.misses = 0;
    this.active = true;
    this.state = 'dancing';
    this.onComplete = onComplete;
    this.daughter = daughter;
    game.ui.showDance(daughter, this);
    game.ui.setControls('WASD — step to the music · stay on the beat');
    game.ui.banner(`Dancing with ${daughter.name}`);
    game.sound?.play('dance_start');
  }
  update(dt) {
    if (!this.active) return;
    const game = this.game;
    const inp = game.input;
    this.timer += dt;
    // animate waltz
    const t = this.timer;
    const sway = Math.sin(t * 2.6);
    if (this.playerModel) {
      this.playerModel.position.set(-1.0 + sway * 0.3, 0.1 + Math.abs(Math.sin(t * 2.6)) * 0.04, 1.2 + Math.cos(t * 2.6) * 0.2);
      this.playerModel.rotation.y = Math.PI / 2 + sway * 0.18;
    }
    if (this.partnerModel) {
      this.partnerModel.position.set(1.0 + sway * 0.3, 0.1 + Math.abs(Math.cos(t * 2.6)) * 0.04, 1.2 - Math.cos(t * 2.6) * 0.2);
      this.partnerModel.rotation.y = -Math.PI / 2 - sway * 0.18;
    }
    this.stage.rotation.y = Math.sin(t * 0.7) * 0.2;
    // judge notes
    for (const n of this.notes) {
      if (n.judged) continue;
      const until = n.time - this.timer;
      if (until < -0.3) {
        n.judged = true; n.result = 'miss'; this.misses++; this.combo = 0;
        game.sound?.play('dance_miss');
        continue;
      }
      if (until > 0.5) continue;
      for (const dir of DIRECTIONS) {
        if (inp.consume(ACTION_FOR[dir])) {
          if (dir === n.dir) {
            const err = Math.abs(until);
            if (err < 0.16) { n.result = 'perfect'; this.score += 2; this.hits++; this.combo++; game.ui.toast('Perfect step!', 'good'); }
            else if (err < 0.32) { n.result = 'good'; this.score += 1; this.hits++; this.combo++; }
            else { n.result = 'miss'; this.misses++; this.combo = 0; }
            n.judged = true;
            this.bestCombo = Math.max(this.bestCombo, this.combo);
            game.sound?.play(n.result === 'miss' ? 'dance_miss' : 'dance_hit');
          } else {
            n.judged = true; n.result = 'wrong'; this.misses++; this.combo = 0;
            game.sound?.play('dance_miss');
          }
          break;
        }
      }
    }
    game.ui.updateDance(this);
    if (this.timer > 2.0 + this.notes.length * this.beatInterval + 1.5) this.finish();
    if (inp.consume('pause')) this.finish(true);
  }
  finish(aborted = false) {
    if (!this.active) return;
    this.active = false;
    this.state = 'done';
    this.group.visible = false;
    if (this.ballroom) this.ballroom.visible = false;
    const game = this.game;
    game.ui.hideDance();
    const pct = this.maxScore ? this.score / (this.maxScore * 2) : 0;
    const result = { score: this.score, pct, hits: this.hits, misses: this.misses, bestCombo: this.bestCombo, aborted };
    game.ui.banner(pct > 0.75 ? 'A Dazzling Display' : pct > 0.45 ? 'A Respectable Dance' : 'A Stumble or Two', pct > 0.75 ? 'good' : pct > 0.45 ? 'info' : 'warn');
    game.mode = 'port';
    if (game.portScene) game.portScene.playerModel.visible = true;
    game.camera.position.set(game.portScene?.portOrigin?.x || 0, 6, (game.portScene?.portOrigin?.z || 0) + 58);
    this.onComplete?.(result);
  }
}
