// The living world: clock, weather, ports, politics, fleets, quests and the
// player. This module owns state only; systems live in sibling modules and the
// renderer never mutates simulation state directly.
import { RNG, clamp, lerp } from '../core/rng.js';
import { EventBus } from '../core/events.js';
import { WORLD, TIME, DIFFICULTY, FAME, SAVE_VERSION } from './config.js';
import {
  PORTS, PORT_BY_ID, ERA_BY_ID, ERAS, SHIPS, SHIP_BY_ID, NEMESES, CITIES,
  TREASURES, FRAGMENTS, DAUGHTERS,
} from './content.js';
import { createPlayer, pushLog, ageTick, derivedStats, addFame } from './player.js';
import { initPortState, portTick } from './economy.js';
import { initPolitics, politicsTick, factionsAtWar, nemesisTick, spawnSpecial } from './politics.js';
import { AIDirector } from './ai.js';
import { createQuestLog, questTick, refreshBoard } from './quests.js';
import { salvageShip } from './combat.js';
import { crewTick } from './crew.js';
import { tradeRouteTick } from './economy.js';

export class World {
  constructor({ seed = Date.now() & 0xffffffff, eraId = '1680', player = {}, difficulty = 'normal' } = {}) {
    this.version = SAVE_VERSION;
    this.seed = seed >>> 0;
    this.eraId = ERA_BY_ID.has(eraId) ? eraId : '1680';
    this.era = ERA_BY_ID.get(this.eraId);
    this.difficulty = DIFFICULTY[difficulty] ? difficulty : 'normal';
    this.difficultyData = DIFFICULTY[this.difficulty];
    this.events = new EventBus();
    this.rng = new RNG(this.seed, 'world');
    this.time = { day: 1, year: this.era.startYear, hour: TIME.startHour, totalDays: 0, speed: 1 };
    this.weather = {
      windDir: this.rng.float(0, Math.PI * 2), windSpeed: 12, gust: 0,
      cloud: 0.25, storm: 0, rain: 0, lightning: 0, visibility: 1,
      season: 'dry', frontTimer: this.rng.float(600, 1800),
    };
    this.player = createPlayer({ ...player, era: this.era, seed: this.seed });
    this.player.name = player.name || 'Diego Valdez';
    this.player.specialty = player.specialty || 'Swordfighting';
    this.player.nation = player.nation || 'England';
    this.ports = {};
    for (const p of PORTS) this.ports[p.id] = initPortState(p, this);
    this.politics = initPolitics(this.era, this.rng);
    this.entities = [];
    this.nextEntityId = 1;
    this.quests = createQuestLog(this);
    this.nemesisState = {};
    for (const n of NEMESES) {
      this.nemesisState[n.id] = { id: n.id, defeated: false, captured: false, hunting: false, lastSeen: n.port, sightings: 0 };
    }
    this.treasureState = Object.fromEntries(TREASURES.map((t) => [t.id, { found: false }]));
    this.cityState = Object.fromEntries(CITIES.map((c) => [c.id, { discovered: false, cleared: false, fragments: [] }]));
    this.fragmentState = Object.fromEntries(FRAGMENTS.map((f) => [f.id, { found: false }]));
    this.flags = {
      tutorial: {}, introSeen: false, retirementDue: false, forcedRetirement: false,
      inBattle: false, boarded: false, photoMode: false,
    };
    this.dynasty = { generation: 1, heirs: [] };
    this.relations = {};
    for (const d of DAUGHTERS) this.relations[d.id] = { affection: 0, met: false, danced: 0, gifted: [], married: false, info: [] };
    this.story = { chapter: 0, lastNemesisDay: 0 };
    this.tradeRoutes = [];
    this.playerPos = null;
    this.quests.maps = [];
    this.ai = new AIDirector(this);
    this._lastAgingDay = 0;
    this._lastPoliticsDay = 0;
    this._simClock = 0;
    this.ship = null;
    this.fleet = [];
    this.stats = { started: Date.now(), ticks: 0 };
  }

  // ---- Setup ----
  giveStartingShip(classId) {
    const cls = SHIP_BY_ID.get(classId) || SHIP_BY_ID.get('sloop');
    const ship = createShipInstance(cls, this);
    ship.crew = Math.min(this.era.crew, ship.crewMax);
    ship.food = this.era.food;
    this.ship = ship;
    return ship;
  }

  get dateLabel() {
    return `${this.time.day}/${this.time.year}`;
  }

  get atPort() { return this.flags.atPort || null; }
  set atPort(id) { this.flags.atPort = id; }

