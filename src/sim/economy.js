// Economy 2.0: per-port supply and demand, war and blockade shocks, player
// price impact, warehouses, and automated AI trade routes. Pure logic; the
// market UI calls buy/sell and renders the results.
import { clamp } from '../core/rng.js';
import { ECONOMY, NATIONS } from './config.js';
import { GOODS, GOOD_BY_ID, PORTS, ITEM_BY_ID, SHIP_BY_ID, DAUGHTERS } from './content.js';

const SPECIALTY_BONUS = 2.4;

export function initPortState(base, world) {
  const rng = world.rng;
  const eraStrength = world.era?.strength?.[base.nation] ?? 3;
  const wealth = clamp(base.wealth + (eraStrength - 3) * 0.25 + rng.float(-0.3, 0.3), 1, 4);
  const state = {
    id: base.id,
    name: base.name,
    nation: base.nation,
    owner: base.nation,
    lat: base.lat, lon: base.lon, coords: base.coords,
    style: base.style, type: base.type, specialty: base.specialty, size: base.size,
    tagline: base.tagline,
    island: base.island,
    governor: base.governor,
    daughterId: base.daughterId,
    tavern: base.tavern,
    wealth, defense: base.defense,
    wealthF: wealth, defenseF: base.defense,
    garrison: Math.round(base.garrison * (0.8 + eraStrength * 0.08)),
    fortLevel: base.defense,
    unrest: 0,
    blockade: false,
    siege: 0,
    prosperity: 0.6 + wealth * 0.08,
    population: 400 + base.size * 600 + wealth * 400,
    market: {},
    warehouse: {},
    warehouseInvested: false,
    suspicion: 0,
    lastVisitDay: 0,
    visited: false,
    history: [{ day: 0, year: world.time.year, owner: base.nation, note: 'Founded' }],
    governorMood: 0.5,
    missionsDone: 0,
    taxRate: 0.05,
    isHaven: !!base.isHaven,
    isPort: base.type === 'port',
    specials: [],
  };
  for (const g of GOODS) {
    const produced = base.specialty === g.id;
    const stock = Math.round(
      (ECONOMY.stockPerWealth * wealth + 90) *
      (produced ? SPECIALTY_BONUS : 1) *
      rng.float(0.75, 1.25) *
      (g.id === 'food' || g.id === 'cannons' ? 1.3 : 1)
    );
    const demand = produced ? 0.55 : rng.float(0.8, 1.4);
    state.market[g.id] = { stock, demand, price: 0, target: stock };
  }
  recomputePrices(state, world);
  return state;
}

export function recomputePrices(port, world) {
  for (const g of GOODS) {
    const m = port.market[g.id];
    if (!m) continue;
    const base = g.base;
    const target = m.target || 100;
    const scarcity = clamp(Math.sqrt(target / Math.max(1, m.stock)), 0.45, 3.2);
    const demand = clamp(m.demand, 0.5, 2.2);
    let price = base * scarcity * demand;
    const atWar = world?.politics?.wars?.length > 0;
    const nationAtWar = world?.politics?.wars?.some(([a, b]) => a === port.owner || b === port.owner);
    if (port.blockade) price *= ECONOMY.blockadePriceShock;
    if (nationAtWar && (g.id === 'food' || g.id === 'cannons' || g.id === 'guns')) price *= 1.2;
    if (atWar && (g.id === 'silver' || g.id === 'jewels')) price *= 0.92;
    if (port.nation === 'Pirate' && g.id === 'rum') price *= 0.8;
    if (port.nation === 'Native') { if (g.id === 'maize') price *= 0.7; }
    m.price = Math.max(1, price);
  }
  return port.market;
}

export function priceFor(port, goodId, side = 'buy') {
  const m = port.market[goodId];
  if (!m) return 0;
  const mult = side === 'buy' ? ECONOMY.buyMarkup : ECONOMY.sellMarkdown;
  return Math.max(1, Math.round(m.price * mult));
}

