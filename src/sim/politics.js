// Four-crown political simulation. Wars start and end without the player.
// Ports change hands, wealth and defences shift, and special ships physically
// cross the map carrying immigrants, troops, governors and declarations of war.
import { clamp } from '../core/rng.js';
import { PORTS, NEMESES, CITIES } from './content.js';
import { portPosition } from './world.js';

const EMPIRES = ['England', 'France', 'Spain', 'Netherlands'];

export function initPolitics(era, rng) {
  const reputations = {};
  for (const n of EMPIRES) reputations[n] = 0;
  const wars = (era?.wars || []).map(([a, b]) => [a, b]);
  return {
    reputations,
    wars,
    tension: 0.25,
    lastEventDay: 0,
    warHistory: wars.map(([a, b]) => ({ day: 0, year: era?.startYear ?? 1680, a, b, action: 'war' })),
    standings: { ...(era?.strength || {}) },
  };
}

export function factionsAtWar(world, a, b) {
  if (!a || !b || a === b) return false;
  return world.politics.wars.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}

export function declareWar(world, a, b) {
  if (!a || !b || a === b) return false;
  if (factionsAtWar(world, a, b)) return false;
  world.politics.wars.push([a, b]);
  world.politics.tension = clamp(world.politics.tension + 0.2, 0, 1);
  world.politics.warHistory.push({ day: world.time.totalDays, year: world.time.year, a, b, action: 'war' });
  world.events.emit('worldEvent', { text: `${a} and ${b} are at war. Every flag is a question now.`, kind: 'war' });
  world.log(`${a} declares war on ${b}.`, 'politics');
  // A declaration is delivered by a physical dispatch ship.
  spawnSpecial(world, 'war_declaration', a, randomPort(world, b));
  return true;
}

export function makePeace(world, a, b) {
  const before = world.politics.wars.length;
  world.politics.wars = world.politics.wars.filter(([x, y]) => !((x === a && y === b) || (x === b && y === a)));
  if (world.politics.wars.length === before) return false;
  world.politics.tension = clamp(world.politics.tension - 0.15, 0, 1);
  world.politics.warHistory.push({ day: world.time.totalDays, year: world.time.year, a, b, action: 'peace' });
  world.events.emit('worldEvent', { text: `${a} and ${b} have made peace.` });
  world.log(`${a} and ${b} make peace.`, 'politics');
  return true;
}

export function randomPort(world, nation) {
  const list = Object.values(world.ports).filter((p) => p.nation === nation && p.isPort);
  if (!list.length) return null;
  return list[Math.floor(world.rng.next() * list.length)];
}

export function politicsTick(world, days = 1) {
  const p = world.politics;
  const rng = world.rng;
  p.tension = clamp(p.tension + rng.gauss(0, 0.03) * days, 0, 1);

  // War and peace.
  if (rng.next() < 0.05 * days * (0.6 + p.tension)) {
    const a = EMPIRES[Math.floor(rng.next() * EMPIRES.length)];
    const b = EMPIRES.filter((n) => n !== a)[Math.floor(rng.next() * (EMPIRES.length - 1))];
    if (!factionsAtWar(world, a, b) && p.wars.length < 3) declareWar(world, a, b);
  }
  if (p.wars.length && rng.next() < 0.03 * days) {
    const [a, b] = p.wars[Math.floor(rng.next() * p.wars.length)];
    makePeace(world, a, b);
  }

  // Ports change hands.
  for (const [a, b] of p.wars) {
    if (rng.next() > 0.10 * days) continue;
    const targetPort = randomPort(world, rng.next() < 0.5 ? b : a);
    if (!targetPort) continue;
    const attacker = targetPort.nation === a ? b : a;
    const power = (p.standings[attacker] || 3) * 1.2 + rng.float(0, 3);
    const defence = targetPort.defense + targetPort.garrison / 90 + rng.float(0, 2);
    if (power > defence) {
      capturePort(world, targetPort.id, attacker, { player: false, note: 'Taken in war' });
    } else {
      targetPort.garrison = Math.max(10, targetPort.garrison - Math.round(rng.float(5, 25)));
      targetPort.unrest = clamp(targetPort.unrest + 0.1, 0, 1);
    }
  }

  // Special ships.
  if (rng.next() < 0.35 * days) {
    const kinds = ['immigrant', 'troops', 'pirate', 'governor', 'immigrant', 'troops'];
    const kind = kinds[Math.floor(rng.next() * kinds.length)];
    spawnSpecial(world, kind);
  }

  // Governor moods drift with port prosperity.
  for (const port of Object.values(world.ports)) {
    port.governorMood = clamp(port.governorMood + (port.prosperity - 0.6) * 0.05 * days + rng.gauss(0, 0.02), 0, 1);
  }

  p.lastEventDay = world.time.totalDays;
}

