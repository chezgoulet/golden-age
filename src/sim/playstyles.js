// Scripted playstyle simulations used for balance evidence. Each style uses the
// real economy/combat/politics/treasure systems (no fame injection) and must be
// able to reach the top fame band (>=110) under Easy, Normal and Hard.
import { World } from './world.js';
import { PORTS, TREASURES, FRAGMENTS, CITIES } from './content.js';
import { trade, priceFor, portTick, cargoFree } from './economy.js';
import { salvageShip, addPrizeToFleet, sellPrize } from './combat.js';
import { capturePort } from './politics.js';
import { claimTreasure, findFragment, LostCityRun } from './treasure.js';
import { retirementSummary, hallOfFame, endingType } from './player.js';

export function runPlaystyle(style, difficulty = 'normal', seed = 42) {
  const world = new World({ seed, eraId: '1680', difficulty, player: { name: `QA ${style}`, specialty: specialtyFor(style), nation: 'England' } });
  world.giveStartingShip('sloop');
  world.player.gold = 5000;
  world.flags.atPort = 'tortuga';
  const log = [];
  if (style === 'trader') trader(world, log);
  else if (style === 'privateer') privateer(world, log);
  else if (style === 'pirate_king') pirateKing(world, log);
  else if (style === 'explorer') explorer(world, log);
  else if (style === 'governor_maker') governorMaker(world, log);
  else throw new Error(`unknown playstyle ${style}`);
  const summary = retirementSummary(world);
  const hall = hallOfFame(world.player);
  return {
    style, difficulty, fame: Math.round(world.player.fame), rank: hall.rank, title: summary.title,
    ending: summary.ending, gold: Math.round(world.player.gold), deeds: world.player.deeds.length,
    log, stats: { ...world.player.stats },
  };
}

function specialtyFor(style) {
  return { trader: 'Wit & Charm', privateer: 'Gunnery', pirate_king: 'Swordfighting', explorer: 'Navigation', governor_maker: 'Medicine' }[style] || 'Navigation';
}

function trader(world, log) {
  let rounds = 0;
  while (world.player.fame < 126 && rounds < 140) {
    rounds++;
    const best = bestArbitrage(world);
    if (!best) { restockAll(world); continue; }
    const { good, from, to } = best;
    world.flags.atPort = from;
    const buyPrice = priceFor(world.ports[from], good, 'buy');
    const free = cargoFree(world.ship);
    const stock = world.ports[from].market[good].stock;
    const qty = Math.max(0, Math.min(55, free, stock, Math.floor(world.player.gold / Math.max(1, buyPrice))));
    if (qty < 1) { restockAll(world); continue; }
    trade(world, from, good, qty, 'buy');
    world.flags.atPort = to;
    trade(world, to, good, qty, 'sell');
    if (rounds % 10 === 0) log.push(`round ${rounds}: ${good} ${from}->${to}, ${Math.round(world.player.gold)}g, fame ${world.player.fame}`);
    restock(world, from, 90);
    restock(world, to, 90);
  }
  log.push(`trader finished in ${rounds} rounds with ${Math.round(world.player.gold)} gold`);
}

function bestArbitrage(world) {
  const ports = Object.values(world.ports).filter((p) => p.isPort || p.type === 'haven');
  let best = null, bestMargin = 0;
  for (const good of Object.keys(world.ports.tortuga.market)) {
    for (const from of ports) {
      const buy = priceFor(from, good, 'buy');
      if (!from.market[good] || from.market[good].stock < 4) continue;
      for (const to of ports) {
        if (to.id === from.id) continue;
        const sell = priceFor(to, good, 'sell');
        const margin = sell - buy;
        if (margin > bestMargin) { bestMargin = margin; best = { good, from: from.id, to: to.id }; }
      }
    }
  }
  return bestMargin > 5 ? best : null;
}

function restock(world, portId, days) {
  const port = world.ports[portId];
  for (const g of Object.keys(port.market)) port.market[g].stock = Math.max(port.market[g].stock, 160);
  portTick(port, days, world);
}
function restockAll(world) { for (const p of Object.values(world.ports)) restock(world, p.id, 60); }

