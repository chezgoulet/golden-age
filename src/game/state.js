// Campaign state creation, derived statistics, aging, fame and crew economy.
import { RNG } from '../core/rng.js';
import { Calendar } from '../world/climate.js';
import { Climate } from '../world/climate.js';
import { createMarkets } from '../world/economy.js';
import {
  PORT_DEFS, PORT_LIST, ERAS_BY_ID, SHIP_DEFS, DAUGHTERS, ITEMS_BY_ID, FAMILY,
  NEMESES, LOST_CITIES, TREASURES, FRAGMENTS, GOODS_BY_ID, DIFFICULTY, rankFor, SKILL_NODES,
} from './data.js';

export const SAVE_VERSION = 5;
export const DAYS_PER_YEAR = 24;

const DEFAULT_SKILLS = () => ({});

export function createCareer({ name = 'Captain', gender = 'male', specialty = 'Navigation', nation = 'England', eraId = '1680', seed = Date.now() } = {}) {
  const era = ERAS_BY_ID[eraId] || ERAS_BY_ID['1680'];
  const rng = new RNG(seed, 'career');
  const calendar = new Calendar(era.startYear, 0, 0, 10);
  const climate = new Climate(seed % 100000);
  const ports = {};
  for (const def of PORT_LIST) {
    if (def.eraClosed?.includes(eraId)) continue;
    ports[def.id] = {
      ...def,
      nation: def.nation,
      wealth: def.wealth,
      defense: def.defense,
      blockade: 0,
      unrest: 0,
      famine: 0,
      warehouse: false,
      warehouseStock: {},
      invested: 0,
      lastRaid: null,
      capturedBy: null,
      discovered: ['port_royale', 'tortuga', 'havana', 'nassau', 'barbados', 'cartagena'].includes(def.id),
      lastVisit: null,
    };
  }
  // Era starting politics
  const wars = era.wars.map(([a, b]) => [a, b]);
  const relations = {};
  for (const a of ['England', 'France', 'Spain', 'Netherlands']) {
    relations[a] = {};
    for (const b of ['England', 'France', 'Spain', 'Netherlands']) {
      if (a === b) continue;
      relations[a][b] = wars.some(([x, y]) => (x === a && y === b) || (x === b && y === a)) ? -70 : 10;
    }
  }
  const homePort = nation === 'England' ? 'port_royale' : nation === 'France' ? 'tortuga' : nation === 'Spain' ? 'havana' : 'curacao';
  const startShipDef = SHIP_DEFS[era.ship] || SHIP_DEFS.sloop;
  const startCrew = Math.min(era.crew, startShipDef.maxCrew);
  const ship = {
    uid: 'flagship',
    defId: startShipDef.id,
    name: shipNameFor(nation, rng),
    nation,
    hull: startShipDef.hull,
    hullMax: startShipDef.hull,
    sails: 100,
    crew: startCrew,
    gunpowder: 100,
    food: era.food,
    cargo: { food: Math.round(era.food * 0.6) },
    upgrades: [],
    x: PORT_DEFS[homePort].coords.x,
    z: PORT_DEFS[homePort].coords.z + 0.55,
    heading: 0,
    condition: 100,
    acquired: 0,
  };
  const family = FAMILY.map((f) => ({
    ...f, rescued: false,
    heldBy: NEMESES.find((n) => n.family === f.id)?.id || null,
  }));
  const world = {
    version: SAVE_VERSION,
    seed,
    createdAt: Date.now(),
    difficulty: 'normal',
    eraId,
    era: { ...era },
    clockData: calendar.serialize(),
    climateData: climate.serialize(),
    player: {
      name, gender, specialty, nation,
      age: 22, ageDays: 0,
      fame: era.startFame || 0,
      gold: era.gold || 500,
      health: 100, maxHealth: 100,
      skills: DEFAULT_SKILLS(), skillPoints: 1,
      reputation: { England: 0, France: 0, Spain: 0, Netherlands: 0, Pirate: 0 },
      homePort,
      inventory: { food: 0, spyglass: 0 },
      equipment: { weapon: 'cutlass', clothes: null, disguise: null, instrument: null },
      romances: {}, marriedTo: null,
      family,
      nemeses: Object.fromEntries(NEMESES.map((n) => [n.id, { defeated: false, hunting: false, location: n.port, captures: 0 }])),
      stats: { shipsSunk: 0, shipsCaptured: 0, duelsWon: 0, duelsLost: 0, dancesWon: 0, treasuresFound: 0, questsDone: 0, daysAtSea: 0, goldEarned: 0, crewLost: 0, townsSacked: 0, citiesFound: 0, familyRescued: 0 },
      legend: { met: [], recruited: [] },
      lastPort: homePort,
      bounty: {},
      title: 'Landlubber',
      visitedPorts: [homePort],
      log: [],
      godMode: false,
    },
    crew: {
      morale: 65, food: era.food || 20, wageRate: 2,
      specialists: { cooper: false, cook: false, surgeon: false, gunner: false, navigator: false, carpenter: false, quartermaster: false, musician: false },
      shares: 1, mutiny: 0, unpaidMonths: 0, victories: 0,
    },
    fleet: [ship],
    flagshipIndex: 0,
    ports,
    markets: createMarkets(Object.values(ports), Object.values(GOODS_BY_ID), rng.fork('market')),
    politics: { wars, relations, lastEvent: null, history: [] },
    aiShips: [],
    quests: { offers: [], active: [], completed: [] },
    treasure: {
      ownedMaps: [], dug: [], fragments: [], citiesFound: [], mapsForSale: [],
      mapsDug: 0,
    },
    nemeses: NEMESES.map((n) => ({ ...n, defeated: false, hunting: false, x: null, z: null })),
    daughters: Object.fromEntries(Object.keys(DAUGHTERS).map((id) => [id, { affection: 0, stage: 'stranger', met: false, dances: 0, gifts: 0, married: false }])),
    discoveries: { ports: {}, cities: {}, legends: [] },
    worldEvents: [],
    tradeRoutes: [],
    stats: { playSeconds: 0, battles: 0, stormsSurvived: 0, longestVoyage: 0 },
    mode: 'sea',
    camera: { yaw: 0, pitch: 0.2, distance: 34 },
    time: 0,
    simDay: 0,
    version: SAVE_VERSION,
  };
  world.clock = calendar;
  world.climate = climate;
  world.rngSeed = seed;
  return world;
}