export function spawnSpecial(world, kind, nation = null, from = null) {
  const specials = world.entities.filter((e) => e.alive && e.special);
  if (specials.length >= 12) return null;
  const rng = world.rng;
  const origin = from || randomPort(world, nation || EMPIRES[Math.floor(rng.next() * EMPIRES.length)]);
  if (!origin) return null;
  const enemies = EMPIRES.filter((n) => n !== origin.nation);
  const goal = kind === 'pirate'
    ? randomPort(world, enemies[Math.floor(rng.next() * enemies.length)])
    : randomPort(world, origin.nation);
  if (!goal || goal.id === origin.id) return null;
  const start = portPosition(origin);
  const names = {
    immigrant: 'The Hopewell', troops: 'The King\u2019s Own', pirate: 'The Black Gull',
    governor: 'The Viceroy\u2019s Barge', war_declaration: 'The Post Rider',
  };
  const e = world.spawnEntity({
    kind, nation: kind === 'pirate' ? 'Pirate' : origin.nation,
    shipClass: kind === 'pirate' ? 'schooner' : kind === 'troops' ? 'brig' : kind === 'governor' ? 'yacht' : 'fluyt',
    name: names[kind] || 'A Strange Sail',
    goalPort: goal.id, originPort: origin.id,
    x: start.x + rng.float(-30, 30), z: start.z + rng.float(-30, 30),
    heading: 0, hull: kind === 'pirate' ? 320 : 200, hullMax: kind === 'pirate' ? 320 : 200,
    crew: kind === 'pirate' ? 55 : 24, crewMax: kind === 'pirate' ? 60 : 40,
    sails: 1, speed: 20, special: kind,
    valuable: kind === 'governor' ? 2500 : kind === 'troops' ? 900 : 400,
    message: {
      immigrant: 'An immigrant ship is carrying settlers to a colony.',
      troops: 'A troop transport is bound for a garrison.',
      pirate: 'A pirate raider is stalking a Spanish port.',
      governor: 'A new governor is travelling to take office.',
      war_declaration: 'A dispatch rider carries a declaration of war.',
    }[kind],
    target: null, ai: { mode: 'travel', timer: 0 }, spawnedDay: world.time.totalDays,
  });
  world.events.emit('specialShip', { id: e.id, kind, name: e.name, goal: goal.name, message: e.message });
  return e;
}

export function capturePort(world, portId, newOwner, { player = false, note = '' } = {}) {
  const port = world.ports[portId];
  if (!port) return null;
  const old = port.owner;
  port.owner = newOwner;
  port.nation = newOwner;
  port.wealth = Math.max(1, port.wealth - 1);
  port.wealthF = Math.max(1, port.wealthF - 1);
  port.defense = Math.max(1, port.defense - (player ? 1 : 2));
  port.fortLevel = port.defense;
  port.garrison = Math.round(60 + port.defense * 30);
  port.unrest = 0.5;
  port.history.push({ day: world.time.totalDays, year: world.time.year, owner: newOwner, note: note || (player ? 'Taken by the player' : 'Taken in war') });
  if (port.history.length > 30) port.history.shift();
  world.events.emit('worldEvent', {
    text: `${port.name} has fallen to ${newOwner}.`, kind: 'capture', portId, owner: newOwner, old,
  });
  world.log(`${port.name} changes hands: ${old} → ${newOwner}.`, 'politics');
  if (player) {
    world.player.stats.portsTaken++;
    world.awardFame(world.difficulty === 'hard' ? 12 : 8, `Captured ${port.name}`);
    if (world.player.nation === newOwner) {
      world.addReputation(newOwner, 10);
      if ((world.player.fame || 0) >= 50 && !port.playerGovernor) {
        port.playerGovernor = true;
        world.player.governorships = (world.player.governorships || 0) + 1;
        world.player.stats.governorships = world.player.governorships;
        world.awardFame(15, `Made governor of ${port.name}`);
        world.log(`The Crown names you governor of ${port.name}.`, 'story');
        world.events.emit('worldEvent', { text: `You are named governor of ${port.name}.`, kind: 'governorship' });
      }
    }
  }
  return port;
}

export function ownerColor(world, portId) {
  const owner = world.ports[portId]?.owner;
  return { England: '#c9463f', France: '#4a6fbf', Spain: '#d8b13c', Netherlands: '#e08a3c', Pirate: '#6c6c6c', Native: '#5f8a4c' }[owner] || '#888';
}

export function diplomaticSummary(world) {
  return {
    wars: world.politics.wars.map(([a, b]) => `${a} vs ${b}`),
    tension: world.politics.tension,
    reputations: { ...world.politics.reputations },
    standings: { ...world.politics.standings },
  };
}

// The story nemeses move around the map and hunt the player when strong enough.
export function nemesisTick(world) {
  const p = world.player;
  for (const n of NEMESES) {
    const st = world.nemesisState[n.id];
    if (!st || st.defeated) continue;
    if (world.rng.next() < 0.02) {
      st.lastSeen = randomPort(world, n.nation)?.id || st.lastSeen;
      st.sightings++;
    }
    // Hunt the player once they are notorious enough and near the nemesis port.
    if (!st.hunting && p.fame > (n.fame || 12) && world.rng.next() < 0.05) {
      st.hunting = true;
      world.events.emit('nemesisHunt', { nemesis: n });
      world.log(`${n.name} has taken up your trail.`, 'danger');
    }
  }
}
