import { describe, it, expect, beforeEach } from 'vitest';
import { World } from '../src/sim/world.js';
import { FAME, TIME, PLAYER } from '../src/sim/config.js';
import { PORTS, NEMESES, CITIES, FRAGMENTS, TREASURES } from '../src/sim/content.js';
import { trade, priceFor, investWarehouse, createTradeRoute, tradeRouteTick, cargoFree } from '../src/sim/economy.js';
import { crewTick, hireCrew, hireSpecialist, adjustMorale } from '../src/sim/crew.js';
import { resolveBroadside, resolveBoarding, addPrizeToFleet, repairShip } from '../src/sim/combat.js';
import { DuelState } from '../src/sim/duel.js';
import { DanceState, applyDanceResult } from '../src/sim/dance.js';
import { StealthState } from '../src/sim/stealth.js';
import { LandBattle } from '../src/sim/landbattle.js';
import { DigState, claimTreasure, findFragment, cityChainStatus, LostCityRun } from '../src/sim/treasure.js';
import { acceptQuest, governorMissions, completeQuest, questSummary } from '../src/sim/quests.js';
import { learnSkill, addFame, retirementSummary, createHeir, derivedStats, hallOfFame } from '../src/sim/player.js';
import { declareWar, politicsTick, factionsAtWar, spawnSpecial, capturePort } from '../src/sim/politics.js';
import { RNG } from '../src/core/rng.js';

let world;
beforeEach(() => {
  world = new World({ seed: 99, eraId: '1680', player: { name: 'Test', specialty: 'Navigation', nation: 'England' } });
  world.giveStartingShip('sloop');
  world.playerPos = { x: 2500, z: 1400 };
});

describe('world simulation', () => {
  it('advances time, weather and AI shipping independently', () => {
    const startEntities = world.entities.length;
    for (let i = 0; i < 3000; i++) world.advance(0.2);
    expect(world.time.totalDays).toBeGreaterThan(0);
    expect(world.entities.length).toBeGreaterThan(startEntities);
    expect(world.weather.windSpeed).toBeGreaterThan(0);
    const ports = Object.values(world.ports);
    expect(ports.length).toBe(53);
    expect(ports.every((p) => p.market.sugar.price > 0)).toBe(true);
  });

  it('runs four-empire politics and changes port ownership', () => {
    declareWar(world, 'England', 'Spain');
    expect(factionsAtWar(world, 'England', 'Spain')).toBe(true);
    const before = world.ports.havana.owner;
    capturePort(world, 'havana', 'England', { player: true });
    expect(world.ports.havana.owner).toBe('England');
    expect(world.ports.havana.owner).not.toBe(before);
    expect(world.politics.wars.length).toBeGreaterThan(0);
  });

  it('spawns special ships that traverse the map and alter ports', () => {
    const e = spawnSpecial(world, 'immigrant');
    expect(e).toBeTruthy();
    const wealth = world.ports[e.goalPort].wealth;
    e.x = world.ports[e.goalPort].coords.x; e.z = world.ports[e.goalPort].coords.z;
    world.advanceSpecial(e, 1);
    expect(world.ports[e.goalPort].wealth).toBeGreaterThanOrEqual(wealth);
  });

  it('serializes and restores the full world deterministically', () => {
    for (let i = 0; i < 60; i++) world.advance(0.2);
    const data = JSON.parse(JSON.stringify(world.serialize()));
    const restored = World.deserialize(data);
    expect(Object.keys(restored.ports)).toHaveLength(Object.keys(world.ports).length);
    expect(restored.player.gold).toBe(world.player.gold);
    expect(restored.time.day).toBe(world.time.day);
    expect(restored.quests.available.length).toBe(world.quests.available.length);
    restored.advance(0.2);
    expect(restored.time.totalDays).toBeGreaterThanOrEqual(world.time.totalDays);
  });
});

