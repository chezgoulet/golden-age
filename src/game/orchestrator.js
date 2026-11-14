// Game orchestrator: renderer, world state, mode machine, transitions, economy,
// quests, saving and the main loop. This is the three.js implementation of
// Golden Age; gameplay modules live in ../gameplay, ../scenes and ../world.
import * as THREE from 'three';
import { Input } from '../core/input.js';
import { RNG, clamp, fmt } from '../core/rng.js';
import { bus } from '../core/events.js';
import { Calendar, Climate } from '../world/climate.js';
import { Simulation } from '../world/simulation.js';
import { QuestLog } from '../world/quests.js';
import { priceOf, applyTrade, tickMarkets, bestSale } from '../world/economy.js';
import { Ocean } from '../ocean/ocean.js';
import { Sky, WeatherFX } from '../ocean/sky.js';
import { Seascape } from '../scenes/seascape.js';
import { PortScene } from '../scenes/portScene.js';
import { NavalCombat } from '../gameplay/naval.js';
import { Duel } from '../gameplay/duel.js';
import { Boarding } from '../gameplay/boarding.js';
import { Dance } from '../gameplay/dance.js';
import { UI } from '../ui/ui.js';
import { DialogueUI } from '../ui/dialogue.js';
import { AudioEngine } from '../audio/audio.js';
import { SaveSystem } from '../save/save.js';
import * as DATA from './data.js';
import { SHIP_DEFS, SHIP_LIST, GOODS_BY_ID, ITEMS, ITEMS_BY_ID, DAUGHTERS, ERAS_BY_ID, LOST_CITIES, TREASURES, FRAGMENTS, NEMESES, LEGENDS, SPECIALISTS, rankFor } from './data.js';
import {
  createCareer, skillEffects, crewTotal, addFame as stateAddFame, addLog, changeReputation,
  atWar, declareWar, makePeace, tickCrew, ageTick, addItem, removeItem, hasItem, starterQuest,
  SAVE_VERSION,
} from './state.js';
import { ShipRuntime, createShipInstance } from '../ship/ship.js';
import { buildShipModel, updateShipModel, buildIsland } from '../render/models.js';
import { setLanguage } from '../core/loc.js';