  // ---- Simulation advance ----
  advance(dtReal, { paused = false } = {}) {
    if (paused || dtReal <= 0) return;
    const speed = this.time.speed || 1;
    const dt = Math.min(dtReal, 0.25);
    this.stats.ticks++;
    this._simClock += dt * speed;
    const prevDay = this.time.totalDays;
    this.advanceClock(dt * speed);
    this.advanceWeather(dt * speed);
    if (this._simClock - (this._lastPoliticsDay || 0) > 4) {
      this._lastPoliticsDay = this._simClock;
      politicsTick(this, 4);
      nemesisTick(this);
    }
    const dayFraction = this.time.totalDays - prevDay;
    for (const port of Object.values(this.ports)) portTick(port, dt * speed, this);
    this.ai.update(dt * speed);
    questTick(this, dt * speed);
    refreshBoard(this);
    this.updateShips(dt * speed);
    if (dayFraction > 0 || this._crewAccum == null) {
      this._crewAccum = (this._crewAccum || 0) + dayFraction + Math.min(0.25, dt * speed / TIME.secondsPerDay);
      if (this._crewAccum >= 1) {
        const days = Math.floor(this._crewAccum);
        this._crewAccum -= days;
        const crewEvents = crewTick(this, days);
        for (const ev of crewEvents) if (ev.type === 'mutiny') this.events.emit('mutiny', { ship: this.ship });
        tradeRouteTick(this, days);
      }
    }
    this.checkAging();
    this.events.emit('tick', { dt: dt * speed });
  }

  advanceClock(dt) {
    const t = this.time;
    t.hour += (dt / TIME.secondsPerDay) * 24;
    while (t.hour >= 24) {
      t.hour -= 24;
      t.day += 1;
      t.totalDays += 1;
      if (t.day > 360) { t.day = 1; t.year += 1; this.onNewYear(); }
      if (t.totalDays % 1 === 0) this.events.emit('day', { day: t.day, year: t.year });
    }
  }

  onNewYear() {
    this.events.emit('newYear', { year: this.time.year });
    pushLog(this, `The year ${this.time.year} dawns. You are ${this.player.age}.`);
  }

  advanceWeather(dt) {
    const w = this.weather;
    const r = this.rng;
    // Trade winds drift slowly; storms build and pass in fronts.
    w.windDir += Math.sin(this.time.totalDays * 0.05 + w.windDir) * 0.004 * dt + r.gauss(0, 0.002) * dt;
    const seasonal = Math.sin((this.time.day / 360) * Math.PI * 2 + 1.2);
    const targetSpeed = clamp(12 + seasonal * 4 + Math.sin(this._simClock * 0.01) * 3, 2, 30);
    w.windSpeed = lerp(w.windSpeed, targetSpeed, clamp(dt * 0.02, 0, 1));
    w.frontTimer -= dt;
    if (w.frontTimer <= 0) {
      const roll = r.next();
      w.frontTimer = r.float(900, 2400);
      if (roll < 0.22) {
        w.storm = clamp(r.float(0.55, 1), 0, 1);
        w.cloud = Math.max(w.cloud, 0.85);
        this.events.emit('storm', { intensity: w.storm });
        pushLog(this, 'A storm front gathers on the horizon.', 'weather');
      } else if (roll < 0.5) {
        w.cloud = clamp(r.float(0.4, 0.85), 0, 1);
      }
    }
    if (w.storm > 0) {
      w.storm = Math.max(0, w.storm - dt * 0.0015);
      w.rain = clamp(w.storm * 1.2 + r.float(-0.1, 0.1), 0, 1);
      w.lightning = r.next() < dt * 0.02 * w.storm ? 1 : Math.max(0, w.lightning - dt * 0.8);
      if (r.next() < dt * 0.01 * w.storm) this.events.emit('lightning', {});
    } else {
      w.rain = Math.max(0, w.rain - dt * 0.05);
      w.cloud = lerp(w.cloud, 0.22, clamp(dt * 0.004, 0, 1));
    }
    w.visibility = clamp(1 - w.storm * 0.55 - w.rain * 0.25, 0.25, 1);
    w.season = ['dry', 'wet', 'hurricane', 'dry'][Math.floor(((this.time.day - 1) / 90) % 4)] || 'dry';
  }

  isNight() { return this.time.hour < 6 || this.time.hour >= 19; }

  sunElevation() {
    const h = this.time.hour;
    return Math.sin(((h - 6) / 12) * Math.PI);
  }

  checkAging() {
    const total = this.time.totalDays;
    if (total - (this._lastAgingDay || 0) >= 1) {
      const days = total - (this._lastAgingDay || 0);
      this._lastAgingDay = total;
      const aged = ageTick(this, days);
      if (aged) this.events.emit('aged', { age: this.player.age });
    }
  }

