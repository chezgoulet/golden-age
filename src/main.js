// Entry point: boot the renderer, world, UI and main loop, and expose the QA
// hooks used by the headless smoke test.
import { Game } from './game/game.js';
import * as BABYLON from '@babylonjs/core';
window.BABYLON = BABYLON;

const canvas = document.getElementById('scene');
const game = new Game(canvas);
window.GOLDEN_AGE = game;

window.__GAME_READY__ = game.init()
  .then(() => {
    document.getElementById('loading')?.classList.remove('show');
    window.__GAME_BOOTED__ = true;
    return game;
  })
  .catch((err) => {
    console.error('[boot]', err);
    window.__GAME_BOOT_ERROR__ = String(err?.stack || err);
    const loading = document.getElementById('loading');
    if (loading) {
      loading.classList.add('show');
      loading.innerHTML = `<div class="loading-inner"><div class="crest">⚓</div><h1>GOLDEN AGE</h1>
        <p>The ship could not leave harbour.</p>
        <pre style="max-width:80vw;white-space:pre-wrap;color:#e08a8a;font-size:11px;text-align:left">${String(err?.stack || err).replace(/[<>&]/g, '')}</pre></div>`;
    }
    return null;
  });

// Audio contexts require a gesture; resume on the first interaction.
document.addEventListener('pointerdown', () => { game.audio?.start?.(); }, { once: true });
document.addEventListener('keydown', () => { game.audio?.start?.(); }, { once: true });