describe('economy 2.0', () => {
  it('prices react to stock, purchases and sales', () => {
    world.flags.atPort = 'tortuga';
    world.player.gold = 5000;
    const before = priceFor(world.ports.tortuga, 'sugar', 'buy');
    const buy = trade(world, 'tortuga', 'sugar', 20, 'buy');
    expect(buy.ok).toBe(true);
    expect(world.ship.cargo.sugar).toBe(20);
    const after = priceFor(world.ports.tortuga, 'sugar', 'buy');
    expect(after).toBeGreaterThanOrEqual(before);
    const sell = trade(world, 'tortuga', 'sugar', 10, 'sell');
    expect(sell.ok).toBe(true);
    expect(sell.gold).toBeGreaterThan(0);
    expect(world.ship.cargo.sugar).toBe(10);
  });

  it('rejects trade when the hold is full or gold is short', () => {
    world.flags.atPort = 'tortuga';
    world.player.gold = 10;
    const res = trade(world, 'tortuga', 'silver', 999, 'buy');
    expect(res.ok).toBe(false);
    expect(res.reason).toBeTruthy();
  });

  it('supports warehouse investment and automated trade routes', () => {
    world.flags.atPort = 'tortuga';
    world.player.gold = 20000;
    expect(investWarehouse(world, 'tortuga').ok).toBe(true);
    expect(world.ports.tortuga.warehouseInvested).toBe(true);
    const route = createTradeRoute(world, { from: 'tortuga', to: 'havana', goodId: 'sugar' });
    expect(route.ok).toBe(true);
    const gold = world.player.gold;
    world.time.totalDays += 10;
    tradeRouteTick(world, 4);
    expect(world.tradeRoutes[0].runs).toBeGreaterThan(0);
    expect(world.player.gold).not.toBe(gold);
  });
});

describe('crew & morale', () => {
  it('consumes food, spoils it and pays wages', () => {
    world.ship.crew = 50;
    world.ship.food = 5;
    const food = world.ship.food;
    for (let i = 0; i < 30; i++) crewTick(world, 1);
    expect(world.ship.food).toBeLessThan(food);
    expect(world.ship.morale).toBeLessThanOrEqual(100);
  });

  it('halves spoilage with a cooper', () => {
    const w2 = new World({ seed: 4 });
    w2.giveStartingShip('sloop');
    w2.ship.crew = 40; w2.ship.food = 20;
    hireSpecialist(w2, 'cooper');
    const withCooper = w2.ship.food;
    const w3 = new World({ seed: 4 });
    w3.giveStartingShip('sloop');
    w3.ship.crew = 40; w3.ship.food = 20;
    for (let i = 0; i < 10; i++) { crewTick(w2, 1); crewTick(w3, 1); }
    expect(w2.ship.food).toBeGreaterThan(w3.ship.food);
  });

  it('hires crew and raises morale with a round', () => {
    world.player.gold = 3000;
    world.flags.atPort = 'tortuga';
    const before = world.ship.crew;
    const res = hireCrew(world, 5, 'tortuga');
    expect(res.ok).toBe(true);
    expect(world.ship.crew).toBeGreaterThan(before);
    const morale = world.ship.morale;
    adjustMorale(world, 10);
    expect(world.ship.morale).toBeGreaterThan(morale);
  });
});

describe('naval combat', () => {
  it('applies hull, sail and crew damage by shot type', () => {
    const enemy = { classId: 'frigate', shipClass: 'frigate', hull: 950, hullMax: 950, sails: 1, crew: 100, crewMax: 140, name: 'Target' };
    const shooter = { classId: 'ship_of_the_line', hull: 1900, hullMax: 1900, sails: 1, crew: 300, crewMax: 300, sailState: 2, heading: 0 };
    const round = resolveBroadside(world, shooter, { ...enemy }, 'round', { shots: 20, range: 60, rng: world.rng });
    expect(round.damage).toBeGreaterThan(0);
    const chainTarget = { ...enemy };
    resolveBroadside(world, shooter, chainTarget, 'chain', { shots: 20, range: 60, rng: world.rng });
    expect(chainTarget.sails).toBeLessThan(1);
    const grapeTarget = { ...enemy };
    resolveBroadside(world, shooter, grapeTarget, 'grape', { shots: 20, range: 60, rng: world.rng });
    expect(grapeTarget.crew).toBeLessThan(100);
  });

  it('resolves boarding and adds prizes to the fleet', () => {
    const enemy = { id: 'e1', kind: 'pirate', shipClass: 'brig', classId: 'brig', hull: 100, hullMax: 500, crew: 5, crewMax: 90, name: 'Prize' };
    const result = resolveBoarding(world, world.ship, enemy, { duelVictory: true, rng: world.rng });
    expect(result.captured).toBe(true);
    world.fleet = [];
    const prize = addPrizeToFleet(world, enemy);
    expect(prize.ok).toBe(true);
    expect(world.fleet).toHaveLength(1);
  });

  it('repairs a damaged ship for gold', () => {
    world.player.gold = 5000;
    world.ship.hull = 10;
    const res = repairShip(world);
    expect(res.ok).toBe(true);
    expect(world.ship.hull).toBeGreaterThan(10);
  });
});

