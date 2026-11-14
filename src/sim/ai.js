// Utility-based AI for every ship on the sea. Each captain scores the options
// available right now — trade, raid, hunt, escort, flee, patrol — from its own
// strength, nation politics, the player's reputation and the weather, then
// pursues the best. Ships physically traverse the world and change port stats.
import { clamp } from '../core/rng.js';
import { AI, NATIONS } from './config.js';
import { SHIP_BY_ID, NEMESES, NEMESIS_BY_ID, LEGENDS, PORTS } from './content.js';
import { portPosition } from './world.js';
import { factionsAtWar } from './politics.js';

const KIND_CLASS = {
  merchant: ['fluyt', 'merchantman', 'barque', 'pinnace', 'hoy'],
  navy: ['frigate', 'corvette', 'brig', 'ship_of_the_line', 'privateer'],
  pirate: ['schooner', 'brigantine', 'sloop', 'xebec'],
  smuggler: ['lugger', 'bermuda_sloop', 'cutter'],
};

const NAMES = ['Sea Sprite', 'Morning Star', 'Gilded Drake', 'Le Soleil', 'Santa Ana', 'De Vergulde Draeck',
  'Black Tern', 'Wandering Gull', 'Lucky Martha', 'San Cristóbal', 'Revenge', 'Nuestra Señora',
  'Fair Wind', 'Cormorant', 'Kestrel', 'Sea Wolf', 'Pearl Diver', 'Crown and Anchor'];

export class AIDirector {
  constructor(world) {
    this.world = world;
    this.spawnClock = 0;
    this.thinkClock = 0;
    this.encounterCooldown = 0;
  }

  update(dt) {
    const w = this.world;
    this.spawnClock += dt;
    this.thinkClock += dt;
    this.encounterCooldown = Math.max(0, (this.encounterCooldown || 0) - dt);
    const player = w.ship ? w.playerPos || { x: 0, z: 0 } : null;

    // Spawn ambient shipping around the player, capped.
    const ambient = w.entities.filter((e) => e.alive && !e.special && e.kind !== 'nemesis');
    if (this.spawnClock > 12 && ambient.length < Math.min(AI.maxShips, 18) && player) {
      this.spawnClock = 0;
      this.spawnAmbient(player);
    }

    // Periodic decisions (staggered to spread cost).
    if (this.thinkClock > AI.thinkInterval) {
      this.thinkClock = 0;
      for (const e of w.entities) {
        if (e.alive && !e.special && e.kind !== 'nemesis') this.decide(e);
      }
      this.updateNemeses();
    }

    for (const e of w.entities) {
      if (!e.alive) continue;
      if (e.special) continue; // world.advanceSpecial owns special traffic
      if (e.kind === 'nemesis') { this.moveHunter(e, dt); continue; }
      this.move(e, dt);
    }

    // Cull far ships.
    if (player) {
      w.entities = w.entities.filter((e) => e.alive && (!e.special && e.kind !== 'nemesis'
        ? Math.hypot(e.x - player.x, e.z - player.z) < AI.despawnRadius || e.engaged
        : true));
    }
  }

  spawnAmbient(player) {
    const w = this.world;
    const r = w.rng;
    const roll = r.next();
    let kind;
    if (roll < 0.46) kind = 'merchant';
    else if (roll < 0.68) kind = 'navy';
    else if (roll < 0.84) kind = 'pirate';
    else kind = 'smuggler';
    // Pick a nation weighted by nearby ports.
    const nearby = w.nearestPort(player.x, player.z, 900);
    const nation = kind === 'pirate' ? 'Pirate'
      : nearby ? nearby.port.nation
        : NATIONS[Math.floor(r.next() * 4)];
    const angle = r.float(0, Math.PI * 2);
    const dist = r.float(450, 1100);
    const x = clamp(player.x + Math.cos(angle) * dist, 60, 4140);
    const z = clamp(player.z + Math.sin(angle) * dist, 60, 2740);
    return this.spawnShip({ kind, nation, x, z });
  }

