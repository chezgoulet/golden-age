// DOM UI: diegetic-leaning HUD, market/tavern/shipwright/governor panels,
// dialogue, map table, logbook, dance/duel/battle/stealth/land overlays,
// settings, save slots and the retirement hall of fame.
import { t } from '../core/i18n.js';
import { fmt } from '../core/rng.js';
import { FAME, dateParts, fameTitle } from '../sim/config.js';
import { PORTS, GOODS, ITEMS, ITEM_BY_ID, SHIP_BY_ID, SKILL_TREES, DAUGHTER_BY_ID, NEMESES, LEGENDS, CODEX, CITIES, TREASURES } from '../sim/content.js';
import { priceFor, cargoFree, bestSellPorts, itemStock, availabilityForShipyard } from '../sim/economy.js';
import { SPECIALISTS, crewReport, SPECIALIST_BY_ID } from '../sim/crew.js';
import { repairCost, damageReport, SHOT_TYPES } from '../sim/combat.js';
import { questSummary } from '../sim/quests.js';
import { HALL_OF_FAME, hallOfFame } from '../sim/player.js';
import { knownMaps } from '../sim/treasure.js';
import { weaponStockFor, weaponSummaryText, weaponLoadout, RARITY_LABEL, slotForItem, allWeapons } from '../sim/weapons.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, cls, html) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class UI {
  constructor(game) {
    this.game = game;
    this.hud = $('#hud');
    this.overlay = $('#overlay');
    this.dialogueEl = $('#dialogue');
    this.toasts = $('#toasts');
    this.promptEl = $('#hud-prompt');
    this.bannerEl = $('#hud-banner');
    this.modeHud = $('#mode-hud');
    this.screenStack = [];
    this.currentPanel = null;
    this._escapeAction = null;
    this._promptTimer = 0;
    this._bannerTimer = 0;
    this._minimap = $('#minimap');
    this._mmCtx = this._minimap?.getContext('2d');
    this._bindGlobal();
  }

  _bindGlobal() {
    this.overlay.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      const action = btn.dataset.action;
      const value = btn.dataset.value;
      this.game.onUIAction(action, value, btn);
    });
    this.overlay.addEventListener('input', (e) => {
      if (e.target.dataset.input) this.game.onUIInput(e.target.dataset.input, e.target.value);
    });
    this.dialogueEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      this.game.onUIAction(btn.dataset.action, btn.dataset.value, btn);
    });
    document.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape' || this.overlay.classList.contains('hidden')) return;
      if (!this.game.allowEscapeClose || !this._escapeAction) return;
      this.game.onUIAction(this._escapeAction);
    });
  }

  showLoading(v, text) {
    const l = $('#loading');
    if (text) $('#loading-text').textContent = text;
    l.classList.toggle('show', v);
    const fill = $('#loading-fill');
    if (fill) fill.style.width = v ? '100%' : '0%';
  }

  fadeOut(ms = 400) {
    const f = $('#fade');
    f.style.transition = `opacity ${ms}ms ease`;
    f.style.opacity = '1';
    return new Promise((res) => setTimeout(res, ms));
  }
  fadeIn(ms = 500) {
    const f = $('#fade');
    f.style.transition = `opacity ${ms}ms ease`;
    f.style.opacity = '0';
    return new Promise((res) => setTimeout(res, ms));
  }

  toast(text, kind = 'info', ms = 4200) {
    const n = el('div', `toast ${kind}`, esc(text));
    this.toasts.appendChild(n);
    requestAnimationFrame(() => n.classList.add('show'));
    setTimeout(() => {
      n.classList.remove('show');
      setTimeout(() => n.remove(), 500);
    }, ms);
    while (this.toasts.children.length > 5) this.toasts.firstChild.remove();
  }

  banner(text, ms = 2600) {
    this.bannerEl.textContent = text;
    this.bannerEl.classList.add('show');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => this.bannerEl.classList.remove('show'), ms);
  }

  prompt(text) {
    if (!text) { this.promptEl.classList.remove('show'); this._promptText = null; return; }
    if (this._promptText !== text) {
      this.promptEl.innerHTML = text;
      this._promptText = text;
      this.promptEl.classList.add('show');
    }
  }

  setControls(text) {
    const v = text || '';
    if (v === this._lastControls) return;
    this._lastControls = v;
    $('#hud-controls').innerHTML = v;
  }

  setObjective(html) {
    const v = html || '';
    if (v === this._lastObjective) return;
    this._lastObjective = v;
    const o = $('#hud-objective');
    if (!v) { o.style.display = 'none'; return; }
    o.style.display = 'block';
    o.innerHTML = v;
  }

  setHudVisible(v) { this.hud.style.opacity = v ? '1' : '0'; this.hud.style.pointerEvents = 'none'; }

  updateHUD(world, { mode = 'sail', extras = {} } = {}) {
    if (!world?.ship) return;
    const ship = world.ship;
    const cls = SHIP_BY_ID.get(ship.classId);
    const hullPct = Math.round(100 * ship.hull / Math.max(1, ship.hullMax || cls.hull));
    const sailPct = Math.round(100 * (ship.sails ?? 1));
    const crewPct = Math.round(100 * ship.crew / Math.max(1, ship.crewMax || cls.maxCrew));
    const foodDays = Math.floor((ship.food || 0) / Math.max(0.001, ship.crew * 0.001667));
    const d = dateParts(world);
    const hour = world.time.hour;
    const phase = hour < 5 ? 'Night' : hour < 8 ? 'Dawn' : hour < 18 ? 'Day' : hour < 21 ? 'Dusk' : 'Night';
    const deg = (world.weather.windDir * 180 / Math.PI + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const dirName = dirs[Math.round(deg / 45) % 8];
    const q = world.quests?.active?.[0];
    let objective;
    if (mode === 'port' && extras.onFoot) {
      const f = extras.onFoot;
      const weapon = f.drawn === 'sword' ? `${f.swordName} drawn` : f.drawn === 'firearm' ? `${f.firearmName} (${f.ammo} shot${f.ammo === 1 ? '' : 's'}${f.reload > 0 ? ', reloading' : ''})` : 'Blade sheathed · Q sword · F firearm';
      objective = `<div class="obj-title">${f.view === 'first' ? 'First person' : 'Third person'} · ${esc(f.portLabel)}</div><div>${esc(weapon)}</div><div class="obj-sub">${esc(f.townLine || '')}</div>`;
    } else {
      objective = q ? `<div class="obj-title">Current Commission</div><div>${esc(q.title)}</div><div class="obj-sub">${esc(q.objective)}</div>` : '';
    }
    const controls = extras.controls || '';
    const pos = extras.pointOfSail ? extras.pointOfSail : null;
    const sig = `${ship.name}|${world.player.nation}|${hullPct}|${sailPct}|${crewPct}|${Math.round(ship.morale)}|${ship.food}|${d.day}|${d.month}|${d.year}|${phase}|${deg.toFixed(0)}|${dirName}|${Math.round(world.weather.windSpeed)}|${world.weather.storm}|${world.weather.rain}|${world.weather.cloud}|${world.player.gold}|${Math.round(world.player.fame)}|${world.player.age}|${objective}|${controls}|${mode}|${pos ? pos.name + pos.deg : ''}|${extras.tutorial || ''}`;
    if (sig !== this._hudSig) {
      this._hudSig = sig;
      $('#hud-ship').textContent = ship.name;
      $('#hud-flag').textContent = { England: '⚑', France: '⚜', Spain: '✠', Netherlands: '✳', Pirate: '☠', Native: '❧' }[world.player.nation] || '⚑';
      $('#bar-hull').style.width = `${hullPct}%`;
      $('#hud-hull').textContent = `${hullPct}%`;
      $('#bar-sail').style.width = `${sailPct}%`;
      $('#hud-sail').textContent = `${sailPct}%`;
      $('#bar-crew').style.width = `${crewPct}%`;
      $('#hud-crew').textContent = `${ship.crew}/${ship.crewMax || cls.maxCrew}`;
      $('#bar-morale').style.width = `${Math.round(ship.morale)}%`;
      $('#hud-morale').textContent = Math.round(ship.morale);
      $('#bar-food').style.width = `${Math.min(100, foodDays / 2)}%`;
      $('#hud-food').textContent = `${(ship.food || 0).toFixed(0)}t`;
      $('#hud-date').textContent = `${d.day} ${d.month} ${d.year} · ${phase}`;
      $('#wind-arrow').style.transform = `rotate(${deg}deg)`;
      $('#hud-wind-text').textContent = `${dirName} ${Math.round(world.weather.windSpeed)}kn`;
      $('#hud-weather').textContent = world.weather.storm > 0.4 ? 'Storm' : world.weather.rain > 0.2 ? 'Rain' : world.weather.cloud > 0.6 ? 'Overcast' : 'Fair skies';
      $('#hud-gold').textContent = `${fmt(world.player.gold)} 🪙`;
      $('#hud-fame').textContent = `Fame ${Math.round(world.player.fame)} · Age ${world.player.age}`;
      if (pos) {
        $('#sail-point').textContent = pos.name;
        $('#sail-needle').style.transform = `rotate(${pos.deg - 180}deg)`;
      }
      this.setObjective(objective);
      if (mode === 'battle') $('#shot-selector').classList.remove('hidden');
      else $('#shot-selector').classList.add('hidden');
      const gauge = document.getElementById('sail-gauge');
      if (gauge) gauge.style.display = (mode === 'sail' || mode === 'battle') ? 'block' : 'none';
      this.setControls(controls);
      if (extras.tutorial) this._showTutorial(extras.tutorial);
    }
    // Minimap only needs ~10 Hz; redraw when the player moved/heading changed.
    const now = performance.now();
    const mmKey = `${Math.round((extras.playerPos?.x || 0))}|${Math.round((extras.playerPos?.z || 0))}|${Math.round((extras.heading || 0) * 20)}|${mode}|${extras.minimapZoom || 1}`;
    if (now - (this._lastMinimapDraw || 0) > 90 && (mmKey !== this._lastMinimapKey || now - (this._lastMinimapDraw || 0) > 1000)) {
      this._lastMinimapDraw = now;
      this._lastMinimapKey = mmKey;
      this.drawMinimap(world, extras);
    }
  }

  drawMinimap(world, extras = {}) {
    const ctx = this._mmCtx;
    if (!ctx) return;
    const W = this._minimap.width, H = this._minimap.height;
    ctx.clearRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2;
    const scale = 0.045 * (extras.minimapZoom || 1);
    ctx.save();
    ctx.translate(cx, cy);
    // Sea.
    ctx.fillStyle = 'rgba(6,28,42,.85)';
    ctx.beginPath(); ctx.arc(0, 0, W / 2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(232,194,106,.3)';
    ctx.beginPath(); ctx.arc(0, 0, W / 2 - 1, 0, Math.PI * 2); ctx.stroke();
    const p = extras.playerPos || { x: 0, z: 0 };
    const heading = extras.heading || 0;
    ctx.rotate(-heading);
    const drawPort = (port, x, z, color, big = true) => {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(x, z, big ? 3.4 : 2.2, 0, Math.PI * 2); ctx.fill();
      if (big) { ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.stroke(); }
    };
    for (const port of Object.values(world.ports)) {
      const dx = (port.lon + 100) * 100 - p.x;
      const dz = (32 - port.lat) * 112 - p.z;
      const x = dx * scale, z = -dz * scale;
      if (Math.hypot(x, z) > W / 2 - 6) continue;
      const color = { England: '#c9463f', France: '#4a6fbf', Spain: '#d8b13c', Netherlands: '#e08a3c', Pirate: '#888', Native: '#5f8a4c' }[port.owner] || '#888';
      drawPort(port, x, z, color, port.type === 'port');
      if (Math.hypot(x, z) < 44) {
        ctx.save();
        ctx.rotate(heading);
        ctx.fillStyle = 'rgba(234,217,183,.75)';
        ctx.font = '8px Inter, sans-serif';
        ctx.fillText(port.name, x + 4, z + 3);
        ctx.restore();
      }
    }
    for (const qm of extras.questMarkers || []) {
      const dx = qm.pos.x - p.x, dz = qm.pos.z - p.z;
      ctx.fillStyle = '#e8c26a';
      ctx.beginPath(); ctx.arc(dx * scale, -dz * scale, 3, 0, Math.PI * 2); ctx.fill();
    }
    for (const e of world.entities || []) {
      const dx = e.x - p.x, dz = e.z - p.z;
      const x = dx * scale, z = -dz * scale;
      if (Math.hypot(x, z) > W / 2 - 6) continue;
      ctx.fillStyle = e.kind === 'pirate' || e.kind === 'nemesis' ? '#e05a5a' : e.kind === 'merchant' ? '#8fbcd8' : '#c8c8a8';
      ctx.fillRect(x - 1.5, z - 1.5, 3, 3);
    }
    ctx.restore();
    // Player arrow.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#f5e6c0';
    ctx.beginPath();
    ctx.moveTo(0, -6); ctx.lineTo(4, 5); ctx.lineTo(0, 2); ctx.lineTo(-4, 5); ctx.closePath();
    ctx.fill();
    ctx.restore();
    const headingDeg = ((heading * 180 / Math.PI) % 360 + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    $('#hud-heading').textContent = dirs[Math.round(headingDeg / 45) % 8];
  }

  _showTutorial(html) {
    let box = document.getElementById('tutorial-box');
    if (!box) {
      box = el('div', 'panel');
      box.id = 'tutorial-box';
      this.hud.appendChild(box);
    }
    const tut = `<div class="obj-title">Tutorial</div>${html}`;
    if (box._lastHtml === tut) return;
    box._lastHtml = tut;
    box.innerHTML = tut;
  }
  hideTutorial() { document.getElementById('tutorial-box')?.remove(); }

  // ---- Screens ----
  showScreen(html, { id = 'screen', className = '', closeable = false, escapeAction = null, closeAction = 'close-panel' } = {}) {
    this.overlay.classList.remove('hidden');
    this.overlay.innerHTML = `<div class="screen ${className}" data-screen="${id}">${closeable ? `<button class="close-x" data-action="${closeAction}" aria-label="Close">✕</button>` : ''}${html}</div>`;
    this.overlay.scrollTop = 0;
    this.currentPanel = id;
    this._escapeAction = escapeAction || (closeable ? closeAction : null);
    this.game.setUIPaused(true);
    return this.overlay.firstElementChild;
  }
  hideScreen() {
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
    this.currentPanel = null;
    this._escapeAction = null;
    this.game.setUIPaused(false);
  }
  panelHeader(title, subtitle = '') {
    return `<div class="panel-head"><h2>${esc(title)}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>`;
  }
  actions(list) {
    return `<div class="actions">${list.map((a) => `<button class="btn ${a.kind || ''}" data-action="${a.action}" data-value="${esc(a.value ?? '')}" ${a.disabled ? 'disabled' : ''}>${esc(a.label)}</button>`).join('')}</div>`;
  }

  titleScreen({ hasSave = false } = {}) {
    return this.showScreen(`
      <div class="title-hero">
        <div class="title-crest">⚓</div>
        <h1 class="game-title">GOLDEN AGE</h1>
        <p class="game-sub">A Pirate's Tale</p>
        <p class="title-tag">An open Caribbean. A stolen fortune. A family to save.<br/>The Spanish Main is yours to take — or to lose.</p>
        <div class="title-menu">
          <button class="btn primary" data-action="new-game">New Career</button>
          <button class="btn" data-action="continue" ${hasSave ? '' : 'disabled'}>Continue</button>
          <button class="btn" data-action="open-load">Load Game</button>
          <button class="btn" data-action="open-controls">Controls</button>
          <button class="btn" data-action="open-settings">Settings</button>
          <button class="btn" data-action="open-codex">Codex</button>
          <button class="btn ghost" data-action="credits">Credits</button>
        </div>
        <p class="title-controls"><kbd>R</kbd>/<kbd>F</kbd> raise/lower sails · <kbd>A</kbd>/<kbd>D</kbd> helm · <kbd>E</kbd> dock / interact · in battle: <kbd>Space</kbd> — fire broadside · <kbd>Esc</kbd> pause</p>
        <p class="title-foot">Babylon.js · WebGPU/WebGL2 · ${t('game.subtitle')}</p>
      </div>`, { id: 'title', className: 'title-screen' });
  }

  createScreen(eras, nations) {
    const specialties = [
      ['Swordfighting', 'Duel advantage, faster stamina recovery.'],
      ['Navigation', 'Faster ship, tighter turns, better windward sailing.'],
      ['Wit & Charm', 'More charm, better dancing and prices.'],
      ['Gunnery', 'Faster reloads and truer shot.'],
      ['Medicine', 'Healthier, happier crew.'],
    ];
    return this.showScreen(`
      <div class="create-wrap">
        ${this.panelHeader('A Career Begins', 'Your family is gone. Your name is not. Take it back.')}
        <div class="create-grid">
          <label class="field"><span>Captain's name</span><input data-input="name" maxlength="24" value="Diego Valdez" aria-label="Captain name" /></label>
          <div class="field"><span>Specialty</span><div class="choice-row" data-choice="specialty">
            ${specialties.map(([id, d], i) => `<button class="choice ${i === 0 ? 'active' : ''}" data-action="choose-create" data-value="specialty:${id}" title="${esc(d)}">${id}</button>`).join('')}
          </div><p class="hint" id="specialty-hint">${specialties[0][1]}</p></div>
          <div class="field"><span>Allegiance</span><div class="choice-row" data-choice="nation">
            ${['England', 'France', 'Spain', 'Netherlands'].map((n, i) => `<button class="choice ${i === 0 ? 'active' : ''}" data-action="choose-create" data-value="nation:${n}" style="--c:${nations[n].color}">${nations[n].flag} ${n}</button>`).join('')}
          </div></div>
          <div class="field"><span>Era</span><div class="era-list" data-choice="era">
            ${eras.map((e, i) => `<button class="era ${e.id === '1680' ? 'active' : ''}" data-action="choose-create" data-value="era:${e.id}">
              <strong>${esc(e.label)}</strong><span>${esc(e.desc)}</span><em>${esc(e.politics)}</em></button>`).join('')}
          </div></div>
        </div>
        <div class="actions"><button class="btn primary" data-action="start-career">Set Sail</button><button class="btn ghost" data-action="to-title">Back</button></div>
      </div>`, { id: 'create', className: 'create-screen', escapeAction: 'to-title' });
  }

  pauseMenu(world) {
    return this.showScreen(`
      ${this.panelHeader('Paused', `${world.player.name} · ${world.time.year} · Fame ${Math.round(world.player.fame)}`)}
      <div class="pause-grid">
        <button class="btn primary" data-action="resume">Resume</button>
        <button class="btn" data-action="save-menu">Save Game</button>
        <button class="btn" data-action="open-controls">Controls</button>
        <button class="btn" data-action="open-settings">Settings</button>
        <button class="btn" data-action="open-load">Load Game</button>
        <button class="btn" data-action="open-codex">Codex</button>
        <button class="btn" data-action="open-log">Captain's Log</button>
        <button class="btn" data-action="open-map">Chart Table</button>
        <button class="btn" data-action="open-theatre">Battle Theatre</button>
        <button class="btn" data-action="retire-confirm">Retire</button>
        <button class="btn ghost" data-action="to-title">Abandon to Title</button>
      </div>`, { id: 'pause', className: 'pause-screen', escapeAction: 'close-panel' });
  }

  controlsScreen() {
    return this.showScreen(`
      ${this.panelHeader('Controls', 'Keyboard and mouse — everything needed for a first voyage.')}
      <div class="controls-grid">
        <section>
          <h3>Sailing &amp; steering</h3>
          <ul class="controls-list">
            <li><span><kbd>R</kbd> / <kbd>F</kbd></span><span>Raise / lower sails (W/S do not trim sails)</span></li>
            <li><span><kbd>A</kbd> / <kbd>D</kbd> or <kbd>←</kbd> / <kbd>→</kbd></span><span>Steer port / starboard</span></li>
            <li><span>Camera</span><span>Follows your ship at sea; drag the mouse in port to look around</span></li>
            <li><span><kbd>E</kbd></span><span>Dock / go ashore when prompted; interact in port</span></li>
            <li><span><kbd>X</kbd></span><span>Attack a hostile town when prompted at sea</span></li>
            <li><span><kbd>M</kbd> / <kbd>L</kbd> / <kbd>G</kbd></span><span>Chart / Captain's Log / Captain's Wheel (M and L also ashore)</span></li>
            <li><span><kbd>Esc</kbd> · <kbd>T</kbd> · <kbd>F2</kbd></span><span>Pause · wait an hour at sea · photo mode (at sea or ashore)</span></li>
          </ul>
        </section>
        <section>
          <h3>Combat &amp; boarding</h3>
          <ul class="controls-list">
            <li><span><kbd>Space</kbd></span><span>Fire the broadside</span></li>
            <li><span><kbd>1</kbd> / <kbd>2</kbd> / <kbd>3</kbd></span><span>Round / chain / grape shot</span></li>
            <li><span><kbd>R</kbd> / <kbd>F</kbd></span><span>Raise / lower sails in battle</span></li>
            <li><span><kbd>E</kbd></span><span>Board a battered enemy when alongside</span></li>
            <li><span><kbd>G</kbd></span><span>Fleet hold / engage</span></li>
            <li><span>Deck duel</span><span><kbd>I</kbd> <kbd>J</kbd> <kbd>K</kbd> <kbd>U</kbd> <kbd>O</kbd> strike · <kbd>H</kbd> parry · <kbd>N</kbd> feint · <kbd>P</kbd> pistol · <kbd>B</kbd> kick · <kbd>V</kbd> dodge · <kbd>WASD</kbd> guard high / left / low / right</span></li>
          </ul>
        </section>
        <section>
          <h3>On foot &amp; ashore</h3>
          <ul class="controls-list">
            <li><span><kbd>WASD</kbd> / arrows · <kbd>Shift</kbd></span><span>Walk · run (camera-relative on foot)</span></li>
            <li><span><kbd>V</kbd></span><span>Toggle third-person orbit / first-person captain view</span></li>
            <li><span>Mouse drag</span><span>Look around in port (orbit camera collides with buildings)</span></li>
            <li><span><kbd>Q</kbd> · <kbd>Space</kbd> · <kbd>F</kbd> · <kbd>R</kbd></span><span>Draw sword / firearm · strike or shoot · shoot firearm · reload firearm</span></li>
            <li><span><kbd>E</kbd></span><span>Talk / trade / enter / dig / takedown / free prisoner</span></li>
            <li><span>Stealth</span><span><kbd>Ctrl</kbd> / <kbd>C</kbd> crouch · <kbd>E</kbd> takedown / free prisoner · reach your boat, then <kbd>E</kbd> to leave</span></li>
            <li><span>Land battle</span><span><kbd>1</kbd>–<kbd>4</kbd> select squad · click ground to move · <kbd>Ctrl</kbd> / <kbd>C</kbd> hold · <kbd>Shift</kbd> charge · <kbd>E</kbd> bombard</span></li>
            <li><span>Dance</span><span><kbd>WASD</kbd> in time with the music</span></li>
          </ul>
        </section>
        <section>
          <h3>Mouse</h3>
          <ul class="controls-list">
            <li><span>Menus</span><span>Click any menu or panel button</span></li>
            <li><span>Port</span><span>Hold and drag on the game view to orbit the camera; click to capture the mouse for first-person look</span></li>
            <li><span>Land battles</span><span>Click the ground to move the selected squad</span></li>
          </ul>
        </section>
      </div>
      <div class="actions"><button class="btn primary" data-action="close-panel">Back</button></div>`, { id: 'controls', className: 'controls-screen', closeable: true });
  }

  marketPanel(game, world, port) {
    const ship = world.ship;
    const tab = game.uiState.marketTab || 'buy';
    const rows = GOODS.map((g) => {
      const m = port.market[g.id];
      const price = priceFor(port, g.id, tab);
      const held = ship.cargo[g.id] || 0;
      const wh = port.warehouse?.[g.id] || 0;
      return `<tr>
        <td><strong>${esc(g.name)}</strong><span class="sub">${g.weight}t/unit</span></td>
        <td>${price}</td><td>${Math.round(m.stock)}</td><td>${held}</td><td>${port.warehouseInvested ? wh : '—'}</td>
        <td class="row-actions">
          <button class="mini" data-action="trade" data-value="${tab}:${g.id}:1">1</button>
          <button class="mini" data-action="trade" data-value="${tab}:${g.id}:10">10</button>
          <button class="mini" data-action="trade" data-value="${tab}:${g.id}:max">Max</button>
          ${port.warehouseInvested ? `<button class="mini ghost" data-action="warehouse" data-value="${tab === 'buy' ? 'withdraw' : 'deposit'}:${g.id}:max">${tab === 'buy' ? 'Take' : 'Store'}</button>` : ''}
        </td></tr>`;
    }).join('');
    return this.showScreen(`
      <div class="market-wrap">
        ${this.panelHeader(`${port.name} Market`, `${port.owner} · Wealth ${Math.round(port.wealth)} · ${port.tavern}`)}
        <div class="market-top">
          <div class="stat"><span>Gold</span><strong>${fmt(world.player.gold)}</strong></div>
          <div class="stat"><span>Hold</span><strong>${Math.max(0, cargoFree(ship)).toFixed(0)}t free</strong></div>
          <div class="stat"><span>Warehouse</span><strong>${port.warehouseInvested ? `${Object.values(port.warehouse || {}).reduce((a, b) => a + b, 0)}t` : 'none'}</strong></div>
          <div class="tabs">
            <button class="tab ${tab === 'buy' ? 'active' : ''}" data-action="market-tab" data-value="buy">Buy</button>
            <button class="tab ${tab === 'sell' ? 'active' : ''}" data-action="market-tab" data-value="sell">Sell</button>
          </div>
        </div>
        <table class="market-table"><thead><tr><th>Good</th><th>Price</th><th>Stock</th><th>Hold</th><th>Store</th><th></th></tr></thead><tbody>${rows}</tbody></table>
        <div class="market-foot">
          ${port.warehouseInvested ? '' : this.actions([{ action: 'invest-warehouse', label: `Invest in a warehouse (${1200 + port.wealth * 400}g)`, kind: 'ghost' }])}
          ${this.actions([{ action: 'close-panel', label: 'Done' }, { action: 'open-tavern', label: 'Tavern', kind: 'ghost' }, { action: 'open-shipwright', label: 'Shipwright', kind: 'ghost' }])}
        </div>
      </div>`, { id: 'market', className: 'market-screen', closeable: true });
  }

  tavernPanel(game, world, port) {
    const crew = crewReport(world.ship, world.modifiers);
    const specialists = SPECIALISTS.filter((s) => !world.ship.specialists[s.id]);
    const legends = LEGENDS.filter((l) => l.port === port.id && !world.flags[`recruited_${l.id}`]);
    const gossip = game.getGossip(port);
    return this.showScreen(`
      ${this.panelHeader(port.tavern || 'The Tavern', `${port.name} · Morale ${crew.morale} · ${crew.mutinyRisk === 'high' ? 'Mutiny is close!' : crew.mutinyRisk === 'brewing' ? 'The crew is grumbling.' : 'The crew is content.'}`)}
      <div class="tavern-grid">
        <div class="tavern-col">
          <h3>The Crew</h3>
          <p class="muted">${crew.crew}/${crew.max} hands · wage ${crew.wages}g/month · food ${crew.food}t (${crew.foodDays} days)</p>
          ${this.actions([
            { action: 'hire-crew', value: '5', label: 'Hire 5 hands (150g)' },
            { action: 'hire-crew', value: '20', label: 'Hire 20 hands' },
            { action: 'buy-round', label: 'Buy a round (120g) · +10 morale' },
            { action: 'rest-tavern', label: 'Rest until dawn' },
          ])}
          <h3>Specialists</h3>
          ${specialists.length ? specialists.map((s) => `<div class="list-row"><div><strong>${esc(s.name)}</strong><span>${esc(s.desc)}</span></div><button class="btn small" data-action="hire-specialist" data-value="${s.id}">${s.hire}g</button></div>`).join('') : '<p class="muted">Every berth is filled with talent.</p>'}
        </div>
        <div class="tavern-col">
          <h3>Gossip</h3>
          ${gossip.map((g) => `<p class="gossip">“${esc(g)}”</p>`).join('')}
          ${legends.length ? `<h3>Legends Ashore</h3>${legends.map((l) => `<div class="legend-card"><strong>${esc(l.name)}</strong><p>${esc(l.desc)}</p><button class="btn small" data-action="recruit-legend" data-value="${l.id}">Recruit · ${fmt(l.recruitCost)}g</button></div>`).join('')}` : ''}
          <h3>Commissions</h3>
          ${world.quests.available.slice(0, 5).map((q) => `<div class="list-row"><div><strong>${esc(q.title)}</strong><span>${esc(q.objective)} · ${q.reward.gold}g</span></div><button class="btn small" data-action="accept-quest" data-value="${q.id}">Take</button></div>`).join('')}
        </div>
      </div>
      ${this.actions([{ action: 'close-panel', label: 'Leave' }])}`, { id: 'tavern', className: 'tavern-screen', closeable: true });
  }

  shipyardPanel(game, world, port) {
    const cls = SHIP_BY_ID.get(world.ship.classId);
    const dmg = damageReport(world.ship);
    const upgrades = ITEMS.filter((i) => i.type === 'upgrade' && !(world.ship.upgrades || []).includes(i.id));
    const ships = availabilityForShipyard(world, port).slice(0, 12);
    const stock = weaponStockFor(port, world);
    const loadout = weaponLoadout(world.player);
    const weaponCard = (w) => {
      const slot = w.slot === 'firearm' ? 'Firearm' : 'Sword';
      const can = !w.owned && world.player.gold >= w.price;
      return `<div class="weapon-card rarity-${w.rarity} ${w.equipped ? 'equipped' : ''}" data-weapon="${w.id}" data-family="${esc(w.family || '')}" data-slot="${w.slot}">
        <div class="weapon-head"><strong>${esc(w.name)}</strong><span class="weapon-rarity">${RARITY_LABEL[w.rarity] || w.rarity} · ${slot}</span></div>
        <p class="weapon-desc">${esc(w.desc || '')}</p>
        <div class="weapon-stats">${esc(weaponSummaryText(w))}</div>
        <div class="weapon-foot">${w.owned ? (w.equipped ? '<span class="slot-badge equipped-badge">Equipped</span>' : `<button class="btn small" data-action="equip-item" data-value="${w.id}">Equip</button>`) : `<button class="btn small ${can ? 'primary' : ''}" data-action="buy-weapon" data-value="${w.id}" ${can ? '' : 'disabled'}>Buy · ${fmt(w.price)}g</button>`}</div>
      </div>`;
    };
    return this.showScreen(`
      ${this.panelHeader(`${port.name} Shipwright & Armoury`, `${cls.name} · hull ${dmg.hullPct}% · sails ${dmg.sailsPct}% · ${esc(loadout.sword.name)} / ${esc(loadout.firearm.name)}`)}
      <div class="yard-grid">
        <div class="yard-col">
          <h3>Repairs</h3>
          ${this.actions([{ action: 'repair-ship', label: `Repair & refit (${repairCost(world.ship)}g)` }])}
          <h3>Ship Upgrades</h3>
          ${upgrades.map((u) => `<div class="list-row"><div><strong>${esc(u.name)}</strong><span>${esc(u.desc)}</span></div><button class="btn small" data-action="fit-upgrade" data-value="${u.id}">${u.price}g</button></div>`).join('')}
          <h3>Your Fleet</h3>
          ${world.fleet.length ? world.fleet.map((p, i) => `<div class="list-row"><div><strong>${esc(p.name)}</strong><span>${SHIP_BY_ID.get(p.classId)?.name} · hull ${Math.round(100 * p.hull / p.hullMax)}%</span></div><div class="row-btns"><button class="btn small" data-action="switch-flagship" data-value="${i}">Command</button><button class="btn small ghost" data-action="sell-prize" data-value="${i}">Sell</button></div></div>`).join('') : '<p class="muted">No prizes in ordinary.</p>'}
        </div>
        <div class="yard-col">
          <h3>Ships for Sale</h3>
          <div class="ship-list">
            ${ships.map((s) => `<div class="ship-card"><div><strong>${esc(s.name)}</strong><span>${s.maxGuns} guns · ${s.maxCrew} crew · ${s.cargo}t hold · speed ${s.speed}</span></div><button class="btn small" data-action="buy-ship" data-value="${s.id}">${fmt(Math.round(s.price * (1 + port.wealth * 0.04)))}g</button></div>`).join('')}
          </div>
        </div>
      </div>
      <h3 class="armoury-title">Armoury — Period Swords &amp; Firearms <span class="muted">(${stock.length} pieces offered · port wealth ${port.wealth} · ${esc(port.owner)})</span></h3>
      <div class="armoury-grid" id="armoury-grid">${stock.length ? stock.map(weaponCard).join('') : '<p class="muted">The armoury is shuttered here. Try a proper port.</p>'}</div>
      ${this.actions([{ action: 'close-panel', label: 'Done' }])}`, { id: 'shipyard', className: 'yard-screen armoury-screen', closeable: true });
  }

  governorPanel(game, world, port) {
    const missions = game.currentGovernorMissions;
    const daughter = DAUGHTER_BY_ID.get(port.daughterId);
    const rel = daughter ? world.relations[daughter.id] : null;
    return this.showScreen(`
      ${this.panelHeader(`The Governor's House`, `${port.governor} of ${port.name}`)}
      <div class="gov-wrap">
        <p class="flavor">The governor receives you in a room of dark wood and darker politics. ${port.owner} colours hang above the mantel. ${world.isHostile(port.owner, world.player.nation) ? 'Your welcome is colder than the wine.' : 'You are offered wine and a chair.'}</p>
        <div class="gov-grid">
          <div>
            <h3>Missions</h3>
            ${missions.map((q) => `<div class="list-row"><div><strong>${esc(q.title)}</strong><span>${esc(q.objective)} · ${q.reward.gold}g · ${q.deadlineDays} days</span></div><button class="btn small" data-action="accept-quest" data-value="${q.id}">Accept</button></div>`).join('')}
            ${this.actions([{ action: 'request-letter', label: 'Request a letter of marque' }, { action: 'buy-pardon', label: `Buy a pardon (${Math.max(300, Math.round(-world.reputation(port.owner) * 40))}g)` }])}
          </div>
          <div>
            <h3>The Household</h3>
            ${daughter ? `<div class="daughter-card"><strong>${esc(daughter.name)}</strong><p>${esc(daughter.personality)} · likes ${esc(daughter.likes)}</p><p class="muted">${rel?.affection ? `Affection ${Math.round(rel.affection)}/100` : 'You have not been introduced.'}</p>
              ${this.actions([{ action: 'call-daughter', value: daughter.id, label: rel?.met ? 'Call on her again' : 'Ask to be introduced' }])}
            </div>` : '<p class="muted">There is no daughter in this house.</p>'}
            <h3>Disposition</h3>
            <p class="muted">${port.owner}: ${Math.round(world.reputation(port.owner))} reputation · town unrest ${Math.round((port.unrest || 0) * 100)}%</p>
            ${this.actions([{ action: 'council-raid', value: port.id, label: 'Propose an attack on a rival port', kind: 'ghost' }])}
          </div>
        </div>
      </div>
      ${this.actions([{ action: 'close-panel', label: 'Take your leave' }])}`, { id: 'governor', className: 'gov-screen', closeable: true });
  }

  danceUI(dance) {
    const notes = dance.notes || [];
    const lanes = ['up', 'left', 'down', 'right'];
    const html = `
      <div class="dance-wrap">
        <div class="dance-head">
          <div><span class="label">Dancing with</span><strong>${esc(dance.daughter.name)}</strong></div>
          <div class="grace"><span class="label">Grace</span><div class="bar"><div id="dance-grace" style="width:${dance.grace}%"></div></div><span id="dance-grace-num">${Math.round(dance.grace)}</span></div>
          <div><span class="label">Movement</span><strong id="dance-move">${dance.movement}/3</strong></div>
        </div>
        <div class="dance-lanes" id="dance-lanes">
          ${lanes.map((l) => `<div class="lane" data-lane="${l}"><div class="lane-arrow">${l === 'up' ? '▲' : l === 'down' ? '▼' : l === 'left' ? '◀' : '▶'}</div><div class="lane-notes" data-lane-notes="${l}"></div><div class="hit-line"></div></div>`).join('')}
        </div>
        <p class="dance-hint" id="dance-hint">Use the arrow keys or WASD in time with the music.</p>
      </div>`;
    this.modeHud.classList.remove('hidden');
    this.modeHud.innerHTML = html;
    this._danceLanes = [...this.modeHud.querySelectorAll('[data-lane-notes]')];
    this._danceNoteNodes = new Map();
  }

  updateDanceUI(dance) {
    if (!this._danceLanes) return;
    const laneMap = { up: 0, left: 1, down: 2, right: 3 };
    const now = dance.time;
    const horizon = 2.2;
    for (const n of dance.notes) {
      if (n.judged) continue;
      const dt = n.time - now;
      if (dt > horizon || dt < -0.4) continue;
      let node = this._danceNoteNodes.get(n);
      if (!node) {
        node = document.createElement('div');
        node.className = 'note';
        this._danceLanes[laneMap[n.dir]]?.appendChild(node);
        this._danceNoteNodes.set(n, node);
      }
      const pct = 1 - Math.max(0, dt) / horizon;
      node.style.top = `${8 + pct * 82}%`;
      node.style.opacity = dt < -0.2 ? 0.2 : 1;
    }
    const g = this.modeHud.querySelector('#dance-grace');
    if (g) g.style.width = `${dance.grace}%`;
    const gn = this.modeHud.querySelector('#dance-grace-num');
    if (gn) gn.textContent = Math.round(dance.grace);
    const mv = this.modeHud.querySelector('#dance-move');
    if (mv) mv.textContent = `${dance.movement}/3`;
  }

  danceDialogue(dance) {
    const opts = dance.pendingDialogue || [];
    this.showScreen(`
      <div class="dialogue-card">
        <div class="speaker">${esc(dance.daughter.name)}</div>
        <p class="line">${esc(opts[0]?.text || '"Shall we continue?"')}</p>
        <div class="choices">
          ${opts.map((o, i) => `<button class="choice-btn" data-action="dance-choice" data-value="${i}">${esc(o.text)}</button>`).join('')}
        </div>
        <p class="hint">Your grace is ${Math.round(dance.grace)}. Choose what kind of captain you are.</p>
      </div>`, { id: 'dance-dialogue', className: 'dialogue-screen' });
  }

  duelUI(duel, enemyName) {
    this.modeHud.classList.remove('hidden');
    this.modeHud.innerHTML = `
      <div class="duel-hud">
        <div class="duel-side player">
          <strong>You</strong>
          <div class="bar big"><div id="duel-php" class="fill hull" style="width:${100 * duel.player.hp / duel.player.maxHp}%"></div></div>
          <div class="bar small"><div id="duel-pst" class="fill stamina" style="width:100%"></div></div>
          <div class="duel-sub" id="duel-pistols">Pistols: ${duel.player.pistolShots}</div>
        </div>
        <div class="duel-center" id="duel-telegraph"><span>⚔</span></div>
        <div class="duel-side enemy">
          <strong>${esc(enemyName)}</strong>
          <div class="bar big"><div id="duel-ehp" class="fill" style="background:#a8323a;width:100%"></div></div>
          <div class="duel-sub" id="duel-stance">Guard: ${duel.enemy.guard}</div>
        </div>
      </div>
      <div class="duel-keys">
        <span><kbd>I</kbd> high</span><span><kbd>J</kbd> mid</span><span><kbd>K</kbd> low</span><span><kbd>U</kbd> left</span><span><kbd>O</kbd> right</span>
        <span><kbd>H</kbd> parry</span><span><kbd>N</kbd> feint</span><span><kbd>B</kbd> kick</span><span><kbd>V</kbd> dodge</span><span><kbd>P</kbd> pistol</span>
      </div>`;
  }
  updateDuelUI(duel) {
    const set = (id, w) => { const n = document.getElementById(id); if (n) n.style.width = `${Math.max(0, Math.min(100, w))}%`; };
    set('duel-php', 100 * duel.player.hp / duel.player.maxHp);
    set('duel-pst', 100 * duel.player.stamina / duel.player.maxStamina);
    set('duel-ehp', 100 * duel.enemy.hp / duel.enemy.maxHp);
    const p = document.getElementById('duel-pistols'); if (p) p.textContent = `Pistols: ${duel.player.pistolShots}`;
    const s = document.getElementById('duel-stance'); if (s) s.textContent = `Guard: ${duel.enemy.guard}`;
    const t = document.getElementById('duel-telegraph');
    if (t) {
      if (duel.enemy.attackQueued) {
        t.className = `duel-center danger ${duel.enemy.telegraphStance}`;
        t.innerHTML = `<span>${duel.enemy.telegraphStance?.toUpperCase()}</span><small>PARRY!</small>`;
      } else { t.className = 'duel-center'; t.innerHTML = '<span>⚔</span>'; }
    }
  }

  battleUI(game, world, enemy) {
    const dmg = damageReport(enemy);
    this.modeHud.classList.remove('hidden');
    this.modeHud.innerHTML = `
      <div class="battle-hud">
        <div class="enemy-card">
          <strong>${esc(enemy.name)}</strong>
          <span>${SHIP_BY_ID.get(enemy.shipClass)?.name} · ${enemy.nation}</span>
          <div class="bar"><div id="enemy-hull" class="fill hull" style="width:${dmg.hullPct}%"></div></div>
          <div class="bar"><div id="enemy-sails" class="fill sail" style="width:${dmg.sailsPct}%"></div></div>
          <span id="enemy-crew">${dmg.crew} crew</span>
        </div>
        <div class="battle-info">
          <div id="battle-range">Range —</div>
          <div id="battle-reload">Guns ready</div>
        </div>
      </div>`;
  }
  updateBattleUI(world, enemy, range, reload) {
    const dmg = damageReport(enemy);
    const set = (id, w) => { const n = document.getElementById(id); if (n) n.style.width = `${w}%`; };
    set('enemy-hull', dmg.hullPct);
    set('enemy-sails', dmg.sailsPct);
    const c = document.getElementById('enemy-crew'); if (c) c.textContent = `${dmg.crew} crew`;
    const r = document.getElementById('battle-range'); if (r) r.textContent = `Range ${Math.round(range)} m`;
    const l = document.getElementById('battle-reload'); if (l) l.textContent = reload > 0 ? `Reloading ${reload.toFixed(1)}s` : 'Guns ready — Space to fire';
  }

  stealthUI() {
    this.modeHud.classList.remove('hidden');
    this.modeHud.innerHTML = `
      <div class="stealth-hud">
        <div class="suspicion"><span>SUSPICION</span><div class="bar"><div id="stealth-meter" style="width:0%"></div></div></div>
        <div id="stealth-goal">Reach the prison. Free the prisoner. Do not be seen.</div>
      </div>`;
  }
  updateStealthUI(state) {
    const m = document.getElementById('stealth-meter');
    if (m) { m.style.width = `${Math.round(state.suspicion * 100)}%`; m.style.background = state.suspicion > 0.7 ? '#cf5b5b' : state.suspicion > 0.35 ? '#e0a44a' : '#7fc78c'; }
  }

  landUI(battle) {
    this.modeHud.classList.remove('hidden');
    this.modeHud.innerHTML = `
      <div class="land-hud">
        <div class="land-left" id="land-squads"></div>
        <div class="land-right">
          <div>Fort <div class="bar"><div id="fort-hp" class="fill hull" style="width:100%"></div></div></div>
          <div class="land-keys"><kbd>1-4</kbd> select · <kbd>click</kbd> move · <kbd>Ctrl</kbd>/<kbd>C</kbd> hold · <kbd>Shift</kbd> charge · <kbd>E</kbd> bombard</div>
        </div>
      </div>`;
  }
  updateLandUI(battle) {
    const list = document.getElementById('land-squads');
    if (list) list.innerHTML = battle.playerSquads.map((s, i) => `<div class="squad ${i === battle.selected ? 'active' : ''} ${s.status}"><strong>${s.name}</strong><span>${s.soldiers} men · morale ${Math.round(s.morale)}</span></div>`).join('');
    const f = document.getElementById('fort-hp'); if (f) f.style.width = `${100 * battle.fort.hp / battle.fort.maxHp}%`;
  }

  logbook(world, tab = 'journal') {
    const p = world.player;
    const tabs = ['journal', 'quests', 'skills', 'hold', 'relations', 'legacy'];
    const content = {
      journal: `<div class="journal">${[...p.log].reverse().slice(0, 40).map((l) => `<p><span class="date">${l.day}/${l.year}</span> ${esc(l.text)}</p>`).join('') || '<p class="muted">Nothing yet worth writing down.</p>'}</div>`,
      quests: `<div class="quest-list">${world.quests.active.map((q) => `<div class="quest"><strong>${esc(q.title)}</strong><p>${esc(q.objective)}</p><span>${q.reward.gold}g · due day ${Math.round(q.deadlineDay)}</span></div>`).join('') || '<p class="muted">No active commissions.</p>'}
        <h3>Available</h3>${world.quests.available.slice(0, 8).map((q) => `<div class="quest"><strong>${esc(q.title)}</strong><p>${esc(q.objective)}</p></div>`).join('')}</div>`,
      skills: this.skillTreeHTML(world),
      hold: this.holdHTML(world),
      relations: this.relationsHTML(world),
      legacy: `<div class="legacy">${HALL_OF_FAME.map((h) => `<div class="hall-row ${h.name === p.name ? 'you' : ''}"><span>${esc(h.name)}</span><span>${h.fame}</span><em>${esc(h.note)}</em></div>`).join('')}
        <div class="hall-row you"><span>${esc(p.name)}</span><span>${Math.round(p.fame)}</span><em>${fameTitle(p.fame)} · age ${p.age}</em></div></div>`,
    }[tab] || '';
    return this.showScreen(`
      ${this.panelHeader(`Captain's Log`, `${esc(p.name)} · ${fameTitle(p.fame)} · ${world.time.year}`)}
      <div class="tabs">${tabs.map((x) => `<button class="tab ${x === tab ? 'active' : ''}" data-action="log-tab" data-value="${x}">${x[0].toUpperCase() + x.slice(1)}</button>`).join('')}</div>
      <div class="log-body">${content}</div>
      <div class="actions"><button class="btn" data-action="open-map">Chart Table</button>
        <button class="btn" data-action="open-theatre">Battle Theatre</button><button class="btn" data-action="close-panel">Close</button></div>`, { id: 'log', className: 'log-screen', closeable: true });
  }

  skillTreeHTML(world) {
    const p = world.player;
    return `<p class="muted">Skill points: <strong>${p.skillPoints}</strong> · Specialise in ${p.specialty} or branch out.</p>
      ${Object.entries(SKILL_TREES).map(([tree, data]) => `<h3>${esc(tree)}</h3><p class="muted">${esc(data.blurb)}</p><div class="skill-grid">${data.nodes.map((n) => {
        const learned = p.skills.includes(n.id);
        const can = !learned && p.skillPoints >= n.cost && (n.requires || []).every((r) => p.skills.includes(r));
        return `<button class="skill ${learned ? 'learned' : ''}" data-action="learn-skill" data-value="${n.id}" ${can ? '' : 'disabled'} title="${esc(n.desc)}">
          <strong>${esc(n.name)}</strong><span>${esc(n.desc)}</span><em>${n.cost} pt${learned ? ' · learned' : ''}</em></button>`;
      }).join('')}</div>`).join('')}`;
  }

  holdHTML(world) {
    const p = world.player;
    const items = Object.entries(p.items || {});
    const weapons = items.filter(([id]) => ITEM_BY_ID.get(id)?.type === 'weapon' && slotForItem(id));
    const otherItems = items.filter(([id]) => !weapons.some(([w]) => w === id));
    const loadout = weaponLoadout(p);
    const weaponRows = (slot) => weapons.filter(([id]) => slotForItem(id) === slot).map(([id]) => {
      const it = ITEM_BY_ID.get(id);
      const on = p.equipped?.[slot] === id;
      return `<div class="loadout-row ${on ? 'equipped' : ''}"><div><strong>${esc(it.name)}</strong><span>${esc(weaponSummaryText(it))}</span></div><button class="btn small ${on ? 'primary' : ''}" data-action="equip-item" data-value="${id}" ${on ? 'disabled' : ''}>${on ? 'Equipped' : 'Equip'}</button></div>`;
    }).join('') || '<p class="muted">No piece of this kind.</p>';
    return `<div class="hold-grid">
      <div><h3>Gold</h3><p>${fmt(p.gold)}</p><h3>Cargo</h3>${Object.entries(world.ship?.cargo || {}).map(([id, q]) => `<p>${esc(GOODS.find((g) => g.id === id)?.name || id)} × ${q}</p>`).join('') || '<p class="muted">Empty hold.</p>'}</div>
      <div><h3>Arms</h3><div class="loadout-summary"><span class="slot-badge">Sword</span> ${esc(loadout.sword.name)}<br/><span class="slot-badge">Firearm</span> ${esc(loadout.firearm.name)}</div>
      <h4>Swords</h4>${weaponRows('sword')}<h4>Firearms</h4>${weaponRows('firearm')}
      <h3>Other Items</h3>${otherItems.map(([id, q]) => `<p>${esc(ITEM_BY_ID.get(id)?.name || id)} ${q > 1 ? `× ${q}` : ''}</p>`).join('') || '<p class="muted">Nothing else but a bad reputation.</p>'}</div>
      <div><h3>Ship</h3><p>${esc(world.ship?.name || '')}</p><p>${SHIP_BY_ID.get(world.ship?.classId)?.name}</p>
      <h3>Upgrades</h3>${(world.ship?.upgrades || []).map((u) => `<p>${esc(ITEM_BY_ID.get(u)?.name || u)}</p>`).join('') || '<p class="muted">None fitted.</p>'}
      <h3>Specialists</h3>${Object.keys(world.ship?.specialists || {}).map((s) => `<p>${esc(SPECIALIST_BY_ID.get(s)?.name || s)}</p>`).join('') || '<p class="muted">None aboard.</p>'}</div>
    </div>`;
  }

  relationsHTML(world) {
    const rows = Object.entries(world.relations || {}).filter(([, r]) => r.met).map(([id, r]) => {
      const d = DAUGHTER_BY_ID.get(id);
      return `<div class="rel-row"><strong>${esc(d?.name || id)}</strong><span>${esc(d?.personality || '')} · ${esc(d?.likes || '')}</span><div class="bar"><div class="fill" style="width:${Math.round(r.affection)}%;background:#b06a7a"></div></div><span>${Math.round(r.affection)}/100</span></div>`;
    });
    return `<div class="relations">${rows.join('') || '<p class="muted">You have not met anyone worth remembering.</p>'}
      <h3>Nations</h3>${['England', 'France', 'Spain', 'Netherlands'].map((n) => `<p>${n}: ${Math.round(world.reputation(n))} ${world.isHostile(n, world.player.nation) ? '· at war' : '· at peace'}</p>`).join('')}
      <h3>Family</h3>${NEMESES.map((n) => `<p>${esc(n.family)}: ${world.player.family[n.family]?.rescued ? 'rescued' : `held by ${esc(n.name)}`}</p>`).join('')}
      </div>`;
  }

  mapScreen(world) {
    return this.showScreen(`
      ${this.panelHeader('The Chart Table', 'Ports, politics, rumours and the places that are not on any map.')}
      <div class="map-wrap"><canvas id="worldmap" width="1100" height="620" aria-label="Caribbean chart"></canvas>
      <div class="map-legend">${['England', 'France', 'Spain', 'Netherlands', 'Pirate', 'Native'].map((n) => `<span><i style="background:${NATION_FLAG_LOCAL[n]}"></i>${n}</span>`).join('')}</div></div>
      <div class="actions"><button class="btn" data-action="close-panel">Close</button></div>`, { id: 'map', className: 'map-screen', closeable: true });
  }

  drawWorldMap(canvas, world) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.fillStyle = '#0d2430'; ctx.fillRect(0, 0, W, H);
    // Parchment grid.
    ctx.strokeStyle = 'rgba(232,194,106,.12)';
    for (let x = 0; x < W; x += 100) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 100) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    const mapX = (lon) => ((lon + 100) / 42) * W;
    const mapY = (lat) => ((32 - lat) / 25) * H;
    for (const port of Object.values(world.ports)) {
      const x = mapX(port.lon), y = mapY(port.lat);
      ctx.fillStyle = NATION_FLAG_LOCAL[port.owner] || '#888';
      ctx.beginPath(); ctx.arc(x, y, port.type === 'port' ? 5 : 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(234,217,183,.85)'; ctx.font = '11px Georgia';
      ctx.fillText(port.name, x + 7, y + 4);
    }
    for (const c of CITIES) {
      if (!world.cityState[c.id]?.discovered) continue;
      const x = mapX(c.lon), y = mapY(c.lat);
      ctx.strokeStyle = '#e8c26a'; ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#e8c26a'; ctx.font = 'italic 12px Georgia'; ctx.fillText(c.name.split(',')[0], x + 11, y + 4);
    }
    const p = world.playerPos;
    if (p) {
      const x = (p.x / 4200) * W, y = (p.z / 2800) * H;
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
    }
  }

  settingsScreen(settings) {
    const s = settings.data;
    const slider = (id, label, value) => `<label class="field"><span>${label} <em id="${id}-val">${Math.round(value * 100)}%</em></span><input type="range" min="0" max="1" step="0.05" value="${value}" data-input="${id}" /></label>`;
    return this.showScreen(`
      ${this.panelHeader('Settings', 'Accessibility, difficulty, controls and audio.')}
      <div class="settings-grid">
        <div>
          <h3>Simulation</h3>
          <label class="field"><span>Difficulty</span><select data-input="difficulty">${['easy', 'normal', 'hard'].map((d) => `<option value="${d}" ${s.difficulty === d ? 'selected' : ''}>${d === 'easy' ? 'Merchant' : d === 'normal' ? 'Captain' : 'Dread Pirate'}</option>`).join('')}</select></label>
          <label class="field"><span>Language</span><select data-input="locale">${['en', 'es', 'fr'].map((l) => `<option value="${l}" ${s.locale === l ? 'selected' : ''}>${l.toUpperCase()}</option>`).join('')}</select></label>
          <h3>Accessibility</h3>
          <label class="field"><span>Colourblind palette</span><select data-input="colorblind">${['off', 'protan', 'deutan', 'tritan'].map((c) => `<option value="${c}" ${s.colorblind === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
          <label class="check"><input type="checkbox" data-input="subtitles" ${s.subtitles ? 'checked' : ''}/> Subtitles</label>
          <label class="check"><input type="checkbox" data-input="reduceMotion" ${s.reduceMotion ? 'checked' : ''}/> Reduce motion</label>
          <label class="check"><input type="checkbox" data-input="screenReader" ${s.screenReader ? 'checked' : ''}/> Screen-reader friendly menus</label>
          <label class="check"><input type="checkbox" data-input="showFps" ${s.showFps ? 'checked' : ''}/> Show FPS</label>
        </div>
        <div>
          <h3>Audio</h3>
          ${slider('musicVolume', 'Music', s.musicVolume)}
          ${slider('sfxVolume', 'Effects', s.sfxVolume)}
          ${slider('ambientVolume', 'Ambience', s.ambientVolume)}
          <h3>Quality</h3>
          <label class="field"><span>Graphics</span><select data-input="quality">${['auto', 'low', 'medium', 'high'].map((q) => `<option value="${q}" ${s.quality === q ? 'selected' : ''}>${q}</option>`).join('')}</select></label>
          <label class="check"><input type="checkbox" data-input="invertY" ${s.invertY ? 'checked' : ''}/> Invert look Y</label>
          <h3>Controls</h3>
          <p class="muted">Keyboard and mouse are fully remappable; gamepad is supported for sailing, combat, duels and menus. Movement WASD, raise/lower sails R/F, interact E, in battle Space fires broadside, chart M, log L, radial G, pause Esc.</p>
          <button class="btn small" data-action="open-controls">View all controls</button>
          <button class="btn small" data-action="reset-bindings">Reset bindings</button>
        </div>
      </div>
      <div class="actions"><button class="btn primary" data-action="close-settings">Done</button></div>`, { id: 'settings', className: 'settings-screen', closeable: true });
  }

  saveSlots(saves, mode = 'load') {
    const rows = saves.length ? saves.map((s) => `<div class="save-row"><div><strong>${esc(s.name)}</strong><span>${s.year} · ${s.port || 'At sea'} · Fame ${s.fame ?? 0} · ${s.ship || ''}</span></div><button class="btn small" data-action="${mode === 'save' ? 'save-slot' : 'load-slot'}" data-value="${s.id}">${mode === 'save' ? 'Overwrite' : 'Load'}</button></div>`).join('') : '<p class="muted">No saved careers yet.</p>';
    return this.showScreen(`
      ${this.panelHeader(mode === 'save' ? 'Save Career' : 'Load Career')}
      <div class="save-list">${rows}</div>
      ${mode === 'save' ? `<div class="actions"><button class="btn primary" data-action="save-slot" data-value="auto">Save to autosave</button></div>` : ''}
      <div class="actions"><button class="btn ghost" data-action="close-panel">Back</button></div>`, { id: 'saves', className: 'save-screen', closeable: true });
  }

  codexScreen(tab = 'Sailing') {
    const cats = [...new Set(CODEX.map((c) => c.category))];
    const entries = CODEX.filter((c) => c.category === tab);
    return this.showScreen(`
      ${this.panelHeader('The Codex', 'Everything a captain needs, and a few things he does not.')}
      <div class="tabs">${cats.map((c) => `<button class="tab ${c === tab ? 'active' : ''}" data-action="codex-tab" data-value="${c}">${esc(c)}</button>`).join('')}</div>
      <div class="codex-body">${entries.map((e) => `<article><h3>${esc(e.title)}</h3><p>${esc(e.text)}</p></article>`).join('')}</div>
      <div class="actions"><button class="btn" data-action="close-panel">Close</button></div>`, { id: 'codex', className: 'codex-screen', closeable: true });
  }

  retirementScreen(summary, world) {
    return this.showScreen(`
      <div class="retire-wrap">
        <div class="retire-head"><div class="crest">⚓</div><h1>The Sun Sets</h1><p>${esc(summary.title)}</p></div>
        <p class="retire-narrative">${esc(summary.narrative)}</p>
        <div class="retire-stats">
          <div><span>Final fame</span><strong>${Math.round(summary.fame)} / ${FAME.max}</strong></div>
          <div><span>Age</span><strong>${summary.age}</strong></div>
          <div><span>Wealth</span><strong>${fmt(summary.wealth)}g</strong></div>
          <div><span>Rank</span><strong>#${summary.hall.rank}</strong></div>
        </div>
        <h2>Hall of Fame</h2>
        <div class="hall">${summary.hall.rows.map((r) => `<div class="hall-row ${r.you ? 'you' : ''}"><span>${esc(r.name)}</span><b>${r.fame}</b><em>${esc(r.note)}</em></div>`).join('')}</div>
        <div class="actions">
          <button class="btn primary" data-action="start-heir">Continue the Dynasty</button>
          <button class="btn" data-action="to-title">End the Tale</button>
        </div>
      </div>`, { id: 'retire', className: 'retire-screen' });
  }

  creditsScreen() {
    return this.showScreen(`
      ${this.panelHeader('Credits', 'A browser-native love letter to Sid Meier\u2019s Pirates! (2004)')}
      <div class="credits"><p>Design, code and procedural content: the Golden Age team.</p>
      <p>Engine: Babylon.js. Ocean: Phillips-spectrum FFT with GPU displacement. Audio: synthesised WebAudio score.</p>
      <p>Historical inspiration: the buccaneers, privateers and merchants of the seventeenth-century Caribbean. Any resemblance between the Marquis de Montalban and a real person is a libel he richly deserves.</p>
      <p class="muted">No assets were harmed in the making of this game. Everything is generated.</p></div>
      <div class="actions"><button class="btn" data-action="close-panel">Back</button></div>`, { id: 'credits', className: 'credits-screen', closeable: true });
  }

  dialogue({ speaker, text, choices = [], portrait = null }) {
    this.dialogueEl.classList.remove('hidden');
    this.dialogueEl.innerHTML = `<div class="dlg-box">
      ${portrait ? `<div class="dlg-portrait">${portrait}</div>` : ''}
      <div class="dlg-speaker">${esc(speaker)}</div>
      <p class="dlg-text">${esc(text)}</p>
      <div class="dlg-choices">${choices.map((c, i) => `<button data-action="dialogue-choice" data-value="${i}">${esc(c.text || c)}</button>`).join('')}</div>
    </div>`;
  }
  hideDialogue() { this.dialogueEl.classList.add('hidden'); this.dialogueEl.innerHTML = ''; }

  clearModeHud() { this.modeHud.classList.add('hidden'); this.modeHud.innerHTML = ''; this._danceLanes = null; this._danceNoteNodes = null; }
  setScreenVisible(v) { this.hud.style.opacity = v ? '1' : '0'; }
}

const NATION_FLAG_LOCAL = { England: '#c9463f', France: '#4a6fbf', Spain: '#d8b13c', Netherlands: '#e08a3c', Pirate: '#777', Native: '#5f8a4c' };

export { NATION_FLAG_LOCAL, esc };