export function shipNameFor(nation, rng) {
  const names = {
    England: ['Resolute', 'Dreadnought', 'Sea Hawk', 'Royal Charlotte', 'Victory', 'Defiance'],
    France: ['Impérieuse', 'Belle Poule', 'Foudroyant', 'Aigle', 'Sirene', 'Gloire'],
    Spain: ['Santa Ana', 'El Rayo', 'La Princesa', 'San Ildefonso', 'Valiente', 'Fénix'],
    Netherlands: ['Amsterdam', 'Zeelandia', 'Wapen van Holland', 'Vliegende Draeck', 'Prins Willem', 'Batavia'],
  };
  return rng.pick(names[nation] || names.England);
}

export function skillEffects(player) {
  const eff = {
    speed: 0, turn: 0, sailSpeed: 0, windward: 0, stormResist: 0, treasure: 0, evasion: 0, charts: 0,
    charm: 0, dance: 0, haggle: 0, gift: 0, insight: 0, bribe: 0, missions: 0, disguise: 0, romance: 0, marry: 0,
    reload: 0, range: 0, chain: 0, grape: 0, damage: 0, accuracy: 0, fire: 0, pointBlank: 0, lineDamage: 0,
    heal: 0, food: 0, disease: 0, morale: 0, crewFight: 0, spoilage: 0, casualty: 0, revive: 0, epidemic: 0,
    stamina: 0, attackSpeed: 0, parry: 0, kick: 0, pistol: 0, feintResist: 0, taunt: 0, reflect: 0,
  };
  const add = (o) => { for (const [k, v] of Object.entries(o || {})) if (k in eff) eff[k] += v; };
  for (const nodeId of Object.keys(player.skills || {})) {
    const node = skillNode(nodeId);
    if (node) add(node.effect);
  }
  // Specialty
  switch (player.specialty) {
    case 'Swordfighting': eff.damage += 0.15; eff.parry += 0.12; eff.stamina += 0.1; break;
    case 'Navigation': eff.speed += 0.12; eff.turn += 0.1; eff.stormResist += 0.1; break;
    case 'Wit & Charm': eff.charm += 2; eff.dance += 0.1; eff.romance += 0.1; break;
    case 'Gunnery': eff.reload += 0.15; eff.accuracy += 0.1; eff.damage += 0.06; break;
    case 'Medicine': eff.heal += 0.2; eff.morale += 8; eff.casualty += 0.1; break;
  }
  // Equipment
  for (const itemId of Object.values(player.equipment || {})) {
    if (!itemId) continue;
    const item = ITEMS_BY_ID[itemId];
    if (item?.effect) add(item.effect);
  }
  if (player.age > 38) {
    const decline = (player.age - 38) * 0.012;
    eff.stamina = Math.max(0, eff.stamina - decline);
    eff.attackSpeed = Math.max(0, eff.attackSpeed - decline * 0.5);
  }
  return eff;
}