  spawnShip({ kind = 'merchant', nation = 'Spain', x, z, classId = null, name = null, goalPort = null, valuable = null }) {
    const w = this.world;
    const r = w.rng;
    const list = KIND_CLASS[kind] || KIND_CLASS.merchant;
    const cls = SHIP_BY_ID.get(classId || list[Math.floor(r.next() * list.length)]) || SHIP_BY_ID.get('fluyt');
    const crewCap = cls.maxCrew;
    const goal = goalPort || this.pickPort(nation, x, z)?.id;
    const e = w.spawnEntity({
      kind, nation, shipClass: cls.id, name: name || `${NAMES[Math.floor(r.next() * NAMES.length)]}`,
      x, z, heading: r.float(0, Math.PI * 2),
      hull: cls.hull, hullMax: cls.hull,
      sails: 1, crew: Math.max(8, Math.round(crewCap * r.float(0.45, 0.85))), crewMax: crewCap,
      cargo: this.randomCargo(kind, r),
      valuable: valuable ?? Math.round(cls.price * r.float(0.06, 0.22)),
      gold: Math.round(cls.price * r.float(0.08, 0.3)),
      goalPort: goal, homePort: goal,
      speed: cls.speed * 0.9,
      ai: { mode: kind === 'merchant' || kind === 'smuggler' ? 'trade' : kind === 'navy' ? 'patrol' : 'raid', timer: r.float(5, 30) },
      engaged: false,
    });
    return e;
  }

  randomCargo(kind, r) {
    const pool = kind === 'merchant' ? ['sugar', 'tobacco', 'cocoa', 'coffee', 'spices', 'hides', 'silver']
      : kind === 'smuggler' ? ['rum', 'guns', 'spices', 'cloth']
        : kind === 'pirate' ? ['rum', 'jewels', 'sugar', 'silver']
          : ['food', 'powder', 'cannons'];
    const good = pool[Math.floor(r.next() * pool.length)];
    return { [good]: Math.floor(r.float(8, 45)) };
  }

