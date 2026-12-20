import { describe, it, expect, beforeEach } from 'vitest';
import { World } from '../src/sim/world.js';
import { ITEMS, ITEM_BY_ID, PORTS } from '../src/sim/content.js';
import {
  allWeapons, swords, firearms, slotForItem, weaponLoadout, weaponStockFor, buyWeapon,
  equipWeapon, rollWeaponDiscovery, effectiveLoadout, weaponSummaryText, SWORD_FAMILIES, FIREARM_FAMILIES,
} from '../src/sim/weapons.js';
import { DuelState } from '../src/sim/duel.js';
import { derivedStats } from '../src/sim/player.js';
import { migrate } from '../src/core/save.js';

let world;
beforeEach(() => {
  world = new World({ seed: 21, eraId: '1680', player: { name: 'Armoury Tester', specialty: 'Swordfighting', nation: 'England' } });
  world.giveStartingShip('sloop');
});

describe('period sword and firearm roster', () => {
  it('covers every sword family and both firearm families with distinct stats', () => {
    expect(SWORD_FAMILIES.every((f) => swords().some((s) => s.family === f))).toBe(true);
    expect(FIREARM_FAMILIES.every((f) => firearms().some((s) => s.family === f))).toBe(true);
    expect(swords().length).toBeGreaterThanOrEqual(6);
    expect(firearms().length).toBeGreaterThanOrEqual(7);
    for (const w of allWeapons()) {
      expect(w.type).toBe('weapon');
      expect(['common', 'uncommon', 'rare']).toContain(w.rarity);
      expect(w.price).toBeGreaterThan(0);
      expect(w.desc.length).toBeGreaterThan(20);
      expect(['sword', 'firearm']).toContain(slotForItem(w.id));
      expect(weaponSummaryText(w)).toMatch(/dmg|shot/);
    }
    const ids = allWeapons().map((w) => w.id);
    expect(ids).toEqual(expect.arrayContaining(['cutlass', 'rapier', 'smallsword', 'broadsword', 'boarding_axe', 'balanced_sword',
      'flintlock_pistol', 'matchlock_pistol', 'duelling_pistol', 'blunderbuss', 'musket', 'carbine', 'brace_pistols']));
    // Period appropriate only: no modern/fantasy arms smuggled into the roster.
    for (const w of allWeapons()) expect(w.name.toLowerCase()).not.toMatch(/laser|plasma|rifle|ak47|sniper|shotgun|revolver|smg/);
  });

  it('starts a new captain with a cutlass and sea-service flintlock equipped', () => {
    const lo = weaponLoadout(world.player);
    expect(lo.sword.id).toBe('cutlass');
    expect(lo.firearm.id).toBe('flintlock_pistol');
    expect(world.player.items.cutlass).toBe(1);
    expect(world.player.items.flintlock_pistol).toBe(1);
    expect(world.player.equipped.weapon).toBe('cutlass');
    expect(world.player.equipped.firearm).toBe('flintlock_pistol');
  });

  it('stocks more and finer arms in wealthy/defended ports than in poor or native ones', () => {
    const rich = world.ports.port_royale; rich.wealth = 4; rich.defense = 4;
    const poor = world.ports.florida_keys; poor.wealth = 1; poor.defense = 1;
    const native = world.ports.yucatan_village;
    const richStock = weaponStockFor(rich, world);
    const poorStock = weaponStockFor(poor, world);
    expect(richStock.length).toBeGreaterThanOrEqual(allWeapons().length - 1);
    expect(richStock.some((w) => w.rarity === 'rare')).toBe(true);
    expect(poorStock.length).toBeLessThan(richStock.length);
    expect(poorStock.every((w) => w.rarity === 'common' || w.id === 'flintlock_pistol')).toBe(true);
    expect(weaponStockFor(native, world)).toEqual([]);
    const haven = world.ports.tortuga; haven.isHaven = true; haven.type = 'haven'; haven.wealth = 2;
    expect(weaponStockFor(haven, world).some((w) => w.rarity === 'uncommon')).toBe(true);
  });

  it('buying at the armory spends gold, marks discovery and auto-equips an empty slot', () => {
    const port = world.ports.port_royale; port.wealth = 4; port.defense = 4;
    world.player.gold = 5000;
    world.player.equipped.firearm = null;
    const res = buyWeapon(world, port.id, 'duelling_pistol');
    expect(res.ok).toBe(true);
    expect(res.slot).toBe('firearm');
    expect(world.player.items.duelling_pistol).toBe(1);
    expect(world.player.discoveredWeapons).toContain('duelling_pistol');
    expect(world.player.equipped.firearm).toBe('duelling_pistol');
    expect(world.player.gold).toBe(5000 - res.price);
    // Can't buy the same piece twice, and can't buy without gold.
    expect(buyWeapon(world, port.id, 'duelling_pistol').ok).toBe(false);
    world.player.gold = 5;
    expect(buyWeapon(world, port.id, 'musket').ok).toBe(false);
    // A poor port won't sell a rare piece at all.
    world.player.gold = 9999;
    expect(buyWeapon(world, world.ports.florida_keys.id, 'duelling_pistol').ok).toBe(false);
  });

  it('equips owned weapons into separate sword and firearm slots', () => {
    world.player.items.rapier = 1;
    world.player.items.blunderbuss = 1;
    const r1 = equipWeapon(world, 'rapier');
    const r2 = equipWeapon(world, 'blunderbuss');
    expect(r1).toMatchObject({ ok: true, slot: 'sword', key: 'weapon' });
    expect(r2).toMatchObject({ ok: true, slot: 'firearm', key: 'firearm' });
    const lo = weaponLoadout(world.player);
    expect(lo.sword.id).toBe('rapier');
    expect(lo.firearm.id).toBe('blunderbuss');
    expect(equipWeapon(world, 'musket').ok).toBe(false);
  });

  it('persists weapons, equipped slots and discoveries through serialize/deserialize/migrate', () => {
    world.player.items.smallsword = 1;
    world.player.items.musket = 1;
    equipWeapon(world, 'smallsword');
    equipWeapon(world, 'musket');
    const data = migrate(world.serialize());
    const loaded = World.deserialize(data);
    expect(loaded.player.items.smallsword).toBe(1);
    expect(loaded.player.equipped.weapon).toBe('smallsword');
    expect(loaded.player.equipped.firearm).toBe('musket');
    expect(loaded.player.discoveredWeapons).toEqual(expect.arrayContaining(['smallsword', 'musket']));
    const lo = weaponLoadout(loaded.player);
    expect(lo.sword.damage).toBeCloseTo(ITEM_BY_ID.get('smallsword').stats.damage, 5);
    expect(lo.firearm.range).toBe(ITEM_BY_ID.get('musket').stats.range);
  });

  it('discovers unowned weapons through boarding/treasure/lost-city rewards, never duplicates', () => {
    world.player.items = { cutlass: 1, flintlock_pistol: 1 };
    const first = rollWeaponDiscovery(world, { source: 'boarding', guaranteed: true });
    expect(first).toBeTruthy();
    expect(['cutlass', 'flintlock_pistol']).not.toContain(first.id);
    expect(world.player.discoveredWeapons).toContain(first.id);
    const relic = rollWeaponDiscovery(world, { source: 'lost_city', guaranteed: true });
    expect(relic).toBeTruthy();
    expect(world.player.weaponsFound).toBe(0); // caller records the stat
    // Exhaust the pool; once all are owned no duplicate is handed out.
    for (let i = 0; i < allWeapons().length + 2; i++) rollWeaponDiscovery(world, { guaranteed: true, minRarity: 'common' });
    for (const w of allWeapons()) expect(world.player.items[w.id]).toBeGreaterThanOrEqual(1);
    expect(rollWeaponDiscovery(world, { guaranteed: true })).toBeNull();
  });
});

