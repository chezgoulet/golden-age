// Supply-and-demand economy: per-port, per-good stock and demand, responsive
// to war, blockades, famine, player trades and AI merchant traffic.
import { clamp } from '../core/rng.js';

export const GOOD_IDS = ['food', 'rum', 'sugar', 'tobacco', 'cocoa', 'coffee', 'spices', 'cloth', 'lumber', 'salt', 'hides', 'pearls', 'silver', 'cannons', 'guns', 'jewels'];

export function createMarkets(ports, goods, rng) {
  const markets = {};
  for (const p of ports) {
    const market = {};
    for (const g of goods) {
      const isSpecialty = p.specialty === g.id || (g.id === 'food');
      const baseStock = Math.round((45 + p.wealth * 42) * (isSpecialty ? 2.1 : 0.65) * (0.75 + rng.next() * 0.5));
      const baseDemand = (0.7 + rng.next() * 0.6) * (isSpecialty ? 0.55 : 1.1) * (1 + (4 - p.wealth) * 0.03);
      market[g.id] = {
        stock: baseStock,
        demand: +baseDemand.toFixed(2),
        production: +(isSpecialty ? 8 + p.wealth * 4 : (g.id === 'food' ? 4 : 0.8 + rng.next() * 1.5)).toFixed(2),
        consumption: +(g.id === 'food' ? 1.4 + p.wealth * 0.5 : 0.5 + rng.next() * 0.9).toFixed(2),
        last: null,
      };
    }
    markets[p.id] = market;
  }
  return markets;
}

export function marketContext(world, portId) {
  const port = world.ports[portId];
  if (!port) return { war: false, blockade: 0, wealth: 1 };
  let war = false;
  const wars = world.politics?.wars || [];
  for (const [a, b] of wars) {
    if ((a === port.nation || b === port.nation) && ((a === world.player?.nation) || (b === world.player?.nation))) war = true;
  }
  // Any war involving the port's nation raises risk premium
  war = war || wars.some(([a, b]) => a === port.nation || b === port.nation);
  return { war, blockade: port.blockade || 0, wealth: port.wealth };
}

export function priceOf(world, portId, goodId, side = 'buy') {
  const port = world.ports[portId];
  const m = world.markets?.[portId]?.[goodId];
  const def = world.goodsById[goodId];
  if (!port || !m || !def) return def?.base ?? 10;
  const ctx = marketContext(world, portId);
  const baseStock = 60 + ctx.wealth * 55;
  const scarcity = clamp(1.55 - m.stock / baseStock, 0.45, 2.6);
  const demand = clamp(0.55 + m.demand * 0.55, 0.5, 1.9);
  const war = ctx.war ? 1.28 : 1;
  const blockade = 1 + ctx.blockade * 0.5;
  const wealth = 0.9 + ctx.wealth * 0.06;
  let price = def.base * scarcity * demand * war * blockade * wealth;
  price *= side === 'buy' ? 1.08 : 0.9;
  return Math.max(1, Math.round(price));
}

export function tradeVolume(world, portId, goodId) {
  const m = world.markets?.[portId]?.[goodId];
  return m ? Math.floor(m.stock) : 0;
}

export function applyTrade(world, portId, goodId, qty, isBuy) {
  const m = world.markets?.[portId]?.[goodId];
  if (!m) return false;
  m.stock = Math.max(0, m.stock + (isBuy ? -qty : qty));
  m.demand = clamp(m.demand + (isBuy ? 0.004 : -0.004) * qty, 0.4, 2.4);
  m.last = priceOf(world, portId, goodId, 'buy');
  return true;
}

// One simulation tick (call with game days elapsed).
export function tickMarkets(world, days, rng) {
  if (days <= 0) return;
  for (const [portId, market] of Object.entries(world.markets)) {
    const port = world.ports[portId];
    if (!port) continue;
    const ctx = marketContext(world, portId);
    for (const [goodId, m] of Object.entries(market)) {
      const production = m.production * (ctx.war ? 0.72 : 1) * (1 - (ctx.blockade || 0) * 0.5);
      const consumption = m.consumption * (1 + port.wealth * 0.08) * (ctx.blockade ? 1.5 : 1);
      const noise = 0.94 + rng.next() * 0.12;
      m.stock = clamp(m.stock + (production * noise - consumption) * days, 0, 900);
      // Demand drifts toward equilibrium, with war/wealth pressure
      const target = clamp(0.8 + (ctx.war ? 0.25 : 0) + (ctx.blockade || 0) * 0.4 + (1 - port.wealth / 4) * 0.2, 0.4, 2.4);
      m.demand = clamp(m.demand + (target - m.demand) * 0.08 * days + (rng.next() - 0.5) * 0.03 * days, 0.4, 2.4);
      // Famine risk
      if (goodId === 'food' && m.stock < 8 && rng.next() < 0.02 * days) port.famine = Math.min(3, (port.famine || 0) + 1);
      if (port.famine && goodId === 'food') m.stock = Math.min(m.stock, 30);
    }
    // Blockade slowly decays without a blockading fleet
    if (port.blockade) port.blockade = Math.max(0, port.blockade - 0.08 * days);
  }
}

export function bestTrade(world, portId) {
  const market = world.markets[portId];
  if (!market) return [];
  return Object.keys(market).map((g) => ({
    id: g, name: world.goodsById[g]?.name, price: priceOf(world, portId, g, 'buy'),
    buy: priceOf(world, portId, g, 'buy'), sell: priceOf(world, portId, g, 'sell'), stock: Math.floor(market[g].stock),
  })).sort((a, b) => a.price - b.price);
}

// Find the best arbitrage destination for a good (used by AI captains and the
// player's ledger).
export function bestSale(world, fromPort, goodId, exclude = []) {
  let best = null;
  for (const p of Object.values(world.ports)) {
    if (p.id === fromPort || exclude.includes(p.id) || p.type !== 'port') continue;
    const price = priceOf(world, p.id, goodId, 'sell');
    const risk = (world.politics?.wars || []).some(([a, b]) => a === p.nation || b === p.nation) ? 0.15 : 0;
    if (!best || price * (1 - risk) > best.score) best = { id: p.id, name: p.name, price, score: price * (1 - risk) };
  }
  return best;
}
