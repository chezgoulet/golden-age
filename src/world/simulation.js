// Living-world simulation: politics, AI shipping, port capture, special ships
// (immigrants, troop transports, raiders, governors, war declarations) and
// dynamic quest generation. Runs on game time, independent of the player.
import { RNG, clamp } from '../core/rng.js';
import { bus } from '../core/events.js';
import { bestSale, priceOf } from './economy.js';

const NATIONS = ['England', 'France', 'Spain', 'Netherlands'];
const SHIP_NAMES = ['Providence', 'Lucky Dice', 'Santa Rosa', 'Le Soleil', 'De Vergulde Draeck', 'Sea Witch', 'Morning Star',
  'Black Dog', 'Fair Helen', 'Amsterdam', 'Revenge', 'Content', 'Dolphin', 'Swallow', 'Pearl', 'Tiger', 'Lion', 'Cormorant'];

export class Simulation {
  constructor(world) {
    this.world = world;
    this.acc = 0;
    this.rng = new RNG(world.seed, 'sim');
    this.questRng = new RNG(world.seed, 'quests');
    this.lastHour = -1;
    this.lastDay = -1;
    this.shipSeq = 1;
  }
  spawnShip(kind, opts = {}) {
    const w = this.world;
    const rng = this.rng;
    const ports = Object.values(w.ports).filter((p) => p.type === 'port' || p.type === 'haven');
    const from = opts.port || rng.pick(ports);
    const to = opts.targetPort || rng.pick(ports.filter((p) => p.id !== from.id));
    const shipDefs = w.shipDefs;
    let shipId = opts.shipId;
    if (!shipId) {
      if (kind === 'merchant') shipId = rng.pick(['merchantman', 'fluyt', 'barque', 'brigantine', 'caravel', 'sloop']);
      else if (kind === 'warship') shipId = rng.pick(['frigate', 'brig', 'corvette', 'snow', 'privateer', 'heavy_frigate']);
      else if (kind === 'pirate') shipId = rng.pick(['sloop', 'schooner', 'brigantine', 'brig', 'schooner_raider']);
      else shipId = opts.shipId || 'sloop';
    }
    const def = shipDefs[shipId] || shipDefs.sloop;
    const nation = opts.nation || (kind === 'pirate' ? 'Pirate' : from.nation);
    const id = `ai_${this.shipSeq++}`;
    const ship = {
      id, kind, shipId, name: opts.name || `${SHIP_NAMES[Math.floor(rng.next() * SHIP_NAMES.length)]}`,
      captain: opts.captain || this._captainName(nation, rng), nation,
      x: from.coords.x + (rng.next() - 0.5) * 0.06,
      z: from.coords.z + (rng.next() - 0.5) * 0.06,
      heading: rng.next() * Math.PI * 2, speed: 0, state: kind === 'merchant' ? 'trade' : kind === 'pirate' ? 'hunt' : 'patrol',
      fromPort: from.id, targetPort: to.id, targetX: to.coords.x, targetZ: to.coords.z,
      hull: def.hull, hullMax: def.hull, crew: Math.round(def.maxCrew * (0.6 + rng.next() * 0.3)),
      crewMax: def.maxCrew, cargo: this._randomCargo(w, rng), gold: Math.round(200 + rng.next() * 1400 * (1 + from.wealth * 0.2)),
      specialType: opts.specialType || null, bounty: opts.bounty || 0, mission: opts.mission || null,
      hullDef: shipId, aggro: 0, lastSeen: 0, alive: true, strength: opts.strength || 1,
      diplomatic: opts.diplomatic || null, arrived: false,
    };
    if (opts.x != null) { ship.x = opts.x; ship.z = opts.z; }
    w.aiShips.push(ship);
    bus.emit('ship:spawn', { ship });
    return ship;
  }
  _captainName(nation, rng) {
    const first = ['Álvaro', 'Jean', 'William', 'Pieter', 'Diego', 'Henri', 'Thomas', 'Jan', 'Rodrigo', 'Étienne', 'Edward', 'Cornelis'];
    const last = ['de Silva', 'Lefèvre', 'Hawkins', 'van Hout', 'Cortés', 'du Mer', 'Blackwood', 'Janszoon', 'Vega', 'Moreau', 'Blythe', 'de Ruyter'];
    return `${rng.pick(first)} ${rng.pick(last)}`;
  }
  _randomCargo(w, rng) {
    const cargo = {};
    const goods = ['rum', 'sugar', 'tobacco', 'cocoa', 'coffee', 'spices', 'cloth', 'hides'];
    const n = 1 + Math.floor(rng.next() * 3);
    for (let i = 0; i < n; i++) {
      const g = rng.pick(goods);
      cargo[g] = (cargo[g] || 0) + Math.round(5 + rng.next() * 35);
    }
    return cargo;
  }
  ensurePopulation(target = 46) {
    const w = this.world;
    if (!w.aiShips) w.aiShips = [];
    let attempts = 0;
    while (w.aiShips.filter((s) => s.alive).length < target && attempts++ < 200) {
      const roll = this.rng.next();
      const kind = roll < 0.52 ? 'merchant' : roll < 0.82 ? 'warship' : 'pirate';
      this.spawnShip(kind);
    }
    // A handful of special ships so the simulation is visibly alive
    if (!w.aiShips.some((s) => s.specialType && s.alive)) {
      this.spawnShip('special', { specialType: 'immigrant', shipId: 'merchantman' });
      this.spawnShip('special', { specialType: 'troopship', shipId: 'brig' });
      this.spawnShip('special', { specialType: 'governor', shipId: 'sloop' });
      this.spawnShip('special', { specialType: 'pirate_raider', shipId: 'schooner', nation: 'Pirate' });
      this.spawnShip('special', { specialType: 'war_declaration', shipId: 'corvette' });
    }
  }
  tick(dtGameSeconds) {
    const w = this.world;
    this.acc += dtGameSeconds;
    const STEP = 20; // simulate in 20 game-second steps
    let guard = 0;
    while (this.acc >= STEP && guard++ < 500) {
      this.acc -= STEP;
      this.step(STEP);
    }
  }
  step(dt) {
    const w = this.world;
    if (!w.aiShips) w.aiShips = [];
    const days = dt / 86400;
    for (const ship of w.aiShips) {
      if (!ship.alive) continue;
      this._moveShip(ship, dt);
      this._aiThink(ship, days);
    }
    // Remove long-dead / despawned
    if (w.aiShips.length > 120) w.aiShips = w.aiShips.filter((s) => s.alive).slice(0, 100);
    const hour = Math.floor(w.clock.t / 3600);
    if (hour !== this.lastHour) {
      this.lastHour = hour;
      this._hourly();
    }
    const day = Math.floor(w.clock.t / 86400);
    if (day !== this.lastDay) {
      this.lastDay = day;
      this._daily(days);
    }
  }
  _moveShip(ship, dt) {
    const w = this.world;
    if (ship.kind === 'escort') {
      const ps = w.playerShip;
      if (ps) {
        const dx = ps.x - ship.x, dz = ps.z - ship.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.16) {
          const speedKts = 10;
          const kmPerSec = speedKts * 0.000514 * 3.4 / 240;
          ship.x += (dx / d) * kmPerSec * dt;
          ship.z += (dz / d) * kmPerSec * dt;
          ship.heading = Math.atan2(dx, -dz);
        }
        ship.speed = 10;
      }
      return;
    }
    if (ship.state === 'hunt' && (!ship.targetPort || !w.ports[ship.targetPort])) {
      const ps = w.playerShip;
      if (ps) {
        const dx = ps.x - ship.x, dz = ps.z - ship.z;
        const d = Math.hypot(dx, dz) || 1;
        const speedKts = (w.shipDefs[ship.shipId]?.speed || 8) * 0.6;
        const kmPerSec = speedKts * 0.000514 * 3.4 / 240;
        ship.x += (dx / d) * kmPerSec * dt;
        ship.z += (dz / d) * kmPerSec * dt;
        ship.heading = Math.atan2(dx, -dz);
        ship.speed = speedKts;
      }
      return;
    }
    const target = w.ports[ship.targetPort];
    if (!target) { ship.targetPort = Object.keys(w.ports)[0]; return; }
    const dx = target.coords.x - ship.x, dz = target.coords.z - ship.z;
    const dist = Math.hypot(dx, dz);
    const desired = Math.atan2(dx, -dz);
    let diff = desired - ship.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    ship.heading += clamp(diff, -0.05, 0.05) * (dt / 10);
    const def = w.shipDefs[ship.shipId] || w.shipDefs.sloop;
    const windFactor = 0.5 + 0.5 * Math.max(0, Math.cos(ship.heading - (w.climate.windRad + Math.PI)));
    const speedKts = def.speed * 0.55 * windFactor * (ship.state === 'flee' ? 1.15 : 1);
    ship.speed = speedKts;
    // World units are kilometres; 1 knot ≈ 0.000514 km/s. Apply a nav compression
    // factor so AI shipping visibly traverses the map.
    const kmPerSec = speedKts * 0.000514 * 3.4 / 240;
    const step = kmPerSec * dt;
    ship.x += (dx / dist) * step;
    ship.z += (dz / dist) * step;
    if (dist < 0.06) this._arrive(ship, target);
  }
  _arrive(ship, port) {
    const w = this.world;
    const rng = this.rng;
    ship.arrived = true;
    if (ship.kind === 'merchant') {
      // Sell cargo, affecting local prices
      for (const [good, qty] of Object.entries(ship.cargo)) {
        const m = w.markets[port.id]?.[good];
        if (m) { m.stock += qty; m.demand = clamp(m.demand - 0.03, 0.4, 2.4); }
      }
      ship.gold += Math.round(100 + rng.next() * 500);
      // Buy a new cargo
      const goods = Object.keys(w.markets[port.id] || {});
      ship.cargo = {};
      if (goods.length) {
        const g = rng.pick(goods);
        ship.cargo[g] = 10 + Math.floor(rng.next() * 40);
      }
      const candidates = Object.values(w.ports).filter((p) => p.id !== port.id && (p.type === 'port' || p.type === 'haven'));
      const dest = rng.weighted(candidates, (p) => p.wealth + (p.nation !== port.nation ? 1 : 0));
      ship.targetPort = dest.id; ship.fromPort = port.id;
    } else if (ship.specialType === 'pirate_raider') {
      port.defense = Math.max(1, port.defense - 1);
      if (rng.next() < 0.6) port.wealth = Math.max(1, port.wealth - 1);
      port.lastRaid = w.clock.label;
      bus.emit('sim:raid', { port, ship });
      this.world.logEvent?.(`Pirates raid ${port.name}. Defense falls to ${port.defense}.`, 'bad');
      ship.alive = false;
      return;
    } else if (ship.specialType === 'immigrant') {
      port.wealth = Math.min(4, port.wealth + 1);
      this.world.logEvent?.(`Immigrant ships reach ${port.name}. Its wealth rises to ${port.wealth}.`, 'good');
      bus.emit('sim:immigrant', { port });
      ship.alive = false; return;
    } else if (ship.specialType === 'troopship') {
      port.defense = Math.min(4, port.defense + 1);
      this.world.logEvent?.(`Troop transports reinforce ${port.name}. Its defenses rise to ${port.defense}.`, 'warn');
      bus.emit('sim:troops', { port });
      ship.alive = false; return;
    } else if (ship.specialType === 'governor') {
      port.wealth = Math.min(4, port.wealth + 1);
      port.governor = this._captainName(port.nation, this.rng);
      this.world.logEvent?.(`A new governor arrives at ${port.name}.`, 'good');
      bus.emit('sim:governor', { port });
      ship.alive = false; return;
    } else if (ship.specialType === 'war_declaration') {
      const a = ship.nation, b = rng.pick(NATIONS.filter((n) => n !== a));
      this.world.declareWar(a, b);
      ship.alive = false; return;
    }
    // Warship: may capture the port
    if (ship.kind === 'warship' && port.nation !== ship.nation && port.type === 'port') {
      const hostile = this.world.atWar(ship.nation, port.nation);
      const strength = ship.crew * 0.6 + (w.shipDefs[ship.shipId]?.maxGuns || 0) * 2;
      const defense = port.garrison * 0.8 + port.defense * 40 + (port.fortLevel || 0) * 22;
      if (hostile && strength > defense * (0.75 + rng.next() * 0.6)) {
        this.capturePort(port, ship.nation, ship.captain);
      }
    }
    // pick next destination
    if (ship.state !== 'flee' && ship.kind !== 'warship') {
      const candidates = Object.values(w.ports).filter((p) => p.id !== port.id && (p.type === 'port' || p.type === 'haven'));
      const dest = rng.weighted(candidates, (p) => p.wealth);
      ship.targetPort = dest.id;
    } else if (ship.kind === 'warship') {
      const enemies = Object.values(w.ports).filter((p) => p.nation !== ship.nation && w.atWar(ship.nation, p.nation));
      if (enemies.length && rng.next() < 0.5) ship.targetPort = rng.pick(enemies).id;
      else ship.targetPort = rng.pick(Object.values(w.ports)).id;
    }
    ship.arrived = false;
  }
  capturePort(port, nation, captain) {
    const old = port.nation;
    port.nation = nation;
    port.wealth = Math.max(1, port.wealth - 1);
    port.defense = Math.max(1, port.defense - 1);
    port.garrison = Math.round(port.garrison * 0.6);
    port.capturedBy = captain;
    port.capturedFrom = old;
    this.world.logEvent?.(`${port.name} falls to ${nation} forces under ${captain}!`, 'bad');
    bus.emit('sim:capture', { port, oldNation: old, newNation: nation });
    if (this.world.player?.lastPort === port.id) this.world.player.lastPort = null;
  }
  _aiThink(ship, days) {
    const w = this.world;
    const player = w.player;
    const distToPlayer = Math.hypot(ship.x - w.playerShip.x, ship.z - w.playerShip.z);
    if (ship.kind === 'escort') return;
    // Flee when badly damaged
    if (ship.hull < ship.hullMax * 0.28 && ship.state !== 'flee') {
      ship.state = 'flee';
      const retreat = Object.values(w.ports).filter((p) => p.type === 'port')
        .sort((a, b) => Math.hypot(a.coords.x - ship.x, a.coords.z - ship.z) - Math.hypot(b.coords.x - ship.x, b.coords.z - ship.z))[0];
      if (retreat) ship.targetPort = retreat.id;
    }
    // Pirates and hostile warships hunt the player when close and strong enough
    if (distToPlayer < 1.4 && player && (ship.kind === 'pirate' || (ship.kind === 'warship' && w.atWar(ship.nation, player.nation)))) {
      const playerStrength = w.playerFleetStrength?.() || 1;
      const myStrength = (ship.crew / 60) * ((w.shipDefs[ship.shipId]?.maxGuns || 6) / 12);
      ship.aggro += 0.01;
      if (myStrength > playerStrength * 0.6 || ship.kind === 'pirate') {
        ship.state = 'hunt';
        ship.targetX = w.playerShip.x; ship.targetZ = w.playerShip.z;
        ship.targetPort = null;
        // steer toward player
        const dx = w.playerShip.x - ship.x, dz = w.playerShip.z - ship.z;
        const desired = Math.atan2(dx, -dz);
        let diff = desired - ship.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        ship.heading += clamp(diff, -0.06, 0.06);
        const kmPerSec = (w.shipDefs[ship.shipId]?.speed || 8) * 0.000514 * 3.4 / 240;
        ship.x += Math.sin(ship.heading) * kmPerSec * 20;
        ship.z += -Math.cos(ship.heading) * kmPerSec * 20;
        return;
      }
    }
    if (ship.state === 'hunt' && distToPlayer > 1.8) {
      ship.state = 'trade';
      const p = Object.values(w.ports).filter((p) => p.type === 'port');
      ship.targetPort = (p[Math.floor(this.rng.next() * p.length)] || p[0]).id;
    }
    // Merchant decisions occasionally re-route to the best market
    if (ship.kind === 'merchant' && this.rng.next() < 0.0015) {
      let best = null;
      for (const [good, qty] of Object.entries(ship.cargo)) {
        const sale = bestSale(w, ship.fromPort, good);
        if (sale && (!best || sale.score > best.score)) best = sale;
      }
      if (best) ship.targetPort = best.id;
    }
  }
  _hourly() {
    const w = this.world;
    // AI shipping replacement
    const alive = w.aiShips.filter((s) => s.alive).length;
    if (alive < 40 && this.rng.next() < 0.4) {
      const roll = this.rng.next();
      this.spawnShip(roll < 0.55 ? 'merchant' : roll < 0.83 ? 'warship' : 'pirate');
    }
    // Special ship spawns
    if (this.rng.next() < 0.03) {
      const types = ['immigrant', 'troopship', 'governor', 'pirate_raider', 'war_declaration'];
      const t = this.rng.pick(types);
      this.spawnShip('special', { specialType: t, shipId: t === 'pirate_raider' ? 'schooner_raider' : t === 'troopship' ? 'brig' : 'merchantman', nation: t === 'war_declaration' ? this.rng.pick(NATIONS) : undefined });
      w.logEvent?.(`A ${t.replace('_', ' ')} sails from ${w.ports[this.rng.pick(Object.keys(w.ports))]?.name || 'port'}.`, 'warn');
    }
    // Nemesis ships hunt the player
    for (const nem of w.nemeses || []) {
      if (!nem.defeated && this.rng.next() < 0.06) {
        const existing = w.aiShips.find((s) => s.alive && s.nemesisId === nem.id);
        if (!existing) {
          const home = w.ports[nem.port] || Object.values(w.ports)[0];
          const ship = this.spawnShip('warship', { shipId: nem.flagship, nation: nem.nation, name: nem.flagshipName, captain: nem.name, port: home });
          ship.nemesisId = nem.id;
          ship.strength = nem.strength;
          ship.state = 'hunt';
          ship.targetPort = null;
          ship.gold = nem.gold;
          ship.bounty = nem.fame * 100;
        }
      }
    }
    // Port recovery
    for (const p of Object.values(w.ports)) {
      if (p.wealth < 4 && this.rng.next() < 0.012) p.wealth++;
      if (p.defense < 4 && this.rng.next() < 0.01) p.defense++;
      if (p.famine && this.rng.next() < 0.05) p.famine = Math.max(0, p.famine - 1);
      if (p.unrest) p.unrest = Math.max(0, p.unrest - 0.1);
    }
  }
  _daily(days) {
    const w = this.world;
    // Diplomacy
    w.politics.relations = w.politics.relations || {};
    for (const a of NATIONS) {
      w.politics.relations[a] = w.politics.relations[a] || {};
      for (const b of NATIONS) {
        if (a === b) continue;
        const cur = w.politics.relations[a][b] ?? 0;
        const atWar = w.atWar(a, b);
        let delta = (this.rng.next() - 0.52) * 2.2;
        if (atWar) delta += 0.35; // wars tend to grind toward peace
        w.politics.relations[a][b] = clamp(cur + delta, -100, 100);
        w.politics.relations[b][a] = w.politics.relations[a][b];
      }
    }
    // War / peace
    for (let i = 0; i < NATIONS.length; i++) {
      for (let j = i + 1; j < NATIONS.length; j++) {
        const a = NATIONS[i], b = NATIONS[j];
        const rel = w.politics.relations[a][b];
        if (w.atWar(a, b)) {
          if (rel > 22 && this.rng.next() < 0.08) w.makePeace(a, b);
        } else if (rel < -48 && this.rng.next() < 0.09) w.declareWar(a, b);
      }
    }
    // Ports may revolt or flip without a ship arriving
    for (const p of Object.values(w.ports)) {
      if (p.type !== 'port') continue;
      if (w.atWar(p.nation, p.nation) || p.unrest > 0.8) continue;
      if (this.rng.next() < 0.002) {
        const candidates = NATIONS.filter((n) => n !== p.nation && w.atWar(n, p.nation));
        if (candidates.length) {
          const n = this.rng.pick(candidates);
          this.capturePort(p, n, 'local uprising');
        }
      }
    }
    // Economy and crew
    w.tickEconomy?.(Math.max(0.2, days));
    w.tickCrew?.(Math.max(0.2, days));
    // Generate new quests
    w.quests?.refreshOffers?.(this.questRng);
    // Aging / health
    w.ageTick?.(days);
    w.simDay = (w.simDay || 0) + 1;
  }
  serialize() { return { acc: this.acc, shipSeq: this.shipSeq, lastHour: this.lastHour, lastDay: this.lastDay }; }
  load(d) { Object.assign(this, d); }
}
