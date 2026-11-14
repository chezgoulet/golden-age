// Seamless boarding: the camera stays in the world while decks grind together,
// crew melee resolves in 3D, then the captains cross blades.
import * as THREE from 'three';
import { buildCharacter, animateCharacter, materials } from '../render/models.js';
import { SHIP_DEFS } from '../game/data.js';
import { clamp } from '../core/rng.js';

export class Boarding {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.group.visible = false;
    this.active = false;
    this.enemy = null;
    this.state = 'idle';
    this.allyCrew = 0;
    this.enemyCrew = 0;
    this.timer = 0;
    this.rallyCooldown = 0;
    this.crewMeshes = [];
    this.playerModel = null;
    this.enemyModel = null;
    this.captainName = '';
  }
  start(enemy) {
    const game = this.game;
    this.enemy = enemy;
    const ps = game.playerShip;
    const def = SHIP_DEFS[enemy.shipId] || SHIP_DEFS.sloop;
    this.group.clear();
    // Two decks lashed together
    const mats = materials();
    const L = Math.max(18, ps.def.length * 0.75);
    const B = Math.max(8, ps.def.beam);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(B * 1.8, 0.24, L), mats.deck);
    floor.receiveShadow = true; this.group.add(floor);
    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.1, L), mats.hullDark);
      side.position.set(s * B * 0.9, 0.55, 0); this.group.add(side);
    }
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 11, 8), mats.mast);
    mast.position.set(0, 5.5, -L * 0.25); this.group.add(mast);
    const lantern = new THREE.PointLight(0xffb060, 6, 28);
    lantern.position.set(0, 4, 0); this.group.add(lantern);
    const moon = new THREE.DirectionalLight(0xa8bcd8, 0.8);
    moon.position.set(-6, 20, 8); this.group.add(moon);
    this.group.position.set(ps.x * 1000, (game.ocean?.heightAt(ps.x, ps.z) || 0) + 2.6, ps.z * 1000);
    this.group.rotation.y = -ps.heading;
    this.group.visible = true;
    this.playerModel = buildCharacter({ coat: 'cream', sword: true });
    this.playerModel.position.set(0, 0.15, 3.2);
    this.enemyModel = buildCharacter({ coat: 'red', sword: true, pirateHat: true });
    this.enemyModel.position.set(0, 0.15, -3.4);
    this.enemyModel.rotation.y = Math.PI;
    this.group.add(this.playerModel, this.enemyModel);
    this.crewMeshes = [];
    const allyCrew = Math.min(10, ps.state.crew);
    const enemyCrew = Math.min(10, enemy.crew);
    for (let i = 0; i < 10; i++) {
      if (i < allyCrew) {
        const c = buildCharacter({ coat: i % 3 === 0 ? 'blue' : 'green', sword: true, scale: 0.95 });
        c.position.set(-B * 0.5 + (i % 5) * 1.2, 0.15, 1 + Math.floor(i / 5) * 1.4);
        c.rotation.y = 0;
        c.userData.side = 'ally';
        this.group.add(c); this.crewMeshes.push(c);
      }
      if (i < enemyCrew) {
        const c = buildCharacter({ coat: 'red', sword: true, scale: 0.95 });
        c.position.set(-B * 0.5 + (i % 5) * 1.2, 0.15, -1.5 - Math.floor(i / 5) * 1.4);
        c.rotation.y = Math.PI;
        c.userData.side = 'enemy';
        this.group.add(c); this.crewMeshes.push(c);
      }
    }
    this.allyCrew = ps.state.crew;
    this.enemyCrew = enemy.crew;
    this.captainName = enemy.captain || 'Enemy Captain';
    this.state = 'melee';
    this.timer = 0;
    this.active = true;
    game.mode = 'boarding';
    game.ui.setControls('Space — rally the boarding party · survive the melee');
    game.ui.banner('Boarders Away!');
    game.sound?.play('boarding');
    game.naval.target = null;
    game.ui.hideCombat?.();
  }
  update(dt) {
    if (!this.active) return;
    const game = this.game;
    const inp = game.input;
    this.timer += dt;
    this.rallyCooldown = Math.max(0, this.rallyCooldown - dt);
    if (this.state === 'melee') {
      // crew fight resolution
      const allyPower = this.allyCrew * (1 + game.skills().crewFight) * (0.9 + Math.random() * 0.2);
      const enemyPower = this.enemyCrew * (this.enemy.strength || 1);
      const rate = dt * 0.8;
      this.allyCrew = Math.max(0, this.allyCrew - enemyPower * rate * 0.05);
      this.enemyCrew = Math.max(0, this.enemyCrew - allyPower * rate * 0.05);
      if (inp.consume('fire') && this.rallyCooldown <= 0) {
        this.rallyCooldown = 1.4;
        this.enemyCrew = Math.max(0, this.enemyCrew - (2 + game.skills().crewFight * 6));
        game.sound?.play('hit_flesh');
        game.ui.toast('You cut a path through the boarders!', 'good');
      }
      // crew visuals
      for (const c of this.crewMeshes) {
        animateCharacter(c, dt, game.world.time, { speed: 0, combat: true, phase: Math.sin(game.world.time * 5 + c.position.x) > 0 ? 'strike' : 'windup' });
      }
      game.ui.setBoarding(this.allyCrew, this.enemyCrew, this.enemy.name);
      if (this.timer > 5.5 || this.allyCrew <= 0 || this.enemyCrew <= 0) {
        this.state = 'toDuel';
        const enemyDef = SHIP_DEFS[this.enemy.shipId] || SHIP_DEFS.sloop;
        const hp = 60 + this.enemyCrew * 5 + (enemyDef.maxCrew || 20) * 0.25 + (this.enemy.strength || 1) * 30;
        const isNemesis = !!this.enemy.nemesisId;
        this.game.duel.start({
          name: this.captainName,
          hp: Math.round(hp),
          damage: 9 + (enemyDef.maxGuns || 4) * 0.28,
          aggression: (this.enemy.strength || 1) * (isNemesis ? 1.45 : 1),
          enemyCoat: isNemesis ? 'blue' : 'red',
          banner: isNemesis ? `${this.captainName} draws his blade` : 'Cross Blades!',
          onWin: () => this.win(),
          onLose: () => this.lose(),
        });
      }
    } else if (this.state === 'toDuel') {
      // duel owns the camera and UI
    }
  }
  win() {
    const game = this.game;
    this.active = false;
    this.group.visible = false;
    const enemy = this.enemy;
    const def = SHIP_DEFS[enemy.shipId] || SHIP_DEFS.sloop;
    game.world.player.stats.shipsCaptured++;
    game.world.player.stats.duelsWon++;
    game.addFame(enemy.nemesisId ? 8 : 2, `captured the ${def.name} ${enemy.name}`);
    const playerCrew = game.playerShip.state.crew;
    const canCrewPrize = playerCrew > Math.ceil(def.maxCrew * 0.25) + 5;
    const spoils = Math.round((enemy.gold || 300) * 0.7);
    const options = [
      { label: `Loot her hold (${spoils} gold, cargo)`, value: 'loot' },
    ];
    if (canCrewPrize) options.push({ label: `Add the ${def.name} to your fleet (${Math.ceil(def.maxCrew * 0.3)} crew needed)`, value: 'fleet' });
    options.push({ label: 'Release the survivors for a favour', value: 'release' });
    if (enemy.nemesisId) options.push({ label: 'Free your family from the hold', value: 'family' });
    game.ui.showChoices({
      title: `The ${def.name} ${enemy.name} is yours`,
      text: `${enemy.captain} is disarmed and bleeding at your feet. The crew waits for your word.`,
      choices: options.map((o) => ({
        ...o,
        action: () => game.resolveBoarding(enemy, o.value),
      })),
    });
  }
  lose() {
    const game = this.game;
    this.active = false;
    this.group.visible = false;
    game.onDuelLost();
  }
}
