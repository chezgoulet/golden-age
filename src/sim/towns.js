// Living-town director (pure logic). Turns a port's simulated wealth, defence,
// owner, war state, unrest, blockade and haven status into a concrete ambient
// population, role mix, dress quality, lighting, stalls, animals and visual
// mood. The port renderer consumes this profile, so the town visibly changes
// when the simulation changes — not a fixed decoration set.
import { clamp, RNG } from '../core/rng.js';

export const NATION_UNIFORMS = {
  England: { coat: '#a1292b', trim: '#e8c56a', hat: '#191b20', name: 'Redcoat' },
  France: { coat: '#244a8c', trim: '#f0e4c8', hat: '#171b24', name: 'French line' },
  Spain: { coat: '#d3a734', trim: '#9e2626', hat: '#1d1a16', name: 'Spanish tercio' },
  Netherlands: { coat: '#d06c26', trim: '#f1e7cf', hat: '#1d2630', name: 'Dutch guard' },
  Pirate: { coat: '#3d2c24', trim: '#b44a3a', hat: '#121010', name: 'Haven tough' },
  Native: { coat: '#8a6a3a', trim: '#c8a85a', hat: null, name: 'Village warrior' },
};

export const DRESS_TIERS = [
  { id: 'ragged', label: 'Ragged', coatMix: 0.1, colors: ['#5b5042', '#6b5c48', '#4b443a', '#75664f'], metal: 0.1, trim: '#8e7c5e' },
  { id: 'homespun', label: 'Homespun', coatMix: 0.25, colors: ['#6e5a3d', '#5a4c3a', '#7b6548', '#4e5a55'], metal: 0.2, trim: '#b7a17a' },
  { id: 'good_cloth', label: 'Good cloth', coatMix: 0.45, colors: ['#2d4f73', '#6d3d46', '#3d644a', '#755a2c'], metal: 0.45, trim: '#d8bd78' },
  { id: 'fine_silk', label: 'Fine silk', coatMix: 0.65, colors: ['#2c3e70', '#7e2b4b', '#2f6660', '#5a3572', '#8d6a2e'], metal: 0.75, trim: '#f0d48c' },
];

export const ROLE_BEHAVIOUR = {
  governor: { state: 'armsFolded', stationary: true },
  daughter: { state: 'idle', stationary: true },
  patrician: { state: 'armsFolded', stationary: true },
  courtier: { state: 'idle', stationary: true },
  merchant: { state: 'talk', stationary: true },
  vendor: { state: 'talk', stationary: true },
  tavern: { state: 'workLantern', stationary: true },
  shipwright: { state: 'workChop', stationary: true },
  carpenter: { state: 'workChop', stationary: true },
  blacksmith: { state: 'workChop', stationary: true },
  dockworker: { state: 'workCarry', stationary: false },
  sailor: { state: 'workCarry', stationary: false },
  smuggler: { state: 'armsFolded', stationary: true },
  scoundrel: { state: 'railLean', stationary: true },
  pickpocket: { state: 'idle', stationary: false },
  drunk: { state: 'drink', stationary: false },
  beggar: { state: 'sit', stationary: true },
  refugee: { state: 'sit', stationary: true },
  child: { state: 'idle', stationary: false },
  musician: { state: 'dance', stationary: true },
  priest: { state: 'idle', stationary: true },
  guard: { state: 'idle', stationary: false },
  soldier: { state: 'idle', stationary: false },
  native: { state: 'workHarvest', stationary: false },
  crew: { state: 'workCarry', stationary: false },
};

function countGuards(profile) {
  const { defense, wealth, atWar, size, blockade, isHaven } = profile;
  let n = 2 + defense + Math.floor(size * 0.6) + (atWar ? 3 : 0) + (blockade ? 1 : 0);
  if (isHaven) n = Math.max(1, n - 3);
  if (wealth >= 4) n += 1;
  return clamp(n, 1, 12);
}

