// Dynamic quest generation and tracking. Offers are drawn from live simulation
// state: the ships, ports, wars and shortages that currently exist.
import { RNG, clamp } from '../core/rng.js';
import { PORT_LIST, PORT_DEFS, NEMESES, TREASURES, DAUGHTERS, GOODS_BY_ID } from '../game/data.js';
import { bus } from '../core/events.js';

const TEMPLATES = [
  { id: 'escort', weight: 2.2, title: (p, w) => `Escort to ${p}`, desc: (p, w) => `A merchant convoy must reach ${p} before the week is out. The sea is thick with privateers.`, target: 'Keep the convoy alive and sail within sight of the harbour.' },
  { id: 'intercept', weight: 2.0, title: (p, w) => `Intercept the ${w.ship}`, desc: (p, w) => `A ${w.nation} dispatch ship is carrying orders to ${p}. Take her, sink her, or drive her off.`, target: 'Destroy or capture the target vessel.' },
  { id: 'rescue', weight: 1.5, title: (p) => `The Prisoner of ${p}`, desc: (p) => `A friend of the governor is held in ${p}. The jail is guarded, but the night is long.`, target: 'Infiltrate the town and free the prisoner.' },
  { id: 'smuggle', weight: 1.6, title: (p) => `Quiet Cargo for ${p}`, desc: (p) => `Deliver the crates to ${p} without attracting the customs cutter. No questions asked.`, target: 'Arrive at the port with the contraband intact.' },
  { id: 'bounty', weight: 1.8, title: (p, w) => `Bounty: ${w.captain}`, desc: (p, w) => `${w.captain} has been preying on shipping near ${p}. The governor will pay for his colours.`, target: 'Defeat the pirate captain in battle.' },
  { id: 'treasure', weight: 1.4, title: () => 'Chart the Reefs', desc: (p, w) => `An old sailor swears there is a chest buried near ${p}. He will sell you the bearings.`, target: 'Sail to the marked spot and dig.' },
  { id: 'supply', weight: 1.2, title: (p, w) => `Grain for ${p}`, desc: (p, w) => `${p} is short of food. Bring ${w.qty} tons of provisions and the town will remember it.`, target: 'Deliver the food and dock.' },
  { id: 'sack', weight: 0.8, title: (p) => `Reduce ${p}`, desc: (p) => `The governor wants ${p} humbled. Take the fort and the town is yours to spare or sack.`, target: 'Win the land battle at the fort.' },
];