function skillNode(id) { return SKILL_NODES[id]; }

export function crewTotal(world) {
  return world.fleet.reduce((s, sh) => s + sh.crew, 0) + (world.crew.extraHands || 0);
}
export function flagship(world) { return world.fleet[world.flagshipIndex] || world.fleet[0]; }
export function flagshipDef(world) { return SHIP_DEFS[flagship(world).defId]; }
export function playerStrength(world) {
  return world.fleet.reduce((sum, s) => {
    const d = SHIP_DEFS[s.defId];
    return sum + (s.hull / d.hull) * 2 + (s.crew / 50) * 1.5 + d.maxGuns * 0.1;
  }, 0);
}
export function fameRank(fame) { return rankFor(fame); }
export function addFame(world, amount, reason) {
  const before = world.player.fame;
  world.player.fame = Math.max(0, Math.min(126, world.player.fame + amount));
  const gained = world.player.fame - before;
  world.player.title = rankFor(world.player.fame);
  if (gained > 0 && reason) addLog(world, `+${gained} fame — ${reason}`, 'fame');
  return gained;
}
export function addLog(world, text, kind = 'info') {
  world.player.log.unshift({ text, kind, date: world.clock?.shortLabel || '', year: world.clock?.year || 0, t: world.clock?.t || 0 });
  if (world.player.log.length > 400) world.player.log.pop();
}
export function reputation(world, nation) { return world.player.reputation[nation] ?? 0; }
export function changeReputation(world, nation, delta) {
  if (!nation || nation === 'Pirate' || nation === 'Native') return;
  world.player.reputation[nation] = Math.max(-100, Math.min(100, (world.player.reputation[nation] || 0) + delta));
}
export function atWar(world, a, b) {
  if (!a || !b || a === b) return false;
  return (world.politics.wars || []).some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}
export function declareWar(world, a, b) {
  if (!a || !b || a === b || a === 'Pirate' || b === 'Pirate' || a === 'Native' || b === 'Native') return;
  if (atWar(world, a, b)) return;
  world.politics.wars.push([a, b]);
  world.politics.relations[a][b] = -75;
  world.politics.relations[b][a] = -75;
  world.politics.history.push({ type: 'war', a, b, date: world.clock?.shortLabel || '', year: world.clock?.year || 0 });
  addLog(world, `${a} and ${b} are at war.`, 'bad');
  world.worldEvents.push({ type: 'war', a, b, date: world.clock?.iso });
}
export function makePeace(world, a, b) {
  world.politics.wars = (world.politics.wars || []).filter(([x, y]) => !((x === a && y === b) || (x === b && y === a)));
  if (world.politics.relations[a]?.[b] != null) world.politics.relations[a][b] = 15;
  if (world.politics.relations[b]?.[a] != null) world.politics.relations[b][a] = 15;
  world.politics.history.push({ type: 'peace', a, b, date: world.clock?.shortLabel || '', year: world.clock?.year || 0 });
  addLog(world, `${a} and ${b} have made peace.`, 'good');
  world.worldEvents.push({ type: 'peace', a, b, date: world.clock?.iso });
}