  updateShips(dt) {
    // Non-AI-owned transient ships (special missions) are handled by AIDirector.
    for (const e of this.entities) {
      if (!e.alive) continue;
      if (e.special || ['immigrant', 'troops', 'governor', 'war_declaration', 'pirate'].includes(e.kind)) {
        if (e.spawnedDay != null && this.time.totalDays - e.spawnedDay > 6) { e.alive = false; continue; }
        this.advanceSpecial(e, dt);
      }
    }
    // Keep the entity list bounded over long sessions.
    this.entities = this.entities.filter((e) => e.alive);
  }

  advanceSpecial(e, dt) {
    if (!e.goalPort) return;
    const dest = this.ports[e.goalPort];
    if (!dest) return;
    const target = portPosition(dest);
    const dx = target.x - e.x, dz = target.z - e.z;
    const d = Math.hypot(dx, dz);
    if (d < 60) {
      this.applySpecialArrival(e);
      e.alive = false;
      return;
    }
    const speed = 26;
    e.x += (dx / d) * speed * dt;
    e.z += (dz / d) * speed * dt;
    e.heading = Math.atan2(dx, dz);
  }

  applySpecialArrival(e) {
    const port = this.ports[e.goalPort];
    if (!port) return;
    switch (e.kind) {
      case 'immigrant':
        port.wealth = Math.min(4, port.wealth + 1);
        port.population = (port.population || 0) + 40;
        this.events.emit('worldEvent', { text: `Immigrants have landed at ${port.name}. Its wealth rises.` });
        break;
      case 'troops':
        port.defense = Math.min(4, port.defense + 1);
        port.garrison = Math.round(port.garrison * 1.25);
        this.events.emit('worldEvent', { text: `Troop transports have reinforced ${port.name}.` });
        break;
      case 'governor':
        port.wealth = Math.min(4, port.wealth + 1);
        port.unrest = Math.max(0, port.unrest - 0.2);
        this.events.emit('worldEvent', { text: `A new governor takes office at ${port.name}. The town prospers.` });
        break;
      case 'war_declaration':
        this.events.emit('worldEvent', { text: `War is declared in ${port.name}!` });
        break;
      case 'pirate':
        port.wealthF = Math.max(1, port.wealthF - 0.5);
        port.wealth = Math.round(port.wealthF);
        port.defense = Math.max(1, port.defense - 1);
        port.garrison = Math.max(8, port.garrison - 20);
        port.unrest = Math.min(1, port.unrest + 0.25);
        this.events.emit('worldEvent', { text: `Pirates have raided ${port.name}. Its wealth and defences are reduced.` });
        break;
      default: break;
    }
    e.arrived = true;
  }

  // ---- Ports & travel ----
  port(id) { return this.ports[id]; }
  nearestPort(x, z, maxDist = Infinity) {
    let best = null, bd = maxDist;
    for (const p of Object.values(this.ports)) {
      const pos = portPosition(p);
      const d = Math.hypot(pos.x - x, pos.z - z);
      if (d < bd) { bd = d; best = p; }
    }
    return best ? { port: best, dist: bd } : null;
  }

  reputation(nation) {
    if (!nation || nation === 'Pirate' || nation === 'Native') return 0;
    return this.politics.reputations[nation] ?? 0;
  }

  isHostile(nation, target = 'England') {
    if (!nation || nation === 'Pirate' || nation === 'Native') return nation === 'Pirate';
    return factionsAtWar(this, nation, target);
  }

  addReputation(nation, delta) {
    if (!nation) return;
    this.politics.reputations[nation] = clamp((this.politics.reputations[nation] ?? 0) + delta, -100, 100);
    this.events.emit('reputation', { nation, value: this.politics.reputations[nation] });
  }

  awardFame(amount, reason) { return addFame(this, amount, reason); }

  log(text, kind) { return pushLog(this, text, kind); }

  // ---- Combat helpers ----
  removeEntity(id) {
    const e = this.entities.find((x) => x.id === id);
    if (e) { e.alive = false; e.sunk = true; }
    this.entities = this.entities.filter((x) => x.id !== id);
  }

  spawnEntity(opts) {
    const e = { id: this.nextEntityId++, alive: true, ...opts };
    this.entities.push(e);
    return e;
  }

  // ---- Derived player state ----
  get modifiers() { return derivedStats(this.player, this.ship); }

  // ---- Persistence ----
  serialize() {
    return structuredClone({
      version: SAVE_VERSION,
      seed: this.seed,
      eraId: this.eraId,
      difficulty: this.difficulty,
      time: this.time,
      weather: this.weather,
      player: this.player,
      ports: this.ports,
      politics: this.politics,
      entities: this.entities.filter((e) => e.alive),
      nextEntityId: this.nextEntityId,
      quests: this.quests,
      nemesisState: this.nemesisState,
      treasureState: this.treasureState,
      cityState: this.cityState,
      fragmentState: this.fragmentState,
      flags: this.flags,
      dynasty: this.dynasty,
      relations: this.relations,
      story: this.story,
      ship: this.ship,
      fleet: this.fleet,
      stats: this.stats,
      tradeRoutes: this.tradeRoutes || [],
      _wageClock: this._wageClock || 0,
      _lastAgingDay: this._lastAgingDay,
      _lastPoliticsDay: this._lastPoliticsDay,
    });
  }

