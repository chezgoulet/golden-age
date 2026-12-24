import { describe, it, expect, beforeEach } from 'vitest';
import { World } from '../src/sim/world.js';
import { townProfile, townMoodLine, NATION_UNIFORMS, DRESS_TIERS, ROLE_BEHAVIOUR } from '../src/sim/towns.js';
import { declareWar, makePeace, capturePort } from '../src/sim/politics.js';

let world;
beforeEach(() => {
  world = new World({ seed: 7, eraId: '1680', player: { name: 'Town Tester', specialty: 'Navigation', nation: 'England' } });
  world.giveStartingShip('sloop');
});

function setPort(id, patch) {
  Object.assign(world.ports[id], patch);
  return world.ports[id];
}

describe('wealth, defence, war and allegiance shape towns', () => {
  it('wealthier ports are busier, better dressed, better lit and have more stalls/animals than poor ones', () => {
    const rich = townProfile(setPort('port_royale', { wealth: 4, defense: 4, owner: 'England', blockade: false, unrest: 0 }), world);
    const poor = townProfile(setPort('florida_keys', { wealth: 1, defense: 1, owner: 'Spain', blockade: false, unrest: 0 }), world);
    expect(rich.ambientCount).toBeGreaterThan(poor.ambientCount + 8);
    expect(rich.dressId).toBe('fine_silk');
    expect(poor.dressId).toBe('ragged');
    expect(rich.stalls).toBeGreaterThan(poor.stalls);
    expect(rich.lanternCount).toBeGreaterThan(poor.lanternCount);
    expect(rich.lights.intensity).toBeGreaterThan(poor.lights.intensity);
    expect(rich.lights.windowsLit).toBeGreaterThan(poor.lights.windowsLit);
    expect(rich.animals.horses).toBeGreaterThan(0);
    expect(rich.traits).toContain('opulent');
    expect(poor.traits).toContain('scruffy');
    expect(rich.lights.bunting).toBe(true);
    expect(rich.roleCounts.patrician || 0).toBeGreaterThan(poor.roleCounts.patrician || 0);
    expect((poor.roleCounts.beggar || 0) + (poor.roleCounts.drunk || 0)).toBeGreaterThanOrEqual(1);
    // Dress palettes progress from drab to rich across the four wealth tiers.
    expect(DRESS_TIERS.map((d) => d.id)).toEqual(['ragged', 'homespun', 'good_cloth', 'fine_silk']);
    expect(DRESS_TIERS[3].colors.length).toBeGreaterThanOrEqual(DRESS_TIERS[0].colors.length);
  });

  it('higher defence adds guards; war adds soldiers, patrols, refugees, barricades and tension', () => {
    world.politics.wars = [];
    const peace = townProfile(setPort('havana', { wealth: 3, defense: 2, owner: 'Spain' }), world);
    const fortified = townProfile(setPort('havana', { wealth: 3, defense: 4, owner: 'Spain' }), world);
    expect(fortified.guards).toBeGreaterThan(peace.guards);
    expect(peace.atWar).toBe(false);
    declareWar(world, 'Spain', 'England');
    const war = townProfile(world.ports.havana, world);
    expect(war.atWar).toBe(true);
    expect(war.warTension).toBeGreaterThan(peace.warTension);
    expect(war.guards).toBeGreaterThan(peace.guards);
    expect(war.ambientCount).toBeGreaterThan(peace.ambientCount);
    expect(war.roleCounts.soldier || 0).toBeGreaterThan(0);
    expect(war.roleCounts.refugee || 0).toBeGreaterThan(0);
    expect(war.roleCounts.guard || 0).toBeGreaterThan(0);
    expect(war.warVisual.barricades).toBeGreaterThan(0);
    expect(war.warVisual.checkpoints).toBeGreaterThan(0);
    expect(war.traits).toEqual(expect.arrayContaining(['war footing', 'patrols', 'refugees']));
    expect(war.lights.bunting).toBe(true);
    makePeace(world, 'Spain', 'England');
    const afterPeace = townProfile(world.ports.havana, world);
    expect(afterPeace.atWar).toBe(false);
    expect(afterPeace.warVisual.barricades).toBe(0);
  });

  it('allegiance drives uniforms and flags; conquest flips them immediately', () => {
    const spanish = townProfile(world.ports.havana, world);
    expect(spanish.ownerColors).toEqual(NATION_UNIFORMS.Spain);
    expect(spanish.lights.banners).toBeGreaterThan(0);
    capturePort(world, 'havana', 'England', { player: false, note: 'test' });
    const english = townProfile(world.ports.havana, world);
    expect(english.owner).toBe('England');
    expect(english.ownerColors).toEqual(NATION_UNIFORMS.England);
    expect(english.ownerColors.coat).not.toBe(spanish.ownerColors.coat);
    expect(english.signature).not.toBe(spanish.signature);
  });

  it('havens attract smugglers/scoundrels, native villages and missions get distinct roles, blockade/unrest hurt towns', () => {
    const haven = townProfile(setPort('tortuga', { wealth: 3, defense: 2, owner: 'Pirate', isHaven: true, type: 'haven' }), world);
    expect(haven.isHaven).toBe(true);
    expect((haven.roleCounts.smuggler || 0) + (haven.roleCounts.scoundrel || 0)).toBeGreaterThanOrEqual(2);
    expect(haven.traits).toContain('contraband');
    const village = townProfile(world.ports.yucatan_village, world);
    expect(village.isVillage).toBe(true);
    expect(village.roleCounts.native).toBeGreaterThan(0);
    expect(village.animals.chickens + village.animals.iguanas).toBeGreaterThanOrEqual(2);
    const mission = townProfile(world.ports.mission_san_luis, world);
    expect(mission.isMission).toBe(true);
    expect(mission.roleCounts.priest).toBeGreaterThan(0);
    const calm = townProfile(setPort('cartagena', { wealth: 3, defense: 3, owner: 'Spain', blockade: false, unrest: 0 }), world);
    const troubled = townProfile(setPort('cartagena', { wealth: 3, defense: 3, owner: 'Spain', blockade: true, unrest: 0.8 }), world);
    expect(troubled.ambientCount).toBeLessThan(calm.ambientCount);
    expect(troubled.lights.intensity).toBeLessThan(calm.lights.intensity);
    expect(troubled.warTension).toBeGreaterThan(calm.warTension);
    expect(troubled.stalls).toBeLessThanOrEqual(calm.stalls);
    expect(troubled.traits).toEqual(expect.arrayContaining(['blockaded', 'unrest']));
  });

  it('is deterministic for identical sim state and changes when state changes; roles have animation behaviours', () => {
    const p = world.ports.tortuga;
    p.wealth = 1;
    const a = townProfile(p, world);
    const b = townProfile(p, world);
    expect(a.ambient).toEqual(b.ambient);
    expect(a.roleCounts).toEqual(b.roleCounts);
    expect(a.signature).toBe(b.signature);
    p.wealth = 4;
    const c = townProfile(p, world);
    expect(c.signature).not.toBe(a.signature);
    expect(c.ambientCount).not.toBe(a.ambientCount);
    for (const role of ['merchant', 'vendor', 'tavern', 'dockworker', 'sailor', 'guard', 'soldier', 'beggar', 'smuggler', 'scoundrel', 'pickpocket', 'drunk', 'musician', 'child', 'patrician', 'refugee']) {
      expect(ROLE_BEHAVIOUR[role], role).toBeTruthy();
      expect(ROLE_BEHAVIOUR[role].state).toBeTruthy();
    }
    expect(townMoodLine(a, p).length).toBeGreaterThan(20);
  });

  it('every one of the 53 settlements yields a valid profile with an ambient roster and animals', () => {
    for (const port of Object.values(world.ports)) {
      const prof = townProfile(port, world);
      expect(prof.ambientCount).toBeGreaterThanOrEqual(5);
      expect(prof.ambient.length).toBe(prof.ambientCount);
      expect(prof.guards).toBeGreaterThanOrEqual(1);
      expect(prof.lanternCount).toBeGreaterThanOrEqual(2);
      expect(prof.animalsCount).toBeTruthy();
      expect(Object.values(prof.animalsCount).some((n) => n > 0)).toBe(true);
      expect(prof.ownerColors.coat).toMatch(/^#/);
      expect(typeof prof.lights.intensity).toBe('number');
    }
  });
});