export class QuestLog {
  constructor(game) {
    this.game = game;
    this.rng = new RNG(game.world?.seed || 1, 'questlog');
    this.seq = 1;
  }
  offer(portId, giver = 'governor') {
    const w = this.game.world;
    const port = w.ports[portId];
    if (!port) return null;
    const t = this.rng.weighted(TEMPLATES.filter((q) => q.id !== 'sack' || port.nation !== w.player.nation), (q) => q.weight);
    const enemyPorts = Object.values(w.ports).filter((p) => p.type === 'port' && p.nation !== port.nation);
    const dest = this.rng.pick(enemyPorts.length ? enemyPorts : Object.values(w.ports).filter((p) => p.type === 'port'));
    const ai = w.aiShips.filter((s) => s.alive && (s.kind === 'merchant' || s.kind === 'pirate' || s.kind === 'warship'));
    const ship = ai.length ? this.rng.pick(ai) : null;
    const q = {
      id: `q_${Date.now().toString(36)}_${this.seq++}`,
      type: t.id,
      giver, portId,
      title: '',
      desc: '',
      objective: '',
      targetPort: dest?.id || portId,
      targetShipId: ship?.id || null,
      qty: 5 + Math.floor(this.rng.next() * 15),
      good: this.rng.pick(['food', 'rum', 'sugar', 'tobacco', 'cocoa', 'spices']),
      reward: { gold: 0, fame: 2, rep: 6, item: null, map: null },
      status: 'offered',
      progress: 0, target: 1,
      createdDay: Math.floor(w.clock.totalDays),
      expiresDay: Math.floor(w.clock.totalDays) + 14,
      shipName: ship?.name || 'a trader',
      captain: ship?.captain || 'a nameless rogue',
      nation: ship?.nation || dest?.nation || 'Spain',
    };
    const ctx = { nation: q.nation, ship: q.shipName };
    q.title = t.title(dest?.name || port.name, { ...q, nation: q.nation, ship: q.shipName });
    q.desc = t.desc(dest?.name || port.name, { ...q, captain: q.captain, nation: q.nation, qty: q.qty });
    q.objective = t.target;
    switch (t.id) {
      case 'escort': q.reward.gold = 700 + port.wealth * 160; q.reward.fame = 2; q.reward.rep = 8; break;
      case 'intercept': q.reward.gold = 900 + port.wealth * 180; q.reward.fame = 3; q.reward.rep = 10; break;
      case 'rescue': q.reward.gold = 600; q.reward.fame = 4; q.reward.rep = 10; break;
      case 'smuggle': q.reward.gold = 1000; q.reward.fame = 2; q.reward.rep = -4; break;
      case 'bounty': q.reward.gold = 1200; q.reward.fame = 4; q.reward.rep = 8; break;
      case 'treasure': {
        const map = TREASURES.find((tr) => !w.treasure.ownedMaps.includes(tr.id) && !w.treasure.dug.includes(tr.id));
        if (map) q.reward.map = map.id;
        q.reward.gold = 200; q.reward.fame = 2; break;
      }
      case 'supply': q.reward.gold = 500 + q.qty * 30; q.reward.fame = 1; q.reward.rep = 6; break;
      case 'sack': q.reward.gold = 2200; q.reward.fame = 6; q.reward.rep = -6; break;
    }
    return q;
  }
  refreshOffers() {
    const w = this.game.world;
    // Keep 3 offers per major port, refreshed on the hour.
    const ports = Object.values(w.ports).filter((p) => p.type === 'port');
    if (!w.quests.offers.length || this.rng.next() < 0.25) {
      const port = this.rng.pick(ports);
      const q = this.offer(port.id, 'governor');
      if (q) {
        w.quests.offers = w.quests.offers.filter((o) => o.portId !== port.id || Math.floor(w.clock.totalDays) - o.createdDay < 7);
        if (!w.quests.offers.find((o) => o.portId === port.id && o.title === q.title)) w.quests.offers.push(q);
        if (w.quests.offers.length > 24) w.quests.offers.shift();
      }
    }
  }
  offersFor(portId) {
    const w = this.game.world;
    const list = w.quests.offers.filter((q) => q.portId === portId && q.status === 'offered');
    while (list.length < 2) {
      const q = this.offer(portId, 'governor');
      if (!q) break;
      w.quests.offers.push(q);
      list.push(q);
    }
    return list;
  }
  accept(quest) {
    const w = this.game.world;
    if (w.quests.active.find((q) => q.id === quest.id)) return;
    quest.status = 'active';
    quest.acceptedDay = Math.floor(w.clock.totalDays);
    w.quests.active.push(quest);
    w.quests.offers = w.quests.offers.filter((q) => q.id !== quest.id);
    this.game.ui.toast(`Quest accepted: ${quest.title}`, 'good');
    if (quest.type === 'treasure' && quest.reward.map) {
      w.treasure.ownedMaps.push(quest.reward.map);
      this.game.ui.toast('A treasure map is pressed into your hand.', 'good');
    }
    if (quest.type === 'escort') this.spawnEscort(quest);
    if (quest.type === 'smuggle') this.game.addCargo(quest.good, quest.qty, true);
    this.game.addLog(`Accepted: ${quest.title}`, 'quest');
  }
  spawnEscort(quest) {
    const w = this.game.world;
    const sim = this.game.sim;
    const fromPort = w.ports[quest.portId];
    const ship = sim.spawnShip('merchant', { port: fromPort, nation: w.player.nation, name: 'The Governor\u2019s Freight', shipId: 'merchantman' });
    ship.mission = 'escort';
    ship.questId = quest.id;
    ship.state = 'patrol';
    ship.targetPort = quest.targetPort;
    quest.escortShipId = ship.id;
    this.game.ui.toast('The convoy is waiting off the harbour mouth.', 'info');
  }
  tick() {
    const w = this.game.world;
    const day = Math.floor(w.clock.totalDays);
    for (const q of [...w.quests.active]) {
      if (q.expiresDay && day > q.expiresDay) {
        q.status = 'failed';
        w.quests.active = w.quests.active.filter((x) => x.id !== q.id);
        w.quests.completed.push({ ...q, status: 'failed' });
        this.game.ui.toast(`Quest failed: ${q.title}`, 'bad');
        continue;
      }
      if (q.type === 'escort') {
        const ship = w.aiShips.find((s) => s.id === q.escortShipId && s.alive);
        if (!ship) {
          q.status = 'failed';
          w.quests.active = w.quests.active.filter((x) => x.id !== q.id);
          w.quests.completed.push({ ...q, status: 'failed' });
          this.game.ui.toast('The convoy was lost.', 'bad');
        } else {
          const ps = this.game.playerShip;
          const pdist = Math.hypot(ship.x - ps.x, ship.z - ps.z);
          q.progress = pdist < 1.2 ? 1 : 0;
          if (ship.arrived && ship.targetPort === q.targetPort) this.complete(q);
        }
      }
      if (q.type === 'supply') {
        if (this.game.world.player.lastPort === q.targetPort && this.game.cargoCount('food') >= q.qty) {
          this.complete(q);
        }
      }
      if (q.type === 'smuggle') {
        if (this.game.world.player.lastPort === q.targetPort) {
          this.game.removeCargo(q.good, q.qty);
          this.complete(q);
        }
      }
    }
    // Remove expired offers
    w.quests.offers = w.quests.offers.filter((q) => q.status === 'offered' && day - q.createdDay < 10);
  }
  complete(q) {
    const w = this.game.world;
    if (q.status === 'completed') return;
    q.status = 'completed';
    w.quests.active = w.quests.active.filter((x) => x.id !== q.id);
    w.quests.completed.push(q);
    w.player.stats.questsDone++;
    w.player.gold += q.reward.gold;
    w.player.goldEarned += q.reward.gold;
    this.game.addFame(q.reward.fame, q.title);
    if (q.reward.rep) this.game.changeReputation(w.ports[q.portId]?.nation || 'England', q.reward.rep);
    if (q.reward.item) this.game.addItem(q.reward.item);
    if (q.reward.map && !w.treasure.ownedMaps.includes(q.reward.map)) w.treasure.ownedMaps.push(q.reward.map);
    this.game.ui.toast(`Quest complete: ${q.title} — +${q.reward.gold} gold, +${q.reward.fame} fame`, 'good');
    this.game.addLog(`Completed: ${q.title}`, 'quest');
    this.game.sound?.play('quest_complete');
    this.game.ui.refreshQuests?.();
  }
  onKill(ship) {
    const w = this.game.world;
    for (const q of [...w.quests.active]) {
      if (q.type === 'intercept' && q.targetShipId === ship.id) this.complete(q);
      if (q.type === 'bounty' && q.captain === ship.captain) this.complete(q);
    }
    for (const q of [...w.quests.offers]) {
      if (q.targetShipId === ship.id) q.targetShipId = null;
    }
  }
  onArrive(portId) {
    const w = this.game.world;
    for (const q of [...w.quests.active]) {
      if (q.targetPort === portId && (q.type === 'escort')) {
        const ship = w.aiShips.find((s) => s.id === q.escortShipId && s.alive);
        if (ship) this.complete(q);
      }
    }
  }
  onRescue(portId) {
    const w = this.game.world;
    for (const q of [...w.quests.active]) {
      if (q.type === 'rescue' && q.targetPort === portId) this.complete(q);
    }
  }
}