  pickPort(nation, x, z) {
    const w = this.world;
    const list = Object.values(w.ports).filter((p) => p.isPort && (nation === 'Pirate' ? true : p.nation === nation));
    if (!list.length) return null;
    let best = list[0], bd = Infinity;
    for (const p of list) {
      const pos = portPosition(p);
      const d = Math.hypot(pos.x - x, pos.z - z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  decide(e) {
    const w = this.world;
    const player = w.player;
    const px = w.playerPos?.x ?? 0, pz = w.playerPos?.z ?? 0;
    const dist = Math.hypot(e.x - px, e.z - pz);
    const hostile = this.isHostileToPlayer(e);
    const strength = (SHIP_BY_ID.get(e.shipClass)?.maxGuns || 4) * e.crew / Math.max(1, e.crewMax);
    const playerStrength = (SHIP_BY_ID.get(w.ship?.classId)?.maxGuns || 4) * (w.ship?.crew || 0) / Math.max(1, w.ship?.crewMax || 1);
    const storm = w.weather.storm;

    const scores = [];
    scores.push({ mode: 'trade', score: (e.kind === 'merchant' || e.kind === 'smuggler') ? 1.2 + e.ai.timer * 0.01 : 0.1 });
    scores.push({ mode: 'patrol', score: e.kind === 'navy' ? 0.9 : 0.1 });
    scores.push({ mode: 'raid', score: e.kind === 'pirate' ? 1.1 + (w.politics.wars.length * 0.1) : 0.15 });
    // Hunting the player is a utility decision, not a scripted aggro.
    if (hostile && dist < 900) {
      const odds = playerStrength > 0 ? strength / playerStrength : 2;
      scores.push({ mode: 'hunt', score: 0.6 + odds * 0.8 + (player.fame / 126) * 0.5 - storm * 0.3 });
      if (odds < 0.5) scores.push({ mode: 'flee', score: 1.6 - odds });
    }
    if (e.hull < e.hullMax * 0.35) scores.push({ mode: 'flee', score: 2.0 });
    if (e.kind === 'navy' && w.politics.wars.length) scores.push({ mode: 'raid', score: 0.7 });
    // Nearest friendly port for repairs/trade.
    let best = scores.reduce((a, b) => (b.score > a.score ? b : a));
    if (best.mode !== e.ai.mode) {
      e.ai.mode = best.mode;
      e.ai.timer = 20 + w.rng.float(0, 30);
      if (best.mode === 'trade' || best.mode === 'patrol' || best.mode === 'raid') {
        const targetNation = best.mode === 'raid' ? this.enemyNation(e.nation) : e.nation;
        const p = this.pickPort(targetNation === 'Pirate' ? 'Pirate' : targetNation, e.x, e.z);
        if (p) e.goalPort = p.id;
      }
    }
    e.ai.timer -= AI.thinkInterval;
  }

  isHostileToPlayer(e) {
    const w = this.world;
    if (e.kind === 'pirate') return true;
    if (!e.nation || e.nation === 'Pirate') return false;
    if (w.isHostile(e.nation, w.player.nation)) return true;
    if (w.reputation(e.nation) < -35) return true;
    return false;
  }

  enemyNation(nation) {
    const w = this.world;
    const war = w.politics.wars.find(([a, b]) => a === nation || b === nation);
    if (war) return war[0] === nation ? war[1] : war[0];
    return NATIONS.filter((n) => n !== nation && n !== 'Native')[0];
  }

  move(e, dt) {
    const w = this.world;
    const pos = w.playerPos || { x: 0, z: 0 };
    const cls = SHIP_BY_ID.get(e.shipClass) || SHIP_BY_ID.get('sloop');
    const baseSpeed = cls.speed * 0.9;
    let tx, tz, speedMult = 1;
    if (e.ai.mode === 'hunt' || e.ai.mode === 'flee') {
      const dx = e.x - pos.x, dz = e.z - pos.z;
      const d = Math.hypot(dx, dz) || 1;
      if (e.ai.mode === 'hunt') { tx = pos.x; tz = pos.z; }
      else { tx = e.x + (dx / d) * 600; tz = e.z + (dz / d) * 600; }
    } else {
      const goal = e.goalPort && w.ports[e.goalPort];
      if (!goal) {
        const p = this.pickPort(e.nation === 'Pirate' ? 'Pirate' : e.nation, e.x, e.z);
        if (p) e.goalPort = p.id;
        return;
      }
      const gp = portPosition(goal);
      // Wander slightly so routes are not straight lines.
      const wobble = Math.sin(w.time.totalDays * 0.4 + e.id) * 60;
      tx = gp.x + wobble; tz = gp.z + wobble * 0.6;
      const d = Math.hypot(tx - e.x, tz - e.z);
      if (d < 90) {
        this.arriveAtPort(e, goal);
        const next = this.pickPort(e.nation === 'Pirate' ? 'Pirate' : e.nation, e.x, e.z);
        if (next && next.id === goal.id) {
          // pick a different destination
          const list = Object.values(w.ports).filter((p) => p.isPort && p.nation === goal.nation);
          if (list.length) e.goalPort = list[Math.floor(w.rng.next() * list.length)].id;
        } else if (next) e.goalPort = next.id;
      }
    }
    const dx = tx - e.x, dz = tz - e.z;
    const d = Math.hypot(dx, dz) || 1;
    const desired = Math.atan2(dx, dz);
    let diff = desired - e.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const turnRate = 0.35 + cls.turn * 0.2;
    e.heading += clamp(diff, -turnRate * dt, turnRate * dt);
    const stormPenalty = 1 - w.weather.storm * 0.4;
    const speed = baseSpeed * speedMult * stormPenalty;
    e.x = clamp(e.x + Math.sin(e.heading) * speed * dt, 30, 4170);
    e.z = clamp(e.z + Math.cos(e.heading) * speed * dt, 30, 2770);
    e.speed = speed;
  }

  arriveAtPort(e, port) {
    const w = this.world;
    if (e.ai.mode === 'trade' && e.cargo) {
      for (const [id, qty] of Object.entries(e.cargo)) {
        if (port.market[id]) port.market[id].stock += qty;
      }
      port.prosperity = Math.min(1.2, port.prosperity + 0.002);
      e.cargo = this.randomCargo('merchant', w.rng);
    }
    if (e.ai.mode === 'raid') {
      port.wealthF = Math.max(1, port.wealthF - 0.08);
      port.wealth = Math.round(port.wealthF);
      port.unrest = Math.min(1, port.unrest + 0.05);
      port.garrison = Math.max(8, port.garrison - 4);
      if (w.rng.next() < 0.15 && port.defense > 1) {
        port.defense = Math.max(1, port.defense - 1);
        w.events.emit('worldEvent', { text: `Pirates have battered the defences of ${port.name}.` });
      }
      e.cargo = this.randomCargo('pirate', w.rng);
    }
    // NPC trade also changes prices.
    e.ai.timer = 10;
  }

  updateNemeses() {
    const w = this.world;
    for (const [id, st] of Object.entries(w.nemesisState)) {
      if (st.defeated) continue;
      const n = NEMESIS_BY_ID.get(id);
      if (!n) continue;
      const active = w.entities.find((e) => e.alive && e.kind === 'nemesis' && e.nemesisId === id);
      if (st.hunting && !active && w.playerPos) {
        const angle = w.rng.float(0, Math.PI * 2);
        const dist = 700 + w.rng.float(0, 200);
        const cls = SHIP_BY_ID.get(n.flagship);
        const e = w.spawnEntity({
          kind: 'nemesis', nemesisId: id, nation: n.nation, shipClass: n.flagship,
          name: n.flagshipName || cls.name, x: w.playerPos.x + Math.cos(angle) * dist, z: w.playerPos.z + Math.sin(angle) * dist,
          heading: 0, hull: cls.hull * n.strength, hullMax: cls.hull * n.strength,
          sails: 1, crew: Math.round(cls.maxCrew * 0.9), crewMax: cls.maxCrew,
          valuable: n.gold, gold: n.gold, cargo: { silver: 20, jewels: 4 },
          speed: cls.speed, ai: { mode: 'hunt', timer: 999 }, engaged: true, cannotFlee: true,
        });
        w.events.emit('nemesisNear', { nemesis: n, entity: e });
        w.log(`${n.name} has found you. ${n.taunt || ''}`, 'danger');
      }
    }
  }

  moveHunter(e, dt) {
    const w = this.world;
    const pos = w.playerPos || { x: 0, z: 0 };
    const dx = pos.x - e.x, dz = pos.z - e.z;
    const d = Math.hypot(dx, dz) || 1;
    const desired = Math.atan2(dx, dz);
    let diff = desired - e.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    e.heading += clamp(diff, -0.5 * dt, 0.5 * dt);
    const speed = (SHIP_BY_ID.get(e.shipClass)?.speed || 8) * 0.85;
    if (d > 70) {
      e.x += Math.sin(e.heading) * speed * dt;
      e.z += Math.cos(e.heading) * speed * dt;
    }
    e.speed = speed;
  }
}

// Public helpers used by quests, governors and the world map.
export function spawnEncounter(world, { kind = 'merchant', nation = 'Spain', distance = 260, bearing = null } = {}) {
  const pos = world.playerPos || { x: 2000, z: 1400 };
  const angle = bearing ?? world.rng.float(0, Math.PI * 2);
  const x = clamp(pos.x + Math.cos(angle) * distance, 80, 4120);
  const z = clamp(pos.z + Math.sin(angle) * distance, 80, 2720);
  return world.ai.spawnShip({ kind, nation, x, z });
}

export function spawnNemesisAt(world, nemesisId, { distance = 700 } = {}) {
  const st = world.nemesisState[nemesisId];
  if (!st || st.defeated) return null;
  st.hunting = true;
  world.ai.updateNemeses();
  return world.entities.find((e) => e.kind === 'nemesis' && e.nemesisId === nemesisId) || null;
}

export function nearbyShips(world, radius = 500) {
  const pos = world.playerPos || { x: 0, z: 0 };
  return world.entities
    .filter((e) => e.alive && Math.hypot(e.x - pos.x, e.z - pos.z) < radius)
    .sort((a, b) => Math.hypot(a.x - pos.x, a.z - pos.z) - Math.hypot(b.x - pos.x, b.z - pos.z));
}

export function legendAtPort(world, portId) {
  return LEGENDS.filter((l) => l.port === portId);
}
