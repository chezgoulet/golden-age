// Player character: progression, derived stat effects, aging, fame, skills,
// dynasty and retirement. Pure logic; the renderer consumes the results.
import { FAME, PLAYER, startPoints, fameTitle } from './config.js';
import { SKILL_NODES, ITEM_BY_ID, SHIP_BY_ID } from './content.js';

export function createPlayer({ name = 'Diego Valdez', specialty = 'Swordfighting', nation = 'England', era, seed }) {
  return {
    name, specialty, nation, sex: 'm',
    age: PLAYER.startAge,
    birthYear: (era?.startYear ?? 1680) - PLAYER.startAge,
    fame: era?.startFame ?? 0,
    gold: era?.gold ?? 500,
    charm: 1 + (specialty === 'Wit & Charm' ? 2 : 0),
    skillPoints: 2,
    skills: [],
    // Every captain begins with a plain cutlass and sea-service flintlock so
    // on-foot combat works immediately; finer arms are bought or discovered.
    items: { cutlass: 1, flintlock_pistol: 1 },
    equipped: { weapon: 'cutlass', firearm: 'flintlock_pistol', disguise: null, instrument: null },
    discoveredWeapons: ['cutlass', 'flintlock_pistol'],
    weaponsFound: 0,
    deeds: [],
    log: [],
    missions: [],
    family: {
      father: { rescued: false, location: 'havana', nemesis: 'montalban' },
      mother: { rescued: false, location: 'cartagena', nemesis: 'raymondo' },
      sister: { rescued: false, location: 'san_juan', nemesis: 'mendoza' },
      brother: { rescued: false, location: 'nassau', nemesis: 'black_bart' },
    },
    romance: {},
    marriedTo: null,
    story: { introSeen: false, revengeStep: 0, rescuedCount: 0 },
    stats: {
      shipsSunk: 0, shipsCaptured: 0, duelsWon: 0, portsTaken: 0, treasuresFound: 0,
      citiesFound: 0, goldEarned: 0, daysAtSea: 0, milesSailed: 0, crewLost: 0,
      dancesWon: 0, stealthRuns: 0, landBattles: 0, questsDone: 0, generations: 1, tradeProfit: 0, wealthAwards: [],
    },
    retired: false,
    retirement: null,
    // age is measured in game years from birthYear; career age drives retirement
    careerYears: 0,
    maxFame: 0,
  };
}

// Derived modifiers from skill nodes, equipped items and ship upgrades.
export function derivedStats(player, ship) {
  const out = {
    speed: 0, turn: 0, reload: 0, accuracy: 0, damage: 0, chain: 0, grape: 0,
    stamina: 0, attackSpeed: 0, parry: 0, kick: 0, pistol: 0, charm: 0,
    dance: 0, haggle: 0, gift: 0, heal: 0, morale: 0, crewFight: 0,
    food: 0, spoilage: 0, windward: 0, stormResist: 0, treasure: 0,
    casualty: 0, boarding: 0, suspicion: 0, romance: 0, missions: 0, fameBonus: 0,
    pistolShots: 0, pistolDamage: 0, parryWindow: 0, stagger: 0, reach: 0,
  };
  const apply = (effect = {}) => {
    for (const [k, v] of Object.entries(effect)) {
      if (k in out) out[k] += v;
      else if (k === 'sight' || k === 'lockpick' || k === 'insight' || k === 'marry' || k === 'revive' || k === 'epidemic' || k === 'feintResist' || k === 'reflect') out[k] = (out[k] || 0) + v;
    }
  };
  for (const id of player?.skills || []) apply(SKILL_NODES.get(id)?.effect);
  for (const [slot, id] of Object.entries(player?.equipped || {})) {
    if (!id) continue;
    const it = ITEM_BY_ID.get(id);
    if (!it) continue;
    // Weapon stats are resolved per-family by sim/weapons.js; only apply
    // non-weapon effects here, plus the small generic bonuses on weapon items.
    if (it.type === 'weapon' && ['weapon', 'firearm'].includes(slot)) {
      if (it.effect?.charm && slot === 'weapon') apply({ charm: it.effect.charm });
      continue;
    }
    apply(it.effect);
  }
  for (const id of ship?.upgrades || []) apply(ITEM_BY_ID.get(id)?.effect);
  for (const [k, v] of Object.entries(startPoints.specialty[player?.specialty] || {})) if (k in out) out[k] += v;
  out.charmBonus = (out.charmBonus || 0) + (player?.charm || 0) + (out.charm || 0);
  return out;
}

