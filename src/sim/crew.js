// Crew simulation: hiring, food, spoilage, wages, morale, specialists and
// mutiny. Morale is a slow variable with role-played causes, not a random
// failure switch.
import { clamp } from '../core/rng.js';
import { CREW } from './config.js';

export const SPECIALISTS = [
  { id: 'cooper', name: 'Cooper', hire: 260, wage: 24, desc: 'Halves food spoilage.', effect: { spoilage: 0.5 } },
  { id: 'cook', name: 'Cook', hire: 220, wage: 20, desc: 'Improves food and morale (+8).', effect: { morale: 8, food: 0.1 } },
  { id: 'surgeon', name: 'Surgeon', hire: 420, wage: 32, desc: 'Heals the crew 40% faster.', effect: { heal: 0.4 } },
  { id: 'gunner', name: 'Gunner', hire: 480, wage: 36, desc: '+12% reload speed and accuracy.', effect: { reload: 0.12, accuracy: 0.12 } },
  { id: 'navigator', name: 'Navigator', hire: 440, wage: 30, desc: '+8% speed and better windward sailing.', effect: { speed: 0.08, windward: 0.08 } },
  { id: 'carpenter', name: 'Carpenter', hire: 380, wage: 28, desc: 'Repairs hull between fights and limits flooding.', effect: { repair: 0.5, flooding: 0.25 } },
  { id: 'quartermaster', name: 'Quartermaster', hire: 340, wage: 26, desc: 'Better prices ashore (+6% haggle).', effect: { haggle: 0.06 } },
  { id: 'musician', name: 'Musician', hire: 200, wage: 16, desc: 'Sea shanties raise morale (+5 at sea).', effect: { morale: 5 } },
];

export const SPECIALIST_BY_ID = new Map(SPECIALISTS.map((s) => [s.id, s]));

export function specialistEffect(ship, key) {
  let total = 0;
  for (const id of Object.keys(ship?.specialists || {})) {
    const s = SPECIALIST_BY_ID.get(id);
    if (s?.effect?.[key]) total += s.effect[key];
  }
  return total;
}

export function maxCrew(ship, modifiers = {}) {
  const base = ship.crewMax || 20;
  return Math.round(base * (1 + (modifiers.crewCap || 0)));
}

export function hireCrew(world, n = 5, portId = world.flags.atPort) {
  const ship = world.ship;
  if (!ship) return { ok: false, reason: 'No ship' };
  const cap = maxCrew(ship, world.modifiers);
  n = Math.min(n, cap - ship.crew);
  if (n <= 0) return { ok: false, reason: 'The ship is already full' };
  const port = world.ports[portId];
  const cost = n * (30 + (port?.wealth ?? 2) * 12);
  if (world.player.gold < cost) return { ok: false, reason: `Need ${cost} gold` };
  world.player.gold -= cost;
  ship.crew += n;
  ship.morale = clamp(ship.morale + 2, 0, 100);
  world.log(`${n} hands signed the articles at ${port?.name ?? 'sea'} for ${cost} gold.`, 'crew');
  world.events.emit('crew', { hired: n, cost });
  return { ok: true, hired: n, cost };
}

export function hireSpecialist(world, specialistId, portId = world.flags.atPort) {
  const spec = SPECIALIST_BY_ID.get(specialistId);
  const ship = world.ship;
  if (!spec || !ship) return { ok: false, reason: 'Unknown specialist' };
  if (ship.specialists[specialistId]) return { ok: false, reason: 'Already aboard' };
  if (world.player.gold < spec.hire) return { ok: false, reason: `Need ${spec.hire} gold` };
  world.player.gold -= spec.hire;
  ship.specialists[specialistId] = { name: spec.name, hiredDay: world.time.totalDays };
  world.log(`${spec.name} joined the crew. ${spec.desc}`, 'crew');
  world.events.emit('specialist', { id: specialistId });
  return { ok: true, specialist: spec };
}

export function dismissSpecialist(world, id) {
  if (world.ship?.specialists?.[id]) { delete world.ship.specialists[id]; return { ok: true }; }
  return { ok: false };
}

