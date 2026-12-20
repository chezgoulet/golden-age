// Period arms: swords and firearms as a real equipment layer. Pure logic;
// the renderer builds meshes from item IDs, the duel/combat code consumes the
// loadout stats, and saves carry items/equipped/discoveredWeapons in player.
import { ITEM_BY_ID, ITEMS, PORT_BY_ID } from './content.js';
import { RNG, clamp } from '../core/rng.js';

export const RARITY_ORDER = { common: 0, uncommon: 1, rare: 2, legendary: 3 };
export const RARITY_LABEL = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', legendary: 'Legendary' };
export const SWORD_FAMILIES = ['cutlass', 'rapier', 'smallsword', 'broadsword', 'boarding_axe', 'swept'];
export const FIREARM_FAMILIES = ['pistol', 'long_gun'];
export const SWORD_FAMILY_LABEL = { cutlass: 'Cutlass', rapier: 'Rapier', smallsword: 'Smallsword', broadsword: 'Broadsword', boarding_axe: 'Boarding Axe', swept: 'Swept-hilt' };
export const FIREARM_FAMILY_LABEL = { pistol: 'Pistol', long_gun: 'Long gun' };

export function allWeapons() {
  return ITEMS.filter((i) => i.type === 'weapon' && !!(i.weaponType || i.stats || i.family));
}
export function swords() { return allWeapons().filter((i) => slotForItem(i.id) === 'sword'); }
export function firearms() { return allWeapons().filter((i) => slotForItem(i.id) === 'firearm'); }

export function slotForItem(itemId) {
  const it = typeof itemId === 'string' ? ITEM_BY_ID.get(itemId) : itemId;
  if (!it || it.type !== 'weapon') return null;
  if (it.weaponType === 'firearm') return 'firearm';
  if (it.weaponType === 'sword') return 'sword';
  // Legacy content fallback: guns vs blades.
  return ['brace_pistols', 'flintlock_pistol', 'matchlock_pistol', 'duelling_pistol', 'blunderbuss', 'musket', 'carbine'].includes(it.id) ? 'firearm' : 'sword';
}

function itemStats(it) {
  const s = it?.stats || {};
  if (slotForItem(it) === 'firearm') {
    return {
      damage: s.damage ?? 0.12,
      shots: s.shots ?? (it?.effect?.pistolShots || 1),
      reload: s.reload ?? 1.3,
      range: s.range ?? 16,
      spread: s.spread ?? 0.03,
      stagger: s.stagger ?? 0,
    };
  }
  return {
    damage: s.damage ?? (it?.effect?.damage || 0.08),
    attackSpeed: s.attackSpeed ?? (it?.effect?.attackSpeed || 0),
    parryWindow: s.parryWindow ?? (it?.effect?.parryWindow || 0),
    stagger: s.stagger ?? (it?.effect?.stagger || 0),
    reach: s.reach ?? 1.05,
    charm: it?.effect?.charm || 0,
  };
}

// Current equipped loadout, with safe defaults for old saves.
export function weaponLoadout(player) {
  const items = player?.items || {};
  const eq = player?.equipped || {};
  let swordId = eq.weapon && items[eq.weapon] ? eq.weapon : (items.cutlass ? 'cutlass' : null);
  if (!swordId) swordId = eq.weapon && ITEM_BY_ID.get(eq.weapon) ? eq.weapon : 'cutlass';
  let firearmId = eq.firearm && items[eq.firearm] ? eq.firearm : (items.flintlock_pistol ? 'flintlock_pistol' : (items.brace_pistols ? 'brace_pistols' : null));
  if (!firearmId) firearmId = eq.firearm && slotForItem(eq.firearm) === 'firearm' ? eq.firearm : 'flintlock_pistol';
  const sItem = ITEM_BY_ID.get(swordId);
  const fItem = ITEM_BY_ID.get(firearmId);
  return {
    sword: { id: swordId, name: sItem?.name || 'Cutlass', family: sItem?.family || 'cutlass', rarity: sItem?.rarity || 'common', ...itemStats(sItem) },
    firearm: { id: firearmId, name: fItem?.name || 'Flintlock Pistol', family: fItem?.family || 'pistol', rarity: fItem?.rarity || 'common', ...itemStats(fItem) },
  };
}

