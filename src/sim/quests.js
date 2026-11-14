// Quests: a persistent generated contract board (30+ live contracts at world
// creation), governor missions shaped by live simulation state, and event-driven
// progress hooks used by combat, stealth, trade, treasure and conquest.
import { clamp } from '../core/rng.js';
import { QUEST_TEMPLATES, PORTS, PORT_BY_ID, GOODS, NEMESES, LEGENDS, CITIES } from './content.js';
import { portPosition } from './world.js';

let seq = 0;

export function createQuestLog(world) {
  seq = 0;
  const available = [];
  // Four contracts per template, spread across ports: 40 live contracts.
  for (const template of QUEST_TEMPLATES) {
    for (let i = 0; i < 4; i++) available.push(generateQuest(world, template));
  }
  return { available, active: [], completed: [], failed: [], boardDay: world.time.totalDays };
}

export function generateQuest(world, template, opts = {}) {
  const rng = world.rng;
  const originPort = opts.origin || PORT_BY_ID.get(rng.pick(PORTS).id);
  let destPort = opts.dest || PORT_BY_ID.get(rng.pick(PORTS).id);
  if (destPort.id === originPort.id) destPort = PORT_BY_ID.get(rng.pick(PORTS.filter((p) => p.id !== originPort.id)).id);
  const good = rng.pick(GOODS.filter((g) => g.id !== 'food'));
  const qty = rng.int(6, 24);
  const targetNames = ['The Greyhound', 'La Paloma', 'The Widow\u2019s Son', 'Black Nell', 'Santa Rosa', 'The Cormorant'];
  const target = rng.pick(targetNames);
  const rewardGold = template.reward?.gold || [400, 900];
  const gold = Math.round(rng.int(rewardGold[0], rewardGold[1]) * (1 + (world.era?.strength?.[originPort.nation] || 3) * 0.03));
  const vars = {
    target, origin: originPort.name, dest: destPort.name, orbit: rng.pick(PORTS).name,
    qty, good: good.name, port: originPort.name,
  };
  const fill = (s) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? k);
  const q = {
    id: `q_${++seq}_${template.id}`,
    template: template.id,
    type: template.type,
    title: fill(template.title),
    brief: fill(template.brief),
    objective: fill(template.objective),
    reward: { gold, fame: template.reward?.fame || 2, item: template.reward?.item || null },
    origin: originPort.id,
    dest: destPort.id,
    targetName: target,
    goodId: good.id,
    qty,
    risk: template.risk || 2,
    status: 'available',
    acceptedDay: null,
    deadlineDay: null,
    deadlineDays: template.deadlineDays || 12,
    progress: 0,
    targetEntityId: null,
    escortEntityId: null,
    contraband: !!template.contraband,
    turnInPort: originPort.id,
  };
  return q;
}

// Governor missions are generated from the live world, not a static list.
export function governorMissions(world, portId) {
  const port = world.ports[portId];
  if (!port) return [];
  const rng = world.rng;
  const out = [];
  const copy = (q) => ({ ...q, id: `${q.id}_gov${Math.floor(rng.next() * 1e6)}` });
  const hostilePorts = Object.values(world.ports).filter((p) => p.isPort && p.owner !== port.owner && world.isHostile(port.owner, p.owner));
  if (hostilePorts.length) {
    const target = rng.pick(hostilePorts);
    out.push(copy(generateQuest(world, QUEST_TEMPLATES.find((t) => t.id === 'take_port'), { origin: port, dest: target })));
  }
  if (port.wealth < 3) {
    out.push(copy(generateQuest(world, QUEST_TEMPLATES.find((t) => t.id === 'deliver_immigrants'), { origin: port })));
  }
  if (world.politics.wars.some(([a, b]) => a === port.owner || b === port.owner)) {
    out.push(copy(generateQuest(world, QUEST_TEMPLATES.find((t) => t.id === 'intercept_dispatch'), { origin: port })));
  }
  if (world.entities.some((e) => e.kind === 'nemesis' && e.alive)) {
    out.push(copy(generateQuest(world, QUEST_TEMPLATES.find((t) => t.id === 'bounty_nemesis'), { origin: port })));
  }
  out.push(copy(generateQuest(world, QUEST_TEMPLATES.find((t) => t.id === 'smuggle_contraband'), { origin: port })));
  // Trim to three, deterministic per port/day.
  const seed = (world.time.totalDays * 7 + portId.length * 13) % Math.max(1, out.length);
  const picked = [];
  for (let i = 0; i < 3 && out.length; i++) picked.push(out[(seed + i * 2) % out.length]);
  return picked;
}