export function addFame(world, amount, reason) {
  const p = world.player;
  const before = p.fame;
  p.fame = Math.max(0, Math.min(FAME.max, p.fame + amount));
  p.maxFame = Math.max(p.maxFame || 0, p.fame);
  if (amount !== 0) {
    p.deeds.push({ day: world.time.day, year: world.time.year, amount, reason });
    if (p.deeds.length > 400) p.deeds.shift();
  }
  // Skill points are earned at fame thresholds.
  const earned = Math.floor(p.fame / PLAYER.skillPointEveryFame) - Math.floor(before / PLAYER.skillPointEveryFame);
  if (earned > 0) p.skillPoints += earned;
  return p.fame;
}

export function addDeed(world, key, reason, multiplier = 1) {
  const amount = (FAME.deeds[key] ?? 0) * multiplier;
  if (amount) addFame(world, amount, reason || key);
  return amount;
}

export function canLearn(player, node) {
  if (!node) return { ok: false, reason: 'Unknown skill' };
  if (player.skills.includes(node.id)) return { ok: false, reason: 'Already learned' };
  if (player.skillPoints < node.cost) return { ok: false, reason: 'Not enough skill points' };
  for (const req of node.requires || []) if (!player.skills.includes(req)) return { ok: false, reason: 'Requires a previous skill' };
  return { ok: true };
}

export function learnSkill(player, nodeId) {
  const node = SKILL_NODES.get(nodeId);
  const check = canLearn(player, node);
  if (!check.ok) return check;
  player.skillPoints -= node.cost;
  player.skills.push(node.id);
  return { ok: true, node };
}

export function treeForSpecialty(specialty) {
  return { Swordfighting: 'Swordfighting', Navigation: 'Navigation', 'Wit & Charm': 'Wit & Charm', Gunnery: 'Gunnery', Medicine: 'Medicine' }[specialty] || 'Navigation';
}

export function addItem(player, id, qty = 1) {
  player.items[id] = (player.items[id] || 0) + qty;
  if (player.items[id] <= 0) delete player.items[id];
}

export function hasItem(player, id, qty = 1) { return (player.items[id] || 0) >= qty; }

export function removeItem(player, id, qty = 1) {
  if (!hasItem(player, id, qty)) return false;
  player.items[id] -= qty;
  if (player.items[id] <= 0) delete player.items[id];
  return true;
}

// Age advances with the compressed career clock. Stats degrade past 35.
export function ageTick(world, gameDays) {
  const p = world.player;
  const before = p.age;
  p.careerYears += gameDays / PLAYER.daysPerYear;
  p.age = PLAYER.startAge + Math.floor(p.careerYears);
  if (p.age !== before) {
    if (p.age >= PLAYER.retirementAge) world.flags.retirementDue = true;
    if (p.age >= PLAYER.maxAge) world.flags.forcedRetirement = true;
    pushLog(world, `You turned ${p.age}. ${p.age >= PLAYER.retirementAge ? 'Retirement is close now.' : 'The years go by.'}`);
  }
  return p.age - before;
}

export function agingPenalty(player) {
  const over = Math.max(0, player.age - 35);
  return {
    stamina: over * 0.025,
    attackSpeed: over * 0.02,
    heal: over * 0.015,
    speed: over * 0.006,
  };
}

export function pushLog(world, text, kind = 'note') {
  const entry = { day: world.time.day, year: world.time.year, text, kind };
  world.player.log.push(entry);
  if (world.player.log.length > 500) world.player.log.shift();
  world.events?.emit?.('log', entry);
  return entry;
}

// Hall of Fame: historical figures plus the player's rank.
export const HALL_OF_FAME = [
  { name: 'Henry Morgan', fame: 118, note: 'Sacked Panama and died a governor.' },
  { name: 'Bartholomew Roberts', fame: 112, note: 'Took more prizes than any man afloat.' },
  { name: 'Blackbeard', fame: 104, note: 'Ruled by terror alone.' },
  { name: 'Anne Bonny', fame: 96, note: 'Fought like a woman: to win.' },
  { name: 'Captain Kidd', fame: 88, note: 'Hanged for a fortune he never found.' },
  { name: 'Roche Brasiliano', fame: 80, note: 'A devil in the shallows.' },
  { name: 'Calico Jack', fame: 64, note: 'Remembered for the coat.' },
];

export function hallOfFame(player) {
  const rank = 1 + HALL_OF_FAME.filter((h) => h.fame > player.fame).length;
  return {
    rank,
    title: fameTitle(player.fame),
    rows: [...HALL_OF_FAME.map((h) => ({ ...h, you: false })), { name: player.name, fame: player.fame, note: 'You.', you: true }]
      .sort((a, b) => b.fame - a.fame),
  };
}

export function endingType(world) {
  const p = world.player;
  const family = Object.values(p.family).filter((f) => f.rescued).length;
  const defeated = Object.values(world.nemesisState || {}).filter((n) => n.defeated).length;
  if (p.stats?.shipLost || p.stats?.mutinied) return 'failure';
  if (family === 4 && defeated >= 4) return 'revenge';
  if (p.marriedTo) return 'romance';
  if (family === 4) return 'family';
  return 'retirement';
}

