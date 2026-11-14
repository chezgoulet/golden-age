// Entry point. Boots the renderer, world, UI and the main loop.
import { Game } from './game/orchestrator.js';
import { loadMods } from './game/data.js';

try { await loadMods(); } catch (e) { console.warn('mods', e); }

const canvas = document.getElementById('scene');
const game = new Game(canvas);
window.GOLDEN_AGE = game;

// Expose a tiny debug/QA surface used by the headless smoke test.
window.__ga = {
  game,
  startCareer: (opts) => game.startCareer(opts || { name: 'Test Captain', specialty: 'Navigation', nation: 'England', eraId: '1680' }),
  tick: (seconds = 1) => {
    const steps = Math.max(1, Math.round(seconds * 20));
    for (let i = 0; i < steps; i++) {
      game._updateSimulation ? game._updateSimulation(12, 0.05) : null;
    }
  },
  state: () => ({
    mode: game.mode,
    world: game.world ? { gold: game.world.player.gold, fame: game.world.player.fame, ports: Object.keys(game.world.ports).length, aiShips: game.world.aiShips.length, quests: game.world.quests.active.length } : null,
    ship: game.playerShip ? { x: game.playerShip.x, z: game.playerShip.z, hull: game.playerShip.state.hull } : null,
  }),
};

setTimeout(() => document.getElementById('loading')?.classList.remove('show'), 350);