export function acceptQuest(world, questId, { fromGovernor = false } = {}) {
  const log = world.quests;
  const idx = log.available.findIndex((q) => q.id === questId);
  if (idx < 0) return { ok: false, reason: 'No such contract' };
  if (log.active.length >= 6) return { ok: false, reason: 'You already carry six commissions' };
  const q = log.available.splice(idx, 1)[0];
  q.status = 'active';
  q.acceptedDay = world.time.totalDays;
  q.deadlineDay = world.time.totalDays + q.deadlineDays;
  log.active.push(q);
  world.log(`Accepted: ${q.title}.`, 'quest');

  // Spawn whatever the contract needs to exist in the world.
  if (q.type === 'bounty' || q.type === 'hunt') {
    if (q.type === 'hunt' && NEMESES.length) {
      const n = world.rng.pick(NEMESES.filter((x) => !world.nemesisState[x.id]?.defeated)) || NEMESES[0];
      q.targetNemesis = n.id;
      world.nemesisState[n.id].hunting = true;
      q.targetEntityId = null;
    } else {
      const e = world.ai.spawnShip({ kind: 'pirate', nation: 'Pirate', x: (world.playerPos?.x ?? 2000) + world.rng.float(-350, 350), z: (world.playerPos?.z ?? 1400) + world.rng.float(-350, 350), name: q.targetName });
      q.targetEntityId = e.id;
    }
  }
  if (q.type === 'intercept') {
    const e = world.ai.spawnShip({
      kind: 'navy', nation: world.ports[q.dest].owner,
      x: (world.playerPos?.x ?? 2000) + world.rng.float(-300, 300),
      z: (world.playerPos?.z ?? 1400) + world.rng.float(-300, 300),
      name: q.targetName, valuable: 900,
    });
    q.targetEntityId = e.id;
  }
  if (q.type === 'escort') {
    const e = world.ai.spawnShip({
      kind: 'merchant', nation: world.ports[q.origin].owner,
      x: world.playerPos?.x ?? 2000, z: world.playerPos?.z ?? 1400,
      name: q.targetName,
    });
    q.escortEntityId = e.id;
    e.escortQuest = q.id;
  }
  if (q.type === 'deliver' || q.type === 'delivery') {
    q.passengers = q.qty;
  }
  world.events.emit('questAccepted', { quest: q });
  return { ok: true, quest: q };
}

export function abandonQuest(world, questId) {
  const log = world.quests;
  const idx = log.active.findIndex((q) => q.id === questId);
  if (idx < 0) return { ok: false };
  const [q] = log.active.splice(idx, 1);
  q.status = 'available';
  q.deadlineDay = null;
  log.available.push(q);
  return { ok: true };
}

export function completeQuest(world, questId, { silent = false } = {}) {
  const log = world.quests;
  const idx = log.active.findIndex((q) => q.id === questId);
  if (idx < 0) return { ok: false };
  const [q] = log.active.splice(idx, 1);
  q.status = 'completed';
  q.completedDay = world.time.totalDays;
  log.completed.push(q);
  world.player.gold += q.reward.gold;
  world.player.stats.goldEarned += q.reward.gold;
  world.player.stats.questsDone++;
  world.awardFame(q.reward.fame || 2, `Completed: ${q.title}`);
  if (q.reward.item) {
    world.player.items[q.reward.item] = (world.player.items[q.reward.item] || 0) + 1;
  }
  if (!silent) {
    world.events.emit('questComplete', { quest: q });
    world.log(`Completed ${q.title}. ${q.reward.gold} gold.`, 'quest');
  }
  return { ok: true, quest: q };
}