export function tickCrew(world, days) {
  const diff = DIFFICULTY[world.difficulty] || DIFFICULTY.normal;
  const crew = crewTotal(world);
  if (crew <= 0) return;
  const eff = skillEffects(world.player);
  const cook = world.crew.specialists.cook ? 1.2 : 1;
  const consume = (crew / 20 / 30) * days / cook;
  const spoilageRate = (world.crew.specialists.cooper ? 0.005 : 0.01) * (1 - eff.spoilage);
  world.crew.food = Math.max(0, world.crew.food - consume - world.crew.food * spoilageRate * days);
  const shipFood = world.fleet[world.flagshipIndex];
  if (shipFood) shipFood.food = world.crew.food;
  // Morale target
  let target = 55;
  if (world.crew.food < 2) target -= 35;
  else if (world.crew.food < consume * 20) target -= 12;
  if (world.crew.specialists.cook) target += 5;
  if (world.crew.specialists.musician) target += 6;
  if (world.crew.specialists.quartermaster) target += 4;
  target += Math.min(20, world.crew.victories * 2);
  target += eff.morale * 0.5;
  if (world.crew.unpaidMonths > 0) target -= world.crew.unpaidMonths * 12;
  const hardship = (world.clock?.hour || 0) > 0 ? 0 : 0;
  world.crew.morale = Math.max(0, Math.min(100, world.crew.morale + (target - world.crew.morale) * Math.min(1, 0.12 * days) + hardship));
  // Mutiny risk
  if (world.crew.morale < 22) {
    world.crew.mutiny += days * 0.06 * diff.mutiny;
    if (world.crew.mutiny > 1) world.mutinyEvent?.();
  } else {
    world.crew.mutiny = Math.max(0, world.crew.mutiny - days * 0.03);
  }
  // Wages monthly
  world.crew.wageTimer = (world.crew.wageTimer || 0) + days;
  if (world.crew.wageTimer >= 30) {
    world.crew.wageTimer -= 30;
    const wage = Math.max(1, Math.round(crew * world.crew.wageRate * (world.crew.specialists.quartermaster ? 0.9 : 1)));
    if (world.player.gold >= wage) {
      world.player.gold -= wage;
      world.crew.unpaidMonths = 0;
    } else {
      world.crew.unpaidMonths += 1;
      world.crew.morale = Math.max(0, world.crew.morale - 10);
      addLog(world, 'The crew went unpaid this month. Morale suffers.', 'bad');
    }
  }
  // Specialist care: surgeon heals, carpenter keeps the hull together.
  if (world.crew.specialists.surgeon) world.player.health = Math.min(world.player.maxHealth, world.player.health + 0.6 * days);
  if (world.crew.specialists.carpenter) {
    for (const sh of world.fleet) {
      const d = SHIP_DEFS[sh.defId];
      sh.hull = Math.min(d.hull, sh.hull + d.hull * 0.004 * days);
    }
  }
  // Disease
  if (world.crew.morale < 30 && Math.random() < 0.04 * days) {
    const sick = Math.max(1, Math.round(crew * 0.08 * (1 - eff.disease)));
    world.fleet[world.flagshipIndex].crew = Math.max(1, world.fleet[world.flagshipIndex].crew - sick);
    addLog(world, `Fever aboard: ${sick} hands lost.`, 'bad');
  }
  // Food in holds is shared
  if (world.fleet[world.flagshipIndex]) world.fleet[world.flagshipIndex].food = world.crew.food;
}

export function ageTick(world, days) {
  const diff = DIFFICULTY[world.difficulty] || DIFFICULTY.normal;
  world.player.ageDays += days * diff.ageRate;
  while (world.player.ageDays >= DAYS_PER_YEAR) {
    world.player.ageDays -= DAYS_PER_YEAR;
    world.player.age += 1;
    if (world.player.age >= 34) {
      world.player.maxHealth = Math.max(55, world.player.maxHealth - (world.player.age - 33) * 0.9);
      world.player.health = Math.min(world.player.health, world.player.maxHealth);
    }
    addLog(world, `You turn ${world.player.age}. ${world.player.age > 45 ? 'The years are telling.' : 'Another year on the Main.'}`, 'info');
    if (world.player.age >= 55) world.forceRetirement?.();
    if (world.player.age % 5 === 0) world.player.skillPoints += 1;
  }
}

export function totalCargo(world) {
  let total = 0;
  let cap = 0;
  for (const s of world.fleet) {
    const def = SHIP_DEFS[s.defId];
    cap += def.cargo;
    for (const q of Object.values(s.cargo || {})) total += q;
  }
  return { used: total, cap };
}

export function addItem(world, itemId, qty = 1) {
  world.player.inventory[itemId] = (world.player.inventory[itemId] || 0) + qty;
}
export function removeItem(world, itemId, qty = 1) {
  const current = world.player.inventory[itemId] || 0;
  if (current < qty) return false;
  world.player.inventory[itemId] = current - qty;
  if (world.player.inventory[itemId] <= 0) delete world.player.inventory[itemId];
  return true;
}
export function hasItem(world, itemId) { return (world.player.inventory[itemId] || 0) > 0; }

export function advanceTime(world, gameSeconds) {
  world.clock.advance(gameSeconds);
  world.time += gameSeconds;
  const days = gameSeconds / 86400;
  if (days > 0) {
    world.ageTick?.(days);
    world.tickCrew?.(days);
  }
}

export function starterQuest(world) {
  const family = world.player.family.find((f) => !f.rescued);
  return {
    id: 'main_revenge',
    type: 'story',
    title: 'The Revenge',
    desc: `You were a child when the Marquis de Montalban took everything. Your ${family?.id || 'family'} is still in his power. Build a crew, take a ship, and learn where he keeps them.`,
    objective: 'Ask governors and tavern keepers about the Marquis de Montalban.',
    reward: { fame: 10 },
    progress: 0, target: 1, active: true, story: true,
  };
}

export function makeTreasureSale(world, rng) {
  // Populate maps for sale at taverns
  const available = TREASURES.filter((t) => !world.treasure.ownedMaps.includes(t.id) && !world.treasure.dug.includes(t.id));
  world.treasure.mapsForSale = rng.shuffle(available).slice(0, 8).map((t) => t.id);
}