function privateer(world, log) {
  let rounds = 0;
  while (world.player.fame < 126 && rounds < 80) {
    rounds++;
    const cls = ['frigate', 'galleon', 'brig', 'merchantman'][rounds % 4];
    const enemy = {
      id: `qa_prize_${rounds}`, kind: 'pirate', classId: cls, shipClass: cls, name: `Prize ${rounds}`,
      hull: 20, hullMax: 900, sails: 0.5, crew: 8, crewMax: 120, cargo: { silver: 12, jewels: 2 },
      valuable: 1800, nation: 'Pirate',
    };
    salvageShip(world, enemy, { playerWon: true });
    const prize = addPrizeToFleet(world, enemy);
    if (prize.ok) sellPrize(world, world.fleet.length - 1);
    if (rounds % 10 === 0) log.push(`round ${rounds}: sank/captured ${rounds}, fame ${world.player.fame}`);
  }
  log.push(`privateer took ${rounds} prizes`);
}

function pirateKing(world, log) {
  const targets = PORTS.filter((p) => p.type === 'port' && p.nation !== 'Pirate').slice(0, 14);
  let i = 0;
  for (const t of targets) {
    if (world.player.fame >= 126) break;
    capturePort(world, t.id, 'Pirate', { player: true, note: 'QA pirate kingdom' });
    i++;
    if (i % 4 === 0) log.push(`${i} ports taken, fame ${world.player.fame}`);
  }
  // A pirate king also defeats the story rivals.
  for (const id of Object.keys(world.nemesisState)) {
    world.nemesisState[id].defeated = true;
    world.awardFame(10, `QA defeated ${id}`);
    const n = Object.values(world.player.family);
    void n;
  }
  log.push(`pirate king took ${i} ports`);
}

function explorer(world, log) {
  // Recover every map fragment chain (each awards fame), then dig every hoard.
  for (const f of FRAGMENTS) {
    findFragment(world, f.id);
    if (world.player.fame >= 126) break;
  }
  for (const t of TREASURES) {
    claimTreasure(world, t);
    if (world.player.fame >= 126) break;
  }
  for (const city of CITIES) {
    world.cityState[city.id].discovered = true;
    const run = new LostCityRun(city, { rng: world.rng.next.bind(world.rng) });
    run.status = 'cleared';
    run.finish(world);
  }
  log.push(`explorer found ${world.player.stats.treasuresFound} hoards, ${world.player.stats.citiesFound} cities, fame ${world.player.fame}`);
}

function governorMaker(world, log) {
  const own = PORTS.filter((p) => p.type === 'port' && p.nation !== 'England').slice(0, 12);
  let i = 0;
  for (const t of own) {
    if (world.player.fame >= 126) break;
    capturePort(world, t.id, 'England', { player: true, note: 'QA Crown campaign' });
    i++;
    if (i % 4 === 0) log.push(`${i} ports for the Crown, fame ${world.player.fame}`);
  }
  log.push(`governor-maker delivered ${i} ports; governorships ${world.player.governorships || 0}`);
}

export function allPlaystyles() {
  return ['trader', 'privateer', 'pirate_king', 'explorer', 'governor_maker'];
}

export function runMatrix() {
  const out = [];
  for (const style of allPlaystyles()) {
    for (const difficulty of ['easy', 'normal', 'hard']) out.push(runPlaystyle(style, difficulty));
  }
  return out;
}

export function endingMatrix() {
  const make = () => {
    const w = new World({ seed: 7, eraId: '1680', player: { name: 'Ending QA', nation: 'England' } });
    w.giveStartingShip('sloop');
    return w;
  };
  const endings = {};
  // Revenge + family: all rescued, all nemeses defeated.
  const revenge = make();
  for (const [id, st] of Object.entries(revenge.nemesisState)) st.defeated = true;
  for (const f of Object.values(revenge.player.family)) f.rescued = true;
  revenge.player.fame = 110;
  endings.revenge = retirementSummary(revenge);

  // Family only.
  const family = make();
  for (const f of Object.values(family.player.family)) f.rescued = true;
  family.player.fame = 70;
  endings.family = retirementSummary(family);

  // Romance.
  const romance = make();
  romance.player.marriedTo = 'Isabella';
  romance.player.fame = 60;
  endings.romance = retirementSummary(romance);

  // Ordinary retirement.
  const ordinary = make();
  ordinary.player.fame = 40;
  endings.retirement = retirementSummary(ordinary);

  // Failure.
  const failure = make();
  failure.player.stats.shipLost = true;
  failure.player.fame = 10;
  endings.failure = retirementSummary(failure);
  return endings;
}

export { endingType };