export function failQuest(world, questId, reason = 'The deadline passed.') {
  const log = world.quests;
  const idx = log.active.findIndex((q) => q.id === questId);
  if (idx < 0) return { ok: false };
  const [q] = log.active.splice(idx, 1);
  q.status = 'failed';
  q.failReason = reason;
  log.failed.push(q);
  world.log(`Failed: ${q.title}. ${reason}`, 'quest');
  world.events.emit('questFailed', { quest: q });
  return { ok: true };
}

export function questTick(world, dt) {
  if (!world.quests) return;
  for (const q of [...world.quests.active]) {
    if (q.deadlineDay != null && world.time.totalDays > q.deadlineDay) failQuest(world, q.id, 'The deadline passed.');
    if (q.type === 'delivery' || q.type === 'escort') {
      if (world.flags.atPort === q.dest) {
        // Escortee must be alive and nearby.
        const escort = q.escortEntityId && world.entities.find((e) => e.id === q.escortEntityId && e.alive);
        if (q.type === 'delivery' || escort) completeQuest(world, q.id);
        else if (q.type === 'escort' && !escort) failQuest(world, q.id, 'The ship you swore to protect was lost.');
      }
    }
    if ((q.type === 'bounty' || q.type === 'intercept') && q.targetEntityId) {
      const t = world.entities.find((e) => e.id === q.targetEntityId);
      if (!t) completeQuest(world, q.id);
    }
    if (q.type === 'hunt' && q.targetNemesis && world.nemesisState[q.targetNemesis]?.defeated) {
      completeQuest(world, q.id);
    }
    if (q.type === 'smuggle' && world.flags.atPort === q.dest) {
      // Completed by landing the cargo (customs risk resolved in port mode).
      const held = world.ship?.cargo?.[q.goodId] || 0;
      if (held >= q.qty) completeQuest(world, q.id);
    }
    if (q.type === 'treasure' && world.flags.treasureFound) completeQuest(world, q.id);
    if (q.type === 'explore' && world.flags.fragmentFoundAt === q.origin) completeQuest(world, q.id);
    if (q.type === 'conquest' && world.ports[q.dest]?.owner === world.player.nation) completeQuest(world, q.id);
  }
}

// Notification hook from gameplay systems.
export function notifyQuest(world, type, data = {}) {
  if (!world.quests) return;
  for (const q of [...world.quests.active]) {
    if (type === 'shipDefeated' && q.targetEntityId === data.entityId) completeQuest(world, q.id);
    if (type === 'treasureFound' && q.type === 'treasure') completeQuest(world, q.id);
    if (type === 'portCaptured' && q.type === 'conquest' && q.dest === data.portId) completeQuest(world, q.id);
    if (type === 'prisonerFreed' && q.type === 'rescue' && q.dest === data.portId) completeQuest(world, q.id);
    if (type === 'docked' && (q.type === 'delivery') && q.dest === data.portId) completeQuest(world, q.id);
    if (type === 'fragmentFound' && q.type === 'explore') completeQuest(world, q.id);
    if (type === 'nemesisDefeated' && q.targetNemesis === data.nemesisId) completeQuest(world, q.id);
  }
  if (type === 'treasureFound') world.flags.treasureFound = true;
}

export function refreshBoard(world) {
  // Add fresh contracts over time, keeping the board alive.
  const log = world.quests;
  if (world.time.totalDays - log.boardDay < 5) return;
  log.boardDay = world.time.totalDays;
  const template = world.rng.pick(QUEST_TEMPLATES);
  log.available.push(generateQuest(world, template));
  if (log.available.length > 48) log.available.splice(0, log.available.length - 48);
}

export function questSummary(world) {
  const log = world.quests;
  return {
    available: log.available.length,
    active: log.active.map((q) => ({ ...q, daysLeft: q.deadlineDay ? Math.max(0, Math.ceil(q.deadlineDay - world.time.totalDays)) : null })),
    completed: log.completed.length,
    failed: log.failed.length,
  };
}

export function questMarkers(world) {
  const active = world.quests.active.map((q) => {
    const p = world.ports[q.type === 'escort' || q.type === 'delivery' ? q.dest : q.dest];
    return { quest: q, pos: p ? portPosition(p) : null, kind: q.type };
  });
  return active.filter((m) => m.pos);
}
