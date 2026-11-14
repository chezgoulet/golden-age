import { describe, it, expect, vi } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { createCareer, skillEffects, addFame, declareWar, atWar, makePeace, tickCrew, ageTick, addItem, hasItem, totalCargo } from '../src/game/state.js';
import { createMarkets, priceOf, applyTrade, tickMarkets, bestSale } from '../src/world/economy.js';
import { QuestLog } from '../src/world/quests.js';
import { OceanFFT } from '../src/ocean/fft.js';
import { ShipRuntime } from '../src/ship/ship.js';
import { SHIP_DEFS } from '../src/game/data.js';

function world(eraId = '1680') {
  const w = createCareer({ name: 'Test', specialty: 'Navigation', nation: 'England', eraId, seed: 12345 });
  w.shipDefs = SHIP_DEFS;
  return w;
}
function stubGame(w) {
  return {
    world: w,
    playerShip: { x: 0, z: 0 },
    ui: { toast: vi.fn(), banner: vi.fn(), refreshQuests: vi.fn() },
    addFame: vi.fn(), changeReputation: vi.fn(), addItem: vi.fn(), addCargo: vi.fn(),
    cargoCount: () => 30, removeCargo: () => true, addLog: vi.fn(), sim: { spawnShip: () => ({ id: 'escort', alive: true }) },
    audio: { play: vi.fn() }, sound: { play: vi.fn() },
  };
}

describe('deterministic RNG', () => {
  it('is reproducible and stream-independent', () => {
    const a = new RNG(7, 'x'), b = new RNG(7, 'x'), c = new RNG(7, 'y');
    expect([a.next(), a.next(), a.next()]).toEqual([b.next(), b.next(), b.next()]);
    expect(c.next()).not.toBe(a.next());
  });
  it('shuffles without losing items', () => {
    const r = new RNG(3, 's');
    const arr = Array.from({ length: 50 }, (_, i) => i);
    expect(r.shuffle(arr).sort((x, y) => x - y)).toEqual(arr);
  });
});

describe('career and progression', () => {
  it('creates every era with the right starting fleet', () => {
    for (const era of ['1600', '1615', '1630', '1645', '1660', '1680']) {
      const w = world(era);
      expect(w.eraId).toBe(era);
      expect(w.fleet.length).toBe(1);
      expect(w.fleet[0].defId).toBeTruthy();
      expect(w.player.gold).toBeGreaterThan(0);
      expect(Object.keys(w.ports).length).toBeGreaterThan(40);
    }
  });
  it('applies specialty and skill effects', () => {
    const w = world();
    w.player.skills.sw1 = true;
    w.player.skills.sw3 = true;
    const eff = skillEffects(w.player);
    expect(eff.stamina).toBeGreaterThanOrEqual(0.1);
    expect(eff.parry).toBeGreaterThan(0);
    w.player.specialty = 'Gunnery';
    expect(skillEffects(w.player).reload).toBeGreaterThan(0.1);
  });
  it('caps fame at 126 and changes rank', () => {
    const w = world();
    addFame(w, 500, 'test');
    expect(w.player.fame).toBe(126);
    expect(w.player.title).toBeTruthy();
  });
  it('ages the captain and consumes food', () => {
    const w = world();
    const food = w.crew.food;
    for (let i = 0; i < 60; i++) { ageTick(w, 1); tickCrew(w, 1); }
    expect(w.player.age).toBeGreaterThan(22);
    expect(w.crew.food).toBeLessThan(food);
  });
  it('manages inventory and cargo', () => {
    const w = world();
    addItem(w, 'spyglass'); addItem(w, 'spyglass');
    expect(hasItem(w, 'spyglass')).toBe(true);
    expect(totalCargo(w).cap).toBeGreaterThan(0);
  });
});

describe('politics', () => {
  it('declares and ends wars', () => {
    const w = world();
    makePeace(w, 'England', 'Spain');
    expect(atWar(w, 'England', 'Spain')).toBe(false);
    declareWar(w, 'England', 'Spain');
    expect(atWar(w, 'England', 'Spain')).toBe(true);
    makePeace(w, 'England', 'Spain');
    expect(atWar(w, 'England', 'Spain')).toBe(false);
  });
});