export function portTick(port, dtGame, world) {
  // The simulation is compressed; restock/consume proportional to elapsed days.
  const days = dtGame / 60;
  if (days <= 0) return;
  for (const g of GOODS) {
    const m = port.market[g.id];
    if (!m) continue;
    const produced = port.specialty === g.id;
    const target = (ECONOMY.stockPerWealth * port.wealth + 90) * (produced ? SPECIALTY_BONUS : 1);
    m.target = target;
    const production = produced ? target * 0.02 * days : 0.4 * days;
    const consumption = (produced ? 0.3 : 1.4) * (g.id === 'food' ? 5 : 1) * days * (0.7 + m.demand * 0.4);
    m.stock = clamp(m.stock + production - consumption, 0, target * 3.5);
    m.price = 0;
  }
  recomputePrices(port, world);
  port.wealthF = clamp(port.wealthF + (port.prosperity - 0.6) * 0.004 * days, 1, 4.6);
  port.wealth = Math.round(port.wealthF);
  port.suspicion = Math.max(0, port.suspicion - 0.02 * days);
  if (port.blockade && port.unrest < 0.5) port.unrest += 0.01 * days;
  if (!port.blockade) port.unrest = Math.max(0, port.unrest - 0.01 * days);
}

export function cargoWeight(ship) {
  let w = 0;
  for (const [id, qty] of Object.entries(ship?.cargo || {})) w += (GOOD_BY_ID.get(id)?.weight ?? 1) * qty;
  return w;
}
export function cargoFree(ship) {
  const cls = SHIP_BY_ID.get(ship?.classId);
  return (cls?.cargo ?? 0) - cargoWeight(ship);
}

// Buy or sell. Returns { ok, qty, gold, reason }.
export function trade(world, portId, goodId, qty, side, { contraband = false } = {}) {
  const port = world.ports[portId];
  const ship = world.ship;
  const good = GOOD_BY_ID.get(goodId);
  if (!port || !ship || !good) return { ok: false, reason: 'No market' };
  qty = Math.floor(qty);
  if (qty <= 0) return { ok: false, reason: 'Nothing to trade' };
  const m = port.market[goodId];
  if (!m) return { ok: false, reason: 'Not traded here' };
  const price = priceFor(port, goodId, side);
  const player = world.player;
  const haggle = 1 - clamp(world.modifiers?.haggle || 0, 0, 0.35);
  const unit = Math.max(1, Math.round(price * haggle));

  if (side === 'buy') {
    if (!world.flags.atPort) return { ok: false, reason: 'Must be in port' };
    qty = Math.min(qty, Math.floor(m.stock));
    if (qty <= 0) return { ok: false, reason: 'Out of stock' };
    const free = cargoFree(ship);
    qty = Math.min(qty, Math.floor(free / good.weight));
    if (qty <= 0) return { ok: false, reason: 'Hold is full' };
    const cost = qty * unit;
    if (cost > player.gold) {
      qty = Math.floor(player.gold / unit);
      if (qty <= 0) return { ok: false, reason: 'Not enough gold' };
    }
    const total = qty * unit;
    player.gold -= total;
    ship.cargo[goodId] = (ship.cargo[goodId] || 0) + qty;
    ship.costBasis = ship.costBasis || {};
    ship.costBasis[goodId] = (ship.costBasis[goodId] || 0) + total;
    m.stock -= qty;
    // Buying shifts price upward.
    m.price = Math.max(1, m.price * (1 + 0.006 * qty));
    recomputePrices(port, world);
    if (m.stock < m.target * 0.15) port.prosperity = clamp(port.prosperity - 0.01, 0, 1.2);
    world.events?.emit?.('trade', { portId, goodId, qty, side, gold: total });
    if (contraband && ECONOMY.contraband.includes(goodId)) {
      port.suspicion += 0.04;
      if (port.suspicion > 1) world.events?.emit?.('customs', { portId, goodId });
    }
    return { ok: true, qty, gold: total, price: unit };
  }

  // sell
  const held = ship.cargo[goodId] || 0;
  qty = Math.min(qty, held);
  if (qty <= 0) return { ok: false, reason: 'You have none' };
  // A glutted market pays less.
  const absorbed = Math.min(qty, Math.max(1, Math.floor(m.stock * 0.5)));
  const total = absorbed * unit;
  const heldQty = Math.max(1, held);
  ship.costBasis = ship.costBasis || {};
  const basis = (ship.costBasis[goodId] || 0) * (absorbed / heldQty);
  ship.costBasis[goodId] = Math.max(0, (ship.costBasis[goodId] || 0) - basis);
  const profit = total - basis;
  player.gold += total;
  player.stats.goldEarned += total;
  player.stats.tradeProfit = (player.stats.tradeProfit || 0) + profit;
  const fameBefore = Math.floor(Math.max(0, player.stats.tradeProfit - profit) / 2500);
  const fameAfter = Math.floor(Math.max(0, player.stats.tradeProfit) / 2500);
  if (fameAfter > fameBefore) world.awardFame(fameAfter - fameBefore, 'Trade profits');
  awardWealthMilestones(world);
  ship.cargo[goodId] = held - absorbed;
  if (ship.cargo[goodId] <= 0) delete ship.cargo[goodId];
  m.stock += absorbed;
  m.price = Math.max(1, m.price * (1 - 0.004 * absorbed));
  recomputePrices(port, world);
  port.prosperity = clamp(port.prosperity + absorbed * 0.00005, 0, 1.2);
  world.events?.emit?.('trade', { portId, goodId, qty: absorbed, side, gold: total });
  return { ok: true, qty: absorbed, gold: total, price: unit };
}