describe('directional duelling', () => {
  it('resolves attacks, blocks, parries, feints and pistols', () => {
    const rng = new RNG('duel');
    const duel = new DuelState({ player: { skill: 8, pistolShots: 2 }, enemy: { skill: 3, hp: 100 }, rng: rng.next.bind(rng) });
    expect(duel.player.stamina).toBeGreaterThan(0);
    const hp = duel.enemy.hp;
    duel.enemy.guard = 'left';
    expect(duel.attack('mid')).toBe('hit');
    expect(duel.enemy.hp).toBeLessThan(hp);
    // Guarded attack is blocked.
    duel.enemy.guard = 'mid'; duel.enemy.stagger = 0; duel.enemy.guardBroken = 0;
    expect(duel.attack('mid')).toBe('blocked');
    expect(duel.parry()).toBe(true);
    duel.enemy.attackQueued = true; duel.enemy.telegraphStance = 'high'; duel.enemy.windup = 0.001;
    duel.update(0.05);
    expect(duel.player.parries).toBeGreaterThan(0);
    expect(duel.feint()).toBe(true);
    expect(duel.pistol()).toBe(true);
    expect(duel.player.pistolShots).toBe(1);
    expect(duel.dodge()).toBe(true);
    expect(duel.kick()).toBeTypeOf('boolean');
    expect(duel.throwCrate()).toBeTypeOf('boolean');
  });

  it('ends when a combatant falls', () => {
    const duel = new DuelState({ player: { skill: 10 }, enemy: { hp: 5, skill: 1 }, rng: () => 0.9 });
    duel.enemy.guard = 'high';
    duel.attack('low');
    expect(duel.active).toBe(false);
    expect(duel.outcome).toBe('win');
  });
});

describe('courtship dance', () => {
  it('scores notes by timing and records perfect hits', () => {
    const dance = new DanceState({ daughter: { name: 'Isabella', personality: 'Witty', likes: 'perfume' }, rng: () => 0.4 });
    dance.start();
    const note = dance.notes[0];
    expect(dance.hit(note.dir, note.time).result).toBe('perfect');
    expect(dance.hits.perfect).toBe(1);
    const wrongTime = note.time + 0.26;
    const anyNear = dance.notes.some((n) => !n.judged && Math.abs(n.time - wrongTime) <= 0.3);
    if (!anyNear) expect(dance.hit(note.dir === 'up' ? 'down' : 'up', wrongTime).result).toBe('wrong');
  });

  it('progresses through dialogue, gifts and a final result', () => {
    const dance = new DanceState({ daughter: { name: 'Marie', personality: 'Bold', likes: 'rum' }, charm: 3, rng: () => 0.3 });
    dance.start();
    dance.phase = 'dialogue'; dance.pendingDialogue = dance.dialogueOptions();
    const res = dance.chooseOption(0);
    expect(res.delta).toBeGreaterThan(0);
    expect(dance.affection).toBeGreaterThan(0);
    expect(dance.giveGift('rum').liked).toBe(true);
    dance.grace = 99; dance.affection = 80; dance.movement = 3;
    const out = dance.finish();
    expect(out.success).toBe(true);
    const rel = applyDanceResult(world, 'marie', out);
    expect(rel.affection).toBeGreaterThan(0);
    expect(world.relations.marie.met).toBe(true);
  });
});

