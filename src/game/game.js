// Game orchestrator: owns the Babylon scene, the simulated world, the player's
// ship body and every gameplay mode (sailing, naval battle, boarding, deck duel,
// port exploration, market/tavern/shipwright/governor, courtship dance, stealth,
// land battle, treasure digging, lost cities, retirement and dynasty).
import {
  Vector3, Matrix, Plane, Color3, MeshBuilder, StandardMaterial, Ray,
  ParticleSystem, DynamicTexture, Color4, TransformNode,
} from '@babylonjs/core';
import { Mat } from '../render/materials.js';
import { createRenderer, QualityController } from '../render/scene.js';
import { FFTOcean } from '../render/ocean.js';
import { SkySystem } from '../render/sky.js';
import { buildShipMesh, ShipBody, pointOfSail } from '../render/ship.js';
import { buildPortVisuals, buildDistantIsland, generateTownLayout, islandHeightAt } from '../render/port.js';
import { createCharacter, prewarmCharacters } from '../render/character.js';
import { createTownGI, createGodRays } from '../render/gi.js';
import { buildBallroom, buildRuinScene, buildDigSite, buildSimpleShip } from './scenes.js';
import { Input, DEFAULT_BINDINGS } from '../core/input.js';
import { AudioEngine } from '../core/audio.js';
import { Settings } from '../core/settings.js';
import { SaveManager, migrate } from '../core/save.js';
import { RNG, clamp, fmt } from '../core/rng.js';
import { World, portPosition } from '../sim/world.js';
import { TIME, SHIP, FAME, dateParts, fameTitle, DIFFICULTY, ECONOMY } from '../sim/config.js';
import {
  SHIP_BY_ID, PORTS, PORT_BY_ID, DAUGHTER_BY_ID, NEMESES, NEMESIS_BY_ID, LEGENDS,
  ITEM_BY_ID, GOODS, CITIES, TREASURES,
} from '../sim/content.js';
import { addFame, derivedStats, learnSkill, retirementSummary, createHeir, pushLog } from '../sim/player.js';
import { trade, priceFor, investWarehouse, warehouseDeposit, warehouseWithdraw, cargoFree, itemStock, availabilityForShipyard, createTradeRoute, bestSellPorts } from '../sim/economy.js';
import { hireCrew, hireSpecialist, crewReport, buyRound, adjustMorale } from '../sim/crew.js';
import { resolveBroadside, resolveBoarding, salvageShip, addPrizeToFleet, sellPrize, switchFlagship, repairShip, fitUpgrade, buyShip, repairCost, SHOT_TYPES } from '../sim/combat.js';
import { DuelState, captainSkillFor } from '../sim/duel.js';
import { DanceState, applyDanceResult, marry } from '../sim/dance.js';
import { StealthState } from '../sim/stealth.js';
import { LandBattle } from '../sim/landbattle.js';
import { DigState, nearestTreasure, treasureWorldPos, cityWorldPos, claimTreasure, LostCityRun, knownMaps, buyTreasureMap, findFragment } from '../sim/treasure.js';
import { governorMissions, acceptQuest, questMarkers, notifyQuest } from '../sim/quests.js';
import { capturePort, factionsAtWar } from '../sim/politics.js';
import { spawnEncounter, nearbyShips, spawnNemesisAt } from '../sim/ai.js';
import { BattleReplay } from '../sim/replay.js';
import { UI } from '../ui/ui.js';
import { t, setLocale } from '../core/i18n.js';

const NATION_COLORS = { England: '#c9463f', France: '#4a6fbf', Spain: '#d8b13c', Netherlands: '#e08a3c', Pirate: '#6c6c6c', Native: '#5f8a4c' };

export class Game {
  constructor(canvas, { autoStart = true } = {}) {
    this.canvas = canvas;
    this.autoStart = autoStart;
    this.settings = new Settings();
    this.saves = new SaveManager();
    this.audio = new AudioEngine();
    this.mode = 'boot';
    this.world = null;
    this.uiState = { marketTab: 'buy', logTab: 'journal', codexTab: 'Sailing' };
    this.createDraft = { name: 'Diego Valdez', specialty: 'Swordfighting', nation: 'England', era: '1680' };
    this.layouts = new Map();
    this.portVisuals = new Map();
    this.aiVisuals = new Map();
    this.islandVisuals = new Map();
    this.projectiles = [];
    this.paused = false;
    this.uiPaused = false;
    this._lastMutiny = 0;
    this._tutorialStep = 0;
    this._autosaveClock = 0;
    this._fps = 60;
    this.allowEscapeClose = true;
    this._panelReturn = null;
    this.frame = 0;
  }

  async init() {
    this.renderer = await createRenderer(this.canvas, { quality: this.settings.data.quality });
    this.scene = this.renderer.scene;
    this.camera = this.renderer.camera;
    this.ocean = new FFTOcean(this.scene, { quality: this.renderer.quality });
    this.sky = new SkySystem(this.scene, { renderer: this.renderer });
    this.godRays = createGodRays(this.scene, this.camera, this.renderer.engine);
    this.input = new Input(this.canvas);
    this.input.sensitivity = this.settings.data.sensitivity;
    this.input.load({ bindings: this.settings.data.bindings, sensitivity: this.settings.data.sensitivity });
    this.ui = new UI(this);
    this.settings.applyAccessibility();
    this.audio.setVolumes({
      music: this.settings.data.musicVolume,
      sfx: this.settings.data.sfxVolume,
      ambient: this.settings.data.ambientVolume,
    });
    this.qualityController = new QualityController(this.renderer);
    this._bindWorldEvents();
    this.ui.showLoading(false);
    if (this.autoStart) {
      this.toTitle();
      this.startLoop();
    }
    this.exposeDebugAPI();
    return this;
  }

  startLoop() {
    this._running = true;
    this._frameCount = 0;
    this._frameTimes = new Float32Array(600);
    this._frameTimeIndex = 0;
    let last = performance.now();
    this.renderer.engine.runRenderLoop(() => {
      this._frameCount++;
      const now = performance.now();
      const rawDt = (now - last) / 1000;
      const dt = Math.min(0.1, rawDt);
      last = now;
      if (this._frameTimes) { this._frameTimes[this._frameTimeIndex] = rawDt * 1000; this._frameTimeIndex = (this._frameTimeIndex + 1) % this._frameTimes.length; }
      this._fps = this._fps * 0.95 + (1 / Math.max(0.0001, dt)) * 0.05;
      try {
        this.update(dt);
      } catch (err) {
        console.error('[game update]', err);
        if (!this._errorShown) {
          this._errorShown = true;
          this.ui.toast(`A sea monster ate the simulation: ${err.message}`, 'bad', 9000);
        }
      }
      this.renderer.render();
    });
    this.scene.onBeforeRenderObservable.add(() => {
      if (this.settings.data.showFps) document.title = `Golden Age — ${Math.round(this._fps)} fps`;
    });
  }

  _bindWorldEvents() {
    // World events are re-bound whenever a world is created/loaded.
  }

  bindWorld(world) {
    this.world = world;
    world.events = world.events || new (class { on() {} emit() {} })();
    const bus = world.events;
    bus.on('worldEvent', ({ text, kind }) => this.ui?.toast(text, kind === 'war' ? 'bad' : 'info', 6000));
    bus.on('specialShip', ({ message }) => this.ui?.toast(message, 'info', 7000));
    bus.on('storm', () => { this.ui?.toast('Storm front approaching. Reef your sails.', 'bad'); this.audio.sfx('thunder'); });
    bus.on('lightning', () => { if (this.world?.weather.storm > 0.4) this.audio.sfx('thunder'); });
    bus.on('mutiny', () => this.onMutiny());
    bus.on('shipSunk', ({ ship }) => this.onShipSunk(ship));
    bus.on('treasureFound', () => { this.audio.sfx('treasure'); });
    bus.on('questComplete', ({ quest }) => this.ui?.toast(`Commission complete: ${quest.title} (+${quest.reward.gold}g)`, 'gold', 7000));
    bus.on('fragmentFound', ({ fragment, complete }) => this.ui?.toast(`Map fragment recovered: ${fragment.name}${complete ? ' — a city is charted!' : ''}`, 'gold', 7000));
    bus.on('cityDiscovered', ({ cityId }) => this.ui?.toast(`A lost city is charted: ${CITIES.find((c) => c.id === cityId)?.name}.`, 'gold', 8000));
    bus.on('nemesisHunt', ({ nemesis }) => this.ui?.toast(`${nemesis.name} is hunting you.`, 'bad', 7000));
    bus.on('romance', () => this.audio.sfx('ding'));
    bus.on('log', () => {});
    bus.on('routeProfit', ({ profit }) => this.ui?.toast(`A trade route paid ${fmt(profit)} gold.`, 'gold'));
  }

  // ---------- Setup / title ----------
  async toTitle() {
    this.mode = 'title';
    this._panelReturn = null;
    this.ui.setHudVisible(false);
    this.ui.clearModeHud();
    this.ui.hideDialogue();
    this.audio.start().then(() => this.audio.setMode('title', 0.3));
    const list = await this.saves.list().catch(() => []);
    this.camera.target = new Vector3(0, 20, 0);
    this.camera.alpha = -Math.PI / 2; this.camera.beta = 1.15; this.camera.radius = 120;
    this._hasSaves = list.length > 0;
    if (this.mode !== 'title') return;
    this.ui.titleScreen({ hasSave: this._hasSaves });
  }

  async startNewGame(opts = {}) {
    const d = { ...this.createDraft, ...opts };
    this.ui.showLoading(true, 'Raising the Caribbean…');
    await new Promise((r) => setTimeout(r, 50));
    const world = new World({ seed: opts.seed ?? ((Date.now() ^ 0x9e3779b9) >>> 0), eraId: d.era, player: { name: d.name, specialty: d.specialty, nation: d.nation }, difficulty: this.settings.data.difficulty });
    world.giveStartingShip(world.era.ship || 'sloop');
    // Starting reputation: your nation loves you, its enemies do not.
    for (const n of ['England', 'France', 'Spain', 'Netherlands']) {
      world.politics.reputations[n] = n === d.nation ? 25 : world.isHostile(n, d.nation) ? -25 : 0;
    }
    // Start off the capital of your nation.
    const home = Object.values(world.ports).find((p) => p.isPort && p.owner === d.nation) || Object.values(world.ports).find((p) => p.isPort);
    world.homePort = home.id;
    this.bindWorld(world);
    this._panelReturn = null;
    this._prepareScene();
    this.prewarmDuel();
    prewarmCharacters(this.scene);
    this.placeShipAt(home.id);
    this.mode = 'sail';
    this.ui.hideScreen();
    this.ui.setHudVisible(true);
    this.ui.banner(`The ${world.time.year} season. Your family is gone. Take the sea.`);
    pushLog(world, `You took command of the ${world.ship.name} at ${home.name}. The Montalban debt is unpaid.`, 'story');
    this.audio.start().then(() => this.audio.setMode('sail', 0.4));
    this._showIntroDialogue();
    this.ui.showLoading(false);
    return world;
  }

  _showIntroDialogue() {
    const world = this.world;
    this.ui.dialogue({
      speaker: 'Your own conscience',
      text: `They took your father, your mother, your sister, your brother. The Marquis de Montalban wears your family's silver on his fingers. You have a sloop, ${world.player.gold} gold, and a very long memory.`,
      choices: [
        { text: 'I will have my family back.' },
        { text: 'I will have my revenge first.' },
        { text: 'I will be rich enough that no one can touch us again.' },
      ],
    });
    this._introChoices = true;
  }

  _prepareScene() {
    this.disposePortGI();
    for (const pv of this.portVisuals.values()) { pv.gi?.dispose(); pv.dispose(); }
    this.portVisuals.clear();
    // Dispose old scene content except ocean/sky.
    for (const key of [...this.aiVisuals.keys()]) { this.aiVisuals.get(key).root.dispose(false, true); this.aiVisuals.delete(key); }
    for (const key of [...this.islandVisuals.keys()]) { this.islandVisuals.get(key).dispose(); this.islandVisuals.delete(key); }
    if (this.portVisual) { this.portVisual.dispose(); this.portVisual = null; }
    if (this.playerVisual) { this.playerVisual.dispose(); this.playerVisual = null; }
    if (this.playerChar) { this.playerChar.dispose(); this.playerChar = null; }
    this.clearSetPiece();
  }

  placeShipAt(portId, offshore = 1) {
    const port = this.world.ports[portId];
    const layout = this.layoutFor(portId);
    const pos = portPosition(port);
    const dist = layout.islandRadius * 0.75 + 60 * offshore;
    this.body = new ShipBody({ x: pos.x + dist * 0.7, z: pos.z + dist, heading: -0.4, classId: this.world.ship.classId, ocean: this.ocean });
    this.world.playerPos = { x: this.body.x, z: this.body.z };
    this.world.playerHeading = this.body.heading;
    this.world.flags.atPort = null;
    this.ensurePlayerVisual();
    this.currentPortId = portId;
  }

  setDistantIslandVisible(portId, visible) {
    const far = this.islandVisuals.get(portId);
    if (far) far.root.setEnabled(visible);
  }

  getPortVisual(port, { full = false } = {}) {
    let pv = this.portVisuals.get(port.id);
    if (pv) return pv;
    pv = buildPortVisuals(this.scene, port, { quality: this.renderer.quality, deferPeople: !full });
    pv.root.position.set(portPosition(port).x, 0, portPosition(port).z);
    pv.root.setEnabled(full);
    this.portVisuals.set(port.id, pv);
    // Keep at most two towns in memory.
    if (this.portVisuals.size > 2) {
      const oldest = this.portVisuals.keys().next().value;
      const old = this.portVisuals.get(oldest);
      if (this.portGI === old.gi) this.portGI = null;
      old.gi?.dispose();
      old.dispose();
      this.portVisuals.delete(oldest);
    }
    return pv;
  }

  disposePortGI() {
    this.portGI?.dispose();
    this.portGI = null;
  }

  setAllDistantIslandsVisible(visible) {
    for (const vis of this.islandVisuals.values()) vis.root.setEnabled(visible);
  }

  layoutFor(portId) {
    if (!this.layouts.has(portId)) this.layouts.set(portId, generateTownLayout(PORT_BY_ID.get(portId)));
    return this.layouts.get(portId);
  }

  ensurePlayerVisual() {
    if (this.playerVisual) this.playerVisual.dispose();
    this.playerVisual = buildShipMesh(this.scene, this.world.ship.classId, { nation: this.world.player.nation, nameKey: 'player' });
    this.playerVisual.root.position.set(this.body.x, this.body.y, this.body.z);
  }

  // ---------- Main update ----------
  update(dt) {
    this.frame++;
    this.input.update();
    const uiOpen = !this.ui.overlay.classList.contains('hidden');
    const dialogueOpen = !!this.ui.dialogueEl && !this.ui.dialogueEl.classList.contains('hidden');
    this.uiPaused = uiOpen || dialogueOpen;
    if (this.mode === 'title' || this.mode === 'boot') {
      this.sky?.update(dt, this.world || makeDummyWorld(), this.camera, { x: 0, z: 0 });
      if (this.ocean) this.ocean.update(dt, { wind: { dir: 0.8, speed: 12 } });
      this.input.endFrame();
      return;
    }
    if (!this.world) { this.input.endFrame(); return; }
    const paused = this.paused || uiOpen || dialogueOpen;
    if (this.body) {
      this.world.playerPos = { x: this.body.x, z: this.body.z };
      this.world.playerHeading = this.body.heading;
    }
    // Advance simulation when appropriate.
    if (!paused) {
      const simModes = new Set(['sail', 'battle', 'port', 'stealth', 'land']);
      if (simModes.has(this.mode)) this.world.advance(dt, { paused: false });
    }
    // Weather, sky, ocean every frame.
    this.ocean.update(dt, { wind: this.world.weather });
    const skyState = this.sky.update(dt, this.world, this.camera, this.world.playerPos);
    this.ocean.applySun({ direction: skyState.sunDir, color: this.renderer.sun.diffuse, intensity: this.renderer.sun.intensity, night: skyState.night, skyColor: skyState.skyColor, fogDensity: this.scene.fogDensity, storm: this.world.weather.storm });
    this.audio.setWeatherAmbient({ wind: this.world.weather.windSpeed, storm: this.world.weather.storm });
    if (this.godRays) {
      if (this.renderer.quality === 'low') this.godRays.post.isEnabled = false;
      else this.godRays.update(skyState.sunDir, { night: skyState.night, storm: this.world.weather.storm, camera: this.camera });
    }
    this.audio.setListener({ x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z }, this.camera.getForwardRay?.().direction);

    switch (this.mode) {
      case 'sail': this.updateSail(dt, paused); break;
      case 'battle': this.updateBattle(dt, paused); break;
      case 'port': this.updatePort(dt, paused); break;
      case 'duel': this.updateDuel(dt, paused); break;
      case 'dance': this.updateDance(dt, paused); break;
      case 'stealth': this.updateStealth(dt, paused); break;
      case 'land': this.updateLand(dt, paused); break;
      case 'treasure': this.updateTreasure(dt, paused); break;
      case 'city': this.updateCity(dt, paused); break;
      case 'theatre': this.updateTheatre(dt, paused); break;
      case 'retire': break;
      default: break;
    }
    if (!paused) this.updateAI(dt, paused);
    this.updateProjectiles(dt);
    this.updateEnvironmentVisuals(dt);
    this.ui.updateHUD(this.world, {
      mode: this.mode,
      extras: {
        playerPos: this.world.playerPos,
        heading: this.mode === 'port' || this.mode === 'stealth' ? this.cameraYaw ?? 0 : this.body?.heading ?? 0,
        pointOfSail: this.body ? pointOfSail(this.body.heading, this.world.weather.windDir) : null,
        questMarkers: questMarkers(this.world),
        controls: this.controlsHint(),
        tutorial: this._tutorialHtml(),
      },
    });
    if (this.mode === 'battle' && this.combatTarget) {
      const e = this.world.entities.find((x) => x.id === this.combatTarget);
      if (e) this.ui.updateBattleUI(this.world, e, Math.hypot(e.x - this.body.x, e.z - this.body.z), this.reloadTimer || 0);
    }
    this._autosaveClock += dt;
    if (this._autosaveClock > 90 && !uiOpen) { this._autosaveClock = 0; this.autosave(); }
    this.input.endFrame();
    this.qualityController.update(dt);
  }

  resetFrameStats() {
    if (this._frameTimes) this._frameTimes.fill(0);
    this._frameTimeIndex = 0;
  }

