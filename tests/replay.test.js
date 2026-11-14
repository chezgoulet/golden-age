import { describe, it, expect } from 'vitest';
import { BattleReplay } from '../src/sim/replay.js';

describe('battle replay', () => {
  it('records frames and interpolates ship transforms', () => {
    const r = new BattleReplay({ playerName: 'Resolute', enemyName: 'Kestrel', playerClass: 'brig', enemyClass: 'sloop' });
    const player = (x) => ({ x, z: 0, y: 0, heading: 0, hull: 100, hullMax: 100, sails: 1, crew: 30, name: 'Resolute' });
    const enemy = (x) => ({ x: 100 - x, z: 20, heading: 1, hull: 80, hullMax: 100, sails: 0.8, crew: 20, name: 'Kestrel' });
    r.sample(0.5, { player: player(0), enemy: enemy(0) });
    r.sample(0.5, { player: player(10), enemy: enemy(10) });
    r.sample(0.5, { player: player(20), enemy: enemy(20) });
    expect(r.frames.length).toBe(3);
    expect(r.duration).toBeCloseTo(1.5, 5);
    const mid = r.at(0.75);
    expect(mid.player.x).toBeCloseTo(5, 1);
    expect(mid.enemy.x).toBeCloseTo(95, 1);
    expect(r.ok).toBe(true);
  });

  it('keeps timestamped events for the theatre caption', () => {
    const r = new BattleReplay();
    r.sample(0.5, { player: { x: 0, z: 0 }, enemy: { x: 1, z: 1 } });
    r.event('broadside', 'round: 4 hits');
    r.time = 2;
    r.event('sunk', 'Kestrel sinks');
    expect(r.events.length).toBe(2);
    expect(r.eventsNear(2.1, 0.5).map((e) => e.type)).toEqual(['sunk']);
  });

  it('serializes and restores a replay', () => {
    const r = new BattleReplay({ playerName: 'A', enemyName: 'B', playerClass: 'frigate', enemyClass: 'brig' });
    r.sample(0.25, { player: { x: 1, z: 2 }, enemy: { x: 3, z: 4 } });
    r.sample(0.25, { player: { x: 5, z: 6 }, enemy: { x: 7, z: 8 } });
    const copy = BattleReplay.deserialize(r.serialize());
    expect(copy.frames.length).toBe(2);
    expect(copy.playerClass).toBe('frigate');
    expect(copy.at(0.4).player.x).toBeGreaterThan(1);
  });
});
