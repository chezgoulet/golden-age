import { describe, it, expect } from 'vitest';
import { migrate, CURRENT_VERSION } from '../src/save/save.js';
import { createCareer } from '../src/game/state.js';

describe('save migration', () => {
  it('upgrades an old v1 save to the current schema', () => {
    const old = { version: 1, world: { player: { name: 'Old' } } };
    const migrated = migrate(old);
    expect(migrated.version).toBe(CURRENT_VERSION);
    expect(migrated.cameraRig).toBeTruthy();
    expect(migrated.world.treasure).toBeTruthy();
    expect(migrated.world.quests).toBeTruthy();
  });
  it('round-trips the campaign core as JSON', () => {
    const w = createCareer({ name: 'Save Test', eraId: '1680', seed: 1 });
    const plain = JSON.parse(JSON.stringify({ ...w, clock: null, climate: null }));
    expect(plain.player.name).toBe('Save Test');
    expect(Object.keys(plain.ports).length).toBeGreaterThan(40);
    expect(plain.markets.port_royale).toBeTruthy();
    expect(plain.politics.wars.length).toBeGreaterThan(0);
  });
});
