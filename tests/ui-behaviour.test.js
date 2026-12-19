import { describe, it, expect, afterEach, vi } from 'vitest';
import { UI } from '../src/ui/ui.js';
import { Game } from '../src/game/game.js';
import { DEFAULT_BINDINGS } from '../src/core/input.js';
import { World } from '../src/sim/world.js';
import { ERAS, NATIONS } from '../src/sim/content.js';

function makeElement() {
  const listeners = new Map();
  const classes = new Set();
  return {
    innerHTML: '',
    textContent: '',
    className: '',
    dataset: {},
    style: {},
    children: [],
    scrollTop: 0,
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); },
      remove(...cs) { cs.forEach((c) => classes.delete(c)); },
      contains(c) { return classes.has(c); },
      toggle(c, force) {
        if (force === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c); }
        else if (force) classes.add(c); else classes.delete(c);
      },
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type, ev) { for (const fn of listeners.get(type) || []) fn(ev); },
    appendChild(child) { this.children.push(child); return child; },
    remove() {},
    get firstElementChild() { return makeElement(); },
    closest() { return null; },
  };
}

function makeUI(gameOverrides = {}) {
  const elements = {
    '#hud': makeElement(),
    '#overlay': makeElement(),
    '#dialogue': makeElement(),
    '#toasts': makeElement(),
    '#hud-prompt': makeElement(),
    '#hud-banner': makeElement(),
    '#mode-hud': makeElement(),
    '#minimap': { width: 180, height: 180, getContext: () => null },
  };
  const docListeners = new Map();
  const prevDocument = globalThis.document;
  globalThis.document = {
    querySelector: (sel) => elements[sel] || null,
    getElementById: () => null,
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
  };
  const game = {
    allowEscapeClose: true,
    setUIPaused: vi.fn(),
    onUIAction: vi.fn(),
    ...gameOverrides,
  };
  const ui = new UI(game);
  const fireKey = (code = 'Escape') => {
    for (const fn of docListeners.get('keydown') || []) fn({ code, preventDefault() {} });
  };
  return { ui, game, elements, fireKey };
}

function makeWorld() {
  const world = new World({ seed: 7, eraId: '1680', player: { name: 'Test Captain', specialty: 'Navigation', nation: 'England' } });
  world.giveStartingShip('sloop');
  return world;
}

const settingsStub = {
  data: {
    difficulty: 'normal', locale: 'en', colorblind: 'off', subtitles: true,
    reduceMotion: false, screenReader: false, showFps: false,
    musicVolume: 0.5, sfxVolume: 0.5, ambientVolume: 0.5,
    quality: 'auto', invertY: false,
  },
};

afterEach(() => {
  vi.restoreAllMocks();
  delete globalThis.document;
});

function tutorialHtml() {
  const game = Object.create(Game.prototype);
  Object.assign(game, {
    settings: { data: { showTutorial: true } },
    _tutorialStep: 0,
  });
  return [0, 1, 2, 3, 4].map((step) => {
    game._tutorialStep = step;
    return game._tutorialHtml();
  }).join('\n');
}

function sailPrompt({ hostile = true } = {}) {
  const prompts = [];
  const game = Object.create(Game.prototype);
  Object.assign(game, {
    mode: 'sail',
    world: {
      player: { nation: 'England' },
      entities: [],
      playerPos: { x: 100, z: 100 },
      ship: { hull: 100, hullMax: 100 },
      weather: { windDir: 0, windSpeed: 1 },
      modifiers: {},
      nearestPort: () => ({ port: { id: 'havana', name: 'Havana', owner: 'Spain', wealth: 500 }, dist: 10 }),
      isHostile: () => hostile,
    },
    body: { x: 100, y: 0, z: 100, sailState: 2, rudder: 0, heading: 0, pitch: 0, heel: 0, update: () => ({}) },
    ui: { prompt: (html) => prompts.push(html) },
    input: { consume: () => false, isDown: () => false, axis: { x: 0 } },
    audio: { sfx() {} },
    playerVisual: { root: { position: { set() {} }, rotation: { set() {} } }, update() {} },
    ocean: { follow() {} },
    portVisuals: { has: () => true },
    layoutFor: () => ({ islandRadius: 1 }),
    cameraFollowShip() {}, ensureIslandVisuals() {}, updateOceanIslands() {}, collideWithIslands() {},
    handleCommonKeys() {}, updateTutorial() {},
  });
  Game.prototype.updateSail.call(game, 1 / 60, false);
  return prompts[0];
}