const TIME_SCALE = 240;
const KM = 1000;

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.data = DATA;
    this.settings = this.loadSettings();
    this.world = null;
    this.mode = 'menu';
    this.paused = true;
    this.inputEnabled = false;
    this.cameraRig = { yaw: 0.6, pitch: 0.18, distance: 66 };
    this.cameraShake = 0;
    this.combatNear = false;
    this.aiming = false;
    this.timeAccel = 1;
    this.retirement = null;
    this.digging = null;
    this._uiAcc = 0;
    this._autosaveAcc = 0;
    this._titleShip = null;
    this.lastQuestHour = 0;
    this._initRenderer();
    this.input = new Input(canvas);
    this.audio = new AudioEngine();
    this.sound = this.audio;
    this.saveSystem = new SaveSystem();
    this.sky = new Sky(this.scene, this.renderer);
    this.ocean = new Ocean(this.renderer, 1);
    this.scene.add(this.ocean.group);
    this.weatherFX = new WeatherFX(this.scene);
    this.seascape = new Seascape(this.scene, this);
    this.portScene = new PortScene(this.scene, this);
    this.naval = new NavalCombat(this);
    this.duel = new Duel(this);
    this.boarding = new Boarding(this);
    this.dance = new Dance(this);
    this.ui = new UI(this);
    this.dialogue = new DialogueUI(this);
    this.quests = null;
    this.sim = null;
    setLanguage(this.settings.language || 'en');
    this.audio.setVolumes(this.settings.volumes || {});
    this.applyAccessibility();
    this._bindGlobal();
    this.showTitleScene();
    this.clock3 = new THREE.Clock();
    this._loop = this._loop.bind(this);
    this._loop();
    bus.on('*', (e) => { if (e.type === 'sim:capture') this.ui.toast(`${e.port.name} has fallen to ${e.newNation}.`, 'warn'); });
  }
  _initRenderer() {
    const renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 32000);
    this.camera.position.set(0, 16, 52);
    this.camera.lookAt(0, 4, 0);
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }
  _bindGlobal() {
    const unlock = () => { this.audio.init(); this.audio.resume(); };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    window.addEventListener('keydown', (e) => {
      if (!this.inputEnabled) return;
      if (e.code === 'Escape' && (this.mode === 'sea' || this.mode === 'port')) this.ui.pause();
      if (e.code === 'F2') {
        this.photoMode = !this.photoMode;
        document.getElementById('hud').classList.toggle('hidden', this.photoMode);
        if (this.photoMode) { this.input.releaseLock(); this.ui.toast('Photo mode — F2 to return.', 'info'); }
        return;
      }
      if (e.code === 'KeyT' && this.mode === 'sea') {
        this.timeAccel = this.timeAccel === 1 ? 4 : 1;
        this.ui.toast(this.timeAccel > 1 ? 'Time accelerated ×4.' : 'Time at normal speed.', 'info');
      }
    });
    this.canvas.addEventListener('click', () => {
      if (!this.inputEnabled) return;
      if (!this.audio.ctx) { this.audio.init(); this.audio.resume(); }
      this.input.requestLock();
    });
    window.addEventListener('mousemove', (e) => { this._mx = e.clientX; this._my = e.clientY; });
  }
  loadSettings() {
    try {
      return { language: 'en', volumes: { master: 0.7, music: 0.45, sfx: 0.8, ambient: 0.5 }, colorblind: false, subtitles: true, autosave: true, difficulty: 'normal', ...JSON.parse(localStorage.getItem('ga_settings') || '{}') };
    } catch {
      return { language: 'en', volumes: { master: 0.7, music: 0.45, sfx: 0.8, ambient: 0.5 }, colorblind: false, subtitles: true, autosave: true, difficulty: 'normal' };
    }
  }
  saveSettings() { try { localStorage.setItem('ga_settings', JSON.stringify(this.settings)); } catch { /* ignore */ } }
  applyAccessibility() {
    document.body.classList.toggle('colorblind', !!this.settings.colorblind);
    if (this.settings.colorblind) document.documentElement.style.setProperty('--gold', '#ffe066');
  }
  showTitleScene() {
    this.mode = 'menu';
    this.paused = true;
    document.getElementById('hud').classList.add('hidden');
    this.ui.title();
    const ship = buildShipModel(SHIP_DEFS.frigate, { nation: 'Pirate' });
    ship.position.set(0, 0.4, 0);
    ship.rotation.y = 0.7;
    this.scene.add(ship);
    this._titleShip = ship;
    const island = buildIsland(DATA.PORT_DEFS.antigua, { detail: true });
    island.position.set(-380, 0, -620);
    island.scale.setScalar(1.8);
    island.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    this.scene.add(island);
    this._titleIsland = island;
    this.camera.position.set(58, 17, 76);
    this.camera.lookAt(0, 9, 0);
    this.ui.setControls('');
    document.getElementById('overlay').classList.add('title-bg');
  }
  // ------------------------------------------------------------- career
  startCareer(opts) {
    if (this._titleShip) { this.scene.remove(this._titleShip); this._titleShip = null; }
    if (this._titleIsland) { this.scene.remove(this._titleIsland); this._titleIsland = null; }
    document.getElementById('overlay').classList.remove('title-bg');
    document.getElementById('hud').classList.remove('hidden');
    this.seascape.reset?.();
    const world = createCareer(opts);
    this.world = world;
    this.quests = new QuestLog(this);
    this.quests.rng = new RNG(world.seed, 'questlog');
    this._hookWorld();
    this.sim = new Simulation(world);
    this.sim.ensurePopulation();
    world.quests.active.push(starterQuest(world));
    world.treasure.mapsForSale = this._pickMaps(6);
    this._setupPlayerShip();
    this.mode = 'sea';
    this.paused = false;
    this.inputEnabled = true;
    this.ui.close();
    this.ui.setControls('WASD steer · R raise sail · F furl · Space broadside · E board/dock · M map · L log · Esc pause');
    this.ui.banner(`${ERAS_BY_ID[world.eraId].startYear} — ${world.player.name}`);
    this.ui.toast('Your family is in Montalban\u2019s hands. Find a governor and ask about him.', 'warn', 'The Revenge');
    this.audio.init(); this.audio.setMood('sea');
    this.saveGame(true);
  }
  _pickMaps(n) {
    const w = this.world;
    const available = TREASURES.filter((t) => !w.treasure.ownedMaps.includes(t.id) && !w.treasure.dug.includes(t.id));
    return available.slice(0, n).map((t) => t.id);
  }
  _hookWorld() {
    const w = this.world;
    w.shipDefs = SHIP_DEFS;
    w.goodsById = GOODS_BY_ID;
    w.treasureDefs = Object.fromEntries(TREASURES.map((t) => [t.id, t]));
    w._lastWorldToast = 0;
    w.logEvent = (text, kind = 'info') => {
      addLog(w, text, kind);
      const now = performance.now();
      if (now - (w._lastWorldToast || 0) > 18000) { w._lastWorldToast = now; this.ui.toast(text, kind, 'World News'); }
    };
    w.tickEconomy = (days) => tickMarkets(w, days, this.sim?.rng || { next: Math.random });
    w.ageTick = (days) => ageTick(w, days);
    w.tickCrew = (days) => tickCrew(w, days);
    w.playerFleetStrength = () => w.fleet.reduce((sum, s) => { const d = SHIP_DEFS[s.defId]; return sum + (s.hull / d.hull) * 2 + (s.crew / 50) * 1.5 + d.maxGuns * 0.1; }, 0);
    w.mutinyEvent = () => this.onMutiny();
    w.forceRetirement = () => { if (this.ui.activeOverlay !== 'retirement') this.retire(); };
    w.atWar = (a, b) => atWar(w, a, b);
    w.declareWar = (a, b) => declareWar(w, a, b);
    w.makePeace = (a, b) => makePeace(w, a, b);
    if (w.quests) w.quests.refreshOffers = () => this.quests?.refreshOffers();
    w.discoverPort = (id) => {
      if (!w.ports[id]) return;
      w.ports[id].discovered = true;
      if (!w.player.visitedPorts.includes(id)) w.player.visitedPorts.push(id);
    };
    if (this.playerShip) w.playerShip = this.playerShip;
  }
  _setupPlayerShip() {
    const w = this.world;
    const state = w.fleet[w.flagshipIndex];
    const def = SHIP_DEFS[state.defId];
    this.playerShip = new ShipRuntime(def, state, this.ocean);
    this.playerShip.x = state.x ?? w.ports[w.player.lastPort]?.coords.x ?? 0;
    this.playerShip.z = state.z ?? w.ports[w.player.lastPort]?.coords.z ?? 0;
    this.playerShip.heading = state.heading || 0;
    w.playerShip = this.playerShip;
    this.seascape.setPlayerShip(this.playerShip);
    this.portScene.playerShip = this.playerShip;
    this.syncFleetEscorts?.();
  }
  setFlagship(index) {
    const w = this.world;
    if (!w.fleet[index]) return;
    const ps = this.playerShip;
    w.flagshipIndex = index;
    const state = w.fleet[index];
    state.x = ps.x; state.z = ps.z; state.heading = ps.heading;
    this.playerShip = new ShipRuntime(SHIP_DEFS[state.defId], state, this.ocean);
    this.playerShip.x = ps.x; this.playerShip.z = ps.z; this.playerShip.heading = ps.heading;
    w.playerShip = this.playerShip;
    this.seascape.setPlayerShip(this.playerShip);
    this.portScene.playerShip = this.playerShip;
    this.ui.toast(`You take command of the ${SHIP_DEFS[state.defId].name} ${state.name}.`, 'good');
    this.saveGame(true);
  }
  buyShip(defId) {
    const def = SHIP_DEFS[defId];
    if (!def) return null;
    const w = this.world;
    const prize = createShipInstance(def, { name: `${def.name} ${w.fleet.length + 1}`, nation: w.player.nation, crew: Math.max(4, Math.round(def.maxCrew * 0.3)) });
    w.fleet.push(prize);
    return prize;
  }
  syncFleetEscorts() {
    const w = this.world;
    if (!w) return;
    const keep = new Set();
    for (let i = 0; i < w.fleet.length; i++) {
      if (i === w.flagshipIndex) continue;
      const inst = w.fleet[i];
      const id = `fleet_${inst.uid}`;
      keep.add(id);
      let ship = w.aiShips.find((s) => s.id === id && s.alive);
      if (!ship) {
        ship = this.sim.spawnShip('special', { shipId: inst.defId, nation: w.player.nation, name: inst.name, captain: 'Your prize crew', x: this.playerShip.x + 0.05, z: this.playerShip.z + 0.05 });
        ship.id = id; ship.kind = 'escort'; ship.state = 'escort'; ship.targetPort = null;
      }
      ship.hull = inst.hull; ship.hullMax = SHIP_DEFS[inst.defId].hull; ship.crew = inst.crew;
      ship.x = ship.x ?? this.playerShip.x + 0.03;
      ship.z = ship.z ?? this.playerShip.z + 0.03;
      ship.nation = w.player.nation;
    }
    for (const s of w.aiShips) if (s.kind === 'escort' && !keep.has(s.id)) s.alive = false;
  }
  createTradeRoute(portId) {
    const w = this.world;
    const cost = 2000;
    if (w.player.gold < cost) { this.ui.toast('A captain and a cargo ship cost 2000 gold.', 'bad'); return false; }
    const from = w.ports[portId];
    const goods = Object.keys(w.markets[portId] || {});
    if (!goods.length) return false;
    const good = goods[Math.floor(Math.random() * goods.length)];
    const dest = bestSale(w, portId, good);
    if (!dest) { this.ui.toast('No profitable route from here.', 'bad'); return false; }
    w.player.gold -= cost;
    w.tradeRoutes = w.tradeRoutes || [];
    w.tradeRoutes.push({ id: `route_${w.tradeRoutes.length + 1}`, from: portId, to: dest.id, good, capital: cost, profit: 0, captain: ['Jan', 'Diego', 'Marie', 'Thomas'][Math.floor(Math.random() * 4)], lastDay: Math.floor(w.clock.totalDays) });
    this.ui.toast(`A captain sails for ${dest.name} with ${good}. Profits will accrue daily.`, 'good', 'Trade Route');
    this.addLog(`Established a trade route: ${from.name} → ${dest.name} (${good}).`, 'economy');
    return true;
  }
  tickTradeRoutes() {
    const w = this.world;
    if (!w.tradeRoutes?.length) return;
    const today = Math.floor(w.clock.totalDays);
    for (const r of w.tradeRoutes) {
      if (today <= r.lastDay) continue;
      const days = Math.min(5, today - r.lastDay);
      r.lastDay = today;
      const profit = Math.round((40 + Math.random() * 90) * days * (w.atWar(w.player.nation, w.ports[r.to]?.nation) ? 1.35 : 1));
      r.profit += profit;
      w.player.gold += profit;
      w.player.goldEarned += profit;
    }
  }
  fadeTo(cb) {
    const fade = document.getElementById('fade');
    fade.classList.add('on');
    setTimeout(() => {
      try { cb(); } finally { setTimeout(() => fade.classList.remove('on'), 80); }
    }, 500);
  }
  // ------------------------------------------------------------- helpers
  skills() {
    const eff = skillEffects(this.world.player);
    const sp = this.world.crew.specialists || {};
    if (sp.gunner) { eff.reload += 0.1; eff.accuracy += 0.08; }
    if (sp.navigator) { eff.speed += 0.08; eff.stormResist += 0.2; eff.turn += 0.05; }
    if (sp.surgeon) { eff.heal += 0.3; eff.casualty += 0.1; }
    if (sp.carpenter) { eff.repair = 1; }
    if (sp.quartermaster) { eff.morale += 8; }
    if (sp.musician) { eff.morale += 8; eff.dance += 0.05; }
    if (sp.cook) { eff.food += 0.2; }
    if (sp.cooper) { eff.spoilage += 0.5; }
    return eff;
  }
  equipItem(itemId) {
    const item = ITEMS_BY_ID[itemId];
    if (!item || !this.hasItem(itemId)) return false;
    const slot = item.type === 'weapon' ? 'weapon' : item.type === 'social' ? 'clothes' : item.type === 'disguise' ? 'disguise' : item.type === 'instrument' ? 'instrument' : null;
    if (!slot) { this.ui.toast('That is not something you can wear or wield.', 'warn'); return false; }
    const current = this.world.player.equipment[slot];
    this.world.player.equipment[slot] = current === itemId ? null : itemId;
    this.ui.toast(current === itemId ? `${item.name} stowed.` : `${item.name} equipped.`, 'good');
    return true;
  }
  buyItem(itemId) {
    const item = ITEMS_BY_ID[itemId];
    if (!item || !item.price) return false;
    if (this.world.player.gold < item.price) { this.ui.toast('Not enough gold.', 'bad'); return false; }
    this.world.player.gold -= item.price;
    this.addItem(itemId);
    this.ui.toast(`${item.name} purchased.`, 'good');
    this.audio.play('coin');
    return true;
  }
  hasItem(id) { return hasItem(this.world, id); }
  addItem(id, qty = 1) { addItem(this.world, id, qty); }
  removeItem(id, qty = 1) { return removeItem(this.world, id, qty); }
  addFame(n, reason) {
    if (!this.world) return 0;
    const gained = stateAddFame(this.world, n, reason);
    if (gained) { this.audio.play('fame'); this.ui.toast(`+${gained} fame${reason ? ` — ${reason}` : ''}`, 'good'); }
    return gained;
  }
  changeReputation(nation, delta) { changeReputation(this.world, nation, delta); }
  totalCrew() { return crewTotal(this.world); }
  flagship() { return this.playerShip; }
  cargoCount(good) {
    if (!good) return this.world.fleet.reduce((s, sh) => s + Object.values(sh.cargo || {}).reduce((a, b) => a + b, 0), 0);
    return this.world.fleet.reduce((s, sh) => s + (sh.cargo?.[good] || 0), 0);
  }
  cargoCap() { return this.world.fleet.reduce((s, sh) => s + (SHIP_DEFS[sh.defId]?.cargo || 0), 0); }
  addCargo(good, qty, contraband = false) {
    if (!GOODS_BY_ID[good]) return false;
    let remaining = qty;
    for (const sh of this.world.fleet) {
      const def = SHIP_DEFS[sh.defId];
      const used = Object.values(sh.cargo || {}).reduce((a, b) => a + b, 0);
      const take = Math.min(Math.max(0, def.cargo - used), remaining);
      if (take > 0) { sh.cargo = sh.cargo || {}; sh.cargo[good] = (sh.cargo[good] || 0) + take; remaining -= take; if (contraband) sh.contraband = true; }
      if (remaining <= 0) break;
    }
    if (this.playerShip) this.playerShip.state.cargo = this.world.fleet[this.world.flagshipIndex].cargo;
    return remaining < qty;
  }
  removeCargo(good, qty) {
    let remaining = qty;
    for (const sh of this.world.fleet) {
      if (!sh.cargo?.[good]) continue;
      const take = Math.min(sh.cargo[good], remaining);
      sh.cargo[good] -= take; remaining -= take;
      if (sh.cargo[good] <= 0) delete sh.cargo[good];
      if (remaining <= 0) break;
    }
    if (this.playerShip) this.playerShip.state.cargo = this.world.fleet[this.world.flagshipIndex].cargo;
    return remaining <= 0;
  }
  marketBuy(portId, goodId, qty = 1) {
    const w = this.world;
    const price = priceOf(w, portId, goodId, 'buy');
    const available = Math.floor(w.markets[portId]?.[goodId]?.stock || 0);
    const free = this.cargoCap() - this.cargoCount();
    if (qty <= 0) return false;
    if (price * qty > w.player.gold) { this.ui.toast('Not enough gold.', 'bad'); return false; }
    if (qty > available) { this.ui.toast('Not enough in the market.', 'bad'); return false; }
    if (qty > free) { this.ui.toast('Your holds are full.', 'bad'); return false; }
    w.player.gold -= price * qty;
    applyTrade(w, portId, goodId, qty, true);
    this.addCargo(goodId, qty);
    if (goodId === 'food') w.crew.food += qty;
    this.audio.play('coin');
    return true;
  }
  marketSell(portId, goodId, qty = 1) {
    const w = this.world;
    if (qty <= 0 || this.cargoCount(goodId) < qty) { this.ui.toast('You do not have that much.', 'bad'); return false; }
    const price = priceOf(w, portId, goodId, 'sell');
    this.removeCargo(goodId, qty);
    if (goodId === 'food') w.crew.food = Math.max(0, w.crew.food - qty);
    w.player.gold += price * qty; w.player.goldEarned += price * qty;
    applyTrade(w, portId, goodId, qty, false);
    this.audio.play('coin');
    return true;
  }
  recruitCrew(n, cost) {
    const w = this.world;
    const cap = w.fleet.reduce((s, sh) => s + (SHIP_DEFS[sh.defId]?.maxCrew || 0), 0);
    if (w.player.gold < cost) { this.ui.toast('Not enough gold.', 'bad'); return false; }
    if (this.totalCrew() >= cap) { this.ui.toast('No berths left.', 'bad'); return false; }
    w.player.gold -= cost;
    let add = Math.min(n, cap - this.totalCrew());
    for (const sh of w.fleet) {
      if (add <= 0) break;
      const space = SHIP_DEFS[sh.defId].maxCrew - sh.crew;
      const take = Math.min(space, add);
      sh.crew += take; add -= take;
    }
    this.playerShip.state.crew = w.fleet[w.flagshipIndex].crew;
    w.crew.morale = clamp(w.crew.morale + 3, 0, 100);
    this.ui.toast('The hands sign the articles.', 'good');
    return true;
  }
  storeGoods(portId, goodId, qty) {
    const w = this.world, port = w.ports[portId];
    if (!port?.warehouse) { this.ui.toast('You need a warehouse here first.', 'bad'); return false; }
    const have = this.cargoCount(goodId);
    qty = Math.min(qty, have);
    if (!qty) return false;
    this.removeCargo(goodId, qty);
    port.warehouseStock[goodId] = (port.warehouseStock[goodId] || 0) + qty;
    return true;
  }
  withdrawGoods(portId, goodId, qty) {
    const w = this.world, port = w.ports[portId];
    if (!port?.warehouse) return false;
    const stored = port.warehouseStock?.[goodId] || 0;
    qty = Math.min(qty, stored, this.cargoCap() - this.cargoCount());
    if (!qty) return false;
    port.warehouseStock[goodId] = stored - qty;
    this.addCargo(goodId, qty);
    return true;
  }
  buyFood(tons, cost) {
    if (this.world.player.gold < cost) { this.ui.toast('Not enough gold.', 'bad'); return false; }
    this.world.player.gold -= cost;
    this.world.crew.food += tons;
    this.ui.toast(`${tons} tons of provisions stowed.`, 'good');
    return true;
  }
  buyRumor(portId) {
    const w = this.world;
    if (w.player.gold < 20) { this.ui.toast('Not enough gold.', 'bad'); return false; }
    w.player.gold -= 20;
    const roll = Math.random();
    if (roll < 0.3) {
      const map = this._pickMaps(1)[0];
      if (map) { w.treasure.ownedMaps.push(map); this.ui.toast(`A drunk sailor sells you a map: ${w.treasureDefs[map].name}.`, 'good', 'Rumour'); }
      else this.ui.toast('He knows nothing you can use.', 'info');
    } else if (roll < 0.55) this.awardFragment();
    else if (roll < 0.8) {
      const nem = w.nemeses.find((n) => !n.defeated);
      if (nem) { nem.location = nem.port; this.ui.toast(`They say ${nem.name} was seen near ${w.ports[nem.port]?.name || 'the Main'}.`, 'info', 'Rumour'); }
    } else {
      const fam = w.player.family.find((f) => !f.rescued);
      if (fam) this.ui.toast(`${fam.name} is still held by ${NEMESES.find((n) => n.id === fam.heldBy)?.name || 'the Marquis'}.`, 'warn', 'Rumour');
    }
    this.audio.play('coin');
    return true;
  }
  buyTreasureMap(id) {
    const w = this.world;
    if (!w.treasureDefs[id]) return false;
    if (w.player.gold < 400) { this.ui.toast('Not enough gold.', 'bad'); return false; }
    if (w.treasure.ownedMaps.includes(id)) return false;
    w.player.gold -= 400;
    w.treasure.ownedMaps.push(id);
    w.treasure.mapsForSale = (w.treasure.mapsForSale || []).filter((x) => x !== id);
    this.ui.toast(`Map acquired: ${w.treasureDefs[id].name}. ${w.treasureDefs[id].clue}`, 'good');
    return true;
  }
  gamble(stake) {
    const w = this.world;
    if (w.player.gold < stake) return;
    w.player.gold -= stake;
    if (Math.random() < 0.46) { const win = Math.round(stake * (1.6 + Math.random())); w.player.gold += win; this.ui.toast(`The dice favour you. +${win} gold.`, 'good'); this.audio.play('coin'); }
    else this.ui.toast('The dice are loaded. You lose.', 'bad');
  }
  recruitLegend(id) {
    const w = this.world;
    const legend = LEGENDS.find((l) => l.id === id);
    if (!legend || w.player.legend.recruited.includes(id)) return false;
    if (w.player.gold < legend.recruitCost) { this.ui.toast('Not enough gold.', 'bad'); return false; }
    w.player.gold -= legend.recruitCost;
    w.player.legend.recruited.push(id);
    w.player.skillPoints += 1;
    this.addFame(legend.fame, `${legend.name} sails with you`);
    this.ui.toast(`${legend.name} joins your crew. +1 skill point.`, 'good', 'A Legend Signs On');
    return true;
  }
  buySkill(nodeId) {
    const w = this.world;
    const node = DATA.SKILL_NODES[nodeId];
    if (!node || w.player.skills[nodeId]) return false;
    if (node.requires && !node.requires.every((r) => w.player.skills[r])) { this.ui.toast('Earlier techniques first.', 'bad'); return false; }
    if (w.player.skillPoints < node.cost) { this.ui.toast('Not enough skill points.', 'bad'); return false; }
    w.player.skillPoints -= node.cost;
    w.player.skills[nodeId] = true;
    this.ui.toast(`${node.name} learned.`, 'good');
    this.audio.play('fame');
    return true;
  }
  addLog(text, kind) { addLog(this.world, text, kind); }
  playerDamage(n) {
    const w = this.world;
    w.player.health = Math.max(1, w.player.health - n);
    this.ui.toast(`You are wounded (−${n}).`, 'bad');
    if (w.player.health <= 1) this.onPlayerDefeated();
  }
  awardFragment(chain = null) {
    const w = this.world;
    const owned = new Set(w.treasure.fragments);
    const fragment = chain ? FRAGMENTS.find((f) => f.chain === chain && !owned.has(f.id)) : FRAGMENTS.find((f) => !owned.has(f.id));
    if (!fragment) { this.ui.toast('You hold every fragment worth finding.', 'info'); return null; }
    w.treasure.fragments.push(fragment.id);
    this.addItem('map_fragment');
    this.ui.toast(`Map fragment: ${fragment.name}. ${fragment.clue}`, 'good', 'A Lost City');
    this.audio.play('quest_complete');
    const chainFrags = FRAGMENTS.filter((f) => f.chain === fragment.chain);
    if (chainFrags.every((f) => w.treasure.fragments.includes(f.id))) {
      const city = LOST_CITIES.find((c) => c.id === fragment.city);
      if (city && !w.treasure.citiesFound.includes(city.id)) {
        w.treasure.citiesFound.push(city.id);
        this.addFame(3, `charting ${city.name}`);
        this.ui.banner(city.name.split(',')[0], 'good');
        this.ui.toast(`The fragments align. ${city.name} lies at ${city.lat.toFixed(1)}°N, ${Math.abs(city.lon).toFixed(1)}°W.`, 'good', 'Lost City Revealed');
      }
    }
    return fragment;
  }
  // ------------------------------------------------------------- daughters
  talkToDaughter(daughterId) {
    const w = this.world;
    const d = DAUGHTERS[daughterId];
    if (!d) return;
    const rom = w.player.romances[daughterId] || (w.player.romances[daughterId] = { affection: 0, stage: 'stranger', met: true, dances: 0, gifts: 0, married: false });
    const opened = !rom.met || rom.stage === 'stranger';
    rom.met = true;
    if (opened) { rom.affection = Math.max(6, rom.affection); rom.stage = 'acquainted'; }
    const eff = this.skills();
    const texts = {
      stranger: `"You must be the captain everyone is whispering about." ${d.name} studies you with ${d.personality.toLowerCase()} interest. "They say you have no family left and nothing to lose. How romantic."`,
      acquainted: '"Back again, captain? The harbour gossip says you have been busy."',
      friendly: '"You are becoming a habit, captain. A dangerous one."',
      courted: '"Careful. If my father sees the way you look at me, he will have you flogged."',
      engaged: '"I have been thinking about the sea. And about you. Both are impossible to ignore."',
      married: '"My husband, the terror of the Main. Do try not to be killed before supper."',
    };
    const stageKey = rom.affection >= 90 ? 'engaged' : rom.affection >= 60 ? 'courted' : rom.affection >= 30 ? 'friendly' : rom.affection > 8 ? 'acquainted' : 'stranger';
    const choices = [
      { label: 'Speak of your voyages', hint: '+affection', action: () => { rom.affection = clamp(rom.affection + 4 + eff.charm, 0, 100); this.ui.toast('She listens, and smiles.', 'good'); this.talkToDaughter(daughterId); } },
      { label: 'Compliment her', hint: '+affection, charm', action: () => {
        const success = Math.random() < 0.65 + eff.charm * 0.05;
        rom.affection = clamp(rom.affection + (success ? 7 + eff.charm : -2), 0, 100);
        this.ui.toast(success ? 'She blushes and looks away.' : 'The compliment lands like a wet sail.', success ? 'good' : 'warn');
        this.talkToDaughter(daughterId);
      } },
      { label: 'Give a gift', hint: 'needs a suitable item', action: () => this.giveGift(daughterId) },
      { label: 'Ask about her father\u2019s enemies', hint: 'chance of information', action: () => {
        if (rom.affection > 25) {
          if (Math.random() < 0.5) this.awardFragment();
          else { const nem = w.nemeses.find((n) => !n.defeated); if (nem) this.ui.toast(`"${nem.name} keeps a prison ship near ${w.ports[nem.port]?.name}."`, 'info', 'A Confidence'); this.addFame(1, 'a lady\u2019s confidence'); }
        } else this.ui.toast('She does not know you well enough to gossip.', 'warn');
        this.talkToDaughter(daughterId);
      } },
      { label: 'Ask her to dance', action: () => { this.dialogue.close(); this.startDance(daughterId); } },
    ];
    if (rom.affection >= 80 && !w.player.marriedTo) choices.push({ label: 'Ask for her hand in marriage', hint: 'a commitment', action: () => this.proposeMarriage(daughterId) });
    choices.push({ label: 'Take your leave', action: () => this.dialogue.close() });
    this.dialogue.start({ name: d.name, text: texts[opened ? 'stranger' : stageKey] || texts.acquainted, choices });
  }
  giveGift(daughterId) {
    const w = this.world;
    const d = DAUGHTERS[daughterId];
    const rom = w.player.romances[daughterId];
    const map = { perfume: 'perfume', silk: 'silk', jewels: 'jewels', pistols: 'brace_pistols', relics: 'lost_artifact', rum: 'rum', lute: 'lute', spices: 'spices', pearls: 'pearls', poetry: 'map_fragment', chocolate: 'cocoa', flowers: 'flowers', maps: 'treasure_map', rosaries: 'rosary', daggers: 'cutlass', books: 'book', lace: 'cloth', sweets: 'sugar', tea: 'tea', paintings: 'paintings' };
    const itemId = map[d.likes] || 'jewels';
    if (!this.hasItem(itemId)) { this.ui.toast(`She would treasure ${d.likes}. You have none aboard.`, 'warn'); this.talkToDaughter(daughterId); return; }
    this.removeItem(itemId);
    rom.gifts++;
    rom.affection = clamp(rom.affection + 10 + this.skills().gift * 10, 0, 100);
    this.ui.toast(`${d.name} is delighted with the ${d.likes}.`, 'good');
    this.audio.play('fame');
    this.talkToDaughter(daughterId);
  }
  proposeMarriage(daughterId) {
    const w = this.world;
    const d = DAUGHTERS[daughterId];
    this.dialogue.start({ name: d.name, text: '"Marriage? To a pirate?" She laughs, then stops. "You are serious. My father will disown me. The Church will refuse. And yet… yes. Yes, you impossible man."', choices: [
      { label: 'Seal the vow', action: () => {
        this.dialogue.close();
        w.player.marriedTo = daughterId;
        Object.assign(w.player.romances[daughterId], { married: true, stage: 'married', affection: 100 });
        this.addFame(6, `married ${d.name}`);
        this.ui.banner(`Married to ${d.name}`, 'good');
        this.addLog(`You married ${d.name} at ${w.ports[d.port]?.name}.`, 'fame');
      } },
      { label: 'Not yet', action: () => this.dialogue.close() },
    ] });
  }
  startDance(daughterId) {
    const d = DAUGHTERS[daughterId];
    this.dance.start(daughterId, (result) => {
      const rom = this.world.player.romances[daughterId];
      if (!rom) return;
      rom.dances++;
      rom.affection = clamp(rom.affection + result.pct * 22 + 3, 0, 100);
      if (result.pct > 0.7) this.addFame(1, `a fine dance with ${d.name}`);
      this.ui.toast(`${d.name}: "You dance better than you fight, captain." (${Math.round(result.pct * 100)}%)`, result.pct > 0.5 ? 'good' : 'warn');
      if (result.pct > 0.8 && Math.random() < 0.7) this.awardFragment();
    });
  }
  // ------------------------------------------------------------- port transitions
  enterPort(portId, opts = {}) {
    const w = this.world;
    const port = w.ports[portId];
    if (!port) return;
    this.mode = 'port';
    this.paused = false;
    this.inputEnabled = true;
    w.player.lastPort = portId;
    w.discoverPort(portId);
    port.lastVisit = w.clock.label;
    this.playerShip.x = port.coords.x;
    this.playerShip.z = port.coords.z + 0.42;
    this.playerShip.speed = 0;
    this.quests.onArrive(portId);
    const hasContraband = w.fleet.some((sh) => sh.contraband);
    const hostile = atWar(port.nation, w.player.nation);
    if (hasContraband && !port.isHaven && port.nation !== w.player.nation && !opts.ignoreCustoms) {
      this.ui.showChoices({
        title: 'Customs Inspection',
        text: `A customs cutter rows alongside. "Heave to! We have reason to search your hold."`,
        choices: [
          { label: `Bribe the officer (${Math.round(200 + port.wealth * 80)} gold)`, action: () => {
            const cost = Math.round(200 + port.wealth * 80);
            if (w.player.gold >= cost) { w.player.gold -= cost; this.ui.close(); this.ui.toast('The officer counts the coins and waves you through.', 'good'); this.enterPort(portId, { ignoreStealth: true, ignoreCustoms: true }); }
            else { this.ui.close(); this.ui.toast('You cannot pay. They seize the contraband.', 'bad'); for (const sh of w.fleet) { sh.cargo = {}; sh.contraband = false; } this.changeReputation(port.nation, -8); this.enterPort(portId, { ignoreStealth: true, ignoreCustoms: true }); }
          } },
          { label: 'Run for the harbour mouth', action: () => { this.ui.close(); this.changeReputation(port.nation, -15); w.player.bounty[port.nation] = (w.player.bounty[port.nation] || 0) + 300; this.leavePort(); this.ui.toast('You slip away, but they have your description and a bounty to match.', 'warn'); } },
          { label: 'Submit to the search', action: () => { this.ui.close(); for (const sh of w.fleet) { sh.cargo = {}; sh.contraband = false; } this.ui.toast('They take every crate and leave you a receipt.', 'bad'); this.enterPort(portId, { ignoreStealth: true, ignoreCustoms: true }); } },
        ],
      });
      return;
    }
    if (hostile && !opts.ignoreStealth) {
      this.ui.showChoices({
        title: `Entering ${port.name}`,
        text: `${port.name} flies the colours of ${port.nation}, and you are at war with them. How will you go ashore?`,
        choices: [
          { label: 'Sneak in at night (stealth)', action: () => { this.ui.close(); this.enterStealth(portId); } },
          { label: 'Land marines and storm the fort (land battle)', action: () => { this.ui.close(); this.portScene.startLandBattle(portId); this.mode = 'landbattle'; } },
          { label: 'Put back to sea', action: () => { this.ui.close(); this.leavePort(true); } },
        ],
      });
      return;
    }
    if (!this.portScene.enter(portId)) return;
    this.seascape.showPortTown(portId, true);
    this.seascape.playerModel.visible = false;
    this.ui.setControls('WASD walk · Shift run · E interact · M map · Esc pause');
    this.ui.banner(port.name);
    this.audio.setMood('port');
    for (const l of LEGENDS) {
      if (l.port === portId && !w.discoveries.legends.includes(l.id)) {
        w.discoveries.legends.push(l.id);
        this.ui.toast(`${l.name} is drinking in the tavern tonight.`, 'info', 'A Legend in Port');
      }
    }
    if (this.settings.autosave) this.saveGame(true);
    bus.emit('port:enter', { port });
  }
  leavePort() {
    const w = this.world;
    const port = w.ports[w.player.lastPort];
    this.portScene.exit();
    this.ui.hideStealth();
    this.ui.hideBoarding();
    this.mode = 'sea';
    if (port) {
      this.playerShip.x = port.coords.x + 0.05;
      this.playerShip.z = port.coords.z + 0.48;
      this.playerShip.heading = 0;
      this.playerShip.speed = 1;
    }
    this.seascape.playerModel.visible = true;
    this.audio.setMood('sea');
    this.ui.setControls('WASD steer · R raise sail · F furl · Space broadside · E board/dock · M map · L log · Esc pause');
    this.ui.banner('At Sea');
    this.syncFleetEscorts();
    this.seascape.updatePorts(0.016);
  }
  enterStealth(portId, objective = 'infiltrate') {
    this.mode = 'stealth';
    this.portScene.startStealth(portId, objective);
    this.seascape.playerModel.visible = false;
    this.audio.setMood('port');
  }
  interactPort(it) {
    const w = this.world;
    const portId = w.player.lastPort;
    switch (it.type) {
      case 'dock': this.leavePort(); break;
      case 'tavern': case 'tavern_keeper': this.portScene.enterInterior('tavern'); this.ui.openTavern(portId); break;
      case 'market': case 'merchant': this.ui.openMarket(portId); break;
      case 'shipwright': case 'shipwright_npc': this.ui.openShipyard(portId); break;
      case 'governor': case 'governor_npc': this.portScene.enterInterior('study'); this.ui.openGovernor(portId); break;
      case 'church': {
        w.player.health = Math.min(w.player.maxHealth, w.player.health + 20);
        w.crew.morale = clamp(w.crew.morale + 5, 0, 100);
        this.ui.toast('The priest prays for your soul. You feel marginally better.', 'good');
        this.addFame(1, 'a moment of grace');
        break;
      }
      case 'guard': this.dialogue.start({ name: 'Guard', text: 'Move along, captain. The governor does not like armed men loitering.', choices: [{ label: 'Move along', action: () => this.dialogue.close() }] }); break;
      case 'townsfolk': this.dialogue.start({ name: 'Townsfolk', text: w.ports[portId].famine ? 'The bread is dear and the children are thin. If you have food, captain, we will remember it.' : `They say the ${w.ports[portId].nation} fleet is looking for a captain matching your description. Or was it a reward?`, choices: [{ label: 'Thank them', action: () => this.dialogue.close() }] }); break;
      case 'daughter_npc': if (w.ports[portId].daughterId) this.talkToDaughter(w.ports[portId].daughterId); break;
      default: this.ui.toast('Nothing here but salt and gossip.', 'info');
    }
  }
  onOverlayClose() {
    if (this.portScene?.currentInterior) this.portScene.leaveInterior();
    if (this.mode === 'port') this.ui.setControls('WASD walk · Shift run · E interact · M map · Esc pause');
  }
  // ------------------------------------------------------------- combat
  startBoarding(enemy) {
    if (!enemy || !enemy.alive) return;
    this.world.stats.battles++;
    this.boarding.start(enemy);
    this.ui.setCombat(false);
    this.audio.setMood('combat');
  }
  resolveBoarding(enemy, choice) {
    const w = this.world;
    const def = SHIP_DEFS[enemy.shipId] || SHIP_DEFS.sloop;
    const gold = Math.round((enemy.gold || 300) * 0.7);
    if (choice === 'loot') {
      w.player.gold += gold; w.player.goldEarned += gold;
      for (const [good, qty] of Object.entries(enemy.cargo || {})) this.addCargo(good, Math.round(qty * 0.6));
      this.ui.toast(`You take ${fmt(gold)} gold and what the hold will yield.`, 'good');
    } else if (choice === 'fleet') {
      const need = Math.ceil(def.maxCrew * 0.3);
      if (this.totalCrew() > need + 6) {
        let remaining = need;
        for (const sh of w.fleet) { const take = Math.min(sh.crew - 5, remaining); if (take > 0) { sh.crew -= take; remaining -= take; } if (remaining <= 0) break; }
        const prize = createShipInstance(def, { name: `Prize ${w.fleet.length + 1}`, nation: w.player.nation, crew: Math.max(4, def.maxCrew - remaining) });
        prize.hull = Math.max(def.hull * 0.4, enemy.hull);
        w.fleet.push(prize);
        this.ui.toast(`The ${def.name} sails under your colours.`, 'good');
        this.addFame(2, 'a prize crewed');
      } else this.ui.toast('Not enough hands to crew a prize.', 'warn');
      w.player.gold += Math.round(gold * 0.5);
    } else if (choice === 'release') {
      this.changeReputation(enemy.nation === 'Pirate' ? 'England' : enemy.nation, 6);
      this.addFame(1, 'mercy shown');
      w.player.gold += Math.round(gold * 0.25);
      this.ui.toast('The survivors row away, owing you a favour.', 'good');
    } else if (choice === 'family') {
      this.freeFamilyFromNemesis(enemy.nemesisId);
      w.player.gold += gold;
    }
    enemy.alive = false;
    this.seascape.removeShip(enemy);
    const idx = w.aiShips.indexOf(enemy);
    if (idx >= 0) w.aiShips.splice(idx, 1);
    if (enemy.nemesisId) this.onNemesisDefeated(enemy.nemesisId);
    this.quests?.onKill(enemy);
    this.mode = 'sea';
    this.seascape.playerModel.visible = true;
    this.boarding.active = false;
    this.boarding.group.visible = false;
    this.playerShip.state.hull = Math.max(this.playerShip.state.hull, def.hull * 0.1);
    this.ui.hideBoarding();
    this.syncFleetEscorts();
    this.ui.setControls('WASD steer · R raise sail · F furl · Space broadside · E board/dock · M map · L log · Esc pause');
    this.audio.setMood('sea');
    this.saveGame(true);
  }
  onDuelLost() {
    this.mode = 'sea';
    this.boarding.active = false; this.boarding.group.visible = false;
    this.duel.active = false; this.duel.group.visible = false;
    const w = this.world;
    w.player.stats.duelsLost++;
    const lost = Math.round(w.player.gold * 0.4);
    w.player.gold -= lost;
    w.player.health = Math.max(10, w.player.health - 30);
    this.ui.banner('Struck Down', 'bad');
    this.ui.toast(`You wake in a fisher's hut. ${lost} gold is gone.`, 'bad');
    this.shipwreck(false);
  }
  onPlayerDefeated() {
    this.ui.toast('You collapse. The crew carries you to safety.', 'bad');
    this.shipwreck(true);
  }
  onPlayerShipSunk() {
    this.ui.banner('Your Ship Is Sinking', 'bad');
    this.ui.toast('You are hauled from the water by a passing fisherman.', 'bad');
    this.shipwreck(true);
  }
  shipwreck() {
    const w = this.world;
    const ports = Object.values(w.ports).filter((p) => p.type === 'port');
    const nearest = ports.sort((a, b) => Math.hypot(a.coords.x - this.playerShip.x, a.coords.z - this.playerShip.z) - Math.hypot(b.coords.x - this.playerShip.x, b.coords.z - this.playerShip.z))[0];
    w.player.gold = Math.round(w.player.gold * 0.6);
    for (const sh of w.fleet) {
      sh.cargo = {};
      sh.hull = Math.max(SHIP_DEFS[sh.defId].hull * 0.35, sh.hull);
      sh.sails = Math.max(25, sh.sails);
      sh.crew = Math.max(3, Math.round(sh.crew * 0.6));
    }
    w.crew.food = Math.max(2, w.crew.food * 0.5);
    w.player.health = Math.max(20, w.player.health);
    this.playerShip.state.hull = SHIP_DEFS[this.playerShip.def.id].hull * 0.45;
    this.playerShip.state.sails = 40;
    this.duel.active = false; this.duel.group.visible = false;
    this.boarding.active = false; this.boarding.group.visible = false;
    this.seascape.playerModel.visible = true;
    if (nearest) {
      this.playerShip.x = nearest.coords.x;
      this.playerShip.z = nearest.coords.z + 0.1;
      this.enterPort(nearest.id, { ignoreStealth: true });
    }
    this.audio.setMood('port');
  }
  onStealthCaught() {
    const w = this.world;
    const port = w.ports[w.player.lastPort];
    this.ui.showChoices({
      title: 'Caught!',
      text: `${port?.name || 'The town'} guards surround you. Their captain draws his blade.`,
      choices: [
        { label: 'Fight your way out', action: () => { this.ui.close(); this.startTownDuel(); } },
        { label: `Bribe them (${Math.round(120 + (port?.wealth || 1) * 80)} gold)`, action: () => {
          const cost = Math.round(120 + (port?.wealth || 1) * 80);
          if (w.player.gold >= cost) { w.player.gold -= cost; this.ui.close(); if (this.portScene.stealth) { this.portScene.stealth.suspicion = 30; this.portScene.stealth.caught = false; } this.ui.toast('The guard captain pockets the gold and looks away.', 'good'); }
          else { this.ui.close(); this.startTownDuel(); }
        } },
        { label: 'Surrender', action: () => { this.ui.close(); this.shipwreck(true); this.ui.toast('Three days in a cell. They took what they liked.', 'bad'); } },
      ],
    });
  }
  startTownDuel() {
    const origin = this.portScene.portOrigin || { x: this.playerShip.x * KM, z: this.playerShip.z * KM };
    this.portScene.playerModel.visible = true;
    this.duel.start({
      name: 'Guard Captain', hp: 85, damage: 11, aggression: 1.1, banner: 'Steel in the Street',
      position: { x: origin.x, z: origin.z + 10 }, heading: 0,
      onWin: () => {
        this.mode = 'port';
        this.portScene.stealth = null;
        this.ui.hideStealth();
        this.addFame(2, 'a guard captain beaten');
        this.ui.toast('The guards back away. You are free to go.', 'good');
      },
      onLose: () => { this.mode = 'port'; this.portScene.stealth = null; this.ui.hideStealth(); this.shipwreck(true); },
    });
    this.audio.setMood('combat');
  }
  onStealthObjective() {
    const w = this.world;
    const port = w.ports[w.player.lastPort];
    this.ui.showChoices({
      title: 'The Governor\u2019s House',
      text: `You slip into the study. A ledger lies open: shipments, prison rolls, and a letter sealed with ${port?.nation || 'the Crown'}'s arms.`,
      choices: [
        { label: 'Steal the ledger (information)', action: () => {
          this.ui.close();
          this.awardFragment();
          this.addFame(2, 'secrets stolen');
          this.quests.onRescue(w.player.lastPort);
          if (this.portScene.stealth) { this.portScene.stealth.suspicion = 0; this.portScene.playerPos.set(0, 0.3, 50); }
          this.ui.toast('You fade back into the night with the ledger.', 'good');
        } },
        { label: 'Free the prisoners', action: () => {
          this.ui.close();
          const q = w.quests.active.find((x) => x.type === 'rescue');
          if (q) { this.quests.complete(q); this.addFame(3, 'prisoners freed'); }
          else { this.addFame(2, 'a good deed in a bad town'); this.ui.toast('The jail empties into the alleys.', 'good'); }
          if (this.portScene.stealth) { this.portScene.stealth.suspicion = 0; this.portScene.playerPos.set(0, 0.3, 50); }
        } },
      ],
    });
  }
  onLandBattleWon() {
    const b = this.portScene.battle;
    if (!b) return;
    const w = this.world;
    const port = w.ports[b.portId];
    this.addFame(6, `the fort at ${port.name} taken`);
    w.player.gold += 1500 + port.wealth * 300;
    if (port.nation !== w.player.nation) {
      port.nation = w.player.nation;
      port.wealth = Math.max(1, port.wealth - 1);
      port.garrison = Math.round(port.garrison * 0.5);
      this.ui.banner(`${port.name} is yours`, 'good');
      this.addLog(`${port.name} taken in a land assault.`, 'fame');
    }
    this.endLandBattle();
    this.leavePort();
    this.saveGame(true);
  }
  onLandBattleLost() {
    this.ui.banner('Driven Back', 'bad');
    this.ui.toast('Your marines are thrown back to the boats.', 'bad');
    this.world.player.gold = Math.round(this.world.player.gold * 0.7);
    this.endLandBattle();
    this.leavePort();
  }
  endLandBattle() {
    const b = this.portScene.battle;
    if (!b) return;
    for (const sq of b.squads) this.portScene.townData?.group.remove(sq.group);
    this.portScene.battle = null;
    this.ui._battleEl?.remove();
    this.ui._battleEl = null;
  }
  openLostCityChest(city) {
    const w = this.world;
    w.treasure.chestOpened = w.treasure.chestOpened || [];
    if (w.treasure.chestOpened.includes(city.id)) return;
    w.treasure.chestOpened.push(city.id);
    const gold = city.treasure.gold;
    w.player.gold += gold; w.player.goldEarned += gold;
    this.addItem(city.treasure.item);
    this.addFame(8, `the treasure of ${city.name}`);
    this.ui.banner(`${fmt(gold)} gold`, 'good');
    this.ui.toast(`You claim ${city.treasure.item.replace('_', ' ')} and ${fmt(gold)} gold from the altar.`, 'good', city.name);
    this.audio.play('victory');
    this.saveGame(true);
  }
  leaveLostCity() {
    this.mode = 'sea';
    this.portScene.lostCity = null;
    this.portScene.playerModel.visible = true;
    const port = this.world.ports[this.world.player.lastPort];
    if (port) { this.playerShip.x = port.coords.x + 0.1; this.playerShip.z = port.coords.z + 0.2; }
    this.seascape.playerModel.visible = true;
    this.ui.setControls('WASD steer · R raise sail · F furl · Space broadside · E board/dock · M map · L log · Esc pause');
  }
  onLostCityDefeat() {
    this.ui.toast('The ruins claim you. You wake on the beach, half-drowned.', 'bad');
    this.portScene.lostCity = null;
    this.mode = 'sea';
    this.shipwreck(false);
  }
  onNemesisDefeated(id) {
    const w = this.world;
    const nem = w.nemeses.find((n) => n.id === id);
    if (!nem || nem.defeated) return;
    nem.defeated = true;
    this.addFame(nem.fame, `${nem.name} defeated`);
    this.freeFamilyFromNemesis(id);
    this.addLog(`${nem.name} is defeated. ${nem.defeat}`, 'fame');
    this.ui.banner(`${nem.name} Defeated`, 'good');
    this.audio.play('victory');
    w.worldEvents.push({ type: 'nemesis', id, date: w.clock.iso });
    this.saveGame(true);
  }
  freeFamilyFromNemesis(id) {
    const w = this.world;
    const member = w.player.family.find((f) => f.heldBy === id && !f.rescued);
    if (!member) return;
    member.rescued = true;
    w.player.stats.familyRescued = w.player.family.filter((f) => f.rescued).length;
    this.addFame(10, `${member.name} rescued`);
    this.ui.banner(`${member.name.split(',')[0]} is free`, 'good');
    this.addLog(`You rescued ${member.name}. ${member.desc}`, 'fame');
    this.audio.play('victory');
  }
  askAboutNemesis(portId) {
    const w = this.world;
    if ((w.player.reputation[w.ports[portId]?.nation] || 0) < 10) { this.ui.toast('The governor receives you coldly. "Serve the Crown first."', 'warn'); return; }
    const nem = w.nemeses.find((n) => !n.defeated);
    if (nem) {
      this.ui.toast(`"${nem.name} was seen near ${w.ports[nem.port]?.name || 'the Spanish Main'}. His ship is the ${nem.flagshipName}."`, 'info', 'The Governor Speaks');
      this.addFame(1, 'word of your enemy');
      if (Math.random() < 0.4) this.awardFragment();
    } else this.ui.toast('"Your enemies are dead, captain. What will you do with the rest of your life?"', 'info');
  }
  askAboutFamily(portId) {
    const w = this.world;
    const fam = w.player.family.find((f) => !f.rescued);
    if (!fam) { this.ui.toast('"Your family is free, captain. That is more than most men can say."', 'good'); return; }
    const nem = NEMESES.find((n) => n.id === fam.heldBy);
    this.ui.toast(`"${fam.name} is held aboard ${nem?.flagshipName || 'a prison ship'}. ${nem?.name || 'The Marquis'} keeps them close."`, 'warn', 'Your Family');
    this.addLog(`Learned that ${fam.name} is held by ${nem?.name}.`, 'info');
  }
  requestMarque(portId) {
    const w = this.world;
    if (w.ports[portId].nation === w.player.nation) {
      w.player.marque = w.player.marque || w.ports[portId].nation;
      this.addFame(2, 'a letter of marque');
      this.ui.toast('The governor signs a letter of marque. Enemy shipping is lawful prize.', 'good');
    } else this.ui.toast('Only your own nation can issue a commission.', 'warn');
  }
  onMutiny() {
    const w = this.world;
    this.ui.showChoices({
      title: 'Mutiny!',
      text: 'The crew gathers aft with bare steel. "We have had no pay and no prize," growls the boatswain. "What say you, captain?"',
      choices: [
        { label: `Pay them off (${fmt(this.totalCrew() * 20)} gold)`, action: () => {
          this.dialogue.close();
          const cost = this.totalCrew() * 20;
          if (w.player.gold >= cost) { w.player.gold -= cost; w.crew.morale = 70; w.crew.mutiny = 0; this.ui.toast('The gold does its work. The ringleaders stand down.', 'good'); }
          else this.finishMutiny();
        } },
        { label: 'Fight the ringleader', action: () => { this.dialogue.close(); this.startTownDuel(); } },
        { label: 'Let them have the ship', action: () => { this.dialogue.close(); this.finishMutiny(); } },
      ],
    });
  }
  finishMutiny() {
    const w = this.world;
    const lost = Math.round(w.player.gold * 0.5);
    w.player.gold -= lost;
    for (const sh of w.fleet) sh.crew = Math.max(2, Math.round(sh.crew * 0.4));
    w.crew.morale = 45; w.crew.mutiny = 0;
    this.ui.banner('The Crew Has Its Way', 'bad');
    this.shipwreck();
  }
  collectPickup(p) {
    if (p.type === 'cargo') {
      const goods = ['rum', 'sugar', 'tobacco', 'spices', 'cocoa'];
      const g = goods[Math.floor(Math.random() * goods.length)];
      this.addCargo(g, 3);
      this.ui.toast(`Floating cargo recovered: 3t ${GOODS_BY_ID[g].name}.`, 'good');
    } else {
      this.world.fleet[this.world.flagshipIndex].crew = Math.min(this.playerShip.crewCap, this.world.fleet[this.world.flagshipIndex].crew + 2);
      this.playerShip.state.crew = this.world.fleet[this.world.flagshipIndex].crew;
      this.ui.toast('Two survivors hauled aboard. They join your crew.', 'good');
    }
    this.audio.play('coin');
  }
  // ------------------------------------------------------------- travel
  fastTravel(portId) {
    const w = this.world;
    const port = w.ports[portId];
    if (!port) return;
    if (this.combatNear) { this.ui.toast('Enemies are too close to make sail.', 'bad'); return; }
    const ps = this.playerShip;
    const distKm = Math.hypot(port.coords.x - ps.x, port.coords.z - ps.z);
    if (distKm < 0.6) { this.ui.close(); this.enterPort(portId, { ignoreStealth: true }); return; }
    const speedKn = Math.max(4, ps.def.speed * 0.55);
    const hours = (distKm / (speedKn * 1.852)) * 24 * 0.55;
    const gameSeconds = hours * 3600;
    w.clock.advance(gameSeconds);
    w.time += gameSeconds;
    w.player.stats.daysAtSea = (w.player.stats.daysAtSea || 0) + hours / 24;
    w.crew.food = Math.max(0, w.crew.food - (hours / 24) * (this.totalCrew() / 20 / 30));
    this.sim.tick(gameSeconds);
    this.quests.tick();
    ps.x = port.coords.x + 0.06;
    ps.z = port.coords.z + 0.12;
    ps.heading = 0;
    ps.speed = 2;
    this.ui.close();
    this.ui.toast(`You make ${port.name} after ${hours.toFixed(1)} hours at sea.`, 'info');
    this.enterPort(portId, { ignoreStealth: true });
    this.audio.play('arrive');
  }
  // ------------------------------------------------------------- save/load
  serialize() {
    const w = this.world;
    const plain = { ...w };
    plain.clock = null; plain.climate = null; plain.playerShip = null;
    delete plain.shipDefs; delete plain.goodsById; delete plain.treasureDefs;
    for (const k of Object.keys(plain)) if (typeof plain[k] === 'function') delete plain[k];
    plain.quests = { offers: w.quests.offers, active: w.quests.active, completed: w.quests.completed };
    return {
      version: SAVE_VERSION, playerName: w.player.name, world: plain,
      clockData: w.clock.serialize(), climateData: w.climate.serialize(),
      ship: this.playerShip.serialize(), cameraRig: this.cameraRig,
      mode: this.mode === 'sea' || this.mode === 'port' ? this.mode : 'port',
      settings: this.settings, savedAt: Date.now(),
    };
  }
  async saveGame(silent = false) {
    if (!this.world) return;
    try {
      await this.saveSystem.save(this.serialize());
      if (!silent) this.ui.toast('The logbook is sealed and stowed.', 'good');
    } catch (e) { console.error(e); if (!silent) this.ui.toast('Could not save.', 'bad'); }
  }
  async loadGame() {
    const data = await this.saveSystem.load();
    if (!data) { this.ui.toast('No saved career found.', 'bad'); return; }
    try {
      const w = data.world;
      w.clock = Calendar.deserialize(data.clockData);
      const climate = new Climate(w.seed % 100000);
      climate.load(data.climateData || {});
      w.climate = climate;
      w.treasure = w.treasure || { ownedMaps: [], dug: [], fragments: [], citiesFound: [], mapsForSale: [] };
      w.treasure.chestOpened = w.treasure.chestOpened || [];
      w.tradeRoutes = w.tradeRoutes || [];
      for (const p of Object.values(w.ports)) p.warehouseStock = p.warehouseStock || {};
      w.quests = w.quests || { offers: [], active: [], completed: [] };
      w.nemeses = w.nemeses || NEMESES.map((n) => ({ ...n, defeated: false }));
      this.world = w;
      this._hookWorld();
      this.quests = new QuestLog(this);
      this.quests.rng = new RNG(w.seed, 'questlog');
      this.sim = new Simulation(w);
      this.sim.ensurePopulation(30);
      const state = w.fleet[w.flagshipIndex];
      this.playerShip = new ShipRuntime(SHIP_DEFS[state.defId], state, this.ocean);
      const sh = data.ship || {};
      this.playerShip.x = sh.x ?? state.x ?? 0;
      this.playerShip.z = sh.z ?? state.z ?? 0;
      this.playerShip.heading = sh.heading || 0;
      this.playerShip.sail = sh.sail ?? 0.5;
      w.playerShip = this.playerShip;
      this.seascape.setPlayerShip(this.playerShip);
      this.portScene.playerShip = this.playerShip;
      this.mode = 'sea';
      this.paused = false;
      this.inputEnabled = true;
      this.cameraRig = data.cameraRig || this.cameraRig;
      this.portScene.exit();
      this.ui.close();
      this.ui.hideDuel(); this.ui.hideDance(); this.ui.hideStealth(); this.ui.hideBoarding();
      this.ui.setControls('WASD steer · R raise sail · F furl · Space broadside · E board/dock · M map · L log · Esc pause');
      this.audio.init(); this.audio.setMood('sea');
      if (data.mode === 'port' && w.player.lastPort) this.enterPort(w.player.lastPort, { ignoreStealth: true });
      this.ui.toast(`Loaded ${w.clock.label}.`, 'good');
    } catch (e) {
      console.error('Load failed', e);
      this.ui.toast('The save could not be loaded.', 'bad');
    }
  }
  toMainMenu() {
    this.world = null;
    this.mode = 'menu';
    this.paused = true;
    this.inputEnabled = false;
    this.portScene.exit();
    this.seascape.reset?.();
    this.ui.hideDuel(); this.ui.hideDance(); this.ui.hideStealth(); this.ui.hideBoarding();
    this.ui.setControls('');
    this.showTitleScene();
  }
  // ------------------------------------------------------------- retirement
  buildLegacy() {
    const w = this.world, p = w.player, lines = [];
    lines.push(`${p.name}, ${rankFor(p.fame)}, retired at ${p.age} after ${Math.round(w.stats.playSeconds / 3600)} hours at sea.`);
    if (p.stats.shipsSunk) lines.push(`Sank ${p.stats.shipsSunk} ships and took ${p.stats.shipsCaptured} prizes.`);
    if (p.stats.duelsWon) lines.push(`Won ${p.stats.duelsWon} duels; lost ${p.stats.duelsLost}.`);
    const rescued = p.family.filter((f) => f.rescued);
    if (rescued.length) lines.push(`Rescued ${rescued.map((f) => f.name.split(',')[0].replace('your ', '')).join(', ')} from the Marquis.`);
    else lines.push('Your family remained in the Marquis\u2019s hands. Some seas never give up their dead.');
    const nem = w.nemeses.filter((n) => n.defeated);
    if (nem.length) lines.push(`Defeated ${nem.map((n) => n.name).join(', ')}.`);
    if (w.treasure.citiesFound.length) lines.push(`Found ${w.treasure.citiesFound.length} lost cit${w.treasure.citiesFound.length === 1 ? 'y' : 'ies'} of the Main.`);
    if (w.treasure.dug.length) lines.push(`Recovered ${w.treasure.dug.length} buried treasures.`);
    if (p.marriedTo) lines.push(`Married ${DAUGHTERS[p.marriedTo]?.name || 'a governor\u2019s daughter'} and settled, more or less.`);
    if (w.treasure.citiesFound.length >= 4) lines.push('Every lost city on the chart bears your name.');
    return lines;
  }
  retire() {
    if (!this.world) return;
    const w = this.world;
    w.player.title = rankFor(w.player.fame);
    const hall = (() => { try { return JSON.parse(localStorage.getItem('ga_hall') || '[]'); } catch { return []; } })();
    hall.push({ name: w.player.name, fame: Math.round(w.player.fame), title: w.player.title, year: w.clock.label, yours: true });
    hall.sort((a, b) => b.fame - a.fame);
    try { localStorage.setItem('ga_hall', JSON.stringify(hall.slice(0, 50))); } catch { /* ignore */ }
    this.retirement = { hall };
    this.audio.play('victory');
    this.ui.openRetirement(false);
  }
  startHeir() {
    const old = this.world;
    if (!old) return;
    const gen = (old.player.generation || 1) + 1;
    const heirName = `${old.player.name.split(' ')[0]} ${['II', 'III', 'IV', 'V'][Math.min(3, gen - 2)] || gen}`;
    const keepGold = Math.round(old.player.gold * 0.2);
    const keepFame = Math.round(old.player.fame * 0.2);
    const rep = { ...old.player.reputation };
    const family = old.player.family.map((f) => ({ ...f }));
    const nemeses = old.nemeses.map((n) => ({ ...n }));
    const eraId = old.eraId;
    this.startCareer({ name: heirName, gender: Math.random() < 0.5 ? 'male' : 'female', specialty: old.player.specialty, nation: old.player.nation, eraId, seed: old.seed + gen * 7919 });
    this.world.player.gold += keepGold;
    this.world.player.fame = Math.min(126, this.world.player.fame + keepFame);
    this.world.player.reputation = rep;
    this.world.player.generation = gen;
    this.world.player.family = family;
    this.world.nemeses = nemeses;
    this.world.player.skillPoints += 2;
    this.world.dynasty = { generations: gen, founder: old.player.name };
    this.addLog(`You are ${heirName}, heir to ${old.player.name}. The sea remembers.`, 'fame');
    this.ui.banner(`Generation ${gen}`, 'good');
    this.ui.toast(`You inherit ${fmt(keepGold)} gold, ${keepFame} fame and your family's name.`, 'good', 'A New Generation');
    this.saveGame(true);
  }
  // ------------------------------------------------------------- loop
  _loop() {
    requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, this.clock3.getDelta());
    if (this.world && !this.paused) {
      const gameDt = dt * TIME_SCALE * this.timeAccel;
      this._updateSimulation(gameDt, dt);
      this._updatePlayer(dt);
      this._updateVisuals(dt);
      this._uiAcc += dt;
      if (this._uiAcc > 0.1) { this._uiAcc = 0; this.ui.updateHUD(); }
    } else {
      this._updateVisuals(dt, true);
      if (this.mode === 'menu' && this._titleShip) {
        this._titleShip.rotation.y += dt * 0.06;
        updateShipModel(this._titleShip, dt, performance.now() / 1000, { sailSetting: 0.6, hullPct: 1 });
      }
    }
    if (this.cameraShake > 0) {
      const s = this.cameraShake;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.cameraShake = Math.max(0, this.cameraShake - dt * 2.2);
    }
    this.renderer.render(this.scene, this.camera);
  }
  _updateSimulation(gameDt, realDt) {
    const w = this.world;
    w.time += gameDt;
    w.clock.advance(gameDt);
    w.stats.playSeconds += realDt;
    w.climate.sample(w.clock, w.time);
    this.ocean.lightning = w.climate.lightning;
    this.sim.tick(gameDt);
    this.quests.tick();
    this.tickTradeRoutes();
    this.audio.setStorm(w.climate.storm);
    if (w.climate.lightning > 0.9 && Math.random() < 0.1) this.audio.play('lightning');
    this._autosaveAcc += realDt;
    if (this.settings.autosave && this._autosaveAcc > 180) { this._autosaveAcc = 0; this.saveGame(true); }
  }
  _updatePlayer(dt) {
    const w = this.world;
    const ps = this.playerShip;
    if (this.mode === 'sea') {
      const inp = this.input;
      let sail = ps.sailTarget;
      if (inp.isDown('forward')) sail = clamp(sail + dt * 0.6, 0, 1);
      if (inp.isDown('back')) sail = clamp(sail - dt * 0.8, 0, 1);
      if (inp.consume('raiseSails')) sail = 1;
      if (inp.consume('lowerSails')) sail = 0;
      const rudder = (inp.isDown('right') ? 1 : 0) - (inp.isDown('left') ? 1 : 0) + (inp.axis.x || 0);
      const eff = this.skills();
      ps.update(dt, { sailTarget: sail, rudder, brace: 0 }, {
        wind: { speed: w.climate.windSpeed, dir: w.climate.windRad },
        storm: w.climate.storm, time: w.time,
        navigationBonus: eff.speed, sailingBonus: eff.sailSpeed * 0.5, turnBonus: eff.turn,
        riggingBonus: w.crew.specialists.navigator ? 0.2 : 0,
      });
      for (const port of Object.values(w.ports)) {
        const dist = Math.hypot(ps.x - port.coords.x, ps.z - port.coords.z);
        const radius = ((port.island?.rx || 300) * 0.85) / 1000;
        if (dist < radius && dist > 0.001) {
          const push = (radius - dist) / dist;
          ps.x += (ps.x - port.coords.x) * push;
          ps.z += (ps.z - port.coords.z) * push;
          if (ps.speed > 3 && ps.collisionCooldown <= 0) {
            ps.speed *= 0.2;
            ps.damageHull(ps.def.hull * 0.02);
            ps.collisionCooldown = 2;
            this.cameraShake = 0.8;
            this.ui.toast('Shoals! The hull groans.', 'bad');
            this.audio.play('hit');
          }
        }
      }
      this.naval.update(dt);
      this._checkDockPrompt();
      if (this.digging) this._updateDigging(dt);
    } else if (this.mode === 'lostcity') {
      this.portScene.updateLostCity(dt);
    } else if (this.mode === 'port' || this.mode === 'interior' || this.mode === 'stealth' || this.mode === 'landbattle') {
      this.portScene.update(dt);
    } else if (this.mode === 'dance') {
      this.dance.update(dt);
    } else if (this.mode === 'duel') {
      this.duel.update(dt);
    } else if (this.mode === 'boarding') {
      this.boarding.update(dt);
    }
  }
  _checkDockPrompt() {
    const w = this.world;
    const ps = this.playerShip;
    if (this.digging) return;
    let nearPort = null, nearest = 0.9;
    for (const port of Object.values(w.ports)) {
      if (port.type !== 'port' && port.type !== 'haven') continue;
      const d = Math.hypot(ps.x - port.coords.x, ps.z - port.coords.z);
      if (d < nearest) { nearest = d; nearPort = port; }
    }
    if (nearPort) {
      this.ui.prompt(`E — Enter ${nearPort.name}`);
      if (this.input.consume('interact')) this.enterPort(nearPort.id);
      return;
    }
    for (const cityId of w.treasure.citiesFound) {
      const c = LOST_CITIES.find((x) => x.id === cityId);
      if (!c) continue;
      if (Math.hypot(ps.x - c.coords.x, ps.z - c.coords.z) < 0.6) {
        this.ui.prompt(`E — Go ashore at ${c.name.split(',')[0]}`);
        if (this.input.consume('interact')) this.portScene.enterLostCity(cityId);
        return;
      }
    }
    for (const id of w.treasure.ownedMaps) {
      if (w.treasure.dug.includes(id)) continue;
      const t = w.treasureDefs[id];
      if (!t) continue;
      const d = Math.hypot(ps.x - t.coords.x, ps.z - t.coords.z) * 1000;
      if (d < 70) {
        this.ui.prompt(`E — Dig for ${t.name}`);
        if (this.input.consume('interact')) this.startDigging(id);
        return;
      }
    }
    this.ui.prompt('');
  }
  startDigging(id) {
    const t = this.world.treasureDefs[id];
    if (!t) return;
    if (this.playerShip.sail > 0.15) { this.ui.toast('Furl the sails and heave to before digging.', 'warn'); return; }
    this.digging = { id, t: 0, duration: 2.6 };
    this.ui.prompt('Digging…');
    this.audio.play('dig');
  }
  _updateDigging(dt) {
    const d = this.digging;
    d.t += dt;
    if (d.t >= d.duration) {
      this.digging = null;
      const w = this.world, t = w.treasureDefs[d.id];
      w.treasure.dug.push(d.id);
      w.player.gold += t.gold; w.player.goldEarned += t.gold;
      w.player.stats.treasuresFound++;
      this.addItem(t.item);
      this.addFame(2, `treasure: ${t.name}`);
      this.ui.banner(`${fmt(t.gold)} gold`, 'good');
      this.ui.toast(`You unearth ${t.name}: ${fmt(t.gold)} gold and a ${ITEMS_BY_ID[t.item]?.name || t.item}.`, 'good');
      this.audio.play('quest_complete');
      if (Math.random() < 0.3) {
        const pirate = this.sim.spawnShip('pirate', { x: this.playerShip.x + 0.05, z: this.playerShip.z + 0.05, shipId: 'schooner' });
        pirate.state = 'hunt';
        this.ui.toast('A sail appears. Someone else wanted that chest.', 'warn');
      }
      this.saveGame(true);
    }
  }
  _updateVisuals(dt, menu = false) {
    const w = this.world;
    const calendar = w?.clock || { hour: 17.2 };
    const climate = w?.climate || { windSpeed: 12, windDir: 0.6, storm: 0, rain: 0, lightning: 0, fog: 0, label: 'NE 12kn', description: 'Fair skies', windRad: 0.6 };
    this.sky.update(calendar, climate, this.camera, w?.time || performance.now() / 1000);
    this.ocean.update(this.camera, dt, climate, this.sky.out);
    this.weatherFX.update(dt, this.camera, climate);
    if (!menu && w) {
      this.seascape.update(dt);
      if (this.mode !== 'sea' && w.player.lastPort) this.seascape.showPortTown(w.player.lastPort, true);
    }
  }
  pointerNDC() {
    const rect = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((this._mx || rect.width / 2) / rect.width) * 2 - 1, -((this._my || rect.height / 2) / rect.height) * 2 + 1);
  }
}