describe('economy 2.0', () => {
  it('prices respond to stock and trades', () => {
    const w = world();
    w.goodsById = { sugar: { id: 'sugar', base: 50, name: 'Sugar' } };
    w.markets = createMarkets(Object.values(w.ports), [{ id: 'sugar', base: 50 }, { id: 'food', base: 18 }], new RNG(9));
    const before = priceOf(w, 'port_royale', 'sugar', 'buy');
    const stock = w.markets.port_royale.sugar.stock;
    applyTrade(w, 'port_royale', 'sugar', Math.max(1, Math.floor(stock / 2)), true);
    expect(priceOf(w, 'port_royale', 'sugar', 'buy')).toBeGreaterThan(before);
    expect(bestSale(w, 'port_royale', 'sugar')).toBeTruthy();
  });
  it('ticks production and consumption without NaN', () => {
    const w = world();
    w.goodsById = { food: { id: 'food', base: 18 }, sugar: { id: 'sugar', base: 50 } };
    w.markets = createMarkets(Object.values(w.ports), [{ id: 'food', base: 18 }, { id: 'sugar', base: 50 }], new RNG(2));
    tickMarkets(w, 30, new RNG(1, 'tick'));
    for (const m of Object.values(w.markets.port_royale)) {
      expect(Number.isFinite(m.stock)).toBe(true);
      expect(m.stock).toBeGreaterThanOrEqual(0);
      expect(m.demand).toBeGreaterThan(0);
    }
  });
});

describe('quest generation', () => {
  it('generates 30+ varied live offers', () => {
    const w = world();
    const log = new QuestLog(stubGame(w));
    const types = new Set();
    let count = 0;
    for (const port of ['port_royale', 'havana', 'tortuga', 'cartagena', 'nassau', 'barbados']) {
      for (let i = 0; i < 8; i++) {
        const q = log.offer(port, 'governor');
        if (q) { count++; types.add(q.type); expect(q.title.length).toBeGreaterThan(3); expect(q.reward.gold).toBeGreaterThan(0); }
      }
    }
    expect(count).toBeGreaterThanOrEqual(30);
    expect(types.size).toBeGreaterThanOrEqual(6);
  });
  it('accepts and completes a supply contract', () => {
    const w = world();
    const game = stubGame(w);
    const log = new QuestLog(game);
    const q = log.offer('port_royale', 'governor');
    q.type = 'supply'; q.targetPort = 'port_royale'; q.qty = 2; q.reward.gold = 500;
    log.accept(q);
    w.player.lastPort = 'port_royale';
    game.cargoCount = () => 5;
    log.tick();
    expect(w.quests.completed.length).toBeGreaterThan(0);
  });
});

describe('FFT ocean', () => {
  it('produces a finite, non-flat wave field', () => {
    const o = new OceanFFT({ N: 64, size: 220, seed: 4, windSpeed: 12 });
    o.update(2.4);
    const s = o.getStats();
    expect(Number.isFinite(s.min)).toBe(true);
    expect(Number.isFinite(s.max)).toBe(true);
    expect(s.max - s.min).toBeGreaterThan(0.2);
    expect(o.heightAt(5, 5)).toBeTypeOf('number');
  });
});

describe('ship physics', () => {
  it('accelerates on a reach and slows into the wind', () => {
    const def = SHIP_DEFS.sloop;
    const state = { hull: def.hull, sails: 100, crew: 40, upgrades: [], x: 0, z: 0, heading: 0 };
    const ship = new ShipRuntime(def, state, null);
    const env = { wind: { speed: 14, dir: 0 }, storm: 0, time: 1 };
    for (let i = 0; i < 200; i++) ship.update(0.1, { sailTarget: 1, rudder: 0 }, env);
    expect(ship.speed).toBeGreaterThan(2);
    const reach = ship.speed;
    ship.heading = Math.PI;
    for (let i = 0; i < 200; i++) ship.update(0.1, { sailTarget: 1, rudder: 0 }, env);
    expect(ship.speed).toBeLessThan(reach);
  });
  it('turns with the rudder', () => {
    const def = SHIP_DEFS.brigantine;
    const state = { hull: def.hull, sails: 100, crew: 60, upgrades: [], x: 0, z: 0, heading: 0 };
    const ship = new ShipRuntime(def, state, null);
    for (let i = 0; i < 100; i++) ship.update(0.1, { sailTarget: 1, rudder: 1 }, { wind: { speed: 12, dir: 1 }, storm: 0, time: i });
    expect(Math.abs(ship.heading)).toBeGreaterThan(0.05);
  });
});