  frameStats() {
    const a = Array.from(this._frameTimes || []).filter((v) => v > 0).sort((x, y) => x - y);
    if (!a.length) return null;
    const pct = (p) => a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))];
    return {
      samples: a.length,
      avgMs: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2),
      p50Ms: +pct(50).toFixed(2), p95Ms: +pct(95).toFixed(2), p99Ms: +pct(99).toFixed(2),
      maxMs: +a[a.length - 1].toFixed(2), fps: +(1000 / (a.reduce((x, y) => x + y, 0) / a.length)).toFixed(1),
    };
  }

  setUIPaused(v) {
    this.uiPaused = !!v;
    if (this.input) this.input.enabled = !v;
  }

  clearSetPiece() {
    this.danceScene?.dispose(); this.danceScene = null;
    this.digScene?.dispose(); this.digScene = null;
    this.cityScene?.dispose(); this.cityScene = null;
    if (this.visionCones) { for (const c of this.visionCones) { c.mesh.dispose(); c.mesh.material?.dispose(); } this.visionCones = null; }
    if (this.landMarkers) { for (const m of this.landMarkers) m.root.dispose(false, true); this.landMarkers = []; }
    this.cleanupDuel?.();
  }

  checkQuestTargetDefeated(enemy) {
    notifyQuest(this.world, 'shipDefeated', { entityId: enemy.id });
  }

  // ---------- Sailing ----------
  updateSail(dt, paused) {
    const w = this.world;
    if (paused) return;
    const input = this.input;
    if (input.consume('pause')) { this.openPause(); return; }
    if (input.consume('map')) { this.openMap(); return; }
    if (input.consume('log')) { this.openLog(); return; }
    if (input.consume('radial')) { this.openRadial(); return; }
    if (input.consume('timeSkip')) { this.skipHours(1); }
    if (input.consume('photo')) this.togglePhotoMode();
    if (input.consume('raiseSails')) { this.body.sailState = Math.min(2, (this.body.sailState ?? 2) + 1); this.audio.sfx('sail'); }
    if (input.consume('lowerSails')) { this.body.sailState = Math.max(0, (this.body.sailState ?? 2) - 1); this.audio.sfx('sail'); }
    let rudder = 0;
    if (input.isDown('left')) rudder += 1;
    if (input.isDown('right')) rudder -= 1;
    // Gamepad steering.
    if (Math.abs(input.axis.x) > 0.05) rudder -= input.axis.x;
    this.body.rudder = clamp(rudder, -1, 1);
    if (this.body) this.body.hullPct = w.ship.hull / Math.max(1, w.ship.hullMax);

    const result = this.body.update(dt, { wind: { dir: w.weather.windDir, speed: w.weather.windSpeed }, ocean: this.ocean, modifiers: w.modifiers });
    this.body.x = clamp(this.body.x, 40, 4160);
    this.body.z = clamp(this.body.z, 40, 2760);
    this.collideWithIslands();
    this.playerVisual.root.position.set(this.body.x, this.body.y, this.body.z);
    this.playerVisual.root.rotation.set(this.body.pitch, this.body.heading, this.body.heel, 'YXZ');
    this.playerVisual.update(dt, { sailState: this.body.sailState, time: performance.now() / 1000, windDir: w.weather.windDir, heel: this.body.heel });
    if (this.playerVisual.root.position.y < -2) this.damagePlayer(2 * dt, 'shoal');
    this.cameraFollowShip(dt);
    this.ocean.follow({ x: this.body.x, z: this.body.z });
    this.ensureIslandVisuals();
    this.updateOceanIslands();
    this.collideWithIslands();

    // Docking / dig / city prompts.
    const nearest = w.nearestPort(this.body.x, this.body.z, 500);
    this.dockCandidate = null;
    this.digCandidate = null;
    this.cityCandidate = null;
    if (nearest) {
      const layout = this.layoutFor(nearest.port.id);
      if (nearest.dist < layout.islandRadius * 0.8 + 40) this.dockCandidate = nearest.port;
    }
    if (!this.dockCandidate) {
      const known = knownMaps(w);
      for (const m of known) {
        if (m.treasure && !w.treasureState[m.treasureId]?.found) {
          const p = treasureWorldPos(m.treasure);
          if (Math.hypot(p.x - this.body.x, p.z - this.body.z) < 70) this.digCandidate = m.treasure;
        }
      }
      for (const c of CITIES) {
        if (!w.cityState[c.id]?.discovered || w.cityState[c.id]?.cleared) continue;
        const p = cityWorldPos(c);
        if (Math.hypot(p.x - this.body.x, p.z - this.body.z) < 110) this.cityCandidate = c;
      }
    }
    if (this.dockCandidate) {
      const p = this.dockCandidate;
      if (!this.portVisuals.has(p.id)) setTimeout(() => { try { const pv = this.getPortVisual(p, { full: true }); if (!pv.gi) setTimeout(() => { if (!pv.gi && !pv.isDisposed) pv.gi = createTownGI(this.scene, pv, { night: this.world.isNight() }); }, 700); } catch (e) { console.warn('[port] prebuild', e); } }, 0);
      const hostile = w.isHostile(p.owner, w.player.nation);
      this.ui.prompt(hostile ? `<b>${p.name}</b> — hostile. <kbd>E</kbd> to sneak in at night · <kbd>X</kbd> attack the town` : `<b>${p.name}</b> · ${p.owner} · wealth ${p.wealth} · <kbd>E</kbd> go ashore`);
      if (this.input.consume('interact')) hostile ? this.startStealth(p.id) : this.enterPort(p.id);
      if (this.input.consume('attackTown') && hostile) this.startLandBattle(p.id);
    } else if (this.digCandidate) {
      this.ui.prompt(`<b>Buried treasure</b> — ${this.digCandidate.name}. <kbd>E</kbd> go ashore and dig`);
      if (this.input.consume('interact')) this.startTreasure(this.digCandidate.id);
    } else if (this.cityCandidate) {
      this.ui.prompt(`<b>${this.cityCandidate.name}</b> — the ruins wait. <kbd>E</kbd> enter`);
      if (this.input.consume('interact')) this.startCity(this.cityCandidate.id);
    } else this.ui.prompt(null);

    // Combat.
    const enemies = nearbyShips(w, 900);
    this.nearbyEnemy = enemies.find((e) => this.isEnemyEntity(e)) || null;
    if (this.nearbyEnemy) {
      const d = Math.hypot(this.nearbyEnemy.x - this.body.x, this.nearbyEnemy.z - this.body.z);
      if (d < 780 && this.mode === 'sail') {
        this.enterBattle(this.nearbyEnemy);
      }
    }
    this.handleCommonKeys();
    this.updateTutorial();
  }

  controlsHint() {
    if (this.mode === 'sail') return '<kbd>R</kbd>/<kbd>F</kbd> raise/lower sails · <kbd>A</kbd>/<kbd>D</kbd> helm · <kbd>E</kbd> interact · <kbd>M</kbd> chart · <kbd>L</kbd> log · <kbd>G</kbd> wheel · <kbd>Esc</kbd> pause';
    if (this.mode === 'port') return '<kbd>WASD</kbd> walk · <kbd>Shift</kbd> run · <kbd>E</kbd> interact · <kbd>M</kbd> chart · <kbd>L</kbd> log · <kbd>Esc</kbd> pause';
    if (this.mode === 'battle') return '<kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> shot · <kbd>Space</kbd> broadside · <kbd>R</kbd>/<kbd>F</kbd> sails · <kbd>A</kbd>/<kbd>D</kbd> helm · <kbd>E</kbd> board · <kbd>G</kbd> fleet · <kbd>M</kbd> chart · <kbd>Esc</kbd> pause';
    if (this.mode === 'duel') return '<kbd>I</kbd><kbd>J</kbd><kbd>K</kbd><kbd>U</kbd><kbd>O</kbd> strike · <kbd>H</kbd> parry · <kbd>N</kbd> feint · <kbd>P</kbd> pistol · <kbd>B</kbd> kick · <kbd>V</kbd> dodge · <kbd>WASD</kbd> guard · <kbd>Esc</kbd> pause';
    if (this.mode === 'dance') return '<kbd>WASD</kbd> in time with the music';
    if (this.mode === 'stealth') return '<kbd>WASD</kbd> move · <kbd>Ctrl</kbd>/<kbd>C</kbd> crouch · <kbd>E</kbd> takedown / free prisoner · reach the boat, then <kbd>E</kbd> to leave';
    if (this.mode === 'land') return '<kbd>1</kbd>-<kbd>4</kbd> squad · click move · <kbd>Ctrl</kbd>/<kbd>C</kbd> hold · <kbd>Shift</kbd> charge · <kbd>E</kbd> bombard · <kbd>Esc</kbd> pause';
    if (this.mode === 'treasure') return '<kbd>Space</kbd> dig · <kbd>Esc</kbd> leave';
    if (this.mode === 'city') return '<kbd>WASD</kbd> explore · <kbd>E</kbd> advance · <kbd>Esc</kbd> leave';
    return '';
  }

  handleCommonKeys() {
    if (this.input.consume('pause')) { this.openPause(); return; }
    if (this.input.consume('map')) { this.openMap(); return; }
    if (this.input.consume('log')) { this.openLog(); return; }
  }

  cameraFollowShip(dt) {
    if (this.freeCamera) return;
    const cam = this.camera;
    const ship = this.playerVisual;
    const cls = ship.cls || SHIP_BY_ID.get('sloop');
    const tx = this.body.x, ty = this.body.y + cls.length * 0.45, tz = this.body.z;
    const target = new Vector3(tx, ty, tz);
    if (!cam.target) cam.target = target.clone();
    cam.target.copyFrom(target);
    cam.alpha = -this.body.heading - Math.PI / 2;
    cam.beta = cam.beta + (1.22 - cam.beta) * Math.min(1, dt * 2);
    const desired = cls.length * 2.3 + 26;
    cam.radius = cam.radius + (desired - cam.radius) * Math.min(1, dt * 2);
    cam.radius = clamp(cam.radius, 18, 220);
  }

  ensureIslandVisuals() {
    const pos = this.world.playerPos;
    const active = new Set();
    for (const port of Object.values(this.world.ports)) {
      const pp = portPosition(port);
      const d = Math.hypot(pp.x - pos.x, pp.z - pos.z);
      if (d < 2400) {
        active.add(port.id);
        if (!this.islandVisuals.has(port.id)) {
          const vis = buildDistantIsland(this.scene, port);
          vis.root.position.set(pp.x, 0, pp.z);
          this.islandVisuals.set(port.id, vis);
        }
      }
    }
    for (const [id, vis] of this.islandVisuals) {
      if (!active.has(id)) { vis.dispose(); this.islandVisuals.delete(id); }
    }
  }

  updateOceanIslands() {
    const pos = this.world.playerPos;
    const list = [];
    for (const port of Object.values(this.world.ports)) {
      const pp = portPosition(port);
      const d = Math.hypot(pp.x - pos.x, pp.z - pos.z);
      if (d > 2600) continue;
      const layout = this.layoutFor(port.id);
      list.push({ x: pp.x, z: pp.z, radius: layout.islandRadius * 0.62, dist: d });
    }
    list.sort((a, b) => a.dist - b.dist);
    this.ocean.setIslands(list.slice(0, 10));
  }

  collideWithIslands() {
    if (!this.world?.playerPos) return;
    for (const port of Object.values(this.world.ports)) {
      const pp = portPosition(port);
      const layout = this.layoutFor(port.id);
      const dx = this.body.x - pp.x, dz = this.body.z - pp.z;
      const d = Math.hypot(dx, dz) || 1;
      const r = layout.islandRadius * 0.72 + this.body.cls.length * 0.4;
      if (d < r) {
        const nx = dx / d, nz = dz / d;
        this.body.x = pp.x + nx * r;
        this.body.z = pp.z + nz * r;
        if (this.body.speed > 5) {
          this.damagePlayer(Math.min(12, this.body.speed * 0.5), 'reef');
          this.audio.sfx('hit');
          this.body.speed = 1;
        }
      }
    }
  }

  damagePlayer(amount, reason) {
    if (!this.world?.ship) return;
    this.world.ship.hull = Math.max(0, this.world.ship.hull - amount);
    if (this.world.ship.hull <= 0) this.onPlayerShipLost(reason);
  }

  // ---------- Naval battle ----------
  enterBattle(entity) {
    if (this.mode === 'battle') return;
    this.ui.hideScreen();
    this.ui.hideDialogue();
    this.mode = 'battle';
    this.combatTarget = entity.id;
    this.reloadTimer = 0;
    this.world.flags.inBattle = true;
    this.ui.banner(`Engaging ${entity.name}`, 2200);
    this.audio.setMode('combat', 0.7);
    this.ui.battleUI(this, this.world, entity);
    this.ui.setControls(this.controlsHint());
    entity.engaged = true;
    this._battleLog = [];
    this.replay = new BattleReplay({
      playerName: this.world.ship.name, enemyName: entity.name,
      playerClass: this.world.ship.classId, enemyClass: entity.shipClass || entity.classId,
    });
    this.replay.event('engage', `Engaged ${entity.name}`);
  }

  updateBattle(dt, paused) {
    const w = this.world;
    const enemy = w.entities.find((e) => e.id === this.combatTarget && e.alive);
    if (!enemy) { this.exitBattle(true); return; }
    const dist = Math.hypot(enemy.x - this.body.x, enemy.z - this.body.z);
    this.reloadTimer = Math.max(0, (this.reloadTimer || 0) - dt);
    if (!paused) {
      if (this.input.consume('pause')) { this.openPause(); return; }
      if (this.input.consume('map')) { this.openMap(); return; }
      if (this.input.consume('shotRound')) this.setShot('round');
      if (this.input.consume('shotChain')) this.setShot('chain');
      if (this.input.consume('shotGrape')) this.setShot('grape');
      // Number keys for shot type.
      if (this.input.down.has('Digit1')) this.shotType = 'round';
      if (this.input.down.has('Digit2')) this.shotType = 'chain';
      if (this.input.down.has('Digit3')) this.shotType = 'grape';
      if (this.input.consume('raiseSails')) this.body.sailState = Math.min(2, (this.body.sailState ?? 2) + 1);
      if (this.input.consume('lowerSails')) this.body.sailState = Math.max(0, (this.body.sailState ?? 2) - 1);
      let rudder = 0;
      if (this.input.isDown('left')) rudder += 1;
      if (this.input.isDown('right')) rudder -= 1;
      this.body.rudder = rudder;
      if (this.input.consume('fire')) this.fireBroadside(enemy);
      if (this.input.consume('radial')) {
        this.fleetOrder = this.fleetOrder === 'hold' ? 'engage' : 'hold';
        this.ui.toast(this.fleetOrder === 'hold' ? 'Fleet: hold fire.' : 'Fleet: engage.', 'info', 1800);
      }
      if (this.input.consume('interact')) {
        if (dist < SHIP.boardRange + 20 && (enemy.hull / enemy.hullMax < 0.65 || enemy.crew < enemy.crewMax * 0.5)) this.startBoarding(enemy);
        else this.ui.toast('She is still too strong to board. Shatter her first.', 'bad');
      }
      if (this.body.sailState === 0 && this.input.isDown('braceLeft')) this.body.rudder = 0;
    }
    // Player ship physics continue.
    this.body.hullPct = w.ship.hull / Math.max(1, w.ship.hullMax);
    this.body.update(dt, { wind: { dir: w.weather.windDir, speed: w.weather.windSpeed }, ocean: this.ocean, modifiers: w.modifiers });
    this.body.x = clamp(this.body.x, 40, 4160);
    this.body.z = clamp(this.body.z, 40, 2760);
    this.collideWithIslands();
    this.playerVisual.root.position.set(this.body.x, this.body.y, this.body.z);
    this.playerVisual.root.rotation.set(this.body.pitch, this.body.heading, this.body.heel, 'YXZ');
    this.playerVisual.update(dt, { sailState: this.body.sailState, time: performance.now() / 1000, windDir: w.weather.windDir, heel: this.body.heel });
    this.cameraFollowShip(dt);
    this.ocean.follow({ x: this.body.x, z: this.body.z });
    this.ensureIslandVisuals();
    this.updateOceanIslands();

    // Enemy AI: steer for a broadside and fire.
    this.updateEnemyCombat(enemy, dt, dist);
    this.updateFleetSupport(enemy, dt);
    this.replay?.sample(dt, {
      player: { ...this.body, name: w.ship.name, hull: w.ship.hull, hullMax: w.ship.hullMax, sails: w.ship.sails, crew: w.ship.crew },
      enemy, fleet: w.fleet,
    });
    if (enemy.fleeing && dist > 1000) this.exitBattle(true);
    if (this.playerVisual.root.position.y < -2) this.damagePlayer(2 * dt, 'shoal');
  }

  setShot(type) {
    this.shotType = type;
    document.querySelectorAll('#shot-selector button').forEach((b) => b.classList.toggle('active', b.dataset.shot === type));
  }

  fireBroadside(enemy) {
    if (this.reloadTimer > 0) { this.ui.toast('The guns are reloading.', 'bad', 1200); return; }
    const dist = Math.hypot(enemy.x - this.body.x, enemy.z - this.body.z);
    const bearing = Math.atan2(enemy.x - this.body.x, enemy.z - this.body.z);
    let off = Math.abs(((bearing - this.body.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    const broadside = off > Math.PI * 0.25 && off < Math.PI * 0.78;
    const guns = SHIP_BY_ID.get(this.world.ship.classId)?.maxGuns || 6;
    const shots = broadside ? Math.max(1, Math.floor(guns / 2)) : Math.max(1, Math.floor(guns / 4));
    if (dist > SHIP.cannonRange) { this.ui.toast('Out of range.', 'bad', 1000); return; }
    const res = resolveBroadside(this.world, { ...this.world.ship, heading: this.body.heading, sailState: this.body.sailState, gunsLost: 0 }, enemy, this.shotType || 'round', {
      range: dist, shots, rng: this.world.rng, modifiers: this.world.modifiers,
      wind: { dir: this.world.weather.windDir }, casualtyReduction: this.world.modifiers.casualty,
    });
    // Enemy captain's ship data lives on the entity; resolveBroadside wrote to it.
    this.reloadTimer = Math.max(1.2, SHIP.reloadSeconds * (1 - (this.world.modifiers.reload || 0)));
    this.audio.sfx('cannon', { pos: { x: this.body.x, y: 2, z: this.body.z } });
    this.spawnTracers(this.body, enemy, shots);
    this.ui.toast(`Broadside: ${res.hits} hits, ${res.damage} damage${res.crew ? `, ${res.crew} crew down` : ''}`, res.hits ? 'good' : 'bad', 2200);
    if (!broadside) this.ui.toast('Poor angle — only the chase guns bear.', 'bad', 1400);
    this.replay?.event('broadside', `${this.shotType || 'round'} broadside: ${res.hits} hits, ${res.damage} damage`);
    if (res.sunk || enemy.hull <= 0) this.onEnemyDefeated(enemy, false);
    this.checkQuestTargetDefeated(enemy);
  }

  updateEnemyCombat(enemy, dt, dist) {
    const cls = SHIP_BY_ID.get(enemy.shipClass);
    // Steer to keep the player abeam.
    const desired = Math.atan2(this.body.x - enemy.x, this.body.z - enemy.z) + Math.PI / 2 * (enemy.sideSign || 1);
    let diff = desired - (enemy.heading || 0);
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    enemy.heading = (enemy.heading || 0) + clamp(diff, -0.5 * dt, 0.5 * dt);
    const speed = (cls?.speed || 8) * 0.75 * (enemy.hull / Math.max(1, enemy.hullMax) > 0.2 ? 1 : 0.5);
    if (dist > 100) {
      enemy.x += Math.sin(enemy.heading) * speed * dt;
      enemy.z += Math.cos(enemy.heading) * speed * dt;
    }
    enemy.fireTimer = Math.max(0, (enemy.fireTimer ?? 4) - dt);
    enemy.sideSign = enemy.sideSign || 1;
    if (dist < SHIP.cannonRange * 0.9 && enemy.fireTimer <= 0) {
      enemy.fireTimer = 6 + Math.random() * 4;
      const bearing = Math.atan2(this.body.x - enemy.x, this.body.z - enemy.z);
      let off = Math.abs(((bearing - enemy.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const bearingOk = off > Math.PI * 0.2 && off < Math.PI * 0.8;
      const guns = Math.max(2, Math.floor((cls?.maxGuns || 6) / 2));
      if (bearingOk) {
        const res = resolveBroadside(this.world, { ...enemy, heading: enemy.heading, crewMax: cls?.maxCrew }, { ...this.world.ship, heading: this.body.heading, sailState: this.body.sailState }, 'round', {
          range: dist, shots: guns, rng: this.world.rng, modifiers: {},
        });
        // Copy ship damage back from temporary object.
        this.world.ship.hull = Math.max(0, this.world.ship.hull - res.hull);
        this.world.ship.sails = Math.max(0, (this.world.ship.sails ?? 1) - res.sails);
        this.world.ship.crew = Math.max(0, this.world.ship.crew - res.crew);
        this.audio.sfx('cannon', { pos: { x: enemy.x, y: 2, z: enemy.z } });
        this.spawnTracers(enemy, this.body, guns);
        this.ui.toast(`${enemy.name} fires: ${res.hits} hits, ${res.damage} damage to you.`, 'bad', 2200);
        this.replay?.event('enemyFire', `${enemy.name} fires: ${res.damage} damage`);
        if (this.world.ship.hull <= 0) this.onPlayerShipLost('battle');
      } else {
        enemy.sideSign *= -1;
      }
    }
    // Enemy damage states.
    if (enemy.crew <= 0) this.onEnemyDefeated(enemy, false);
  }

  updateFleetSupport(enemy, dt) {
    const fleet = this.world.fleet;
    if (!fleet.length) return;
    if (this.fleetOrder === 'hold') return;
    this._fleetClock = (this._fleetClock || 0) + dt;
    if (this._fleetClock > 8) {
      this._fleetClock = 0;
      const prize = fleet[0];
      const cls = SHIP_BY_ID.get(prize.classId);
      const dmg = Math.round((cls?.maxGuns || 4) * 3);
      enemy.hull = Math.max(0, enemy.hull - dmg);
      this.ui.toast(`${prize.name} fires from your fleet: ${dmg} damage.`, 'good', 1800);
      if (enemy.hull <= 0) this.onEnemyDefeated(enemy, false);
    }
  }

  spawnTracers(from, to, shots) {
    const origin = new Vector3(from.x, 2, from.z);
    const target = new Vector3(to.x, 2, to.z);
    for (let i = 0; i < Math.min(6, shots); i++) {
      const sphere = MeshBuilder.CreateSphere('ball', { diameter: 0.5, segments: 4 }, this.scene);
      const m = new Mat('ballMat', this.scene);
      m.emissiveColor = new Color3(0.1, 0.08, 0.06); m.diffuseColor = new Color3(0.1, 0.1, 0.1);
      sphere.material = m;
      sphere.position.copyFrom(origin);
      this.projectiles.push({
        mesh: sphere, t: 0, dur: 0.55 + Math.random() * 0.3,
        from: origin.clone(), to: target.clone().add(new Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 12)),
        arc: 8 + Math.random() * 8,
      });
    }
    this.audio.sfx('splash', { pos: { x: to.x, y: 0, z: to.z } });
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += dt;
      const t = Math.min(1, p.t / p.dur);
      p.mesh.position.x = p.from.x + (p.to.x - p.from.x) * t;
      p.mesh.position.z = p.from.z + (p.to.z - p.from.z) * t;
      p.mesh.position.y = p.from.y + (p.to.y - p.from.y) * t + Math.sin(t * Math.PI) * p.arc;
      if (t >= 1) {
        p.mesh.dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }

  onEnemyDefeated(enemy, boarded) {
    if (!enemy.alive) return;
    this.replay?.event('sunk', `${enemy.name} sinks`);
    enemy.alive = false;
    enemy.sunk = true;
    const loot = salvageShip(this.world, enemy, { playerWon: true });
    this.ui.toast(`${enemy.name} strikes her colours. ${loot.gold} gold recovered.`, 'gold', 5000);
    this.audio.sfx('treasure');
    notifyQuest(this.world, 'shipDefeated', { entityId: enemy.id });
    if (this.aiVisuals.has(enemy.id)) {
      const vis = this.aiVisuals.get(enemy.id);
      vis.sinking = true;
    }
    if (enemy.kind === 'nemesis') this.onNemesisDefeated(enemy);
    this.world.entities = this.world.entities.filter((e) => e.id !== enemy.id);
    this.exitBattle(true);
  }

  onNemesisDefeated(enemy) {
    const n = NEMESIS_BY_ID.get(enemy.nemesisId);
    if (!n) return;
    this.world.nemesisState[enemy.nemesisId].defeated = true;
    this.world.nemesisState[enemy.nemesisId].hunting = false;
    this.world.awardFame(10, `Defeated ${n.name}`);
    notifyQuest(this.world, 'nemesisDefeated', { nemesisId: enemy.nemesisId });
    if (n.family && this.world.player.family[n.family] && !this.world.player.family[n.family].rescued) {
      this.world.player.family[n.family].rescued = true;
      this.world.player.story.rescuedCount++;
      this.world.player.stats.familyRescued = this.world.player.story.rescuedCount;
      this.world.awardFame(12, `Rescued ${n.family}`);
      this.ui.banner(`${n.name} is beaten. Your ${n.family} is free.`);
      this.ui.toast(`${n.defeat} Your ${n.family} is rescued.`, 'gold', 9000);
    } else {
      this.ui.toast(n.defeat, 'gold', 7000);
    }
    this.world.log(`${n.name} is defeated.`, 'story');
    this.sceneSavesNemesis = true;
  }

  onShipSunk(ship) {
    if (ship && this.aiVisuals.has(ship.id)) {
      const vis = this.aiVisuals.get(ship.id);
      vis.sinking = true;
    }
    if (ship && ship.name) this.world?.log(`${ship.name} goes down.`, 'navy');
  }

  onPlayerShipLost(reason) {
    if (this._shipLost) return;
    this._shipLost = true;
    this.ui.banner('Your ship is lost!');
    this.ui.toast(`The sea takes your ship. You are pulled from the water by a passing trader.`, 'bad', 9000);
    this.world.awardFame(-2, 'Lost a ship');
    const nearest = this.world.nearestPort(this.body.x, this.body.z, 2000);
    this.world.ship.hull = this.world.ship.hullMax * 0.3;
    this.world.ship.crew = Math.max(3, Math.floor(this.world.ship.crew * 0.5));
    this.world.player.gold = Math.floor(this.world.player.gold * 0.7);
    if (nearest) { this.placeShipAt(nearest.port.id); this.enterPort(nearest.port.id); }
    this.mode = 'sail';
    this.ui.clearModeHud();
    this._shipLost = false;
    this.world.flags.atPort = nearest?.port.id || null;
    this.audio.setMode('tense', 0.3);
  }

  exitBattle(victory) {
    if (this.replay?.ok) { this.lastReplay = this.replay; this.replay = null; }
    this.world.flags.inBattle = false;
    this.mode = 'sail';
    this.combatTarget = null;
    this.ui.clearModeHud();
    this.ui.prompt(null);
    this.audio.setMode('sail', 0.4);
  }

  startBoarding(enemy) {
    const _bt0 = performance.now();
    this.ui.hideScreen();
    this.ui.hideDialogue();
    if (!enemy || !enemy.alive || this.world.entities.every((e) => e.id !== enemy.id)) { this.lastBoardingError = { hasEnemy: !!enemy, alive: enemy?.alive, inWorld: enemy ? this.world.entities.some((e) => e.id === enemy.id) : false, mode: this.mode }; this.ui.toast('There is no ship to board.', 'bad'); return; }
    const w = this.world;
    const duel = new DuelState({
      player: { skill: 4 + (w.player.skills.length * 0.3) + (w.modifiers.damage || 0) * 8, stamina: w.modifiers.stamina, pistolShots: w.player.items.brace_pistols ? 2 : 0 },
      enemy: { skill: captainSkillFor(enemy), name: `Captain of the ${enemy.name}`, hp: 80 + enemy.crewMax * 0.3 },
      rng: w.rng.next.bind(w.rng), difficulty: w.difficultyData.enemyAccuracy,
      pistolShots: w.player.items.brace_pistols ? 2 : 0,
      crateAvailable: true,
    });
    // Crew melee first.
    const boarding = resolveBoarding(w, w.ship, enemy, { modifiers: w.modifiers, rng: w.rng });
    this.ui.toast(`Grappling hooks bite. Your crew takes ${boarding.atkLoss}, the enemy ${boarding.defLoss}.`, 'info', 5000);
    this.audio.sfx('board');
    this.replay?.event('board', `Boarding the ${enemy.name}`);
    this.boardContext = { enemy, boarding };
    this.startDuelMode({
      duel,
      context: 'boarding',
      title: `Deck of the ${enemy.name}`,
      onEnd: (result) => this.finishBoarding(result),
      deckOf: enemy,
    });
    this.boardingMs = +(performance.now() - _bt0).toFixed(1);
  }

  finishBoarding(result) {
    const ctx = this.boardContext;
    if (!ctx) { this.mode = 'sail'; return; }
    const { enemy } = ctx;
    if (result.outcome === 'win') {
      this.ui.banner(`${enemy.name} is taken!`);
      this.audio.sfx('treasure');
      this.world.awardFame(3, `Boarded ${enemy.name}`);
      this.world.ship.crew = Math.max(1, this.world.ship.crew - Math.floor((ctx.boarding.atkLoss || 0) * 0.5));
      const loot = salvageShip(this.world, enemy, { playerWon: true });
      const prize = addPrizeToFleet(this.world, { ...enemy, hull: Math.max(1, enemy.hull) });
      this.lastBoarding = { ok: prize.ok, reason: prize.reason, fleet: this.world.fleet.length };
      this.ui.toast(prize.ok ? `Prize taken: ${loot.gold} gold and ${prize.prize?.name || enemy.name} joins your fleet.` : `Prize taken, but she cannot be kept: ${prize.reason}`, 'gold', 8000);
      notifyQuest(this.world, 'shipDefeated', { entityId: enemy.id });
      this.world.entities = this.world.entities.filter((e) => e.id !== enemy.id);
      if (this.aiVisuals.has(enemy.id)) { this.aiVisuals.get(enemy.id).root.dispose(false, true); this.aiVisuals.delete(enemy.id); }
      this.combatTarget = null;
      this.mode = 'sail';
      this.ui.clearModeHud();
      this.audio.setMode('sail', 0.4);
    } else {
      this.ui.banner('You are driven back!');
      this.world.ship.crew = Math.max(1, Math.floor(this.world.ship.crew * 0.7));
      this.world.ship.morale = Math.max(0, this.world.ship.morale - 12);
      this.world.player.gold = Math.floor(this.world.player.gold * 0.9);
      this.ui.toast('You are carried back to your own deck, bleeding and beaten. The prize escapes.', 'bad', 7000);
      enemy.engaged = false;
      this.mode = 'sail';
      this.ui.clearModeHud();
      this.audio.setMode('tense', 0.3);
    }
    this.boardContext = null;
  }

  isEnemyEntity(e) {
    const w = this.world;
    if (!e.alive) return false;
    if (e.kind === 'nemesis' || e.kind === 'pirate') return true;
    if (e.nation === 'Pirate') return true;
    if (w.isHostile(e.nation, w.player.nation)) return true;
    if (w.reputation(e.nation) < -35) return true;
    return false;
  }

  updateAI(dt, paused) {
    if (!this.world) return;
    const entities = this.world.entities.filter((e) => e.alive);
    const now = performance.now() / 1000;
    for (const e of entities) {
      const dist = Math.hypot(e.x - (this.body?.x ?? 0), e.z - (this.body?.z ?? 0));
      if (dist > 2200) continue;
      let vis = this.aiVisuals.get(e.id);
      if (!vis) {
        vis = buildSimpleShip(this.scene, e.shipClass, { nation: e.nation, key: e.id });
        vis.entity = e;
        this.aiVisuals.set(e.id, vis);
      }
      const cls = SHIP_BY_ID.get(e.shipClass) || { draft: 1 };
      const y = this.ocean.sampleHeight(e.x, e.z) - (cls.draft || 1) * 0.1;
      vis.root.position.set(e.x, y, e.z);
      vis.root.rotation.set(Math.sin(now * 0.8 + e.id) * 0.03, e.heading || 0, Math.sin(now * 0.6 + e.id) * 0.04, 'YXZ');
      if (vis.sinking) {
        vis.sinkT = (vis.sinkT || 0) + dt;
        vis.root.position.y -= dt * 0.9;
        vis.root.rotation.z += dt * 0.12;
        if (vis.sinkT > 8) { vis.root.dispose(false, true); this.aiVisuals.delete(e.id); }
      }
    }
    for (const [id, vis] of this.aiVisuals) {
      if (!entities.find((e) => e.id === id) && !vis.sinking) {
        vis.root.dispose(false, true);
        this.aiVisuals.delete(id);
      }
    }
  }

  updateEnvironmentVisuals(dt) {
    // Port visuals update when ashore.
    if (this.portVisual) {
      const night = this.world.isNight();
      if (!this.portVisual.isDisposed) this.portVisual.update(dt, performance.now() / 1000, night);
      if (this.portGI && !this.portGI.disposed && this._giNight !== night) {
        this._giNight = night;
        this.portGI.refresh(night);
      }
    }
  }

  // ---------- Port mode ----------
  enterPort(portId) {
    const w = this.world;
    const port = w.ports[portId];
    if (!port) return;
    w.flags.atPort = portId;
    w.player.lastPort = portId;
    port.visited = true;
    port.lastVisitDay = w.time.totalDays;
    this.mode = 'port';
    this.ui.hideScreen();
    this.ui.clearModeHud();
    this.ui.setHudVisible(true);
    this.ui.banner(`${port.name} · ${port.owner}`);
    this.audio.setMode('port', 0.45);
    const _t0 = performance.now();
    if (this.portVisual) this.portVisual.root.setEnabled(false);
    const cached = this.portVisuals.has(port.id);
    this.portVisual = this.getPortVisual(port, { full: true });
    this.portVisual.root.setEnabled(true);
    const _t1 = performance.now();
    if (!cached) this.portVisual.populatePeople?.();
    this.portVisual.root.position.set(portPosition(port).x, 0, portPosition(port).z);
    this.portVisual.setNight(w.isNight());
    this.disposePortGI();
    const _giVisual = this.portVisual;
    const _giNight = w.isNight();
    if (this.portVisual.gi) this.portGI = this.portVisual.gi;
    else setTimeout(() => { if (this.portVisual === _giVisual && !_giVisual.isDisposed) { this.portGI = createTownGI(this.scene, _giVisual, { night: _giNight }); if (!_giVisual.isDisposed) this.portVisual.gi = this.portGI; } }, 300);
    const _t2 = performance.now();
    this.enterTimings = { buildMs: +(_t1 - _t0).toFixed(1), giMs: +(_t2 - _t1).toFixed(1) };
    this.setAllDistantIslandsVisible(false);
    this.portOrigin = portPosition(port);
    this.landingPoint = this.portVisual.layout.points.dock;
    if (!this.playerChar) this.playerChar = createCharacter(this.scene, { kind: 'captain', name: 'player' });
    this.playerChar.root.setEnabled(true);
    this.charPos = { x: this.landingPoint.x, z: this.landingPoint.z - 6 };
    this.cameraYaw = Math.PI;
    this.cameraPitch = 0.1;
    this.playerChar.setPosition(this.portOrigin.x + this.charPos.x, 2.2, this.portOrigin.z + this.charPos.z);
    this.playerChar.setRotation(this.cameraYaw);
    this.ui.toast(`Ashore at ${port.name}. ${port.tagline}`, 'info', 5000);
    // Customs inspection: contraband is risky.
    const contrabandGoods = Object.keys(w.ship.cargo || {}).filter((g) => ECONOMY.contraband.includes(g) && (w.ship.cargo[g] || 0) > 0);
    if (contrabandGoods.length && !port.isHaven && port.owner !== 'Pirate') {
      const risk = 0.22 + contrabandGoods.length * 0.08;
      if (w.rng.next() < risk) {
        const fine = Math.min(w.player.gold, 200 + contrabandGoods.length * 150);
        w.player.gold -= fine;
        w.ship.cargo[contrabandGoods[0]] = Math.max(0, (w.ship.cargo[contrabandGoods[0]] || 0) - 5);
        w.addReputation(port.owner, -8);
        this.ui.toast(`Customs search! Contraband found. Fine ${fine} gold.`, 'bad', 7000);
      } else if (w.rng.next() < 0.5) {
        this.ui.toast('A customs officer looks hard at your hold, then waves you on.', 'info', 5000);
      }
    }
    if (!this.portSeen) { this.portSeen = true; }
    this.ui.toast(`${port.governor}: ${w.isHostile(port.owner, w.player.nation) ? 'You are not welcome here, captain. Say your business and be gone.' : `Welcome to ${port.name}. Mind the law, the prices and the governor's daughter.`}`, 'info', 6000);
    this.ui.hideDialogue();
    this.enterTimings = { ...(this.enterTimings || {}), syncMs: +(performance.now() - _t0).toFixed(1) };
    setTimeout(() => this.autosave(), 6000);
  }

  leavePort() {
    const port = this.world.ports[this.world.flags.atPort];
    this.ui.hideScreen();
    this.ui.hideDialogue();
    this.ui.clearModeHud();
    if (this.portVisual) this.portVisual.root.setEnabled(false);
    this.portVisual = null;
    this.setAllDistantIslandsVisible(true);
    this.playerChar?.root.setEnabled(false);
    this.mode = 'sail';
    const layout = this.layoutFor(port.id);
    const pp = portPosition(port);
    this.body.x = pp.x + layout.islandRadius * 0.8;
    this.body.z = pp.z + layout.islandRadius * 0.8;
    this.body.heading = -Math.PI * 0.75;
    this.body.speed = 4;
    if (this.playerVisual) { this.playerVisual.root.setEnabled(true); }
    this.ensurePlayerVisual();
    this.world.flags.atPort = null;
    this.audio.setMode('sail', 0.4);
    this.ui.banner('Back aboard');
    this.autosave();
  }

  updatePort(dt, paused) {
    if (paused) return;
    const w = this.world;
    const port = w.ports[w.flags.atPort];
    if (!port) { this.mode = 'sail'; return; }
    if (this.input.consume('pause')) { this.openPause(); return; }
    if (this.input.consume('map')) { this.openMap(); return; }
    if (this.input.consume('log')) { this.openLog(); return; }
    if (this.input.consume('photo')) this.togglePhotoMode();
    this.updateCharacterWalk(dt, { bounds: true });
    this.updateInteractions(port);
    this.audio.setMode('port', 0.4 + Math.max(0, 1 - Math.hypot(this.charPos.x, this.charPos.z) / 100) * 0.2);
  }

  updateCharacterWalk(dt, { speed = 6, bounds = false } = {}) {
    const input = this.input;
    const look = input.lookDelta();
    this.cameraYaw -= look.dx * 0.9;
    this.cameraPitch = clamp(this.cameraPitch + look.dy * 0.6, -0.5, 0.6);
    let mx = 0, mz = 0;
    if (input.isDown('forward')) mz += 1;
    if (input.isDown('back')) mz -= 1;
    if (input.isDown('left')) mx -= 1;
    if (input.isDown('right')) mx += 1;
    if (Math.abs(input.axis.y) > 0.1) mz -= input.axis.y;
    if (Math.abs(input.axis.x) > 0.1) mx += input.axis.x;
    const sprint = input.isDown('sprint') ? 1.7 : 1;
    const len = Math.hypot(mx, mz);
    let moving = 0;
    if (len > 0.01 && !this.uiPaused) {
      mx /= len; mz /= len;
      const fwd = { x: Math.sin(this.cameraYaw), z: Math.cos(this.cameraYaw) };
      const right = { x: Math.cos(this.cameraYaw), z: -Math.sin(this.cameraYaw) };
      const dx = (fwd.x * mz + right.x * mx) * speed * sprint * dt;
      const dz = (fwd.z * mz + right.z * mx) * speed * sprint * dt;
      const next = this.resolveWalkCollision({ x: this.charPos.x + dx, z: this.charPos.z + dz });
      this.charPos.x = next.x; this.charPos.z = next.z;
      this.playerChar.setRotation(Math.atan2(dx, dz));
      moving = 1;
    }
    if (bounds) {
      const layout = this.portVisual?.layout;
      if (layout) {
        const r = Math.hypot(this.charPos.x, this.charPos.z);
        if (r > layout.islandRadius * 0.85) {
          const s = layout.islandRadius * 0.85 / r;
          this.charPos.x *= s; this.charPos.z *= s;
        }
      }
    }
    const groundY = this.portVisual ? (Math.hypot(this.charPos.x, this.charPos.z) > 42 && this.charPos.z > 40 ? 1.6 : 2.2) : 2.2;
    this.playerChar.setPosition(this.portOrigin.x + this.charPos.x, groundY, this.portOrigin.z + this.charPos.z);
    this.playerChar.update(dt, moving, 0);
    this.portPlayerMoving = moving;
    // Third-person camera.
    const cam = this.camera;
    if (this.freeCamera) return;
    const target = new Vector3(this.portOrigin.x + this.charPos.x, groundY + 1.6, this.portOrigin.z + this.charPos.z);
    if (!cam.target) cam.target = target.clone();
    cam.target.copyFrom(target);
    cam.alpha = -this.cameraYaw - Math.PI / 2;
    cam.beta = 1.35 + this.cameraPitch;
    cam.radius = 11;
    this.ocean.follow({ x: this.portOrigin.x + this.charPos.x, z: this.portOrigin.z + this.charPos.z });
  }

  resolveWalkCollision(pos) {
    const layout = this.portVisual?.layout;
    if (!layout) return pos;
    const obstacles = layout.obstacles || [];
    let { x, z } = pos;
    for (const o of obstacles) {
      const hw = o.w / 2 + 0.9, hd = o.d / 2 + 0.9;
      if (Math.abs(x - o.x) < hw && Math.abs(z - o.z) < hd) {
        const dx = x - o.x, dz = z - o.z;
        if (Math.abs(dx) / hw > Math.abs(dz) / hd) x = o.x + Math.sign(dx || 1) * hw;
        else z = o.z + Math.sign(dz || 1) * hd;
      }
    }
    return { x, z };
  }

  updateInteractions(port) {
    const layout = this.portVisual?.layout;
    if (!layout) return;
    const points = layout.points;
    const candidates = [];
    for (const [id, p] of Object.entries(points)) {
      if (!p) continue;
      candidates.push({ id, label: p.label || id, x: p.x, z: p.z, r: id === 'dock' ? 12 : 10 });
    }
    // Daughter, and the governor's door.
    const daughter = DAUGHTER_BY_ID.get(port.daughterId);
    if (daughter) candidates.push({ id: 'daughter', label: daughter.name, x: (points.governor?.x || 0) + 6, z: (points.governor?.z || 0) + 6, r: 7 });
    let best = null, bd = Infinity;
    for (const c of candidates) {
      const d = Math.hypot(c.x - this.charPos.x, c.z - this.charPos.z);
      if (d < c.r && d < bd) { bd = d; best = c; }
    }
    this.interactCandidate = best;
    if (best) {
      const labels = {
        market: `Visit the market`, tavern: `Enter ${port.tavern || 'the tavern'}`, shipwright: 'Speak to the shipwright',
        governor: 'Call at the governor\u2019s house', church: 'Visit the church', prison: 'The prison',
        dock: 'Return to your ship', daughter: `Speak to ${daughter?.name || 'the governor\u2019s daughter'}`,
        chief: 'Speak to the cacique', mission: 'Visit the mission', shaman: 'Speak to the shaman',
      };
      this.ui.prompt(`<b>${best.label}</b> — ${labels[best.id] || 'interact'} <kbd>E</kbd>`);
      if (this.input.consume('interact')) this.interact(best.id, port);
    } else this.ui.prompt(null);
  }

  interact(id, port) {
    const w = this.world;
    switch (id) {
      case 'market': this.openMarket(port.id); break;
      case 'tavern': this.openTavern(port.id); break;
      case 'shipwright': this.openShipyard(port.id); break;
      case 'governor': case 'chief': case 'mission': this.openGovernor(port.id); break;
      case 'church': this.openChurch(port.id); break;
      case 'prison': this.openPrison(port.id); break;
      case 'daughter': this.startDance(port.id); break;
      case 'dock': this.leavePort(); break;
      default: this.ui.toast('Nothing here but gulls and gossip.', 'info'); break;
    }
  }

  // ---------- Panels ----------
  openMarket(portId) {
    if (!portId) { this.ui.toast('You must be ashore to trade.', 'bad'); return; }
    const port = this.world.ports[portId];
    this.ui.marketPanel(this, this.world, port);
  }
  openTavern(portId) {
    if (!portId) { this.ui.toast('You must be ashore for the tavern.', 'bad'); return; }
    const port = this.world.ports[portId];
    this.ui.tavernPanel(this, this.world, port);
  }
  openShipyard(portId) {
    if (!portId) { this.ui.toast('You must be ashore for the shipwright.', 'bad'); return; }
    const port = this.world.ports[portId];
    this.ui.shipyardPanel(this, this.world, port);
  }
  openGovernor(portId) {
    if (!portId) { this.ui.toast('No governor will see you at sea.', 'bad'); return; }
    const port = this.world.ports[portId];
    this.currentGovernorMissions = governorMissions(this.world, portId);
    // Make the generated missions acceptable through the shared quest log.
    for (const q of this.currentGovernorMissions) {
      if (!this.world.quests.available.find((x) => x.id === q.id)) this.world.quests.available.push(q);
    }
    this.ui.governorPanel(this, this.world, port);
  }
  openChurch(portId) {
    const w = this.world;
    const port = w.ports[portId];
    const cost = Math.max(20, Math.round(w.player.gold * 0.02));
    this.ui.showScreen(`
      ${this.ui.panelHeader('The Church', 'Candlelight, incense and quiet politics.')}
      <p class="flavor">The priest hears confessions from every nation and sells absolution to all of them. He offers to bless your voyage for ${cost} gold, or to hear what the town is saying.</p>
      <div class="actions">
        <button class="btn" data-action="church-bless" data-value="${portId}" ${w.player.gold < cost ? 'disabled' : ''}>Make an offering (${cost}g) · +crew morale</button>
        <button class="btn" data-action="church-gossip" data-value="${portId}">Ask about the town</button>
        <button class="btn ghost" data-action="close-panel">Leave</button>
      </div>`, { id: 'church', className: 'church-screen', closeable: true });
  }
  openPrison(portId) {
    const w = this.world;
    const port = w.ports[portId];
    const hostile = w.isHostile(port.owner, w.player.nation);
    this.ui.showScreen(`
      ${this.ui.panelHeader('The Prison', `${port.name} · ${hostile ? 'hostile soil' : 'lawful'}`)}
      <p class="flavor">${hostile ? 'The jailer counts his keys and does not look up. Somewhere below, a prisoner is singing an old Spanish song.' : 'The jailer is bored, the cells are half empty, and the prisoners are mostly debtors.'}</p>
      <div class="actions">
        ${hostile ? `<button class="btn" data-action="start-stealth" data-value="${portId}">Sneak in after dark and free a prisoner</button>` : `<button class="btn" data-action="bribe-jailer" data-value="${portId}">Bribe the jailer (500g)</button>`}
        <button class="btn ghost" data-action="close-panel">Leave</button>
      </div>`, { id: 'prison', className: 'prison-screen', closeable: true });
  }

  getGossip(port) {
    const w = this.world;
    const lines = [];
    const wars = w.politics.wars;
    if (wars.length) {
      const [a, b] = wars[0];
      lines.push(`They say ${a} and ${b} are at each other's throats. Every prize is legal if you fly the right flag.`);
    } else lines.push('Peace, for now. The merchants are fat and the navies are bored.');
    const nemesis = NEMESES.find((n) => !w.nemesisState[n.id]?.defeated);
    if (nemesis) lines.push(`${nemesis.name} was seen near ${w.ports[nemesis.port]?.name || 'the Main'}. ${nemesis.taunt}`);
    const city = CITIES.find((c) => w.cityState[c.id]?.discovered && !w.cityState[c.id]?.cleared);
    if (city) lines.push(`A diver swears the ${city.culture} ruins at ${city.name.split(',')[0]} are full of gold and snakes.`);
    else lines.push('A drunk claims he has seen a city in the jungle with steps that go down into water.');
    const poor = Object.values(w.ports).filter((p) => p.wealth <= 1).slice(0, 1)[0];
    if (poor) lines.push(`${poor.name} is starving. A cargo of food would make a man a hero there.`);
    const rich = Object.values(w.ports).sort((a, b) => b.wealth - a.wealth)[0];
    if (rich) lines.push(`Sugar fetches a fine price in ${rich.name} this season.`);
    lines.push('The governor\u2019s daughter is said to be cleverer than her father, and twice as dangerous.');
    return lines.slice(0, 5);
  }

  // ---------- Duel ----------
  startDuelMode({ duel, context, title, onEnd, deckOf = null, enemyChar = null }) {
    this.ui.hideScreen();
    this.ui.hideDialogue();
    this.preDuelMode = this.mode;
    this.mode = 'duel';
    this.duel = duel;
    this.duelTitle = title;
    this.duelContext = { context, onEnd, deckOf };
    this.ui.clearModeHud();
    this.ui.duelUI(duel, deckOf?.name ? `Captain of the ${deckOf.name}` : 'Your enemy');
    this.ui.setControls(this.controlsHint());
    this.ui.prompt(null);
    this.audio.setMode('combat', 1);
    // Build the two duelists on the nearest deck.
    const base = deckOf && this.aiVisuals.has(deckOf.id)
      ? this.aiVisuals.get(deckOf.id).root.position.clone()
      : new Vector3(this.body.x, this.body.y, this.body.z);
    const deckY = base.y + 2.2;
    if (!this.duelPlayerChar) this.duelPlayerChar = createCharacter(this.scene, { kind: 'captain', name: 'duelPlayer' });
    if (!this.duelEnemyChar) this.duelEnemyChar = createCharacter(this.scene, { kind: deckOf?.kind === 'navy' ? 'guard' : 'pirate', name: 'duelEnemy' });
    this.duelPlayerChar.root.setEnabled(true);
    this.duelEnemyChar.root.setEnabled(true);
    this.duelPlayerChar.setPosition(base.x + 1.2, deckY, base.z + 1.5);
    this.duelPlayerChar.setRotation(Math.PI + 0.4);
    this.duelEnemyChar.setPosition(base.x - 1.2, deckY, base.z - 1.5);
    this.duelEnemyChar.setRotation(0.4);
    this.duelCenter = new Vector3(base.x, deckY + 1.2, base.z);
    this.duelStart = performance.now() / 1000;
    this.playerChar?.root.setEnabled(false);
  }

  updateDuel(dt, paused) {
    if (paused) return;
    const duel = this.duel;
    if (!duel) { this.mode = 'sail'; return; }
    if (this.input.consume('pause')) { this.openPause(); return; }
    if (duel.active) {
      if (this.input.consume('attackHigh')) this.duelAction('attack', 'high');
      if (this.input.consume('attackMid')) this.duelAction('attack', 'mid');
      if (this.input.consume('attackLow')) this.duelAction('attack', 'low');
      if (this.input.consume('attackLeft')) this.duelAction('attack', 'left');
      if (this.input.consume('attackRight')) this.duelAction('attack', 'right');
      if (this.input.consume('parry')) this.duelAction('parry');
      if (this.input.consume('feint')) this.duelAction('feint');
      if (this.input.consume('dodge')) this.duelAction('dodge');
      if (this.input.consume('kick')) this.duelAction('kick');
      if (this.input.consume('pistol')) this.duelAction('pistol');
      // Guard direction via movement keys.
      if (this.input.isDown('left')) duel.setGuard('left');
      if (this.input.isDown('right')) duel.setGuard('right');
      if (this.input.isDown('forward')) duel.setGuard('high');
      if (this.input.isDown('back')) duel.setGuard('low');
      const events = duel.update(dt);
      for (const ev of events) this.onDuelEvent(ev);
    }
    // Camera circles the pair, leaning in.
    const t = performance.now() / 1000 - (this.duelStart || 0);
    const cam = this.camera;
    cam.target = this.duelCenter.clone();
    cam.alpha = -Math.PI / 2 + Math.sin(t * 0.25) * 0.55;
    cam.beta = 1.28;
    cam.radius = 5.4;
    this.duelPlayerChar?.update(dt, 0.4);
    this.duelEnemyChar?.update(dt, 0.4);
    this.ui.updateDuelUI(duel);
    if (!duel.active && !this._duelEnded) {
      this._duelEnded = true;
      const endingDuel = duel;
      setTimeout(() => {
        if (this.duel !== endingDuel) return;
        const result = { outcome: duel.outcome };
        this.cleanupDuel();
        this.duel = null;
        const modeBefore = this.mode;
        this.duelContext?.onEnd?.(result);
        this.ui.clearModeHud();
        if (this.mode === 'duel') this.mode = 'sail';
        this.audio.setMode('sail', 0.4);
      }, 1200);
    }
  }

  duelAction(kind, stance) {
    const duel = this.duel;
    if (!duel) return;
    let result;
    switch (kind) {
      case 'attack': result = duel.attack(stance); this.audio.sfx(result === 'hit' ? 'sword' : 'clash'); break;
      case 'parry': result = duel.parry(); this.audio.sfx('clash'); break;
      case 'feint': result = duel.feint(); this.audio.sfx('sword'); break;
      case 'dodge': result = duel.dodge(); this.audio.sfx('sword'); break;
      case 'kick': result = duel.kick(); this.audio.sfx('hit'); break;
      case 'pistol': duel.pistol(); this.audio.sfx('cannon'); break;
      default: break;
    }
    if (result === false) this.audio.sfx('error');
  }

  onDuelEvent(ev) {
    if (ev.type === 'hit') { this.audio.sfx('hit'); this.ui.toast(`You are struck for ${ev.damage}.`, 'bad', 1400); }
    if (ev.type === 'enemyHit') { this.audio.sfx('sword'); }
    if (ev.type === 'parried') { this.audio.sfx('clash'); this.ui.toast('Parried!', 'good', 1200); }
    if (ev.type === 'telegraph') { this.ui.toast('He winds up — parry!', 'bad', 900); }
    if (ev.type === 'victory') this.ui.banner('Victory');
    if (ev.type === 'defeat') this.ui.banner('You are beaten');
    if (ev.type === 'guardBroken') this.ui.toast('Your guard is broken!', 'bad', 1200);
    if (ev.type === 'exhausted') this.audio.sfx('error');
    if (ev.type === 'dodged') this.ui.toast('Dodged.', 'good', 900);
  }

  cleanupDuel() {
    this.duelPlayerChar?.root.setEnabled(false);
    this.duelEnemyChar?.root.setEnabled(false);
    this._duelEnded = false;
  }

  prewarmDuel() {
    if (this.duelPlayerChar) return;
    this.duelPlayerChar = createCharacter(this.scene, { kind: 'captain', name: 'duelPlayer' });
    this.duelEnemyChar = createCharacter(this.scene, { kind: 'pirate', name: 'duelEnemy' });
    // Draw them once out of sight so PBR pipelines compile before the first duel.
    this.duelPlayerChar.root.position.set(0, -400, 0);
    this.duelEnemyChar.root.position.set(2, -400, 0);
    this.duelPlayerChar.root.setEnabled(true);
    this.duelEnemyChar.root.setEnabled(true);
    setTimeout(() => {
      this.duelPlayerChar?.root.setEnabled(false);
      this.duelEnemyChar?.root.setEnabled(false);
    }, 700);
  }

  // ---------- Dance ----------
  startDance(portId) {
    this.ui.hideScreen();
    this.ui.hideDialogue();
    const w = this.world;
    const port = w.ports[portId];
    const daughter = DAUGHTER_BY_ID.get(port.daughterId);
    if (!daughter) { this.ui.toast('This governor has no daughter. Only ledgers.', 'info'); return; }
    const hasLute = !!(w.player.items.lute || w.player.items.violin);
    const dance = new DanceState({
      daughter,
      charm: w.player.charm,
      modifiers: w.modifiers,
      difficulty: w.difficulty === 'hard' ? 1.3 : 1,
      rng: w.rng.next.bind(w.rng),
      player: w.player,
      hasLute,
    });
    this.dance = dance;
    this.preDanceMode = this.mode;
    this.mode = 'dance';
    this.ui.hideScreen();
    this.ui.clearModeHud();
    this.danceScene = buildBallroom(this.scene, port, daughter);
    dance.start();
    this.ui.danceUI(dance);
    this.ui.setControls(this.controlsHint());
    this.audio.setMode('dance', 0.7);
    const rel = w.relations[daughter.id];
    if (!rel.met) {
      rel.met = true;
      this.ui.toast(`${port.governor} presents his daughter, ${daughter.name}.`, 'info', 5000);
    }
    this.danceStart = performance.now() / 1000;
    this.ui.banner(`A dance with ${daughter.name}`, 2200);
    this.ui.prompt(null);
  }

  updateDance(dt, paused) {
    const dance = this.dance;
    if (!dance) { this.mode = 'sail'; return; }
    this.danceScene?.update(dt, dance);
    const cam = this.camera;
    const origin = this.danceScene.origin;
    cam.target = new Vector3(origin.x, origin.y + 2, origin.z);
    cam.alpha = -Math.PI / 2 + Math.sin((performance.now() / 1000 - this.danceStart) * 0.12) * 0.22;
    cam.beta = 1.14;
    cam.radius = 9.2;
    if (paused) { this.ui.updateDanceUI(dance); return; }
    if (dance.phase === 'dancing') {
      if (this.input.consume('danceUp')) this.danceHit('up');
      if (this.input.consume('danceDown')) this.danceHit('down');
      if (this.input.consume('danceLeft')) this.danceHit('left');
      if (this.input.consume('danceRight')) this.danceHit('right');
      dance.update(dt);
      this.ui.updateDanceUI(dance);
      if (this._danceLastGrace && Math.abs(this._danceLastGrace - dance.grace) > 3) this.audio.sfx(this._danceLastGrace > dance.grace ? 'miss' : 'dance');
      this._danceLastGrace = dance.grace;
    } else if (dance.phase === 'dialogue' && !this._danceDialogueShown) {
      this._danceDialogueShown = true;
      this.ui.danceDialogue(dance);
    } else if (dance.phase === 'interlude' && !this._danceInterludeShown) {
      this._danceInterludeShown = true;
      this.ui.showScreen(`
        <div class="dialogue-card">
          <div class="speaker">${dance.daughter.name}</div>
          <p class="line">"${dance.log[dance.log.length - 1]?.reply || 'Shall we continue?'}"</p>
          <div class="actions"><button class="btn primary" data-action="dance-continue">Continue dancing</button>
          <button class="btn ghost" data-action="dance-gift">Offer a gift</button></div>
        </div>`, { id: 'dance-interlude', className: 'dialogue-screen' });
    } else if (dance.phase === 'done' && !this._danceDone) {
      this._danceDone = true;
      this.finishDance();
    }
  }

  danceHit(dir) {
    const res = this.dance.hit(dir);
    if (res?.result === 'perfect') { this.audio.sfx('dance'); }
    else if (res?.result === 'wrong') this.audio.sfx('miss');
  }

  finishDance() {
    const dance = this.dance;
    const w = this.world;
    const daughter = dance.daughter;
    const port = w.ports[daughter.port] || w.ports[w.flags.atPort];
    const outcome = dance.outcome || dance.finish();
    const rel = applyDanceResult(w, daughter.id, outcome);
    this.ui.hideScreen();
    this.ui.clearModeHud();
    this.ui.toast(outcome.summary, outcome.success ? 'gold' : 'info', 7000);
    if (outcome.success) {
      w.awardFame(2, `Courted ${daughter.name}`);
      w.player.stats.dancesWon++;
      if (dance.log.length) w.player.log.push({ day: w.time.day, year: w.time.year, text: `You danced with ${daughter.name}. Grace ${outcome.grace}, affection ${outcome.affection}.`, kind: 'romance' });
      if (outcome.info.length) {
        for (const info of outcome.info) {
          if (info.kind === 'treasure') {
            const t = TREASURES[Math.floor(w.rng.next() * TREASURES.length)];
            w.quests.maps = w.quests.maps || [];
            if (!w.quests.maps.find((m) => m.treasureId === t.id)) w.quests.maps.push({ treasureId: t.id, clue: t.clue, nearPort: t.nearPort });
          }
          if (info.kind === 'city') {
            const city = CITIES[Math.floor(w.rng.next() * CITIES.length)];
            const frag = Object.keys(w.fragmentState).find((id) => id.startsWith(`fragment_${CITIES.indexOf(city) + 1}`) && !w.fragmentState[id].found);
            if (frag) findFragment(w, frag);
          }
          this.ui.toast(info.text, 'gold', 8000);
        }
      }
      if (rel.marriageReady) this.ui.toast(`${daughter.name} would look favourably on a proposal.`, 'gold', 8000);
    }
    this._danceEndChoice = { daughterId: daughter.id, rel };
    this.ui.showScreen(`
      <div class="dialogue-card">
        <div class="speaker">${daughter.name}</div>
        <p class="line">${outcome.success ? '"You dance better than you talk, captain. Come back when the moon is up."' : '"You are kind, captain. Now if you will excuse me."'}</p>
        <div class="actions">
          ${outcome.success && rel.affection >= 70 ? '<button class="btn primary" data-action="dance-end">Ask for her hand</button>' : '<button class="btn" data-action="dance-end">Take your leave</button>'}
        </div>
      </div>`, { id: 'dance-end', className: 'dialogue-screen' });
    this.mode = 'port';
    this.audio.setMode('port', 0.4);
    this.danceScene?.dispose();
    this.danceScene = null;
    this.dance = null;
    this._danceLastGrace = null;
  }

  // ---------- Stealth ----------
  startStealth(portId) {
    this.ui.hideScreen();
    this.ui.hideDialogue();
    const w = this.world;
    const port = w.ports[portId];
    const layout = this.layoutFor(portId);
    const stealth = new StealthState({
      world: w, guards: layout.guards, obstacles: layout.obstacles,
      prison: layout.points.prison || layout.points.chief || { x: 0, z: -30 },
      exit: layout.points.dock, difficulty: w.difficulty === 'hard' ? 1.4 : 1,
      disguise: (w.player.items.disguise_moustache ? 0.2 : 0) + (w.player.items.disguise_monk ? 0.35 : 0),
      night: true, rng: w.rng.next.bind(w.rng),
    });
    this.stealth = stealth;
    this.stealthPortId = portId;
    this.mode = 'stealth';
    this.ui.hideScreen();
    this.ui.clearModeHud();
    this.ui.stealthUI();
    this.ui.setControls(this.controlsHint());
    this.audio.setMode('tense', 0.8);
    w.time.hour = 22;
    const _t0 = performance.now();
    if (this.portVisual) this.portVisual.root.setEnabled(false);
    const cached = this.portVisuals.has(port.id);
    this.portVisual = this.getPortVisual(port, { full: true });
    this.portVisual.root.setEnabled(true);
    const _t1 = performance.now();
    if (!cached) this.portVisual.populatePeople?.();
    this.portVisual.root.position.set(portPosition(port).x, 0, portPosition(port).z);
    this.portVisual.setNight(true);
    this.disposePortGI();
    this.portGI = createTownGI(this.scene, this.portVisual, { night: true });
    this.setAllDistantIslandsVisible(false);
    this.portVisual.crowd.forEach((c) => c.character.root.setEnabled(false));
    this.portOrigin = portPosition(port);
    if (!this.playerChar) this.playerChar = createCharacter(this.scene, { kind: 'captain', name: 'player' });
    this.playerChar.root.setEnabled(true);
    this.charPos = { x: layout.points.dock.x, z: layout.points.dock.z - 10 };
    this.cameraYaw = Math.PI;
    this.ui.banner('A hostile town at night');
    this.buildVisionCones();
    this.ui.toast('Keep out of the lantern light. Reach the prison at the far side of town.', 'info', 7000);
  }

  buildVisionCones() {
    this.visionCones = [];
    for (const g of this.stealth.guards) {
      const cone = MeshBuilder.CreateCylinder(`cone_${g.id}`, { height: 28, diameterTop: 0.2, diameterBottom: 22, tessellation: 8, sideOrientation: 1 }, this.scene);
      const m = new Mat(`coneMat_${g.id}`, this.scene);
      m.diffuseColor = new Color3(1, 0.85, 0.4); m.emissiveColor = new Color3(0.9, 0.7, 0.25);
      m.alpha = 0.09; m.backFaceCulling = false;
      cone.material = m;
      cone.isPickable = false;
      this.visionCones.push({ mesh: cone, guard: g });
    }
  }

  updateStealth(dt, paused) {
    const stealth = this.stealth;
    if (!stealth) { this.mode = 'sail'; return; }
    if (paused) return;
    if (this.input.consume('pause')) { this.openPause(); return; }
    this.updateCharacterWalk(dt, { speed: 5, bounds: true });
    const player = { x: this.charPos.x, z: this.charPos.z, heading: this.playerChar.root.rotation.y, crouch: this.input.isDown('crouch'), moving: !!this.portPlayerMoving };
    if (this.input.consume('interact')) {
      const nearGuard = stealth.guards.find((g) => !g.knockedOut && Math.hypot(g.x - this.charPos.x, g.z - this.charPos.z) < 4);
      if (nearGuard) {
        const res = stealth.takedown(player, nearGuard.id);
        this.ui.toast(res.ok ? 'A quiet takedown.' : res.reason, res.ok ? 'good' : 'bad');
        if (res.ok) this.audio.sfx('hit');
      } else {
        const res = stealth.freePrisoner(player);
        if (res.ok) {
          this.ui.banner('The prisoner is free');
          this.world.awardFame(4, 'Freed a prisoner');
          notifyQuest(this.world, 'prisonerFreed', { portId: this.stealthPortId });
          this.world.player.stats.stealthRuns++;
          this.audio.sfx('discover');
          this.ui.toast('You slip back into the shadows with the prisoner. Make for the boat.', 'gold', 7000);
        } else this.ui.toast(res.reason, 'bad', 2000);
      }
    }
    const events = stealth.update(dt, player);
    for (const ev of events) {
      if (ev.type === 'spotted') { this.audio.sfx('error'); this.ui.toast('A guard shouts! Run!', 'bad', 3000); }
      if (ev.type === 'caught') this.onStealthCaught();
      if (ev.type === 'escaped') { /* escape handled below */ }
    }
    // Update cones.
    for (const c of this.visionCones) {
      const g = c.guard;
      const origin = this.portVisual?.root.position || new Vector3();
      c.mesh.position.set(origin.x + g.x, 2.2 + 14, origin.z + g.z);
      c.mesh.rotation.set(Math.PI / 2, 0, 0);
      c.mesh.rotation.y = g.heading;
      c.mesh.setEnabled(!g.knockedOut);
      c.mesh.material.alpha = g.knockedOut ? 0 : 0.06 + stealth.suspicion * 0.1;
    }
    this.ui.updateStealthUI(stealth);
    // Escape by returning to the dock.
    const distExit = Math.hypot(this.charPos.x - stealth.exit.x, this.charPos.z - stealth.exit.z);
    if (distExit < 12) {
      this.ui.prompt('<kbd>E</kbd> Leave by boat');
      if (this.input.consume('interact')) this.finishStealth(true);
    } else if (stealth.prisonerFreed) {
      this.ui.prompt(`Prisoner freed — reach the boat. Suspicion ${Math.round(stealth.suspicion * 100)}%`);
    } else {
      this.ui.prompt(`Reach the prison. Suspicion ${Math.round(stealth.suspicion * 100)}%`);
    }
    this.audio.setMode('tense', Math.max(0.3, stealth.suspicion));
  }

  finishStealth(success) {
    const w = this.world;
    this.mode = 'sail';
    this.ui.clearModeHud();
    this.ui.prompt(null);
    for (const c of this.visionCones || []) { c.mesh.dispose(); c.mesh.material.dispose(); }
    this.visionCones = null;
    this.stealth = null;
    this.audio.setMode('sail', 0.4);
    // Place back at sea near the port.
    const port = w.ports[this.stealthPortId] || w.nearestPort(this.body.x, this.body.z, 1000)?.port;
    if (port) this.placeShipAt(port.id, 1.2);
    this.playerChar?.root.setEnabled(false);
    if (this.portVisual) this.portVisual.root.setEnabled(false);
    this.portVisual = null;
    this.setAllDistantIslandsVisible(true);
    if (success) {
      this.ui.banner('Away clean');
      this.ui.toast('You row back to the ship with a freed prisoner and a story worth telling.', 'good', 7000);
      w.awardFame(2, 'Escaped a hostile port');
    }
    this.autosave();
  }

  onStealthCaught() {
    const w = this.world;
    this.ui.banner('Caught!');
    this.ui.toast('Guards drag you before the governor. You lose gold, cargo and dignity.', 'bad', 8000);
    w.player.gold = Math.floor(w.player.gold * 0.6);
    for (const k of Object.keys(w.ship.cargo)) delete w.ship.cargo[k];
    w.time.hour = 8;
    w.advanceClock(TIME.secondsPerDay * 2);
    this.finishStealth(false);
  }

  // ---------- Land battle ----------
  startLandBattle(portId) {
    this.ui.hideScreen();
    this.ui.hideDialogue();
    const w = this.world;
    const port = w.ports[portId];
    if (!port) return;
    if (!this.landStartedFromPort) { /* noop */ }
    this.landBattle = new LandBattle({ world: w, port, difficulty: w.difficulty === 'hard' ? 1.3 : 1, rng: w.rng.next.bind(w.rng) });
    this.landPortId = portId;
    this.mode = 'land';
    this.ui.hideScreen();
    this.ui.clearModeHud();
    this.ui.landUI(this.landBattle);
    this.ui.setControls(this.controlsHint());
    this.audio.setMode('combat', 0.9);
    if (!this.portVisual) {
      this.portVisual = this.getPortVisual(port);
      this.portVisual.root.setEnabled(true);
      this.portVisual.root.position.set(portPosition(port).x, 0, portPosition(port).z);
      this.disposePortGI();
      this.portGI = createTownGI(this.scene, this.portVisual, { night: w.isNight() });
      this.setAllDistantIslandsVisible(false);
    }
    this.portOrigin = portPosition(port);
    this.landMarkers = [];
    this.buildLandMarkers();
    this.ui.banner(`The landing at ${port.name}`, 2600);
    this.ui.toast('Select a squad and order it forward. Bombard the fort if your ship is in range.', 'info', 7000);
  }

  buildLandMarkers() {
    for (const m of this.landMarkers || []) m.root.dispose(false, true);
    this.landMarkers = [];
    const build = (squad) => {
      const root = new TransformNode(`squad_${squad.id}`, this.scene);
      const color = squad.side === 'player' ? '#4a7fc2' : '#a8323a';
      const men = Math.min(10, Math.max(3, Math.round(squad.soldiers / 3)));
      for (let i = 0; i < men; i++) {
        const c = MeshBuilder.CreateCapsule(`sm_${squad.id}_${i}`, { height: 1.7, radius: 0.32, tessellation: 5 }, this.scene);
        const mat = new Mat(`smMat_${squad.id}_${i}`, this.scene);
        mat.diffuseColor = Color3.FromHexString(color);
        c.material = mat;
        const a = (i / men) * Math.PI * 2;
        c.position.set(Math.cos(a) * 2.4, 0.9, Math.sin(a) * 2.4);
        c.parent = root;
      }
      const flag = MeshBuilder.CreatePlane(`sf_${squad.id}`, { width: 2, height: 1.1, sideOrientation: 2 }, this.scene);
      const fm = new Mat(`sfMat_${squad.id}`, this.scene);
      fm.diffuseColor = Color3.FromHexString(color); fm.backFaceCulling = false;
      flag.material = fm; flag.position.y = 3.2; flag.parent = root;
      this.landMarkers.push({ root, squad });
    };
    this.landBattle.playerSquads.forEach(build);
    this.landBattle.enemySquads.forEach(build);
  }

  updateLand(dt, paused) {
    const battle = this.landBattle;
    if (!battle) { this.mode = 'sail'; return; }
    if (paused) return;
    if (this.input.consume('pause')) { this.openPause(); return; }
    if (this.input.consume('danceUp') || this.input.down.has('Digit1')) battle.select(0);
    if (this.input.down.has('Digit2')) battle.select(1);
    if (this.input.down.has('Digit3')) battle.select(2);
    if (this.input.down.has('Digit4')) battle.select(3);
    if (this.input.consume('crouch')) battle.order('hold');
    if (this.input.consume('sprint')) battle.order('charge');
    if (this.input.consume('interact')) { const r = battle.bombard(); this.ui.toast(r.ok ? `The fort takes ${r.damage} damage.` : r.reason, r.ok ? 'good' : 'bad'); this.audio.sfx('cannon'); }
    // Click to move.
    if (this.input.mousePressed(0)) {
      const p = this.pointerGround();
      if (p) { battle.order('move', { x: p.x, z: p.z }); this.audio.sfx('ui'); }
    }
    battle.update(dt);
    for (const m of this.landMarkers) {
      m.root.position.set(this.portOrigin.x + m.squad.x, 2.2, this.portOrigin.z + m.squad.z);
      m.root.setEnabled(m.squad.status === 'active');
    }
    this.ui.updateLandUI(battle);
    const cam = this.camera;
    cam.target = new Vector3(this.portOrigin.x, 6, this.portOrigin.z - 16);
    cam.alpha = -Math.PI / 2 + 0.1;
    cam.beta = 0.72;
    cam.radius = 95;
    this.ocean.follow({ x: this.portOrigin.x, z: this.portOrigin.z });
    if (battle.status !== 'active' && !this._landEnded) {
      this._landEnded = true;
      setTimeout(() => this.finishLandBattle(), 1600);
    }
  }

  pointerGround() {
    const ray = this.scene.createPickingRay(this.scene.pointerX, this.scene.pointerY, Matrix.Identity(), this.camera);
    const plane = Plane.FromPositionAndNormal(new Vector3(0, 2.2, 0), new Vector3(0, 1, 0));
    const d = ray.intersectsPlane(plane);
    if (d == null) return null;
    const p = ray.origin.add(ray.direction.scale(d));
    return { x: p.x - this.portOrigin.x, z: p.z - this.portOrigin.z };
  }

  finishLandBattle() {
    const battle = this.landBattle;
    this._landEnded = false;
    this.mode = 'sail';
    this.ui.clearModeHud();
    this.audio.setMode('sail', 0.4);
    for (const m of this.landMarkers || []) m.root.dispose(false, true);
    this.landMarkers = [];
    if (battle.status === 'victory') {
      this.ui.banner('The town is taken!');
      capturePort(this.world, this.landPortId, this.world.player.nation, { player: true, note: 'Taken by landing party' });
      notifyQuest(this.world, 'portCaptured', { portId: this.landPortId });
      this.world.player.stats.landBattles++;
      this.audio.sfx('bell');
      this.ui.toast(`${this.world.ports[this.landPortId].name} flies your flag.`, 'gold', 8000);
      this.placeShipAt(this.landPortId, 0.6);
      this.autosave();
    } else {
      this.ui.banner('The landing fails');
      this.world.ship.crew = Math.max(1, Math.floor(this.world.ship.crew * 0.75));
      this.ui.toast('You fall back to the boats. The town holds.', 'bad', 7000);
      this.placeShipAt(this.landPortId, 1.2);
    }
    this.landBattle = null;
    if (this.portVisual) this.portVisual.root.setEnabled(false);
    this.portVisual = null;
    this.setAllDistantIslandsVisible(true);
  }

  // ---------- Treasure ----------
  startTreasure(treasureId) {
    this.ui.hideScreen();
    this.ui.hideDialogue();
    this._treasureClaimed = false;
    const treasure = TREASURES.find((t) => t.id === treasureId);
    if (!treasure) return;
    this.dig = new DigState(treasure, { difficulty: this.world.difficulty === 'hard' ? 1.3 : 1, rng: this.world.rng.next.bind(this.world.rng) });
    this.mode = 'treasure';
    this.ui.clearModeHud();
    this.ui.setHudVisible(true);
    this.digScene = buildDigSite(this.scene, treasure);
    if (!this.playerChar) this.playerChar = createCharacter(this.scene, { kind: 'captain', name: 'player' });
    this.playerChar.root.setEnabled(true);
    this.playerChar.root.position.copyFrom(this.digScene.root.position).addInPlace(new Vector3(4, 1.4, 4));
    this.digChar = this.playerChar;
    this.ui.banner(treasure.name, 2600);
    this.ui.prompt('<kbd>Space</kbd> dig');
    this.audio.setMode('tense', 0.2);
    this.ui.modeHud.classList.remove('hidden');
    this.ui.modeHud.innerHTML = `<div class="dance-wrap"><div class="dance-head"><div><span class="label">Digging</span><strong>${treasure.name}</strong></div><div class="grace"><span class="label">Depth</span><div class="bar"><div id="dig-progress" style="width:0%"></div></div></div><div><span class="label">Strikes</span><strong id="dig-strikes">0</strong></div></div><p class="dance-hint">${treasure.clue}</p></div>`;
  }

  updateTreasure(dt, paused) {
    if (paused) return;
    if (this.input.consume('pause')) { this.finishTreasure(false); return; }
    this.digScene.update(dt);
    const cam = this.camera;
    cam.target = this.digScene.origin.clone().add(new Vector3(0, 2, 0));
    cam.alpha = -Math.PI / 2 + 0.4;
    cam.beta = 1.25; cam.radius = 18;
    if (this.dig.status === 'found' && !this._treasureClaimed) {
      this._treasureClaimed = true;
      const claim = claimTreasure(this.world, this.dig.treasure);
      this.ui.banner(`${this.dig.treasure.name} — ${fmt(claim.gold)} gold!`);
      this.ui.toast(this.dig.treasure.clue, 'gold', 9000);
      notifyQuest(this.world, 'treasureFound', { treasure: this.dig.treasure });
      this.audio.sfx('treasure');
      this.digScene.mound.scaling.y = 0.2;
      setTimeout(() => this.finishTreasure(true), 1200);
      return;
    }
    if (this.input.consume('interact') || this.input.consume('fire')) {
      const accuracy = 0.5 + Math.random() * 0.5;
      const res = this.dig.strike(accuracy);
      this.audio.sfx('hit');
      this.ui.toast(accuracy > 0.55 ? 'The spade bites.' : 'Sand only.', accuracy > 0.55 ? 'info' : 'bad', 900);
      const p = document.getElementById('dig-progress');
      if (p) p.style.width = `${100 * this.dig.progress / this.dig.required}%`;
      const s = document.getElementById('dig-strikes');
      if (s) s.textContent = this.dig.strikes;
      if (res.done) this.dig.status = 'found';
    }
  }

  finishTreasure(found) {
    this.mode = 'sail';
    this.ui.clearModeHud();
    this.ui.prompt(null);
    this.digScene?.dispose();
    this.digScene = null;
    this.dig = null;
    this.playerChar?.root.setEnabled(false);
    this.audio.setMode('sail', 0.4);
    if (!found) this.ui.toast('You leave the spade in the sand.', 'info');
    this.autosave();
  }

  // ---------- Lost city ----------
  startCity(cityId) {
    const city = CITIES.find((c) => c.id === cityId);
    if (!city) return;
    if (!this.world.cityState[cityId]?.discovered) { this.ui.toast('You have not charted this city.', 'bad'); return; }
    this.cityRun = new LostCityRun(city, { rng: this.world.rng.next.bind(this.world.rng), difficulty: this.world.difficulty === 'hard' ? 1.3 : 1, player: this.world.player });
    this.mode = 'city';
    this.cityScene = buildRuinScene(this.scene, city);
    this.ui.clearModeHud();
    this.ui.banner(city.name, 3000);
    this.ui.setControls(this.controlsHint());
    this.ui.modeHud.classList.remove('hidden');
    this.ui.modeHud.innerHTML = `<div class="stealth-hud"><div id="city-goal">${city.desc}</div><div id="city-status" style="font-size:11px;color:#8b9aa2;margin-top:6px">Walk into the ruins.</div></div>`;
    this.ui.hideScreen();
    if (!this.playerChar) this.playerChar = createCharacter(this.scene, { kind: 'captain', name: 'player' });
    this.playerChar.root.setEnabled(true);
    this.cityCharPos = { x: 0, z: 34 };
    this.cameraYaw = Math.PI;
    this.cameraPitch = 0.05;
    this.cityVisitedZones = 0;
    this.lastCityHp = this.cityRun.hp;
    this.playerChar.setPosition(this.cityScene.origin.x, 0.35, this.cityScene.origin.z + 34);
    this.playerChar.setRotation(Math.PI);
    this.audio.setMode('tense', 0.4);
    this._cityGlyphUI = false;
    this._guardianDuel = false;
    this._cityDone = false;
  }

  updateRuinWalk(dt) {
    const input = this.input;
    const look = input.lookDelta();
    this.cameraYaw -= look.dx * 0.9;
    this.cameraPitch = clamp(this.cameraPitch + look.dy * 0.6, -0.4, 0.5);
    let mx = 0, mz = 0;
    if (input.isDown('forward')) mz += 1;
    if (input.isDown('back')) mz -= 1;
    if (input.isDown('left')) mx -= 1;
    if (input.isDown('right')) mx += 1;
    if (Math.abs(input.axis.y) > 0.1) mz -= input.axis.y;
    if (Math.abs(input.axis.x) > 0.1) mx += input.axis.x;
    const len = Math.hypot(mx, mz);
    let moving = 0;
    const speed = input.isDown('sprint') ? 7.5 : 5;
    if (len > 0.01) {
      mx /= len; mz /= len;
      const fwd = { x: Math.sin(this.cameraYaw), z: Math.cos(this.cameraYaw) };
      const right = { x: Math.cos(this.cameraYaw), z: -Math.sin(this.cameraYaw) };
      this.cityCharPos.x += (fwd.x * mz + right.x * mx) * speed * dt;
      this.cityCharPos.z += (fwd.z * mz + right.z * mx) * speed * dt;
      const r = Math.hypot(this.cityCharPos.x, this.cityCharPos.z);
      if (r > 40) { this.cityCharPos.x *= 40 / r; this.cityCharPos.z *= 40 / r; }
      this.playerChar.setRotation(Math.atan2(fwd.x * mz + right.x * mx, fwd.z * mz + right.z * mx));
      moving = 1;
    }
    const origin = this.cityScene.origin;
    this.playerChar.setPosition(origin.x + this.cityCharPos.x, 0.35, origin.z + this.cityCharPos.z);
    this.playerChar.update(dt, moving);
    const cam = this.camera;
    const target = new Vector3(origin.x + this.cityCharPos.x, 2.4, origin.z + this.cityCharPos.z);
    if (!cam.target) cam.target = target.clone();
    cam.target.copyFrom(target);
    cam.alpha = -this.cameraYaw - Math.PI / 2;
    cam.beta = 1.2 + this.cameraPitch;
    cam.radius = 13;
    this.ocean.follow({ x: origin.x + this.cityCharPos.x, z: origin.z + this.cityCharPos.z });
    return moving;
  }

  updateCity(dt, paused) {
    const run = this.cityRun;
    if (!run) { this.mode = 'sail'; return; }
    if (paused) return;
    if (this.input.consume('pause')) { this.finishCity(false); return; }
    const origin = this.cityScene.origin;
    this.cityScene.update(dt, performance.now() / 1000);
    if (run.status === 'cleared') {
      // Walk to the altar and claim the treasury.
      const d = Math.hypot(this.cityCharPos.x - this.cityScene.points.altar.x, this.cityCharPos.z - this.cityScene.points.altar.z);
      this.ui.prompt(d < 9 ? '<b>The altar</b> — <kbd>E</kbd> take the treasury' : 'The guardian is broken. The treasury waits at the altar.');
      if (d < 9 && this.input.consume('interact') && !this._cityDone) {
        this._cityDone = true;
        const res = run.finish(this.world);
        this.ui.banner(`The treasury of ${run.city.name}!`);
        this.ui.toast(`${fmt(res.gold)} gold and ${res.item ? ITEM_BY_ID.get(res.item)?.name : 'a relic'}.`, 'gold', 9000);
        this.audio.sfx('treasure');
        setTimeout(() => this.finishCity(true), 1600);
      }
      return;
    }
    this.updateRuinWalk(dt);
    // Exploration rooms trigger when the player physically reaches them.
    const z = this.cityCharPos.z;
    const thresholds = [26, 16, 7];
    if (run.status === 'exploring' && this.cityVisitedZones < 3 && z < thresholds[this.cityVisitedZones]) {
      this.cityVisitedZones++;
      const before = run.hp;
      const res = run.advance({ careful: true });
      if (res.hp < before) this.ui.toast(`A dart trap! Health ${res.hp}.`, 'bad', 4000);
      else this.ui.toast(run.log[run.log.length - 1]?.text || 'Deeper into the ruins.', 'info', 4000);
      this.audio.sfx('sail');
      this.lastCityHp = res.hp;
      if (run.status === 'puzzle') {
        { const el = document.getElementById('city-status'); if (el) el.textContent = 'The glyph door bars the way. Approach it.'; }
      }
    }
    if (run.status === 'puzzle') {
      const d = Math.hypot(this.cityCharPos.x - this.cityScene.points.door.x, this.cityCharPos.z - this.cityScene.points.door.z);
      this.ui.prompt(d < 9 ? '<b>The glyph door</b> — <kbd>E</kbd> study the symbols' : 'Three rooms behind you. The glyph door waits ahead.');
      if (d < 9 && this.input.consume('interact')) this.showCityPuzzle();
    } else if (run.status === 'guardian') {
      const g = this.cityScene.points.guardian;
      const d = Math.hypot(this.cityCharPos.x - g.x, this.cityCharPos.z - g.z);
      this.ui.prompt(d < 10 ? '<b>The guardian wakes.</b> Draw your blade!' : 'Something moves among the pillars.');
      if (d < 10 && !this._guardianDuel) {
        this._guardianDuel = true;
        this.playerChar.root.setEnabled(false);
        const duel = new DuelState({
          player: { skill: 6 + this.world.player.skills.length * 0.4, stamina: this.world.modifiers.stamina },
          enemy: { skill: 8 + run.city.danger * 0.3, hp: run.guardian.maxHp, name: 'The Guardian' },
          rng: this.world.rng.next.bind(this.world.rng), difficulty: 1.1, crateAvailable: false,
        });
        this.startDuelMode({ duel, context: 'city', title: 'The Guardian', onEnd: (r) => {
          this.playerChar.root.setEnabled(true);
          if (r.outcome === 'win') {
            run.defeatGuardian();
            this.ui.toast('The guardian is broken. The way to the altar is open.', 'good', 6000);
            { const el = document.getElementById('city-status'); if (el) el.textContent = 'Claim the treasury at the altar.'; }
          } else {
            this.ui.toast('The guardian drives you back into the jungle.', 'bad', 6000);
            run.hp = Math.max(1, run.hp - 20); run.status = 'guardian';
            run.guardian.hp = run.guardian.maxHp;
            this._guardianDuel = false;
            this.cityCharPos = { x: 0, z: 24 };
          }
          this.mode = 'city';
          this.cityScene?.root.setEnabled(true);
          this.ui.modeHud?.classList.remove('hidden');
          this.cameraYaw = Math.PI;
          this.playerChar.root.position.set(this.cityScene.origin.x, 0.35, this.cityScene.origin.z + 14);
        } });
      }
      return;
    } else if (run.status === 'exploring') {
      this.ui.prompt('Walk deeper into the ruins.');
    }
  }

  showCityPuzzle() {
    if (this._cityPuzzleOpen) return;
    this._cityPuzzleOpen = true;
    const run = this.cityRun;
    const glyphs = ['jaguar', 'serpent', 'sun', 'moon', 'rain', 'maize'];
    this.ui.showScreen(`
      ${this.ui.panelHeader('The Glyph Door', 'Three symbols, in the order the priests cut them.')}
      <p class="flavor">Six glyphs are carved around the door. The sequence is hidden somewhere in your notes. Choose carefully — the door bites.</p>
      <div class="choice-row">${glyphs.map((g) => `<button class="choice" data-action="city-glyph" data-value="${g}">${g}</button>`).join('')}</div>
      <p class="hint">Entered: ${run.puzzle.input.join(' → ') || '—'} · Health ${run.hp}</p>
      <div class="actions"><button class="btn ghost" data-action="city-puzzle-close">Step back</button></div>`, { id: 'city-puzzle', className: 'city-screen', closeable: true });
  }

  finishCity(cleared) {
    this.mode = 'sail';
    this._guardianDuel = false;
    this._cityPuzzleOpen = false;
    this.ui.clearModeHud();
    this.ui.prompt(null);
    this.cityScene?.dispose();
    this.cityScene = null;
    this.cityRun = null;
    this.playerChar?.root.setEnabled(false);
    this.audio.setMode('sail', 0.4);
    if (cleared) this.ui.toast('You emerge from the jungle richer than any governor.', 'gold', 7000);
    this.autosave();
  }

  // ---------- Battle theatre ----------
  openTheatre() {
    const replay = this.lastReplay;
    if (!replay?.ok) { this.ui.toast('No battle has been recorded yet. Fight one first.', 'bad'); return; }
    this.ui.hideScreen();
    this.ui.hideDialogue();
    this.ui.clearModeHud();
    this.theatreTime = 0;
    this.theatreSpeed = 1;
    this.theatrePaused = false;
    this.mode = 'theatre';
    this.playerVisual?.root.setEnabled(false);
    for (const vis of this.aiVisuals.values()) vis.root.setEnabled(false);
    this.theatreMeshes = [
      buildSimpleShip(this.scene, replay.playerClass || 'sloop', { nation: this.world.player.nation, key: 'theatreP' }),
      buildSimpleShip(this.scene, replay.enemyClass || 'sloop', { nation: 'Pirate', key: 'theatreE' }),
    ];
    this.ui.modeHud.classList.remove('hidden');
    this.ui.modeHud.innerHTML = `<div class="stealth-hud"><div id="theatre-title" style="font-family:Cinzel,Georgia,serif;font-size:20px;color:#e8c26a;margin-bottom:6px">Battle Theatre</div><div id="theatre-clock">0.0 / ${replay.duration.toFixed(1)}s</div><div id="theatre-event" style="font-size:12px;color:#c8d2d6;margin-top:6px"></div><div style="font-size:10px;color:#8b9aa2;margin-top:6px"><kbd>Space</kbd> pause · <kbd>1</kbd>/<kbd>2</kbd>/<kbd>3</kbd> speed · <kbd>Esc</kbd> leave</div></div>`;
    this.ui.setControls('Battle theatre — <kbd>Esc</kbd> leave');
    this.ui.setHudVisible(true);
    this.audio.setMode('combat', 0.5);
    this.audio.sfx('board');
  }

  updateTheatre(dt, paused) {
    const replay = this.lastReplay;
    if (!replay) { this.mode = 'sail'; return; }
    if (paused) return;
    if (this.input.consume('pause')) { this.exitTheatre(); return; }
    if (this.input.consume('fire')) this.theatrePaused = !this.theatrePaused;
    if (this.input.consume('shotRound')) this.theatreSpeed = 0.5;
    if (this.input.consume('shotChain')) this.theatreSpeed = 1;
    if (this.input.consume('shotGrape')) this.theatreSpeed = 2;
    if (!this.theatrePaused) {
      this.theatreTime += dt * this.theatreSpeed;
      if (this.theatreTime > replay.duration) this.theatreTime = 0;
    }
    const f = replay.at(this.theatreTime);
    if (f) {
      const place = (mesh, s, offset) => {
        if (!s) { mesh.root.setEnabled(false); return; }
        mesh.root.setEnabled(true);
        const y = this.ocean.sampleHeight(s.x, s.z);
        mesh.root.position.set(s.x, y - 0.4, s.z);
        mesh.root.rotation.set(0, s.heading, 0);
        mesh.root.scaling.setAll(1);
      };
      place(this.theatreMeshes[0], f.player);
      place(this.theatreMeshes[1], f.enemy);
      const mx = ((f.player?.x || 0) + (f.enemy?.x || 0)) / 2;
      const mz = ((f.player?.z || 0) + (f.enemy?.z || 0)) / 2;
      const cam = this.camera;
      cam.target = new Vector3(mx, 4, mz);
      cam.alpha = -1.1 + Math.sin(this.theatreTime * 0.15) * 0.35;
      cam.beta = 1.2;
      cam.radius = 105;
      this.ocean.follow({ x: mx, z: mz });
      this.ensureIslandVisuals();
      this.updateOceanIslands();
    }
    const clock = document.getElementById('theatre-clock');
    if (clock) clock.textContent = `${this.theatreTime.toFixed(1)} / ${replay.duration.toFixed(1)}s${this.theatrePaused ? ' · paused' : ` · ${this.theatreSpeed}×`}`;
    const ev = replay.eventsNear(this.theatreTime, 1.2);
    const evEl = document.getElementById('theatre-event');
    if (evEl) evEl.textContent = ev.slice(-2).map((e) => e.text).join(' · ') || '';
  }

  exitTheatre() {
    for (const m of this.theatreMeshes || []) m.dispose();
    this.theatreMeshes = [];
    this.ui.clearModeHud();
    this.playerVisual?.root.setEnabled(true);
    for (const vis of this.aiVisuals.values()) vis.root.setEnabled(true);
    this.mode = 'sail';
    this.ui.setControls(this.controlsHint());
    this.audio.setMode('sail', 0.4);
  }

  // ---------- Menus / panels ----------
  openPause() {
    if (this.mode === 'title') return;
    this.ui.hideDialogue();
    this.audio.sfx('ui');
    this.ui.pauseMenu(this.world);
  }
  openMap() {
    if (!this.world) return;
    this._rememberPanelReturn();
    this.ui.mapScreen(this.world);
    requestAnimationFrame(() => {
      const c = document.getElementById('worldmap');
      if (c) this.ui.drawWorldMap(c, this.world);
    });
  }
  openLog() {
    if (!this.world) return;
    this._rememberPanelReturn();
    this.ui.logbook(this.world, this.uiState.logTab || 'journal');
  }
  _rememberPanelReturn() {
    if (this.mode === 'title') this._panelReturn = 'title';
    else if (this.ui.currentPanel === 'pause') this._panelReturn = 'pause';
  }
  openCodex() {
    this._rememberPanelReturn();
    this.ui.codexScreen(this.uiState.codexTab || 'Sailing');
  }
  openSettings() {
    this._rememberPanelReturn();
    this.ui.settingsScreen(this.settings);
  }
  openControls() {
    this._rememberPanelReturn();
    this.ui.controlsScreen();
  }
  openSaveMenu() {
    this._rememberPanelReturn();
    const expectedMode = this.mode;
    const expectedPanel = this.ui.currentPanel;
    const request = this._saveMenuRequest = (this._saveMenuRequest || 0) + 1;
    this.saves.list().then((list) => {
      if (request !== this._saveMenuRequest) return;
      if (this.mode !== expectedMode || this.ui.currentPanel !== expectedPanel) return;
      this.ui.saveSlots(list, 'save');
    }).catch(() => {});
  }
  openLoadMenu() {
    this._rememberPanelReturn();
    const expectedMode = this.mode;
    const expectedPanel = this.ui.currentPanel;
    const request = this._saveMenuRequest = (this._saveMenuRequest || 0) + 1;
    this.saves.list().then((list) => {
      if (request !== this._saveMenuRequest) return;
      if (this.mode !== expectedMode || this.ui.currentPanel !== expectedPanel) return;
      this.ui.saveSlots(list, 'load');
    }).catch(() => {});
  }
  closePanel() {
    const back = this._panelReturn;
    this._panelReturn = null;
    this.ui.hideScreen();
    this.ui.hideDialogue();
    if (this.input) this.input.enabled = true;
    if (back === 'pause' && this.world && this.mode !== 'title') this.openPause();
    else if (this.mode === 'title') this.toTitle();
  }
  openRadial() {
    const w = this.world;
    const items = [
      { action: 'open-map', label: 'Chart' },
      { action: 'open-log', label: 'Log' },
      { action: 'open-save', label: 'Save' },
      { action: 'open-settings', label: 'Settings' },
      { action: 'retire-confirm', label: 'Retire' },
      { action: 'close-panel', label: 'Resume' },
      { action: 'fleet-screen', label: 'Fleet' },
      { action: 'trade-routes', label: 'Routes' },
    ];
    this.ui.showScreen(`<div class="radial-wrap"><h2>Captain's Wheel</h2><div class="radial">${items.map((i) => `<button class="btn" data-action="${i.action}">${i.label}</button>`).join('')}</div></div>`, { id: 'radial', className: 'radial-screen', closeable: true });
  }

  // ---------- Save / load ----------
  async autosave() {
    if (!this.world) return;
    try { await this.saves.save(this._saveState(), { slot: 'auto', name: 'Autosave' }); } catch (e) { console.warn('[autosave]', e); }
  }

  _saveState() {
    const state = this.world.serialize();
    state.mode = this.mode;
    state.replay = this.lastReplay?.serialize?.() || null;
    if (this.mode === 'duel' && this.duel) {
      state.duel = {
        snapshot: this.duel.serialize(),
        title: this.duelTitle || 'Duel',
        context: this.duelContext?.context || 'test',
        center: this.duelCenter ? { x: this.duelCenter.x, y: this.duelCenter.y, z: this.duelCenter.z } : null,
        board: this.boardContext ? {
          enemy: JSON.parse(JSON.stringify(this.boardContext.enemy)),
          boarding: JSON.parse(JSON.stringify(this.boardContext.boarding)),
        } : null,
      };
    }
    state.view = {
      x: this.body?.x ?? this.world.playerPos?.x, z: this.body?.z ?? this.world.playerPos?.z,
      heading: this.body?.heading ?? 0, atPort: this.world.flags.atPort, mode: this.mode === 'port' ? 'port' : 'sail',
    };
    return state;
  }

  async saveToSlot(slot) {
    const mode = this.mode;
    await this.saves.save(this._saveState(), { slot, name: `${this.world.player.name} — ${this.world.time.year}` });
    this.ui.toast(t('save.saved'), 'good');
    if (mode === 'title') return;
    this._panelReturn = null;
    this.ui.hideScreen();
  }

  async continueGame() {
    const list = await this.saves.list().catch(() => []);
    const slot = list[0]?.id || 'auto';
    await this.loadFromSlot(slot);
  }

  async loadFromSlot(slot) {
    try {
      const data = await this.saves.load(slot);
      this._panelReturn = null;
      this.applyLoadedState(data);
      this.ui.hideScreen();
      this.ui.toast(t('save.loaded'), 'good');
      this.audio.start().then(() => this.audio.setMode('sail', 0.4));
    } catch (err) {
      this.lastLoadError = err.stack || err.message;
      console.error('[load]', err);
      this.ui.toast(`Could not load: ${err.message}`, 'bad');
    }
  }

  applyLoadedState(data) {
    const world = World.deserialize(migrate(data));
    this.bindWorld(world);
    this._prepareScene();
    this.world = world;
    if (!world.ship) world.giveStartingShip('sloop');
    this.mode = 'sail';
    this.body = new ShipBody({ x: data.view?.x ?? 2000, z: data.view?.z ?? 1400, heading: data.view?.heading ?? 0, classId: world.ship.classId, ocean: this.ocean });
    this.ensurePlayerVisual();
    this.ui.setHudVisible(true);
    this.ui.hideScreen();
    this.ui.setHudVisible(true);
    if (data.view?.atPort && data.view?.mode === 'port') {
      const portId = data.view.atPort;
      this.placeShipAt(portId, 0.4);
      this.enterPort(portId);
    } else {
      world.flags.atPort = null;
    }
    this.sky.setVisible(true);
    this._tutorialStep = 99;
    this.prewarmDuel();
    this.lastReplay = data.replay ? BattleReplay.deserialize(data.replay) : null;
    if (data.mode === 'duel' && data.duel?.snapshot) this.restoreDuel(data.duel);
  }

  restoreDuel(saved) {
    const w = this.world;
    if (saved.board) {
      this.boardContext = { enemy: saved.board.enemy, boarding: saved.board.boarding };
    }
    const duel = DuelState.from(saved.snapshot, { rng: w.rng.next.bind(w.rng), difficulty: w.difficultyData.enemyAccuracy });
    const context = saved.context || 'duel';
    const onEnd = (result) => {
      if (context === 'boarding') this.finishBoarding(result);
      else this.mode = 'sail';
    };
    this.mode = 'sail';
    this.startDuelMode({ duel, context, title: saved.title || 'Duel', onEnd });
    if (saved.center) this.duelCenter = new Vector3(saved.center.x, saved.center.y, saved.center.z);
    this.ui.toast('Duel restored from save.', 'info', 3000);
  }

  // ---------- UI action routing ----------
  onUIInput(name, value) {
    if (name === 'name') { this.createDraft.name = value; return; }
    const numeric = ['musicVolume', 'sfxVolume', 'ambientVolume'];
    if (numeric.includes(name)) {
      const v = Number(value);
      this.settings.set(name, v);
      this.audio.setVolumes({ music: this.settings.data.musicVolume, sfx: this.settings.data.sfxVolume, ambient: this.settings.data.ambientVolume });
      const label = document.getElementById(`${name}-val`);
      if (label) label.textContent = `${Math.round(v * 100)}%`;
      return;
    }
    if (name === 'difficulty') {
      this.settings.set('difficulty', value);
      if (this.world) { this.world.difficulty = value; this.world.difficultyData = DIFFICULTY[value]; }
      return;
    }
    if (name === 'locale') { this.settings.set('locale', value); setLocale(value); return; }
    if (name === 'colorblind' || name === 'reduceMotion' || name === 'screenReader' || name === 'showFps' || name === 'invertY') {
      this.settings.set(name, value === 'on' ? true : value === 'off' ? false : value);
      return;
    }
    if (name === 'subtitles') { this.settings.set(name, value === 'on' || value === true); return; }
    if (name === 'quality') {
      this.settings.set(name, value);
      const level = value === 'auto' ? this.renderer.autoQuality() : value;
      this.renderer.setQuality(level);
      return;
    }
    if (name === 'sensitivity') { this.settings.set(name, Number(value)); this.input.sensitivity = Number(value); return; }
    this.settings.set(name, value);
  }

  onUIAction(action, value, btn) {
    this.audio.sfx('ui');
    const w = this.world;
    switch (action) {
      case 'new-game': this.ui.createScreen(ERAS, NATIONS); break;
      case 'continue': this.continueGame(); break;
      case 'to-title': this.toTitle(); break;
      case 'open-settings': this.openSettings(); break;
      case 'open-controls': this.openControls(); break;
      case 'open-codex': this.openCodex(); break;
      case 'open-theatre': this.openTheatre(); break;
      case 'open-load': this.openLoadMenu(); break;
      case 'open-save': this.openSaveMenu(); break;
      case 'open-map': this.openMap(); break;
      case 'open-log': this.openLog(); break;
      case 'open-tavern': this.openTavern(w.flags.atPort); break;
      case 'open-shipwright': this.openShipyard(w.flags.atPort); break;
      case 'open-market': this.openMarket(w.flags.atPort); break;
      case 'open-governor': this.openGovernor(w.flags.atPort); break;
      case 'open-prison': this.openPrison(w.flags.atPort); break;
      case 'open-church': this.openChurch(w.flags.atPort); break;
      case 'close-panel': this.closePanel(); break;
      case 'resume': this.closePanel(); break;
      case 'credits': this._rememberPanelReturn(); this.ui.creditsScreen(); break;
      case 'choose-create': {
        const [k, v] = String(value).split(':');
        this.createDraft[k] = v;
        if (k === 'specialty') this.ui.toast(v, 'info', 1500);
        this.ui.createScreen(ERAS, NATIONS_DATA);
        break;
      }
      case 'start-career': this.startNewGame(this.createDraft); break;
      case 'start-heir': this.beginHeir(); break;
      case 'retire-confirm':
        this.ui.showScreen(`${this.ui.panelHeader('Retire?', 'Your fame is written down. The sea keeps the rest.')}
          <p class="flavor">${this.world.player.family && Object.values(this.world.player.family).filter((f) => f.rescued).length ? 'Your rescued family will be at the quay.' : 'No one will be at the quay.'} Retiring ends this captain's career and opens the hall of fame. You may continue as your heir.</p>
          <div class="actions"><button class="btn primary" data-action="retire">Retire now</button><button class="btn ghost" data-action="close-panel">Not yet</button></div>`, { id: 'retire-confirm', className: 'retire-screen', closeable: true });
        break;
      case 'retire': this.retire(); break;
      case 'market-tab': this.uiState.marketTab = value; this.openMarket(w.flags.atPort); break;
      case 'trade': {
        const [side, goodId, qtyRaw] = String(value).split(':');
        const qty = qtyRaw === 'max' ? 9999 : Number(qtyRaw);
        const res = trade(w, w.flags.atPort, goodId, qty, side);
        if (!res.ok) this.ui.toast(res.reason, 'bad', 2000);
        else { this.audio.sfx('coin'); this.ui.toast(`${side === 'buy' ? 'Bought' : 'Sold'} ${res.qty} × ${GOODS.find((g) => g.id === goodId)?.name} for ${fmt(res.gold)}g`, 'gold', 2500); }
        this.openMarket(w.flags.atPort);
        break;
      }
      case 'warehouse': {
        const [mode, goodId, qty] = String(value).split(':');
        const res = mode === 'deposit' ? warehouseDeposit(w, w.flags.atPort, goodId, 9999) : warehouseWithdraw(w, w.flags.atPort, goodId, 9999);
        if (!res.ok) this.ui.toast(res.reason, 'bad'); else this.audio.sfx('coin');
        this.openMarket(w.flags.atPort);
        break;
      }
      case 'invest-warehouse': {
        const res = investWarehouse(w, w.flags.atPort);
        this.ui.toast(res.ok ? `Warehouse built for ${res.cost} gold.` : res.reason, res.ok ? 'good' : 'bad');
        this.openMarket(w.flags.atPort);
        break;
      }
      case 'hire-crew': {
        const res = hireCrew(w, Number(value), w.flags.atPort);
        this.ui.toast(res.ok ? `${res.hired} hands hired for ${res.cost} gold.` : res.reason, res.ok ? 'good' : 'bad');
        this.openTavern(w.flags.atPort);
        break;
      }
      case 'hire-specialist': {
        const res = hireSpecialist(w, value, w.flags.atPort);
        this.ui.toast(res.ok ? `${res.specialist.name} signed on.` : res.reason, res.ok ? 'good' : 'bad');
        this.openTavern(w.flags.atPort);
        break;
      }
      case 'buy-round': {
        const res = buyRound(w);
        this.ui.toast(res.ok ? 'The crew drinks your health.' : res.reason, res.ok ? 'good' : 'bad');
        this.openTavern(w.flags.atPort);
        break;
      }
      case 'rest-tavern': {
        this.restAtTavern();
        break;
      }
      case 'accept-quest': {
        const res = acceptQuest(w, value);
        this.ui.toast(res.ok ? `Accepted: ${res.quest.title}` : res.reason, res.ok ? 'good' : 'bad');
        this.ui.hideScreen();
        break;
      }
      case 'recruit-legend': {
        const legend = LEGENDS.find((l) => l.id === value);
        if (legend) {
          if (w.player.gold < legend.recruitCost) { this.ui.toast('Not enough gold.', 'bad'); break; }
          w.player.gold -= legend.recruitCost;
          w.flags[`recruited_${legend.id}`] = true;
          w.awardFame(legend.fame / 4, `Recruited ${legend.name}`);
          this.ui.toast(`${legend.name} joins your crew.`, 'gold', 6000);
          if (legend.sword > 8) w.ship.crew += 10;
          this.openTavern(w.flags.atPort);
        }
        break;
      }
      case 'repair-ship': {
        const res = repairShip(w);
        this.ui.toast(res.ok ? `Refitted for ${res.cost} gold.` : res.reason, res.ok ? 'good' : 'bad');
        this.openShipyard(w.flags.atPort);
        break;
      }
      case 'fit-upgrade': {
        const res = fitUpgrade(w, value);
        this.ui.toast(res.ok ? `${res.item.name} fitted.` : res.reason, res.ok ? 'good' : 'bad');
        this.openShipyard(w.flags.atPort);
        break;
      }
      case 'buy-ship': {
        const res = buyShip(w, value, w.flags.atPort);
        this.ui.toast(res.ok ? `${res.ship.name} bought for ${res.price} gold.` : res.reason, res.ok ? 'good' : 'bad');
        if (res.ok) this.ensurePlayerVisual();
        this.openShipyard(w.flags.atPort);
        break;
      }
      case 'switch-flagship': {
        const res = switchFlagship(w, Number(value));
        if (res.ok) { this.ensurePlayerVisual(); this.ui.toast('You take command of the prize.', 'good'); }
        this.openShipyard(w.flags.atPort);
        break;
      }
      case 'sell-prize': {
        const res = sellPrize(w, Number(value));
        this.ui.toast(res.ok ? `Sold for ${res.value} gold.` : 'No such prize', res.ok ? 'good' : 'bad');
        this.openShipyard(w.flags.atPort);
        break;
      }
      case 'request-letter': {
        const port = w.ports[w.flags.atPort];
        this.ui.toast(`A letter of marque from ${port.owner} makes her enemies your lawful prey.`, 'info', 5000);
        w.addReputation(port.owner, 5);
        w.flags.letterOfMarque = port.owner;
        break;
      }
      case 'buy-pardon': {
        const port = w.ports[w.flags.atPort];
        const cost = Math.max(300, Math.round(-w.reputation(port.owner) * 40));
        if (w.player.gold < cost) { this.ui.toast('Not enough gold.', 'bad'); break; }
        w.player.gold -= cost;
        w.addReputation(port.owner, 45);
        this.ui.toast(`${port.owner} forgives you. For a price.`, 'good');
        this.openGovernor(w.flags.atPort);
        break;
      }
      case 'call-daughter': this.startDance(w.flags.atPort); break;
      case 'council-raid': {
        const target = Object.values(w.ports).find((p) => p.isPort && p.owner !== w.ports[w.flags.atPort].owner);
        this.ui.toast(`The governor would be delighted if ${target?.name || 'a rival port'} changed hands.`, 'info', 5000);
        break;
      }
      case 'church-bless': {
        const cost = Math.max(20, Math.round(w.player.gold * 0.02));
        if (w.player.gold >= cost) { w.player.gold -= cost; adjustMorale(w, 8, 'The priest blesses the voyage.'); this.ui.toast('The crew takes heart.', 'good'); }
        this.closePanel();
        break;
      }
      case 'church-gossip': this.ui.toast(this.getGossip(w.ports[value])[1], 'info', 7000); break;
      case 'start-stealth': this.startStealth(value); break;
      case 'bribe-jailer': {
        if (w.player.gold < 500) { this.ui.toast('Not enough gold.', 'bad'); break; }
        w.player.gold -= 500;
        w.awardFame(2, 'Freed a debtor');
        this.ui.toast('A cell door opens. A debtor slips into the night.', 'good');
        this.closePanel();
        break;
      }
      case 'dance-choice': {
        const idx = Number(value);
        this.dance?.chooseOption(idx);
        this._danceDialogueShown = false;
        this.ui.hideScreen();
        if (this.dance) {
          this.ui.showScreen(`<div class="dialogue-card"><div class="speaker">${this.dance.daughter.name}</div><p class="line">"${this.dance.log[this.dance.log.length - 1]?.reply || '...'}"</p>
            <div class="actions"><button class="btn primary" data-action="dance-next">Continue dancing</button></div></div>`, { id: 'dance-next', className: 'dialogue-screen' });
        }
        break;
      }
      case 'dance-next': this._danceInterludeShown = false; this.ui.hideScreen(); this.dance?.nextMovement(); break;
      case 'dance-continue': this._danceInterludeShown = false; this.ui.hideScreen(); this.dance?.nextMovement(); break;
      case 'dance-gift': {
        if (!this.dance) break;
        const daughter = this.dance.daughter;
        const available = Object.keys(w.player.items).filter((id) => ITEM_BY_ID.get(id) && ['social', 'curio', 'instrument', 'treasure'].includes(ITEM_BY_ID.get(id).type));
        if (!available.length) { this.ui.toast('You have nothing suitable to offer.', 'bad'); break; }
        const liked = available.find((id) => id.includes(daughter.likes)) || available[0];
        const res = this.dance.giveGift(liked);
        w.player.items[liked] = (w.player.items[liked] || 0) - 1;
        if (w.player.items[liked] <= 0) delete w.player.items[liked];
        this.ui.toast(res.ok ? `You offer ${res.name}. ${res.liked ? 'Her eyes light up.' : 'She accepts it politely.'}` : res.reason, res.ok ? 'good' : 'bad', 5000);
        this._danceInterludeShown = false;
        this.ui.hideScreen();
        this.dance.nextMovement();
        break;
      }
      case 'dance-end': {
        this.ui.hideDialogue();
        this.ui.hideScreen();
        const rel = this._danceEndChoice?.rel;
        if (rel && rel.affection >= 70 && !w.player.marriedTo && this._danceEndChoice) {
          this.ui.showScreen(`${this.ui.panelHeader('A Proposal', 'She waits. The room waits. Even the fiddler stops.')}
            <p class="flavor">${DAUGHTER_BY_ID.get(this._danceEndChoice.daughterId)?.name} looks at you with an expression somewhere between affection and calculation.</p>
            <div class="actions"><button class="btn primary" data-action="marry" data-value="${this._danceEndChoice.daughterId}">Ask for her hand</button><button class="btn ghost" data-action="close-panel">Wait for another evening</button></div>`, { id: 'proposal', className: 'dialogue-screen', closeable: true });
        }
        break;
      }
      case 'marry': {
        const res = marry(w, value);
        this.ui.toast(res.ok ? `You marry ${res.name}.` : res.reason, res.ok ? 'gold' : 'bad', 8000);
        if (res.ok) this.ui.banner('A wedding in the Indies');
        this.closePanel();
        break;
      }
      case 'learn-skill': {
        const res = learnSkill(w.player, value);
        this.ui.toast(res.ok ? `Learned ${res.node.name}.` : res.reason, res.ok ? 'good' : 'bad');
        this.openLog();
        break;
      }
      case 'equip-item': {
        w.player.equipped.weapon = value;
        this.ui.toast(`${ITEM_BY_ID.get(value)?.name} equipped.`, 'good');
        this.openLog();
        break;
      }
      case 'log-tab': this.uiState.logTab = value; this.openLog(); break;
      case 'codex-tab': this.uiState.codexTab = value; this.ui.codexScreen(value); break;
      case 'save-slot': this.saveToSlot(value); break;
      case 'load-slot': this.loadFromSlot(value); break;
      case 'save-menu': this.openSaveMenu(); break;
      case 'close-settings': this.settings.applyAccessibility(); this.closePanel(); break;
      case 'fleet-screen': this.openFleet(); break;
      case 'trade-routes': this.openRoutes(); break;
      case 'route-create': {
        const [from, to] = String(value).split('>');
        const res = createTradeRoute(w, { from, to, goodId: 'sugar', shipClass: 'fluyt', captain: `Captain ${['Hale', 'Voss', 'Mercer'][Math.floor(Math.random() * 3)]}` });
        this.ui.toast(res.ok ? `Route established: ${from} → ${to}.` : res.reason, res.ok ? 'good' : 'bad');
        this.openRoutes();
        break;
      }
      case 'city-glyph': {
        const res = this.cityRun?.attemptGlyph(value);
        if (res?.correct) { this.ui.toast(res.solved ? 'The door opens.' : 'The glyph sinks in.', 'good'); this._cityPuzzleOpen = false; this.ui.hideScreen(); }
        else { this.ui.toast('The glyph rejects you. A dart hisses from the wall.', 'bad'); this.ui.hideScreen(); this._cityPuzzleOpen = false; }
        break;
      }
      case 'city-puzzle-close': this._cityPuzzleOpen = false; this.ui.hideScreen(); break;
      case 'reset-bindings': {
        this.settings.data.bindings = structuredClone(DEFAULT_BINDINGS);
        this.settings.save();
        this.input.load({ bindings: this.settings.data.bindings });
        this.ui.toast('Bindings reset.', 'good');
        break;
      }
      case 'dialogue-choice': this.handleDialogueChoice(Number(value)); break;
      case 'mutiny-pay': this.resolveMutiny('pay'); break;
      case 'mutiny-duel': this.resolveMutiny('duel'); break;
      case 'mutiny-abandon': this.resolveMutiny('abandon'); break;
      default: break;
    }
  }

  openFleet() {
    const w = this.world;
    const rows = w.fleet.length ? w.fleet.map((p, i) => `<div class="list-row"><div><strong>${p.name}</strong><span>${SHIP_BY_ID.get(p.classId)?.name} · hull ${Math.round(100 * p.hull / p.hullMax)}% · ${p.crew} crew</span></div><button class="btn small" data-action="switch-flagship" data-value="${i}">Command</button></div>`).join('') : '<p class="muted">No prizes in ordinary.</p>';
    this.ui.showScreen(`${this.ui.panelHeader('Your Fleet', 'One ship is captained; the rest follow.')}${rows}<div class="actions"><button class="btn" data-action="open-shipwright" data-value="">Shipwright</button><button class="btn ghost" data-action="close-panel">Close</button></div>`, { id: 'fleet', className: 'fleet-screen', closeable: true });
  }

  openRoutes() {
    const w = this.world;
    const routes = (w.tradeRoutes || []).map((r) => `<div class="list-row"><div><strong>${r.captain}</strong><span>${w.ports[r.from]?.name} → ${w.ports[r.to]?.name} · ${r.goodId} · ${r.runs} runs · ${fmt(r.profit)}g profit</span></div><span class="badge">${r.active ? 'active' : 'idle'}</span></div>`).join('') || '<p class="muted">No routes yet. Invest in a warehouse, then hire a captain.</p>';
    const ports = Object.values(w.ports).filter((p) => p.isPort).slice(0, 8);
    const options = [];
    for (let i = 0; i < ports.length - 1; i++) options.push(`${ports[i].id}>${ports[i + 1].id}`);
    this.ui.showScreen(`${this.ui.panelHeader('Trade Routes', 'AI captains run cargo while you are at sea.')}
      ${routes}
      <h3>Establish a route</h3>
      <div class="choice-row">${options.map((o) => { const [a, b] = o.split('>'); return `<button class="choice" data-action="route-create" data-value="${o}">${w.ports[a].name} → ${w.ports[b].name} · ~${Math.round(SHIP_BY_ID.get('fluyt').price * 0.8)}g</button>`; }).join('')}</div>
      <div class="actions"><button class="btn ghost" data-action="close-panel">Close</button></div>`, { id: 'routes', className: 'routes-screen', closeable: true });
  }

  restAtTavern() {
    const w = this.world;
    const cost = 40;
    if (w.player.gold < cost) { this.ui.toast('Not enough gold for a bed.', 'bad'); return; }
    w.player.gold -= cost;
    const hours = (24 - w.time.hour + 6) % 24 || 24;
    w.advanceClock(hours / 24 * TIME.secondsPerDay);
    w.player.gold += 0;
    this.ui.toast(`You sleep until dawn. The date is ${dateParts(w).day} ${dateParts(w).month}.`, 'info', 4000);
    this.autosave();
    this.ui.hideScreen();
  }

  handleDialogueChoice(idx) {
    if (this._introChoices) {
      this._introChoices = false;
      const w = this.world;
      w.player.story.introSeen = true;
      this.ui.hideDialogue();
      this.world.log('The Montalban debt is sworn.', 'story');
      this.ui.banner('The Spanish Main awaits');
      return;
    }
    if (this._portIntro) { this._portIntro = false; this.ui.hideDialogue(); return; }
    this.ui.hideDialogue();
  }

  // ---------- Failure / retirement / dynasty ----------
  onMutiny() {
    if (performance.now() - this._lastMutiny < 30000) return;
    this._lastMutiny = performance.now();
    const w = this.world;
    this.ui.showScreen(`
      ${this.ui.panelHeader('Mutiny!', 'The crew has had enough.')}
      <p class="flavor">Half the crew stands on the fo'c'sle with cutlasses drawn. The ringleader spits on the deck. "We signed articles, captain. You have not kept them."</p>
      <div class="actions">
        <button class="btn" data-action="mutiny-pay" ${w.player.gold < 500 ? 'disabled' : ''}>Pay them off (500g)</button>
        <button class="btn" data-action="mutiny-duel">Challenge the ringleader to a duel</button>
        <button class="btn ghost" data-action="mutiny-abandon">Give up the ship</button>
      </div>`, { id: 'mutiny', className: 'mutiny-screen' });
  }
  resolveMutiny(kind) {
    const w = this.world;
    this.ui.hideScreen();
    if (kind === 'pay') {
      if (w.player.gold < 500) { this.ui.toast('Not enough gold.', 'bad'); return; }
      w.player.gold -= 500;
      adjustMorale(w, 25, 'You pay the crew and the knives go away.');
      this.ui.toast('The crew is paid. For now.', 'good');
    } else if (kind === 'duel') {
      const duel = new DuelState({ player: { skill: 6 }, enemy: { skill: 6, name: 'the ringleader' }, rng: w.rng.next.bind(w.rng), difficulty: 1 });
      this.startDuelMode({ duel, context: 'mutiny', title: 'The Ringleader', onEnd: (r) => {
        if (r.outcome === 'win') { adjustMorale(w, 20, 'You beat the ringleader. The crew remembers why they fear you.'); }
        else { w.ship.crew = Math.max(1, Math.floor(w.ship.crew * 0.6)); w.player.gold = Math.floor(w.player.gold * 0.5); this.ui.toast('You lose the fight and half the crew rows for shore.', 'bad'); }
        this.mode = 'sail';
      } });
    } else {
      w.ship.crew = Math.max(3, Math.floor(w.ship.crew * 0.3));
      w.player.gold = Math.floor(w.player.gold * 0.4);
      this.ui.toast('They take the ship and leave you a boat, a compass and a grudge.', 'bad', 8000);
      this.placeShipAt(w.homePort || w.flags.atPort || Object.values(w.ports)[0].id);
    }
  }

  retire() {
    const summary = retirementSummary(this.world);
    this.mode = 'retire';
    this.ui.retirementScreen(summary, this.world);
    this.audio.setMode('retire', 0.5);
    this.world.player.retired = true;
    this.world.player.retirement = summary;
  }

  beginHeir() {
    const w = this.world;
    const specialty = this.createDraft.specialty;
    createHeir(w, { name: `${w.player.name.split(' ')[0]} II`, specialty, nation: w.player.nation });
    w.giveStartingShip('sloop');
    this._prepareScene();
    this.prewarmDuel();
    this.ui.hideScreen();
    this.mode = 'sail';
    this.placeShipAt(w.homePort || Object.values(w.ports).find((p) => p.isPort).id);
    this.ui.banner(`Generation ${w.dynasty.generation} — ${w.player.name}`);
    this.ui.toast('Your heir takes the family name to sea. The old fame still opens doors.', 'gold', 8000);
    this.audio.setMode('sail', 0.4);
    this.autosave();
  }

  togglePhotoMode() {
    this.photoMode = !this.photoMode;
    document.body.classList.toggle('photo', this.photoMode);
    this.ui.toast(this.photoMode ? 'Photo mode — HUD hidden. Press F2 to return.' : 'Photo mode off.', 'info', 2500);
  }

  skipHours(n) {
    const w = this.world;
    for (let i = 0; i < n; i++) w.advanceClock(TIME.secondsPerDay / 24);
    this.ui.toast('An hour passes.', 'info', 1200);
  }

  _tutorialHtml() {
    if (!this.settings.data.showTutorial || this._tutorialStep > 5) return null;
    const steps = [
      'Sail with <kbd>A</kbd>/<kbd>D</kbd>. <kbd>R</kbd>/<kbd>F</kbd> raise/lower sails. Watch the point-of-sail gauge — green is fast.',
      'Approach a port and press <kbd>E</kbd> to go ashore. The market, tavern, shipwright and governor are all in the town.',
      'Press <kbd>M</kbd> for the chart, <kbd>L</kbd> for your log. Governors and taverns offer commissions.',
      'In battle: <kbd>1</kbd>/<kbd>2</kbd>/<kbd>3</kbd> choose round, chain or grape; <kbd>Space</kbd> fires the broadside. <kbd>E</kbd> boards a shattered enemy.',
      'A duel is directional: match his guard or parry with <kbd>H</kbd>. Pistol <kbd>P</kbd>, kick <kbd>B</kbd>, feint <kbd>N</kbd>.',
    ];
    return `<p>${steps[Math.min(this._tutorialStep, steps.length - 1)]}</p>`;
  }
  updateTutorial() {
    if (this._tutorialStep > 5) { this.ui.hideTutorial(); return; }
    this._tutClock = (this._tutClock || 0) + 1;
    if (this._tutClock > 180 && this._tutorialStep < 5) {
      this._tutClock = 0;
      this._tutorialStep++;
      if (this._tutorialStep > 4) this.ui.hideTutorial();
    }
  }

  // ---------- Debug / QA API ----------
  exposeDebugAPI() {
    const game = this;
    window.__GAME__ = {
      game,
      get world() { return game.world; },
      get mode() { return game.mode; },
      state() {
        const w = game.world;
        if (!w) return { mode: game.mode };
        return {
          mode: game.mode, year: w.time.year, day: w.time.day, hour: w.time.hour,
          gold: w.player.gold, fame: w.player.fame, age: w.player.age,
          port: w.flags.atPort, ship: w.ship?.name, hull: w.ship?.hull,
          crew: w.ship?.crew, morale: w.ship?.morale, food: w.ship?.food,
          pos: w.playerPos, entities: w.entities.length, quests: w.quests.active.length,
          availableQuests: w.quests.available.length, familyRescued: Object.values(w.player.family).filter((f) => f.rescued).length,
          shipsSunk: w.player.stats.shipsSunk, portsTaken: w.player.stats.portsTaken,
          fps: Math.round(game._fps), backend: game.renderer?.backend,
        };
      },
      async newGame(opts = {}) { await game.startNewGame(opts); return window.__GAME__.state(); },
      async step(dt = 1 / 60, n = 1) { for (let i = 0; i < n; i++) game.update(dt); return window.__GAME__.state(); },
      async sailTo(portId) { game.debugSailTo(portId); return window.__GAME__.state(); },
      async dock() { const p = game.dockCandidate || game.world.ports[game.currentPortId]; if (p) game.enterPort(p.id); return window.__GAME__.state(); },
      async leavePort() { game.leavePort(); return window.__GAME__.state(); },
      async openMarket() { game.openMarket(game.world.flags.atPort); return true; },
      async openTavern() { game.openTavern(game.world.flags.atPort); return true; },
      async openShipyard() { game.openShipyard(game.world.flags.atPort); return true; },
      async openGovernor() { game.openGovernor(game.world.flags.atPort); return true; },
      async trade(goodId, qty, side) { return trade(game.world, game.world.flags.atPort, goodId, qty, side); },
      async startDuel(opts = {}) {
        const w = game.world;
        const duel = new DuelState({ player: { skill: opts.playerSkill ?? 8 }, enemy: { skill: opts.enemySkill ?? 4, name: 'Test Captain', hp: opts.enemyHp ?? 60 }, rng: w.rng.next.bind(w.rng), difficulty: 1 });
        game.startDuelMode({ duel, context: 'test', title: 'Test Duel', onEnd: (r) => { game.debugDuelResult = r; game.mode = 'sail'; } });
        return true;
      },
      async duelAction(kind, stance) { game.duelAction(kind, stance); return game.duel ? { hp: game.duel.player.hp, ehp: game.duel.enemy.hp } : null; },
      async winDuel() { if (game.duel) { game.duel.enemy.hp = 0; game.duel.finish('win'); } return true; },
      async startDance(portId) { game.startDance(portId || game.world.flags.atPort || 'tortuga'); return true; },
      async danceHit(dir) { game.danceHit(dir); return game.dance?.grace; },
      async finishDance() { if (game.dance) game.finishDance(); return true; },
      async startStealth(portId) { game.startStealth(portId || game.world.flags.atPort || 'tortuga'); return true; },
      async startLand(portId) { game.startLandBattle(portId || game.world.flags.atPort || 'tortuga'); return true; },
      async startTreasure(id) { game.startTreasure(id); return true; },
      async startCity(id) { game.startCity(id); return true; },
      async spawnEnemy(kind = 'pirate') { const e = spawnEncounter(game.world, { kind, nation: kind === 'pirate' ? 'Pirate' : 'Spain', distance: 150 }); return e?.id; },
      async fire() { if (game.combatTarget) { const e = game.world.entities.find((x) => x.id === game.combatTarget); if (e) game.fireBroadside(e); } return true; },
      async ageYears(n = 5) { const w = game.world; for (let i = 0; i < n * 45; i++) w.advanceClock(TIME.secondsPerDay); game._lastAgingDay = 0; w.checkAging(); return window.__GAME__.state(); },
      async retire() { game.retire(); return true; },
      async heir() { game.beginHeir(); return window.__GAME__.state(); },
      async loadRaw(slot) { const d = await game.saves.load(slot); return { mode: d.mode, hasDuel: !!d.duel, snapshot: d.duel?.snapshot ? Object.keys(d.duel.snapshot) : null, context: d.duel?.context }; },
      async lastLoadError() { return game.lastLoadError || null; },
      async save(slot = 'qa') { await game.saves.save(game._saveState(), { slot, name: 'QA Save' }); return true; },
      async load(slot = 'qa') { await game.loadFromSlot(slot); return window.__GAME__.state(); },
      async click(action, value) { game.onUIAction(action, value); return true; },
      async theatre() { game.openTheatre(); return { mode: game.mode, frames: game.lastReplay?.frames.length, duration: game.lastReplay?.duration }; },
      async exitTheatre() { game.exitTheatre(); return game.mode; },
      async press(action) { game.input.pressedSet.add(action); return true; },
      async frameStats() { return game.frameStats(); },
      async resetFrameStats() { game.resetFrameStats(); return true; },
      async enterTimings() { return { ...(game.enterTimings || {}), boardingMs: game.boardingMs }; },
      async giInfo() { return { probe: !!game.portGI?.probe, materials: game.portGI?.materials || 0, godRays: !!game.godRays, engine: game.renderer.engine.name }; },
      async oceanInfo() {
        const o = game.ocean;
        return {
          status: o?.computeStatus, frames: o?.compute?.frames || 0, dispatched: o?.compute?.dispatched || 0,
          errors: o?.compute?.errors || [], maxHeight: o?.maxHeight, backend: game.renderer?.backend,
          engine: game.renderer?.engine?.name,
        };
      },
      async oceanParity() { return game.ocean?.debugParity?.(); },
      async previewPort(id) {
        const port = game.world.ports[id];
        if (!port) return { ok: false, reason: 'no port' };
        try {
          const pv = buildPortVisuals(game.scene, port, { quality: 'low' });
          const info = { ok: true, buildings: pv.layout.buildings.length, points: Object.keys(pv.layout.points).length, npcs: Object.values(pv.npcs).filter(Boolean).length, style: pv.layout.style, type: port.type };
          pv.dispose();
          return info;
        } catch (e) { return { ok: false, reason: e.message }; }
      },
      async previewShip(id) {
        try {
          const vis = buildShipMesh(game.scene, id, { nation: 'Spain', nameKey: `qa_${id}` });
          const info = { ok: true, children: vis.root.getChildMeshes().length, cls: vis.cls.name };
          vis.dispose();
          return info;
        } catch (e) { return { ok: false, reason: e.message }; }
      },
      async uiText() { return { overlay: document.getElementById('overlay')?.innerText || '', modeHud: document.getElementById('mode-hud')?.innerText || '' }; },
      async camera(opts = {}) {
        game.freeCamera = opts.free !== false;
        if (opts.alpha != null) game.camera.alpha = opts.alpha;
        if (opts.beta != null) game.camera.beta = opts.beta;
        if (opts.radius != null) game.camera.radius = opts.radius;
        if (opts.offset) game.camera.target = game.camera.target.clone().add(new Vector3(opts.offset[0], opts.offset[1], opts.offset[2]));
        return true;
      },
      async dispose() { game.ui.hideScreen(); game.renderer.dispose(); },
    };
  }

  debugSailTo(portId) {
    const port = this.world.ports[portId];
    if (!port) return;
    if (this.mode !== 'sail') {
      this.ui.hideScreen();
      if (this.portVisual) { this.portVisual.dispose(); this.portVisual = null; }
      this.ui.clearModeHud();
      this.mode = 'sail';
    }
    const layout = this.layoutFor(portId);
    const pp = portPosition(port);
    this.body.x = pp.x + layout.islandRadius * 0.55;
    this.body.z = pp.z + layout.islandRadius * 0.55;
    this.body.heading = -Math.PI * 0.75;
    this.body.speed = 2;
    this.world.playerPos = { x: this.body.x, z: this.body.z };
    this.world.flags.atPort = null;
    this.ensurePlayerVisual();
    this.ensureIslandVisuals();
    this.updateOceanIslands();
    // Set dock candidate directly for deterministic QA.
    this.dockCandidate = port;
  }
}

// Static data used by the create screen.
import { ERAS as ERAS_DATA, NATIONS as NATIONS_DATA } from '../sim/content.js';
const ERAS = ERAS_DATA;
const NATIONS = NATIONS_DATA;

function makeDummyWorld() {
  return { time: { hour: 12 }, weather: { storm: 0, cloud: 0.2, rain: 0, lightning: 0 }, player: {} };
}