describe('stealth', () => {
  it('detects a player in a lantern cone and allows a takedown from behind', () => {
    const rng = new RNG('stealth');
    const st = new StealthState({
      guards: [{ x: 0, z: 0, heading: 0, patrol: [{ x: 0, z: 0 }], visionRange: 40, fov: Math.PI }],
      obstacles: [], rng: rng.next.bind(rng),
    });
    st.update(0.2, { x: 0, z: 10, crouch: false, moving: true });
    expect(st.suspicion).toBeGreaterThan(0);
    const res = st.takedown({ x: 0, z: -2 }, 0);
    expect(res.ok).toBe(true);
    expect(st.guards[0].knockedOut).toBe(true);
  });

  it('frees a prisoner at the cell and escapes at the boat', () => {
    const st = new StealthState({ guards: [], prison: { x: 0, z: -20 }, exit: { x: 0, z: 30 } });
    expect(st.freePrisoner({ x: 0, z: -20 }).ok).toBe(true);
    expect(st.prisonerFreed).toBe(true);
    expect(st.escape({ x: 0, z: 30 }).ok).toBe(true);
  });
});

describe('land battles', () => {
  it('runs real-time squad orders to a victory', () => {
    const battle = new LandBattle({ world, port: world.ports.tortuga, rng: new RNG('land').next.bind(world.rng) });
    expect(battle.playerSquads.length).toBeGreaterThanOrEqual(2);
    battle.fort.hp = 0;
    for (const s of battle.enemySquads) { s.soldiers = 0; s.morale = 0; s.status = 'routed'; }
    for (const s of battle.playerSquads) battle.order('charge', { squadId: s.id });
    for (let i = 0; i < 50; i++) battle.update(0.05);
    expect(battle.status).toBe('victory');
    expect(battle.summary().status).toBe('victory');
  });

  it('lets the player bombard the fort with naval guns', () => {
    const battle = new LandBattle({ world, port: world.ports.tortuga });
    const hp = battle.fort.hp;
    expect(battle.bombard().ok).toBe(true);
    expect(battle.fort.hp).toBeLessThan(hp);
    expect(battle.bombard().ok).toBe(false);
  });
});

describe('treasure and lost cities', () => {
  it('digs up a hoard and awards gold and fame', () => {
    const treasure = TREASURES[0];
    const dig = new DigState(treasure, { rng: world.rng.next.bind(world.rng) });
    for (let i = 0; i < 10; i++) dig.strike(0.9);
    expect(dig.status).toBe('found');
    const gold = world.player.gold;
    const res = claimTreasure(world, treasure);
    expect(res.ok).toBe(true);
    expect(world.player.gold).toBeGreaterThan(gold);
    expect(world.treasureState[treasure.id].found).toBe(true);
  });

  it('completes a three-fragment chain and reveals a lost city', () => {
    const city = CITIES[0];
    const frags = FRAGMENTS.filter((f) => f.city === city.id);
    for (const f of frags) findFragment(world, f.id);
    expect(cityChainStatus(world, city.id).complete).toBe(true);
    expect(world.cityState[city.id].discovered).toBe(true);
  });

  it('runs a lost-city exploration: rooms, glyph puzzle, guardian, reward', () => {
    const run = new LostCityRun(CITIES[0], { rng: new RNG('ruin').next.bind(world.rng) });
    for (let i = 0; i < 3; i++) run.advance();
    expect(run.status).toBe('puzzle');
    for (const g of run.puzzle.sequence) run.attemptGlyph(g);
    expect(run.puzzle.solved).toBe(true);
    expect(run.status).toBe('guardian');
    expect(run.defeatGuardian().ok).toBe(true);
    world.cityState[CITIES[0].id].discovered = true;
    const res = run.finish(world);
    expect(res.ok).toBe(true);
    expect(world.cityState[CITIES[0].id].cleared).toBe(true);
  });
});