describe('controls help tells the truth', () => {
  it('renders R/F sails and corrected land battle / dance controls', () => {
    const { ui } = makeUI();
    ui.controlsScreen();
    const html = ui.overlay.innerHTML;
    expect(html).toContain('Raise / lower sails');
    expect(html).toContain('<kbd>R</kbd> / <kbd>F</kbd>');
    expect(html).not.toContain('More / less sail');
    expect(html).toMatch(/Land battle<\/span><span>.*<kbd>Ctrl<\/kbd> \/ <kbd>C<\/kbd> hold.*<kbd>Shift<\/kbd> charge.*<kbd>E<\/kbd> bombard/);
    expect(html).not.toContain('<kbd>C</kbd> charge');
    expect(html).not.toContain('<kbd>H</kbd> hold');
    expect(html).not.toContain('<kbd>B</kbd> bombard');
    expect(html).toContain('<kbd>WASD</kbd> in time with the music');
    expect(html).not.toContain('Arrow keys /');
    expect(html).toContain('Attack a hostile town');
    expect(html).toContain('<kbd>Ctrl</kbd> / <kbd>C</kbd> crouch');
  });

  it('keeps title strip, HUD hints, tutorial, prompts and land HUD in agreement', () => {
    const { ui } = makeUI();
    ui.titleScreen({ hasSave: false });
    expect(ui.overlay.innerHTML).toContain('<kbd>R</kbd>/<kbd>F</kbd> raise/lower sails');
    expect(ui.overlay.innerHTML).not.toContain('<kbd>W</kbd>/<kbd>S</kbd> sails');
    expect(ui.overlay.innerHTML).toContain('in battle: <kbd>Space</kbd> — fire broadside');
    expect(ui.overlay.innerHTML).not.toContain('<kbd>Space</kbd> fire broadside');

    ui.settingsScreen(settingsStub);
    expect(ui.overlay.innerHTML).toContain('in battle Space fires broadside');
    expect(ui.overlay.innerHTML).not.toContain('fire Space,');
    expect(ui.overlay.innerHTML).not.toContain('<kbd>W</kbd>/<kbd>S</kbd>');

    ui.landUI({});
    expect(ui.modeHud.innerHTML).toContain('<kbd>Ctrl</kbd>/<kbd>C</kbd> hold');
    expect(ui.modeHud.innerHTML).toContain('<kbd>Shift</kbd> charge');
    expect(ui.modeHud.innerHTML).toContain('<kbd>E</kbd> bombard');
    expect(ui.modeHud.innerHTML).not.toContain('<kbd>H</kbd> hold');
    expect(ui.modeHud.innerHTML).not.toContain('<kbd>B</kbd> bombard');

    const tutorial = tutorialHtml();
    expect(tutorial).toContain('<kbd>R</kbd>/<kbd>F</kbd> raise/lower sails');
    expect(tutorial).not.toContain('<kbd>W</kbd>/<kbd>S</kbd>');
    expect(tutorial).not.toContain('more or less sail');
    expect(tutorial).toContain('<kbd>Space</kbd> fires the broadside');

    const hostile = sailPrompt({ hostile: true });
    expect(hostile).toContain('<kbd>X</kbd> attack the town');
    expect(hostile).not.toContain('<kbd>G</kbd>');
    const friendly = sailPrompt({ hostile: false });
    expect(friendly).toContain('<kbd>E</kbd> go ashore');
    expect(friendly).not.toContain('attack the town');

    const hint = (mode) => Game.prototype.controlsHint.call({ mode });
    expect(hint('sail')).toContain('<kbd>R</kbd>/<kbd>F</kbd> raise/lower sails');
    expect(hint('sail')).not.toContain('Space');
    expect(hint('battle')).toContain('<kbd>R</kbd>/<kbd>F</kbd> sails');
    expect(hint('battle')).not.toContain('yards');
    expect(hint('dance')).toBe('<kbd>WASD</kbd> in time with the music');
    expect(hint('stealth')).toContain('<kbd>Ctrl</kbd>/<kbd>C</kbd> crouch');
    expect(hint('land')).toContain('<kbd>Ctrl</kbd>/<kbd>C</kbd> hold');
    expect(hint('land')).toContain('<kbd>Shift</kbd> charge');
    expect(hint('land')).toContain('<kbd>E</kbd> bombard');
    expect(hint('land')).not.toContain('<kbd>H</kbd> hold');
  });

  it('scans all <kbd> control copy against the default bindings', () => {
    const { ui } = makeUI();
    const copies = [];
    ui.titleScreen({ hasSave: false }); copies.push(ui.overlay.innerHTML);
    ui.controlsScreen(); copies.push(ui.overlay.innerHTML);
    ui.settingsScreen(settingsStub); copies.push(ui.overlay.innerHTML);
    ui.landUI({}); copies.push(ui.modeHud.innerHTML);
    for (const mode of ['sail', 'port', 'battle', 'duel', 'dance', 'stealth', 'land', 'treasure', 'city']) {
      copies.push(Game.prototype.controlsHint.call({ mode }));
    }
    copies.push(tutorialHtml());
    copies.push(sailPrompt({ hostile: true }), sailPrompt({ hostile: false }));

    const labelFor = (code) => {
      if (/^Key[A-Z0-9]+$/.test(code)) return code.slice(3);
      if (/^Digit\d$/.test(code)) return code.slice(5);
      if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
      if (code === 'ControlLeft' || code === 'ControlRight') return 'Ctrl';
      if (code === 'Escape') return 'Esc';
      if (code === 'ArrowLeft') return '←';
      if (code === 'ArrowRight') return '→';
      return code;
    };
    const boundLabels = new Set(Object.values(DEFAULT_BINDINGS).flat().map(labelFor));
    // Land battle has four squads selected with hard-coded Digit1–Digit4.
    const extraLabels = new Set(['4']);
    const known = (label) => boundLabels.has(label) || extraLabels.has(label);
    const specials = new Set(['WASD', 'click']);
    const bad = [];
    for (const html of copies) {
      for (const [, token] of html.matchAll(/<kbd>([^<]+)<\/kbd>/g)) {
        const label = token.trim();
        if (specials.has(label)) {
          if (label === 'WASD') for (const ch of 'WASD') if (!known(ch)) bad.push(label);
          continue;
        }
        if (/^\d-\d$/.test(label)) {
          const [a, b] = label.split('-').map(Number);
          for (let n = a; n <= b; n++) if (!known(String(n))) bad.push(label);
          continue;
        }
        if (!known(label)) bad.push(label);
      }
    }
    expect(bad).toEqual([]);
  });

  it('returns from Controls to title and to pause on Escape', async () => {
    const { ui, game, fireKey } = makeUI();
    const real = Object.create(Game.prototype);
    Object.assign(real, {
      mode: 'sail',
      ui,
      world: makeWorld(),
      audio: { sfx() {}, start: async () => {}, setMode() {} },
      input: { enabled: true },
      allowEscapeClose: true,
      _panelReturn: null,
    });
    let titleCalls = 0;
    real.toTitle = async () => {
      titleCalls++;
      real.mode = 'title';
      real.ui.titleScreen({ hasSave: false });
    };
    ui.game = real;

    real.mode = 'title';
    real.ui.titleScreen({ hasSave: false });
    fireKey('Escape');
    expect(titleCalls).toBe(0);
    expect(ui.currentPanel).toBe('title');

    real.onUIAction('open-controls');
    expect(ui.currentPanel).toBe('controls');
    expect(real._panelReturn).toBe('title');
    fireKey('Escape');
    expect(titleCalls).toBe(1);
    expect(ui.currentPanel).toBe('title');

    real.mode = 'sail';
    real.openPause();
    expect(ui.currentPanel).toBe('pause');
    real.onUIAction('open-controls');
    expect(ui.currentPanel).toBe('controls');
    expect(real._panelReturn).toBe('pause');
    fireKey('Escape');
    expect(ui.currentPanel).toBe('pause');
    game.onUIAction.mockClear();
  });
});