// Build the per-port ambient profile. Deterministic for a given port id and
// sim state so QA/screenshots line up and population doesn't flicker.
export function townProfile(port, world = null) {
  const owner = port.owner || port.nation || 'Spain';
  const type = port.type || 'port';
  const size = clamp(Number(port.size ?? 2), 1, 4);
  const wealth = clamp(Math.round(port.wealth ?? 2), 1, 4);
  const defense = clamp(Math.round(port.defense ?? 2), 1, 4);
  const isVillage = type === 'village';
  const isMission = type === 'mission';
  const isHaven = !!(port.isHaven || type === 'haven' || owner === 'Pirate');
  const isPort = !isVillage && !isMission && !isHaven;
  const native = isVillage || owner === 'Native';
  const wars = world?.politics?.wars || [];
  const atWar = wars.some(([a, b]) => (a === owner && b !== owner) || (b === owner && a !== owner));
  const worldAtWar = wars.length > 0;
  const unrest = clamp(port.unrest ?? 0, 0, 1);
  const blockade = !!port.blockade;
  const prosperity = port.prosperity ?? (0.55 + wealth * 0.08);
  const warTension = clamp((atWar ? 0.55 : 0.12) + unrest * 0.28 + (blockade ? 0.18 : 0) + (worldAtWar ? 0.1 : 0), 0, 1);
  const rich = wealth >= 3;
  const poor = wealth <= 1;
  const uniform = NATION_UNIFORMS[owner] || NATION_UNIFORMS.Spain;
  const dressTier = DRESS_TIERS[clamp(wealth - 1, 0, 3)];
  const rng = new RNG(port.id, `town-${wealth}-${defense}-${owner}-${atWar ? 'w' : 'p'}-${blockade ? 'b' : 'o'}-${Math.round(unrest * 10)}`);

  // ---- Role counts before truncation to the visible budget ----
  const counts = {};
  const add = (role, n) => { if (n > 0) counts[role] = (counts[role] || 0) + n; };
  if (isVillage) {
    add('native', 5 + size);
    add('child', 1 + (size >= 2 ? 1 : 0));
    add('beggar', wealth <= 1 ? 1 : 0);
    add('merchant', 1);
  } else if (isMission) {
    add('priest', 1);
    add('native', 3 + size);
    add('refugee', 1 + (atWar ? 1 : 0));
    add('vendor', 1);
    add('child', 1);
  } else {
    add('merchant', 1 + Math.min(2, Math.floor(wealth / 2)));
    add('vendor', clamp(1 + wealth + Math.floor(size / 2) - (poor ? 1 : 0), 1, 5));
    add('dockworker', 1 + Math.ceil(size / 2) + (rich ? 1 : 0) + (blockade ? 1 : 0));
    add('sailor', 1 + (wealth >= 2 ? 1 : 0) + Math.floor(size / 2) + (isHaven ? 2 : 0));
    add('child', (wealth >= 2 ? 1 : 0) + (size >= 3 ? 1 : 0) + (rich ? 1 : 0));
    add('beggar', clamp((4 - wealth) * 2 + size - 2 + (unrest > 0.4 ? 2 : 0) + (atWar ? 1 : 0) - Math.floor(prosperity * 1.5), 0, 5));
    add('drunk', (isHaven ? 2 : 1) + (poor ? 1 : 0) + (unrest > 0.45 ? 1 : 0));
    add('smuggler', isHaven ? 2 + size : (poor || blockade ? 1 : 0));
    add('scoundrel', isHaven ? 2 + size : (poor || unrest > 0.5 ? 1 : 0));
    add('pickpocket', size >= 3 && wealth >= 2 ? 1 + (wealth >= 4 ? 1 : 0) : (poor ? 1 : 0));
    add('patrician', rich ? (wealth - 2) + (defense >= 3 ? 1 : 0) : 0);
    add('courtier', wealth >= 4 && size >= 3 ? 1 : 0);
    add('musician', rich && size >= 2 ? (wealth >= 4 ? 2 : 1) : 0);
    add('refugee', atWar || unrest > 0.4 ? 1 + (blockade ? 1 : 0) + (unrest > 0.6 ? 1 : 0) : 0);
    add('blacksmith', 1 + (size >= 3 ? 1 : 0));
    add('carpenter', 1);
    add('guard', profileGuards({ defense, wealth, atWar, size, blockade, isHaven }));
    add('soldier', atWar ? 2 + defense + (size >= 3 ? 1 : 0) : Math.max(0, defense - 2) + (defense >= 4 ? 2 : 0) + (worldAtWar && owner !== 'Pirate' ? 1 : 0));
  }

  // Visible ambient population: richer, larger, fortified or wartime towns
  // have more people on the streets; poor ports feel sparse.
  let budget = Math.round(
    7 + wealth * 2.4 + size * 1.5 + defense * 0.7 + (atWar ? 4.5 : 0) + (isHaven ? 3 : 0) + (blockade ? 1 : 0) - unrest * 2.5
  );
  if (isVillage) budget = 6 + size;
  if (isMission) budget = 7;
  budget = clamp(budget, 5, 28);

  // Build the deterministic role queue: combat/security roles first so war
  // visibly adds patrols, then weighted mix, then shuffle positions.
  const ambient = [];
  const put = (role, n) => { for (let i = 0; i < n && ambient.length < budget; i++) ambient.push(role); };
  if (!isVillage && !isMission) {
    const guardShare = Math.min(counts.guard || 0, Math.max(2, Math.ceil(budget * (atWar ? 0.22 : 0.12)) + (defense >= 3 ? 1 : 0)));
    put('guard', guardShare);
    if (atWar) put('soldier', Math.min(counts.soldier || 0, Math.max(2, Math.ceil(budget * 0.14))));
    if (atWar) put('refugee', Math.min(counts.refugee || 0, 1 + (unrest > 0.4 ? 1 : 0) + (blockade ? 1 : 0)));
    put('merchant', Math.min(counts.merchant || 0, 1));
    put('vendor', Math.min(counts.vendor || 0, 1 + (wealth >= 3 ? 1 : 0)));
  } else if (isVillage) {
    put('native', 3); put('child', 1);
  } else {
    put('priest', 1); put('native', 3);
  }
  const rest = [];
  for (const [role, n] of Object.entries(counts)) {
    const already = ambient.filter((r) => r === role).length;
    for (let i = already; i < n; i++) rest.push(role);
  }
  // Fisher-Yates with our seeded RNG.
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  for (const role of rest) { if (ambient.length >= budget) break; ambient.push(role); }

  const roleCounts = {};
  for (const r of ambient) roleCounts[r] = (roleCounts[r] || 0) + 1;

  const guards = isVillage ? 1 : isMission ? 1 : clamp((counts.guard || 0) + (counts.soldier || 0) + (atWar ? 1 : 0), 1, 12);
  const stalls = isVillage ? 2 : isMission ? 1 : clamp(wealth + Math.floor(size / 2) + (isHaven ? 1 : 0) - (blockade ? 1 : 0), 1, 7);
  const lanternCount = clamp(Math.round(3 + wealth * 2 + defense * 0.5 + (size >= 3 ? 1 : 0) + (isHaven ? 0 : 1) - (blockade ? 2 : 0) - (poor ? 1 : 0)), 2, 14);
  const wealthTier = poor ? 'poor' : wealth === 2 ? 'modest' : wealth === 3 ? 'prosperous' : 'wealthy';
  const traits = [];
  if (poor) traits.push('scruffy', 'sparse', 'cheap goods', 'empty stalls');
  if (wealth === 2) traits.push('workaday', 'steady trade');
  if (wealth === 3) traits.push('prosperous', 'bustling', 'well-lit', 'fine dress');
  if (wealth === 4) traits.push('opulent', 'crowded', 'silks & gold trim', 'grand lanterns');
  if (atWar) traits.push('war footing', 'patrols', 'refugees', 'tension');
  if (unrest > 0.4) traits.push('unrest', 'shuttered stalls');
  if (blockade) traits.push('blockaded', 'bare shelves');
  if (isHaven) traits.push('smugglers', 'contraband', 'no customs');
  if (isVillage) traits.push('native village', 'thatch');
  if (isMission) traits.push('mission', 'chapel bells');
  if (prosperity > 0.8) traits.push('thriving');

  const animals = {
    chickens: isVillage || isMission ? 2 + (size >= 2 ? 1 : 0) : (poor ? 2 : rich ? 1 : 1) + (blockade ? 0 : 0),
    pigs: isVillage ? 2 : (wealth <= 2 && !rich ? 1 : 0),
    goats: isVillage || isMission || wealth <= 2 ? 1 + (size >= 3 ? 1 : 0) : 0,
    dogs: isVillage || isMission ? 1 : clamp(Math.floor(budget / 7), 1, 3),
    cats: isPort || isHaven ? (rich ? 2 : 1) : 0,
    horses: isPort && wealth >= 3 && defense >= 2 ? 1 + (wealth >= 4 ? 1 : 0) : 0,
    iguanas: isVillage || poor || isMission ? 2 : 1,
    gulls: 3 + (isPort || isHaven ? 2 : 0),
    crabs: isPort || isHaven ? 2 + (size >= 3 ? 1 : 0) : 1,
  };

  const defenseProfile = {
    garrison: port.garrison || (defense * 60),
    patrolling: atWar ? 'war patrol' : defense >= 3 ? 'strong watch' : 'light watch',
    uniform: uniform.name,
  };

  const signature = `${owner}|${wealth}|${defense}|${atWar ? 'w' : 'p'}|${blockade ? 'b' : 'o'}|${Math.round(unrest * 5)}|${isHaven ? 'h' : ''}`;
  return {
    signature,
    portId: port.id, name: port.name, owner, nation: owner, type, size, wealth, defense,
    wealthTier, dressTier, dressId: dressTier.id, dress: dressTier.label,
    isVillage, isMission, isHaven, native, atWar, worldAtWar, warTension, unrest, blockade, prosperity,
    ownerColors: uniform, guards, stalls, lanternCount, animals, traits, roleCounts, ambient, budget,
    populationTarget: budget, ambientCount: ambient.length,
    rich, poor,
    guardShare: guards,
    lights: {
      color: poor ? '#ffb766' : rich ? '#ffd690' : '#ffc97a',
      intensity: clamp(0.55 + wealth * 0.28 + (blockade ? -0.25 : 0) + (isHaven ? -0.15 : 0), 0.35, 1.8),
      windowsLit: clamp(0.25 + wealth * 0.17 + (atWar ? -0.08 : 0) - unrest * 0.2, 0.15, 0.95),
      bunting: wealth >= 3 || atWar,
      cleanliness: clamp(0.25 + wealth * 0.18 - unrest * 0.2 - (blockade ? 0.1 : 0), 0.1, 0.95),
      stalls: stalls,
      banners: atWar ? 4 : rich ? 3 : 1,
    },
    warVisual: { barricades: atWar ? clamp(1 + defense, 1, 4) : (unrest > 0.5 ? 1 : 0), checkpoints: atWar ? 1 + Math.floor(defense / 2) : 0 },
    animalsCount: animals,
    roleForAmbient: (i) => ambient[i % ambient.length],
    summary: `${wealthTier} ${isHaven ? 'haven' : isVillage ? 'village' : isMission ? 'mission' : 'port'} (${owner}) · pop ${budget} · guards ${guards} · ${dressTier.label}${atWar ? ' · AT WAR' : ''}${blockade ? ' · BLOCKADED' : ''}${unrest > 0.4 ? ' · UNREST' : ''}`,
  };
}

function profileGuards(p) {
  const { defense, wealth, atWar, size, blockade, isHaven } = p;
  let n = 2 + defense + Math.floor(size * 0.6) + (atWar ? 3 : 0) + (blockade ? 1 : 0);
  if (isHaven) n = Math.max(1, n - 3);
  if (wealth >= 4) n += 1;
  return clamp(n, 1, 12);
}

// Narrative flavour for the town HUD toast/dialogue.
export function townMoodLine(profile, port) {
  if (profile.isVillage) return `${port.name}: woodsmoke, drying nets and the slow rhythm of the village.`;
  if (profile.atWar) return `${port.name} is on a war footing: patrols at every corner, uniforms on the quay and refugees by the church.`;
  if (profile.lights && profile.wealth >= 4) return `${port.name} gleams with lanterns, silk coats and well-fed merchants.`;
  if (profile.wealth <= 1) return `${port.name} looks threadbare: mud, boarded shutters and empty stalls.`;
  if (profile.isHaven) return `${port.name}: contraband, cut-throats and not a customs officer in sight.`;
  return `${port.name}: a workaday ${profile.owner.toLowerCase()} harbour, busy with trade and gossip.`;
}