export function investWarehouse(world, portId) {
  const port = world.ports[portId];
  if (!port) return { ok: false, reason: 'No such port' };
  if (port.warehouseInvested) return { ok: false, reason: 'Already invested' };
  const cost = 1200 + port.wealth * 400;
  if (world.player.gold < cost) return { ok: false, reason: 'Not enough gold' };
  world.player.gold -= cost;
  port.warehouseInvested = true;
  port.warehouse = port.warehouse || {};
  world.log(`Invested ${cost} gold in a warehouse at ${port.name}.`, 'trade');
  world.events?.emit?.('invest', { portId, cost });
  return { ok: true, cost };
}

export function warehouseDeposit(world, portId, goodId, qty) {
  const port = world.ports[portId], ship = world.ship;
  if (!port?.warehouseInvested) return { ok: false, reason: 'No warehouse here' };
  qty = Math.min(Math.floor(qty), ship.cargo?.[goodId] || 0);
  const stored = Object.values(port.warehouse).reduce((a, b) => a + b, 0);
  qty = Math.min(qty, ECONOMY.warehouseCapacity - stored);
  if (qty <= 0) return { ok: false, reason: 'Warehouse full' };
  ship.cargo[goodId] -= qty;
  if (ship.cargo[goodId] <= 0) delete ship.cargo[goodId];
  port.warehouse[goodId] = (port.warehouse[goodId] || 0) + qty;
  return { ok: true, qty };
}
export function warehouseWithdraw(world, portId, goodId, qty) {
  const port = world.ports[portId], ship = world.ship;
  if (!port?.warehouseInvested) return { ok: false, reason: 'No warehouse here' };
  const good = GOOD_BY_ID.get(goodId);
  qty = Math.min(Math.floor(qty), port.warehouse[goodId] || 0, Math.floor(cargoFree(ship) / (good?.weight || 1)));
  if (qty <= 0) return { ok: false, reason: 'Nothing to load' };
  port.warehouse[goodId] -= qty;
  if (port.warehouse[goodId] <= 0) delete port.warehouse[goodId];
  ship.cargo[goodId] = (ship.cargo[goodId] || 0) + qty;
  return { ok: true, qty };
}

// ---- Automated trade routes (AI captains) ----
export function createTradeRoute(world, { from, to, goodId, shipClass = 'fluyt', captain = 'Captain Hale' }) {
  const fromPort = world.ports[from], toPort = world.ports[to];
  if (!fromPort || !toPort) return { ok: false, reason: 'Unknown port' };
  const cls = SHIP_BY_ID.get(shipClass);
  const cost = (cls?.price ?? 3000) * 0.8;
  if (world.player.gold < cost) return { ok: false, reason: `Need ${Math.round(cost)} gold to buy a ship for the route` };
  world.player.gold -= cost;
  world.tradeRoutes = world.tradeRoutes || [];
  const route = {
    id: `route_${world.tradeRoutes.length + 1}`,
    from, to, goodId, shipClass, captain,
    qty: Math.min(40, Math.floor((cls?.cargo ?? 100) / 2)),
    runs: 0, profit: 0, active: true, lastRunDay: world.time.totalDays,
  };
  world.tradeRoutes.push(route);
  world.log(`${captain} will run ${goodId} from ${fromPort.name} to ${toPort.name}.`, 'trade');
  return { ok: true, route, cost };
}