describe('per-screen Escape actions', () => {
  it('maps Escape to the expected action for every screen type', () => {
    const { ui, game, fireKey } = makeUI({
      onUIAction: vi.fn(),
    });
    const world = makeWorld();
    const cases = [
      ['title', () => ui.titleScreen({ hasSave: false }), null],
      ['create', () => ui.createScreen(ERAS, NATIONS), 'to-title'],
      ['pause', () => ui.pauseMenu(world), 'close-panel'],
      ['controls', () => ui.controlsScreen(), 'close-panel'],
      ['settings', () => ui.settingsScreen(settingsStub), 'close-panel'],
      ['saves', () => ui.saveSlots([], 'load'), 'close-panel'],
      ['codex', () => ui.codexScreen(), 'close-panel'],
      ['credits', () => ui.creditsScreen(), 'close-panel'],
      ['map', () => ui.mapScreen(world), 'close-panel'],
      ['log', () => ui.logbook(world), 'close-panel'],
      ['retire', () => ui.retirementScreen({ title: 'Done', narrative: 'Done', fame: 1, age: 30, wealth: 1, hall: { rank: 1, rows: [] } }, world), null],
    ];
    for (const [id, render, expected] of cases) {
      game.onUIAction.mockClear();
      render();
      expect(ui.currentPanel, id).toBe(id);
      fireKey('Escape');
      if (expected) expect(game.onUIAction, id).toHaveBeenCalledWith(expected);
      else expect(game.onUIAction, id).not.toHaveBeenCalled();
    }
  });

  it('ignores Escape when the overlay is hidden or Escape is disabled', () => {
    const { ui, game, fireKey } = makeUI();
    ui.controlsScreen();
    ui.hideScreen();
    fireKey('Escape');
    expect(game.onUIAction).not.toHaveBeenCalled();

    ui.controlsScreen();
    game.allowEscapeClose = false;
    fireKey('Escape');
    expect(game.onUIAction).not.toHaveBeenCalled();
  });
});