describe('weapon stats change duels and derived stats', () => {
  function duelWith(loadout, playerExtra = {}) {
    const rng = () => 0.5;
    return new DuelState({ player: { skill: 6, ...playerExtra }, enemy: { skill: 5, hp: 500 }, rng, loadout });
  }
  const lo = (sword, firearm) => ({
    sword: { id: sword, ...ITEM_BY_ID.get(sword).stats },
    firearm: { id: firearm, ...ITEM_BY_ID.get(firearm).stats },
  });

  it('sword families differ in damage, speed, stamina cost, stagger and parry timing', () => {
    const cut = duelWith(lo('cutlass', 'flintlock_pistol'));
    const broad = duelWith(lo('broadsword', 'flintlock_pistol'));
    const rapier = duelWith(lo('rapier', 'flintlock_pistol'));
    const hp0 = 500;
    cut.enemy.guard = 'left'; cut.attack('mid');
    broad.enemy.guard = 'left'; broad.attack('mid');
    expect(hp0 - broad.enemy.hp).toBeGreaterThan(hp0 - cut.enemy.hp);
    // Rapier's faster attack spends less stamina for the same strike.
    const r2 = duelWith(lo('rapier', 'flintlock_pistol')); r2.attack('mid');
    const c2 = duelWith(lo('cutlass', 'flintlock_pistol')); c2.attack('mid');
    expect(r2.player.stamina).toBeGreaterThan(c2.player.stamina);
    expect(r2.player.stamina).toBeLessThan(r2.player.maxStamina);
    expect(rapier.player.stamina).toBe(rapier.player.maxStamina);
    // Parry window and stagger come from the equipped sword.
    const rp = duelWith(lo('balanced_sword', 'flintlock_pistol'));
    rp.parry();
    const cp = duelWith(lo('cutlass', 'flintlock_pistol'));
    cp.parry();
    expect(rp.player.parryTimer).toBeGreaterThan(cp.player.parryTimer);
    const ax = duelWith(lo('boarding_axe', 'flintlock_pistol'));
    ax.enemy.guard = 'mid'; ax.enemy.guardBroken = 0; ax.enemy.stagger = 0;
    for (let i = 0; i < 6; i++) { ax.player.stamina = 999; ax.enemy.guard = 'mid'; ax.enemy.guardBroken = 0; ax.enemy.stagger = 0; ax.attack('mid'); }
    expect(ax.enemy.stamina).toBeLessThan(100);
  });

  it('firearms differ in shot count, damage, stagger and reload', () => {
    const flint = duelWith(lo('cutlass', 'flintlock_pistol'));
    const duelP = duelWith(lo('cutlass', 'duelling_pistol'));
    const brace = duelWith(lo('cutlass', 'brace_pistols'));
    const blunder = duelWith(lo('cutlass', 'blunderbuss'));
    expect(flint.player.pistolShots).toBe(1);
    expect(brace.player.pistolShots).toBe(2);
    flint.pistol(); duelP.pistol(); blunder.pistol();
    expect(500 - duelP.enemy.hp).toBeGreaterThan(500 - flint.enemy.hp);
    expect(blunder.enemy.stagger).toBeGreaterThan(0);
    expect(brace.pistol()).toBe(true);
    expect(brace.player.pistolLoaded).toBe(false);
    expect(brace.pistol()).toBe(false); // must reload between shots
    expect(brace.reloadPistol()).toBe(true);
    expect(brace.pistol()).toBe(true);
    expect(brace.player.pistolShots).toBe(0);
    expect(duelP.reloadFirearm()).toBe(true);
    expect(duelP.player.pistolLoaded).toBe(true);
    expect(ITEM_BY_ID.get('musket').stats.reload).toBeGreaterThan(ITEM_BY_ID.get('flintlock_pistol').stats.reload);
    expect(ITEM_BY_ID.get('musket').stats.range).toBeGreaterThan(ITEM_BY_ID.get('flintlock_pistol').stats.range);
  });

  it('derived stats merge equipped smallsword charm and skill bonuses via effectiveLoadout', () => {
    world.player.items.smallsword = 1;
    equipWeapon(world, 'smallsword');
    const mods = derivedStats(world.player, world.ship);
    expect(mods.charmBonus).toBeGreaterThanOrEqual(2);
    const eff = effectiveLoadout(world.player, mods);
    expect(eff.sword.id).toBe('smallsword');
    expect(eff.sword.attackSpeed).toBeGreaterThan(0.15);
    expect(eff.sword.parryWindow).toBeGreaterThan(0.18);
  });
});