export function tradeRouteTick(world, days) {
  const routes = world.tradeRoutes || [];
  for (const r of routes) {
    if (!r.active) continue;
    if (world.time.totalDays - r.lastRunDay < 4) continue;
    r.lastRunDay = world.time.totalDays;
    const from = world.ports[r.from], to = world.ports[r.to];
    if (!from || !to) continue;
    const buy = priceFor(from, r.goodId, 'buy');
    const sell = priceFor(to, r.goodId, 'sell');
    const gross = Math.max(0, (sell - buy) * r.qty);
    const wages = Math.round(r.qty * 0.8 + 40);
    const profit = Math.round(gross - wages);
    r.runs++;
    r.profit += profit;
    const share = Math.round(profit * 0.6);
    world.player.gold = Math.max(0, world.player.gold + share);
    world.player.stats.goldEarned += Math.max(0, share);
    if (share > 0) world.events?.emit?.('routeProfit', { route: r, profit: share });
    // The route itself moves prices.
    to.market[r.goodId] && (to.market[r.goodId].stock += r.qty);
    from.market[r.goodId] && (from.market[r.goodId].stock -= Math.min(r.qty, from.market[r.goodId].stock));
    recomputePrices(from, world); recomputePrices(to, world);
  }
}

export function bestTradeGoods(world, portId, limit = 3) {
  const port = world.ports[portId];
  if (!port) return [];
  return GOODS
    .map((g) => ({ good: g, price: priceFor(port, g.id, 'buy'), stock: port.market[g.id].stock }))
    .filter((x) => x.stock > 4)
    .sort((a, b) => (a.price / a.good.base) - (b.price / b.good.base))
    .slice(0, limit);
}

// Demand report for the market UI: where a good sells dearest.
export function bestSellPorts(world, goodId, limit = 4) {
  return Object.values(world.ports)
    .map((p) => ({ port: p, price: priceFor(p, goodId, 'sell') }))
    .sort((a, b) => b.price - a.price)
    .slice(0, limit);
}

export const WEALTH_MILESTONES = [10000, 50000, 100000, 250000, 500000];
const WEALTH_FAME = [3, 6, 10, 15, 20];

export function awardWealthMilestones(world) {
  const p = world.player;
  p.stats.wealthAwards = p.stats.wealthAwards || [];
  let gained = 0;
  for (let i = 0; i < WEALTH_MILESTONES.length; i++) {
    if (p.gold >= WEALTH_MILESTONES[i] && !p.stats.wealthAwards.includes(WEALTH_MILESTONES[i])) {
      p.stats.wealthAwards.push(WEALTH_MILESTONES[i]);
      gained += WEALTH_FAME[i];
    }
  }
  if (gained) world.awardFame(gained, `A fortune of ${fmtShort(p.gold)} gold`);
  return gained;
}

function fmtShort(n) { return n >= 1000 ? `${Math.round(n / 1000)}k` : String(n); }

export function availabilityForShipyard(world, port) {
  const year = world.time.year;
  return [...SHIP_BY_ID.values()]
    .filter((s) => s.eraMin <= year && s.nations.some((n) => n === port.owner || n === port.nation || n === 'all'))
    .sort((a, b) => a.price - b.price);
}

export function itemStock(port) {
  // Ports with wealth 3-4 stock the finer things.
  const rngish = (id) => (Math.abs(hashCode(port.id + id)) % 100) / 100;
  return [...ITEM_BY_ID.values()].filter((i) => {
    if (i.type === 'map' || i.type === 'treasure') return false;
    if (i.price > 2000) return port.wealth >= 3;
    if (i.price > 800) return port.wealth >= 2 || rngish(i.id) > 0.5;
    return rngish(i.id) > 0.25;
  });
}

function hashCode(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}

export function daughtersForPort(portId) {
  return DAUGHTERS.filter((d) => d.port === portId);
}

export function neutralNations() { return NATIONS.filter((n) => n !== 'Pirate' && n !== 'Native'); }