describe('async save/load menu guards and panel returns', () => {
  const deferred = () => {
    let resolve;
    const promise = new Promise((r) => { resolve = r; });
    return { promise, resolve };
  };

  it('openSaveMenu / openLoadMenu bail if screen or mode changed while list pending', async () => {
    const calls = [];
    const ui = {
      currentPanel: 'pause',
      saveSlots: (...args) => calls.push(args),
    };
    const d = deferred();
    const game = Object.create(Game.prototype);
    Object.assign(game, {
      mode: 'sail',
      ui,
      saves: { list: () => d.promise },
    });
    game.openSaveMenu();
    expect(game._panelReturn).toBe('pause');
    ui.currentPanel = 'codex';
    d.resolve([{ id: 'auto' }]);
    await d.promise;
    expect(calls).toEqual([]);

    const d2 = deferred();
    game.saves.list = () => d2.promise;
    game.mode = 'sail';
    ui.currentPanel = 'pause';
    game.openLoadMenu();
    game.mode = 'title';
    d2.resolve([{ id: 'auto' }]);
    await d2.promise;
    expect(calls).toEqual([]);

    const d3 = deferred();
    const d4 = deferred();
    let pending = 0;
    game.saves.list = () => (pending++ === 0 ? d3.promise : d4.promise);
    game.mode = 'sail';
    ui.currentPanel = 'pause';
    game.openSaveMenu();
    game.openLoadMenu();
    d3.resolve([{ id: 'old' }]);
    await d3.promise;
    expect(calls).toEqual([]);
    d4.resolve([{ id: 'new' }]);
    await d4.promise;
    expect(calls).toEqual([[[{ id: 'new' }], 'load']]);
  });

  it('openSaveMenu / openLoadMenu swallow list rejections', async () => {
    const ui = { currentPanel: 'pause', saveSlots: vi.fn() };
    const game = Object.create(Game.prototype);
    Object.assign(game, {
      mode: 'sail',
      ui,
      saves: { list: () => Promise.reject(new Error('storage offline')) },
    });
    const rejections = [];
    const onRejection = (err) => rejections.push(err);
    process.on('unhandledRejection', onRejection);
    try {
      game.openSaveMenu();
      game.openLoadMenu();
      await new Promise((r) => setTimeout(r, 0));
      expect(ui.saveSlots).not.toHaveBeenCalled();
      expect(rejections).toEqual([]);
    } finally {
      process.off('unhandledRejection', onRejection);
    }
  });

  it('openMap and openLog remember Pause as their return panel', () => {
    const calls = [];
    const ui = {
      currentPanel: 'pause',
      mapScreen: (...args) => calls.push(['map', ...args]),
      logbook: (...args) => calls.push(['log', ...args]),
      hideScreen: () => {},
      hideDialogue: () => {},
    };
    const game = Object.create(Game.prototype);
    Object.assign(game, {
      mode: 'sail',
      world: makeWorld(),
      ui,
      uiState: { logTab: 'journal' },
      _panelReturn: null,
    });
    const prevRaf = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = () => 1;
    try {
      game.openMap();
      expect(game._panelReturn).toBe('pause');
      expect(calls[0][0]).toBe('map');

      ui.currentPanel = 'pause';
      game.openLog();
      expect(game._panelReturn).toBe('pause');
      expect(calls[1][0]).toBe('log');

      let pausedAgain = 0;
      game.openPause = () => { pausedAgain++; };
      game.closePanel();
      expect(pausedAgain).toBe(1);
    } finally {
      if (prevRaf === undefined) delete globalThis.requestAnimationFrame;
      else globalThis.requestAnimationFrame = prevRaf;
    }
  });
});