// Which period arms a port's shipwright/armoury can offer. Rich ports and
// well-defended capitals stock the finer pieces; havens trade in anything.
export function weaponStockFor(port, world = null) {
  if (!port) return [];
  const base = PORT_BY_ID.get(port.id) || port;
  const wealth = port.wealth ?? base.wealth ?? 2;
  const defense = port.defense ?? base.defense ?? 2;
  const haven = !!(port.isHaven || port.type === 'haven' || base.isHaven);
  const native = (port.type || base.type) === 'village' || port.owner === 'Native' || port.nation === 'Native';
  const rng = new RNG(`${port.id}`, 'armoury');
  return allWeapons().filter((it) => {
    const rarity = it.rarity || 'common';
    if (native) return false;
    if (rarity === 'common') return true;
    if (rarity === 'uncommon') return haven || wealth >= 2 || defense >= 3 || (defense >= 2 && rng.next() < 0.35);
    // rare
    return haven || wealth >= 3 || defense >= 4 || (wealth >= 2 && rng.next() < 0.35);
  }).map((it) => {
    const rarity = it.rarity || 'common';
    const markup = 1 + (wealth >= 4 ? 0.1 : wealth <= 1 ? -0.06 : 0) + (haven ? 0.08 : 0);
    return {
      ...it,
      slot: slotForItem(it.id),
      rarity,
      price: Math.round((it.price || 500) * markup),
      owned: !!(world?.player?.items?.[it.id]),
      equipped: world?.player?.equipped?.weapon === it.id || world?.player?.equipped?.firearm === it.id,
      stats: itemStats(it),
    };
  }).sort((a, b) => (RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity]) || ((a.price || 0) - (b.price || 0)));
}

export function buyWeapon(world, portId, itemId) {
  const port = world?.ports?.[portId];
  if (!port) return { ok: false, reason: 'No armoury here' };
  const player = world.player;
  const stock = weaponStockFor(port, world);
  const offered = stock.find((s) => s.id === itemId);
  if (!offered) return { ok: false, reason: 'Not stocked at this port' };
  const it = ITEM_BY_ID.get(itemId);
  if (!it) return { ok: false, reason: 'Unknown weapon' };
  if (player.items?.[itemId]) return { ok: false, reason: 'Already owned' };
  if (player.gold < offered.price) return { ok: false, reason: `Need ${offered.price} gold` };
  player.gold -= offered.price;
  player.items = player.items && !Array.isArray(player.items) ? player.items : {};
  player.items[itemId] = 1;
  player.equipped = player.equipped || { weapon: null, firearm: null, disguise: null, instrument: null };
  player.discoveredWeapons = Array.from(new Set([...(player.discoveredWeapons || []), itemId]));
  const slot = slotForItem(itemId);
  const eqKey = slot === 'sword' ? 'weapon' : 'firearm';
  let equipped = false;
  if (slot && !player.equipped[eqKey]) { player.equipped[eqKey] = itemId; equipped = true; }
  world.log?.(`Bought ${it.name} for ${offered.price} gold at ${port.name}.`, 'note');
  world.events?.emit?.('weaponBought', { itemId, price: offered.price, portId });
  return { ok: true, item: it, price: offered.price, slot, equipped };
}

export function equipWeapon(world, itemId) {
  const player = world?.player;
  if (!player) return { ok: false, reason: 'No captain' };
  const it = ITEM_BY_ID.get(itemId);
  const slot = slotForItem(itemId);
  if (!it || !slot) return { ok: false, reason: 'Not a weapon' };
  if (!player.items || !player.items[itemId]) return { ok: false, reason: 'You do not own that weapon' };
  player.equipped = player.equipped || { weapon: null, firearm: null, disguise: null, instrument: null };
  const eqKey = slot === 'sword' ? 'weapon' : 'firearm';
  player.equipped[eqKey] = itemId;
  world.log?.(`Equipped ${it.name}.`, 'note');
  return { ok: true, slot, key: eqKey, item: it };
}