  static deserialize(data) {
    const w = Object.create(World.prototype);
    Object.assign(w, {
      version: SAVE_VERSION, seed: data.seed, eraId: data.eraId, difficulty: data.difficulty || 'normal',
      era: ERA_BY_ID.get(data.eraId) || ERAS[ERAS.length - 1],
      events: new EventBus(),
      rng: new RNG(data.seed, 'world'),
      time: data.time, weather: data.weather, player: data.player,
      ports: data.ports, politics: data.politics,
      entities: data.entities || [], nextEntityId: data.nextEntityId || 1,
      quests: data.quests, nemesisState: data.nemesisState, treasureState: data.treasureState,
      cityState: data.cityState, fragmentState: data.fragmentState, flags: data.flags,
      dynasty: data.dynasty, relations: data.relations, story: data.story || { chapter: 0, lastNemesisDay: 0 },
      ship: data.ship, fleet: data.fleet || [], stats: data.stats || { ticks: 0 },
      tradeRoutes: data.tradeRoutes || [], _wageClock: data._wageClock || 0, difficultyData: DIFFICULTY[data.difficulty || 'normal'],
      playerPos: null,
      _lastAgingDay: data._lastAgingDay || 0, _lastPoliticsDay: data._lastPoliticsDay || 0,
      _simClock: 0,
    });
    w.ai = new AIDirector(w);
    w.quests.maps = w.quests.maps || [];
    // Normalise arms/equipment on older saves (keeping legacy data usable).
    if (w.player) {
      if (!w.player.items || Array.isArray(w.player.items) || typeof w.player.items !== 'object') w.player.items = {};
      w.player.equipped = { weapon: null, firearm: null, disguise: null, instrument: null, ...(w.player.equipped || {}) };
      w.player.discoveredWeapons = Array.from(new Set([...(w.player.discoveredWeapons || []), ...Object.keys(w.player.items)]));
      w.player.weaponsFound = w.player.weaponsFound || 0;
      if (!w.player.equipped.weapon && w.player.items.cutlass) w.player.equipped.weapon = 'cutlass';
      if (!w.player.equipped.firearm && w.player.items.flintlock_pistol) w.player.equipped.firearm = 'flintlock_pistol';
    }
    // Rehydrate static references so ports keep their geography after mods/saves.
    for (const [id, p] of Object.entries(w.ports)) {
      const base = PORT_BY_ID.get(id);
      if (base) Object.assign(p, { lat: base.lat, lon: base.lon, coords: base.coords, style: base.style, type: base.type, island: base.island, tagline: base.tagline, specialty: base.specialty, size: base.size });
    }
    return w;
  }
}

export function createShipInstance(cls, world) {
  const mods = world?.modifiers || {};
  const crewCap = Math.round(cls.maxCrew * (1 + (mods.crewCap || 0)));
  return {
    id: `ship_${Math.floor((world?.rng?.next?.() ?? Math.random()) * 1e9)}`,
    classId: cls.id,
    name: `${cls.name}${cls.id === 'sloop' ? ' \u2014 Resolute' : ''}`,
    hull: cls.hull, hullMax: cls.hull,
    sails: 1, sailsMax: 1,
    crew: Math.min(crewCap, Math.round(cls.maxCrew * 0.5)),
    crewMax: crewCap,
    food: 20, morale: 70, powder: 30, shot: 40,
    cargo: {}, costBasis: {}, upgrades: [], specialists: {},
    gold: 0, prizeCrew: 0,
    sailState: 2, // 0 furled, 1 fighting sail, 2 full
    reload: 0, fire: 0, flooding: 0,
  };
}

export function portPosition(port) {
  return { x: WORLD.lonToX(port.lon), z: WORLD.latToZ(port.lat) };
}

export function entityPosition(e) { return { x: e.x, z: e.z }; }

export function worldTimeString(world) {
  const h = Math.floor(world.time.hour);
  const m = Math.floor((world.time.hour - h) * 60);
  const phase = h < 5 ? 'Night' : h < 8 ? 'Dawn' : h < 18 ? 'Day' : h < 21 ? 'Dusk' : 'Night';
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} ${phase}`;
}

export function serializableShip(ship) { return JSON.parse(JSON.stringify(ship)); }

export { salvageShip };