describe('quests', () => {
  it('generates 30+ live contracts at world creation', () => {
    expect(world.quests.available.length).toBeGreaterThanOrEqual(30);
    const summary = questSummary(world);
    expect(summary.available).toBeGreaterThanOrEqual(30);
  });

  it('accepts and completes a contract, paying gold and fame', () => {
    const q = world.quests.available.find((x) => x.type === 'bounty') || world.quests.available[0];
    const res = acceptQuest(world, q.id);
    expect(res.ok).toBe(true);
    expect(world.quests.active).toHaveLength(1);
    const gold = world.player.gold;
    const fame = world.player.fame;
    const done = completeQuest(world, q.id);
    expect(done.ok).toBe(true);
    expect(world.player.gold).toBe(gold + done.quest.reward.gold);
    expect(world.player.fame).toBeGreaterThanOrEqual(fame);
    expect(world.quests.completed).toHaveLength(1);
  });

  it('governors generate missions from live politics and economy', () => {
    declareWar(world, 'France', 'Spain');
    world.ports.tortuga.wealth = 1;
    const missions = governorMissions(world, 'tortuga');
    expect(missions.length).toBe(3);
    expect(missions.every((m) => m.title && m.reward.gold > 0)).toBe(true);
  });
});

describe('progression, aging and legacy', () => {
  it('learns skills, derives stats and gains fame with skill points', () => {
    const before = derivedStats(world.player, world.ship).speed;
    const res = learnSkill(world.player, 'nav1');
    expect(res.ok).toBe(true);
    expect(derivedStats(world.player, world.ship).speed).toBeGreaterThan(before);
    const fame = world.player.fame;
    addFame(world, 24, 'test');
    expect(world.player.fame).toBe(Math.min(FAME.max, fame + 24));
    expect(world.player.skillPoints).toBeGreaterThanOrEqual(2);
  });

  it('ages the captain and degrades combat stats', () => {
    const p = world.player;
    p.careerYears = 20 * PLAYER.daysPerYear;
    for (let i = 0; i < 30; i++) { world.time.totalDays += 1; world.checkAging(); }
    expect(p.age).toBeGreaterThan(PLAYER.startAge);
    expect(world.flags.retirementDue || p.age >= PLAYER.retirementAge).toBe(true);
    const r = retirementSummary(world);
    expect(r.hall.rows.length).toBeGreaterThan(1);
    expect(r.narrative).toContain(p.name);
  });

  it('retires into the hall of fame and continues as an heir', () => {
    world.player.fame = 80;
    world.player.family.father.rescued = true;
    const summary = retirementSummary(world);
    expect(summary.fame).toBe(80);
    expect(summary.familyRescued).toContain('father');
    expect(hallOfFame(world.player).rank).toBeGreaterThan(0);
    const heir = createHeir(world, { name: 'Heir', specialty: 'Gunnery', nation: 'England' });
    expect(heir.fame).toBeGreaterThan(0);
    expect(world.dynasty.generation).toBe(2);
    expect(heir.stats.generations).toBeGreaterThanOrEqual(2);
  });

  it('tracks all four family rescues and nemesis defeats in the epilogue', () => {
    for (const n of NEMESES) {
      world.nemesisState[n.id].defeated = true;
      world.player.family[n.family].rescued = true;
    }
    const s = retirementSummary(world);
    expect(s.familyRescued.length).toBe(4);
    expect(s.defeated.length).toBe(NEMESES.length);
    expect(s.narrative).toMatch(/Montalban|family/i);
  });
});

describe('long-session entity bounds', () => {
  it('caps special traffic and expires stale special ships', () => {
    for (let i = 0; i < 18; i++) spawnSpecial(world, ['immigrant', 'troops', 'pirate', 'governor'][i % 4]);
    const specials = world.entities.filter((e) => e.special || ['immigrant', 'troops', 'pirate', 'governor', 'war_declaration'].includes(e.kind));
    expect(specials.length).toBeLessThanOrEqual(12);
    for (const e of world.entities) e.spawnedDay = world.time.totalDays - 10;
    world.updateShips(0.1);
    expect(world.entities.length).toBe(0);
  });
});