// Discover a weapon through boarding, treasure or lost-city rewards.
export function rollWeaponDiscovery(world, { source = 'boarding', guaranteed = false, minRarity = 'common', rng = null, chance = 0.55 } = {}) {
  const player = world?.player;
  if (!player) return null;
  const r = rng || world.rng?.next?.bind(world.rng) || Math.random;
  if (!guaranteed && r() > chance) return null;
  const owned = player.items && !Array.isArray(player.items) ? player.items : {};
  const min = RARITY_ORDER[minRarity] ?? 0;
  let pool = allWeapons().filter((it) => !owned[it.id] && (RARITY_ORDER[it.rarity || 'common'] ?? 0) >= min);
  if (!pool.length) pool = allWeapons().filter((it) => !owned[it.id]);
  if (!pool.length) return null;
  // Weight against rare drops, bias for source.
  const weights = pool.map((it) => {
    const rar = it.rarity || 'common';
    let w = rar === 'common' ? 5 : rar === 'uncommon' ? 3 : 1.2;
    if (source === 'lost_city' && rar === 'rare') w *= 2.4;
    if (source === 'treasure' && it.weaponType === 'firearm') w *= 1.3;
    if (source === 'boarding' && it.weaponType === 'sword') w *= 1.2;
    return w;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = r() * total;
  let pick = pool[pool.length - 1];
  for (let i = 0; i < pool.length; i++) { roll -= weights[i]; if (roll <= 0) { pick = pool[i]; break; } }
  player.items = owned;
  player.items[pick.id] = (player.items[pick.id] || 0) + 1;
  player.discoveredWeapons = Array.from(new Set([...(player.discoveredWeapons || []), pick.id]));
  const slot = slotForItem(pick.id);
  const eqKey = slot === 'sword' ? 'weapon' : 'firearm';
  if (slot && player.equipped && !player.equipped[eqKey]) { player.equipped[eqKey] = pick.id; }
  world.log?.(`Recovered ${pick.name} (${RARITY_LABEL[pick.rarity] || pick.rarity}) from ${String(source).replace('_', ' ')}.`, 'treasure');
  world.events?.emit?.('weaponFound', { itemId: pick.id, source });
  return pick;
}

// Combine weapon stats with derived player/skill modifiers for duel HUD & combat.
export function effectiveLoadout(player, modifiers = {}) {
  const base = weaponLoadout(player);
  const skillDmg = clamp(modifiers.damage || 0, -0.5, 2);
  const skillSpeed = clamp(modifiers.attackSpeed || 0, -0.5, 2);
  const skillParry = clamp(modifiers.parry || 0, -0.5, 2);
  const skillPistol = clamp(modifiers.pistol || 0, -0.5, 2);
  return {
    sword: {
      ...base.sword,
      damage: +(base.sword.damage + skillDmg).toFixed(3),
      attackSpeed: +(base.sword.attackSpeed + skillSpeed).toFixed(3),
      parryWindow: +(base.sword.parryWindow + skillParry * 0.1).toFixed(3),
    },
    firearm: {
      ...base.firearm,
      damage: +(base.firearm.damage + skillPistol * 0.25).toFixed(3),
    },
  };
}

export function weaponSummaryText(it) {
  if (!it) return '';
  const s = itemStats(it);
  if (slotForItem(it) === 'firearm') {
    return `${s.shots} shot${s.shots > 1 ? 's' : ''} · dmg +${Math.round(s.damage * 100)}% · reload ${s.reload.toFixed(1)}s · range ${s.range}m${s.stagger ? ` · stagger ${Math.round(s.stagger * 100)}%` : ''}`;
  }
  return `dmg +${Math.round(s.damage * 100)}% · speed ${s.attackSpeed >= 0 ? '+' : ''}${Math.round(s.attackSpeed * 100)}% · parry +${Math.round(s.parryWindow * 100)}% · reach ${s.reach.toFixed(2)}m${s.stagger ? ` · stagger ${Math.round(s.stagger * 100)}%` : ''}${s.charm ? ` · charm +${s.charm}` : ''}`;
}