export function failureEpilogue(reason) {
  return {
    death: 'You fall on a foreign deck. The sea closes over your name, and the Montalban debt is never paid.',
    destitution: 'You end in a debtor\u2019s cell in Port Royale, with a rusted cutlass and a ledger of might-have-beens.',
    mutiny: 'Your crew takes the ship. You are put ashore with a bottle, a compass and the sound of your own name being laughed at.',
  }[reason] || 'The sea keeps what it takes. Your tale ends quietly, and the map closes over it.';
}

export function retirementSummary(world) {
  const p = world.player;
  const familyRescued = Object.entries(p.family).filter(([, v]) => v.rescued).map(([k]) => k);
  const nemeses = world.nemesisState || {};
  const defeated = Object.entries(nemeses).filter(([, v]) => v.defeated).map(([k]) => k);
  const fame = p.fame;
  const parts = [];
  parts.push(`${p.name}, ${fameTitle(fame)}, retired in ${world.time.year} at the age of ${p.age}.`);
  if (familyRescued.length) parts.push(`You rescued ${familyRescued.length} of your family: ${familyRescued.join(', ')}.`);
  else parts.push('Your family was never found. The sea keeps its own.');
  if (defeated.length) parts.push(`You brought down ${defeated.length} of your enemies, including ${defeated.map((d) => d.replace(/_/g, ' ')).join(', ')}.`);
  if (p.marriedTo) parts.push(`You married ${p.marriedTo} and the bells rang across the harbour.`);
  if (familyRescued.length === 4 && defeated.length >= 4) parts.push('The Montalban name is dust. Your family is whole. The sea, at last, is quiet.');
  if (p.stats.portsTaken > 0) parts.push(`You took ${p.stats.portsTaken} towns in your own name.`);
  if (p.governorships) parts.push(`You governed ${p.governorships} town${p.governorships > 1 ? 's' : ''} for the Crown.`);
  if (p.stats.treasuresFound) parts.push(`You raised ${p.stats.treasuresFound} buried hoards from the sand.`);
  if (p.stats.citiesFound) parts.push(`You walked in ${p.stats.citiesFound} cities that no living map remembers.`);
  return {
    ending: endingType(world),
    fame,
    title: fameTitle(fame),
    age: p.age,
    year: world.time.year,
    narrative: parts.join(' '),
    hall: hallOfFame(p),
    familyRescued,
    defeated,
    wealth: p.gold,
    stats: { ...p.stats },
  };
}

// Dynasty: retire and continue as an heir with a portion of reputation,
// wealth and contacts (unlocked skills).
export function createHeir(world, { name, specialty, nation }) {
  const old = world.player;
  const heir = createPlayer({ name, specialty, nation, era: { startYear: world.time.year, startFame: 0, gold: 0 }, seed: world.seed });
  heir.fame = Math.floor(old.fame * 0.25);
  heir.gold = Math.floor(old.gold * 0.5);
  heir.skillPoints = 2 + Math.floor(old.fame / 30);
  heir.skills = old.skills.slice(0, Math.floor(old.skills.length * 0.4));
  heir.age = 20;
  heir.careerYears = 0;
  heir.birthYear = world.time.year - 20;
  heir.stats.generations = (old.stats.generations || 1) + 1;
  heir.heirOf = { name: old.name, fame: old.fame, retired: world.time.year };
  heir.charm = 1 + (specialty === 'Wit & Charm' ? 2 : 0);
  heir.items = { cutlass: 1, flintlock_pistol: 1 };
  heir.equipped = { weapon: 'cutlass', firearm: 'flintlock_pistol', disguise: null, instrument: null };
  heir.discoveredWeapons = ['cutlass', 'flintlock_pistol'];
  heir.log = [{ day: world.time.day, year: world.time.year, text: `You are ${name}, heir to ${old.name}. The family name still opens doors.`, kind: 'note' }];
  heir.marriedTo = null;
  world.dynasty = world.dynasty || { generation: 1, heirs: [] };
  world.dynasty.heirs.push({ name: old.name, fame: old.fame, retiredYear: world.time.year, age: old.age });
  world.dynasty.generation += 1;
  world.player = heir;
  world.flags.retirementDue = false;
  world.flags.forcedRetirement = false;
  if (world.ship) {
    // The heir inherits a modest sloop, not the legendary flagship.
    world.ship.classId = 'sloop';
    world.ship.name = `${name}'s Folly`;
    world.ship.hull = 1; world.ship.sails = 1;
    world.ship.upgrades = [];
  }
  return heir;
}

export function shipSpeedStat(ship) {
  return SHIP_BY_ID.get(ship.classId) || null;
}
