import { describe, it, expect, vi } from 'vitest';
import { SaveManager } from '../src/core/save.js';
import { SAVE_VERSION } from '../src/sim/config.js';
import { Game } from '../src/game/game.js';
import { UI } from '../src/ui/ui.js';

class FakeStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

function baseState(name = 'Save Test') {
  return {
    version: SAVE_VERSION,
    seed: 7,
    eraId: '1680',
    time: { day: 4, year: 1682, hour: 9, totalDays: 3 },
    weather: {},
    player: { name, gold: 1234, fame: 20, items: {}, skills: {} },
    ports: { tortuga: { id: 'tortuga', owner: 'France' } },
    politics: { reputations: {}, wars: [] },
    quests: { available: [], active: [], completed: [] },
    entities: [],
    ship: { classId: 'sloop', hull: 100, crew: 20, morale: 70, food: 20, specialists: {} },
    fleet: [],
    flags: {},
    nemesisState: {},
    treasureState: {},
    cityState: {},
    fragmentState: {},
    relations: {},
    dynasty: { generation: 1, heirs: [] },
  };
}

function titleGame(listResult) {
  const game = Object.create(Game.prototype);
  game.mode = 'sail';
  game.lastTitle = null;
  game.ui = {
    setHudVisible() {},
    clearModeHud() {},
    hideDialogue() {},
    titleScreen(opts) { game.lastTitle = opts; },
  };
  game.audio = { start: () => Promise.resolve(), setMode() {} };
  game.camera = {};
  game.saves = { list: async () => listResult };
  return game;
}

describe('title hasSave and Continue', () => {
  it('passes hasSave=false and disables Continue when there are no saves', async () => {
    const game = titleGame([]);
    await game.toTitle();
    expect(game.mode).toBe('title');
    expect(game.lastTitle).toEqual({ hasSave: false });

    const prevDocument = globalThis.document;
    const overlay = { classList: { remove() {}, add() {}, contains() { return false; } }, innerHTML: '', firstElementChild: {} };
    globalThis.document = {
      querySelector: (sel) => (sel === '#overlay' ? overlay : null),
      addEventListener() {},
    };
    try {
      const ui = Object.create(UI.prototype);
      ui.overlay = overlay;
      ui.currentPanel = null;
      ui._escapeAction = null;
      ui.game = { setUIPaused() {} };
      ui.titleScreen({ hasSave: false });
      expect(overlay.innerHTML).toMatch(/<button[^>]*data-action="continue"[^>]*disabled[^>]*>Continue<\/button>/);
      ui.titleScreen({ hasSave: true });
      expect(overlay.innerHTML).toMatch(/<button[^>]*data-action="continue"(?![^>]*disabled)[^>]*>Continue<\/button>/);
    } finally {
      if (prevDocument === undefined) delete globalThis.document;
      else globalThis.document = prevDocument;
    }
  });

  it('passes hasSave=true when saves exist', async () => {
    const game = titleGame([{ id: 'auto' }]);
    await game.toTitle();
    expect(game.lastTitle).toEqual({ hasSave: true });
  });

  it('sorts saves by savedAt descending and Continue loads the latest', async () => {
    const storage = new FakeStorage();
    const mgr = new SaveManager({ indexedDB: null, localStorage: storage });
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValueOnce(1000);
    await mgr.save(baseState('Old'), { slot: 'old', name: 'Old' });
    now.mockReturnValueOnce(3000);
    await mgr.save(baseState('Latest'), { slot: 'latest', name: 'Latest' });
    now.mockReturnValueOnce(2000);
    await mgr.save(baseState('Middle'), { slot: 'middle', name: 'Middle' });
    now.mockRestore();

    const rows = await mgr.list();
    expect(rows.map((r) => r.id)).toEqual(['latest', 'middle', 'old']);

    const game = Object.create(Game.prototype);
    game.saves = mgr;
    game.loadFromSlot = vi.fn(async () => ({}));
    await game.continueGame();
    expect(game.loadFromSlot).toHaveBeenCalledTimes(1);
    expect(game.loadFromSlot).toHaveBeenCalledWith('latest');
  });
});