// Called once per simulated day; returns a list of notable events.
export function crewTick(world, days = 1) {
  const ship = world.ship;
  if (!ship) return [];
  const events = [];
  const crew = Math.max(0, ship.crew);
  const modifiers = world.modifiers;
  const cook = specialistEffect(ship, 'food');
  const spoilageRate = CREW.spoilagePerDay * (1 - specialistEffect(ship, 'spoilage')) * (1 + (modifiers.spoilage || 0));
  const food = ship.food || 0;
  const eat = crew * CREW.foodPerCrewPerDay * (1 - cook) * days;
  ship.food = Math.max(0, food - eat);
  if (ship.food > 0) ship.food = Math.max(0, ship.food - ship.food * spoilageRate * days);
  const hungry = ship.food <= 0.001 && crew > 0;

  // Wages are paid in arrears, monthly.
  world._wageClock = (world._wageClock || 0) + days;
  if (world._wageClock >= 30) {
    world._wageClock -= 30;
    const wage = Math.round(crew * CREW.wagesPerCrewPerMonth + Object.keys(ship.specialists || {}).reduce((s, id) => s + (SPECIALIST_BY_ID.get(id)?.wage || 0), 0));
    if (world.player.gold >= wage) {
      world.player.gold -= wage;
      events.push({ type: 'wages', gold: wage });
    } else {
      ship.morale = clamp(ship.morale - 12, 0, 100);
      events.push({ type: 'unpaid', gold: wage });
      world.log('The crew went unpaid this month. They are not pleased.', 'crew');
    }
  }

  // Morale.
  let moraleDelta = 0;
  if (hungry) moraleDelta -= 2.5 * days;
  else if (ship.food < crew * CREW.foodPerCrewPerDay * 5) moraleDelta -= 0.4 * days;
  if (ship.morale < 40) moraleDelta -= 0.15 * days;
  if (ship.goldCache && ship.goldCache >= crew * CREW.cacheGoldPerCrew) moraleDelta += 0.25 * days;
  moraleDelta += specialistEffect(ship, 'morale') * 0.02 * days;
  const musician = ship.specialists?.musician;
  if (musician) moraleDelta += 0.15 * days;
  ship.morale = clamp(ship.morale + moraleDelta + (modifiers.morale || 0) * 0.02 * days, 0, 100);

  // Mutiny: gradual. Warning at low morale, then a real attempt.
  if (ship.morale < CREW.mutinyThreshold && crew > 0) {
    const cache = (ship.goldCache || 0) >= crew * CREW.cacheGoldPerCrew;
    const mutinyChance = (1 - ship.morale / CREW.mutinyThreshold) * 0.16 * days * (world.difficultyData?.mutiny ?? 1) * (cache ? 0 : 1);
    if (!cache && world.rng.next() < mutinyChance) {
      events.push({ type: 'mutiny' });
      world.events.emit('mutiny', { ship });
    } else if (!cache) {
      events.push({ type: 'grumbling' });
    }
  }
  if (ship.food === 0) ship.flooding = Math.max(0, (ship.flooding || 0));
  return events;
}

export function adjustMorale(world, delta, reason) {
  if (!world.ship) return;
  world.ship.morale = clamp(world.ship.morale + delta, 0, 100);
  if (reason) world.log(reason, 'crew');
  world.events.emit('morale', { value: world.ship.morale, delta });
}

export function buyRound(world, cost = 120) {
  if (world.player.gold < cost) return { ok: false, reason: 'Not enough gold' };
  world.player.gold -= cost;
  adjustMorale(world, 10, 'A round of rum for the crew.');
  return { ok: true };
}

export function setGoldCache(world, amount) {
  const ship = world.ship;
  if (!ship) return { ok: false };
  amount = Math.max(0, Math.floor(amount));
  if (world.player.gold < amount) return { ok: false, reason: 'Not enough gold' };
  const current = ship.goldCache || 0;
  const delta = amount - current;
  if (delta > 0 && world.player.gold < delta) return { ok: false, reason: 'Not enough gold' };
  world.player.gold -= delta;
  if (delta < 0) world.player.gold -= delta;
  ship.goldCache = amount;
  return { ok: true, cache: amount };
}

export function crewFightPower(ship, modifiers = {}) {
  const crew = ship?.crew || 0;
  const morale = ship?.morale ?? 50;
  const specialist = specialistEffect(ship, 'crewFight');
  return crew * (0.5 + morale / 100) * (1 + (modifiers.crewFight || 0) + specialist) * (1 + specialistEffect(ship, 'damage') * 0);
}

export function crewReport(ship, modifiers = {}) {
  const spec = Object.keys(ship?.specialists || {});
  return {
    crew: ship?.crew ?? 0,
    max: maxCrew(ship, modifiers),
    morale: Math.round(ship?.morale ?? 0),
    food: +(ship?.food ?? 0).toFixed(1),
    foodDays: Math.floor((ship?.food ?? 0) / Math.max(0.001, (ship?.crew || 1) * CREW.foodPerCrewPerDay)),
    specialists: spec,
    mutinyRisk: ship && ship.morale < CREW.mutinyThreshold ? 'high' : ship && ship.morale < 45 ? 'brewing' : 'low',
    wages: Math.round((ship?.crew || 0) * CREW.wagesPerCrewPerMonth),
  };
}
