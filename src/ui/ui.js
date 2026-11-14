// Modern HUD plus the game's menu/panel layer: title, character creation,
// market, shipyard, tavern, governor, skills, logbook, map, codex, settings,
// pause, retirement and hall of fame. All state lives in Game; this is view.
import { SHIP_DEFS, SHIP_LIST, DAUGHTERS, ITEMS, ITEMS_BY_ID, GOODS, ERAS, SKILL_TREES, SPECIALISTS, LEGENDS, RANKS, DIFFICULTY, rankFor } from '../game/data.js';
import { clamp, fmt } from '../core/rng.js';
import { priceOf } from '../world/economy.js';
import { STANCES } from '../gameplay/duel.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class UI {
  constructor(game) {
    this.game = game;
    this.overlay = document.getElementById('overlay');
    this.minimap = document.getElementById('minimap');
    this.ctx = this.minimap.getContext('2d');
    this.toastEl = document.getElementById('toasts');
    this.promptEl = document.getElementById('hud-prompt');
    this.bannerEl = document.getElementById('hud-banner');
    this._bannerTimer = null;
    this._promptText = '';
    this.activeOverlay = null;
    this._hudTick = 0;
    this._duelEl = null;
    this._danceEl = null;
    this._stealthEl = null;
    this._battleEl = null;
    this._boardingEl = null;
    this._targetEl = null;
    document.querySelectorAll('#shot-selector button').forEach((b) => { b.onclick = () => this.game.naval?.setShot(b.dataset.shot); });
  }
  // --------------------------------------------------------------- HUD
  prompt(text) {
    if (text === this._promptText) return;
    this._promptText = text;
    this.promptEl.textContent = text || '';
    this.promptEl.classList.toggle('show', !!text);
  }
  banner(text, kind = 'info', duration = 2800) {
    this.bannerEl.textContent = text;
    this.bannerEl.style.color = kind === 'bad' ? '#e69a9a' : kind === 'good' ? '#cfe3b0' : 'var(--gold)';
    this.bannerEl.classList.add('show');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => this.bannerEl.classList.remove('show'), duration);
  }
  toast(text, kind = 'info', title = '') {
    const div = document.createElement('div');
    div.className = `toast ${kind}`;
    div.innerHTML = title ? `<div class="t-title">${esc(title)}</div>${esc(text)}` : esc(text);
    this.toastEl.appendChild(div);
    setTimeout(() => { div.style.opacity = '0'; div.style.transform = 'translateX(24px)'; setTimeout(() => div.remove(), 350); }, 4400);
    while (this.toastEl.children.length > 5) this.toastEl.firstChild.remove();
  }
  setControls(text) { document.getElementById('hud-controls').textContent = text || ''; }
  updateHUD() {
    const game = this.game;
    if (!game.world) return;
    const w = game.world, ps = game.playerShip;
    if (!ps) return;
    document.getElementById('hud-ship').textContent = ps.def.name;
    document.getElementById('hud-flag').textContent = { England: '⚑', France: '⚜', Spain: '✠', Netherlands: '✳', Pirate: '☠' }[w.player.nation] || '⚑';
    const hull = clamp(ps.state.hull / ps.def.hull, 0, 1);
    const sail = clamp(ps.state.sails / 100, 0, 1);
    document.getElementById('bar-hull').style.width = `${hull * 100}%`;
    document.getElementById('hud-hull').textContent = `${Math.round(hull * 100)}%`;
    document.getElementById('bar-sail').style.width = `${sail * 100}%`;
    document.getElementById('hud-sail').textContent = `${Math.round(sail * 100)}%`;
    document.getElementById('bar-crew').style.width = `${clamp(ps.state.crew / ps.crewCap, 0, 1) * 100}%`;
    document.getElementById('hud-crew').textContent = `${ps.state.crew}/${ps.crewCap}`;
    document.getElementById('bar-morale').style.width = `${clamp(w.crew.morale, 0, 100)}%`;
    document.getElementById('hud-morale').textContent = `${Math.round(w.crew.morale)}`;
    document.getElementById('bar-food').style.width = `${clamp(w.crew.food / 40, 0, 1) * 100}%`;
    document.getElementById('hud-food').textContent = `${w.crew.food.toFixed(1)}t`;
    const clock = w.clock;
    document.getElementById('hud-date').textContent = `${clock.shortLabel} · ${clock.phase}`;
    document.getElementById('hud-wind').innerHTML = `<span class="wind-arrow" style="transform:rotate(${w.climate.windDir}deg)">➤</span> <span>${w.climate.label}</span>`;
    document.getElementById('hud-weather').textContent = w.climate.description;
    document.getElementById('hud-gold').textContent = `${fmt(w.player.gold)} 🪙`;
    document.getElementById('hud-fame').textContent = `Fame ${Math.round(w.player.fame)}`;
    const rel = angleDiff(ps.heading, w.climate.windRad + Math.PI);
    const deg = ((rel * 180) / Math.PI + 360) % 360;
    document.getElementById('sail-needle').style.transform = `rotate(${deg - 180}deg)`;
    const abs = Math.abs(rel);
    document.getElementById('sail-point').textContent = abs < 0.5 ? 'Running' : abs < 1.1 ? 'Broad reach' : abs < 1.9 ? 'Beam reach' : abs < 2.5 ? 'Close hauled' : 'In irons';
    this._hudTick++;
    if (this._hudTick % 5 === 0) this.drawMinimap();
    const q = w.quests.active[0];
    const objEl = document.getElementById('hud-objective');
    if (q) objEl.innerHTML = `<div class="obj-title">${esc(q.type === 'story' ? 'The Revenge' : q.title)}</div>${esc(q.objective || q.desc)}`;
    else objEl.innerHTML = `<div class="obj-title">Captain's Orders</div>Visit a governor for work, or hunt a prize on the account.`;
    const atSea = game.mode === 'sea';
    document.getElementById('shot-selector').classList.toggle('hidden', !(atSea && game.combatNear));
    document.getElementById('aiming-reticle').classList.toggle('hidden', !game.aiming);
    document.getElementById('sail-gauge').style.display = atSea ? '' : 'none';
    if (!atSea && this._targetEl) this._targetEl.style.opacity = '0';
  }
  drawMinimap() {
    const game = this.game, w = game.world, ps = game.playerShip;
    if (!ps) return;
    const ctx = this.ctx, S = 150, scale = 150 / 12;
    ctx.clearRect(0, 0, S, S);
    const grad = ctx.createRadialGradient(S / 2, S / 2, 6, S / 2, S / 2, S / 2);
    grad.addColorStop(0, '#123040'); grad.addColorStop(1, '#071520');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, S, S);
    const toXY = (x, z) => [S / 2 + (x - ps.x) * scale, S / 2 + (z - ps.z) * scale];
    ctx.strokeStyle = 'rgba(232,194,106,.06)';
    for (let i = 1; i < 5; i++) {
      ctx.beginPath(); ctx.moveTo(i * S / 5, 0); ctx.lineTo(i * S / 5, S); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * S / 5); ctx.lineTo(S, i * S / 5); ctx.stroke();
    }
    for (const p of Object.values(w.ports)) {
      const [x, y] = toXY(p.coords.x, p.coords.z);
      if (x < -10 || x > S + 10 || y < -10 || y > S + 10) continue;
      ctx.fillStyle = p.nation === 'Pirate' ? '#8a8a8a' : p.nation === 'Native' ? '#6f9a55' : p.nation === 'Spain' ? '#d8b13c' : p.nation === 'France' ? '#5a7fd0' : p.nation === 'Netherlands' ? '#e08a3c' : '#d9534f';
      ctx.beginPath(); ctx.arc(x, y, p.type === 'port' ? 3 : 2, 0, 7); ctx.fill();
      if (p.discovered && p.type === 'port') {
        ctx.fillStyle = 'rgba(234,217,183,.75)'; ctx.font = '7px Inter, sans-serif';
        ctx.fillText(p.name.slice(0, 10), x + 4, y + 2);
      }
    }
    for (const s of w.aiShips) {
      if (!s.alive) continue;
      const [x, y] = toXY(s.x, s.z);
      if (x < 0 || x > S || y < 0 || y > S) continue;
      ctx.fillStyle = s.nation === 'Pirate' ? '#cf5b5b' : w.atWar(s.nation, w.player.nation) ? '#e08a3c' : '#7fc2d8';
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
    for (const id of w.treasure.ownedMaps) {
      const t = w.treasureDefs[id];
      if (!t) continue;
      const [x, y] = toXY(t.coords.x, t.coords.z);
      if (x < 0 || x > S || y < 0 || y > S) continue;
      ctx.strokeStyle = '#e8c26a';
      ctx.beginPath(); ctx.moveTo(x - 2, y - 2); ctx.lineTo(x + 2, y + 2); ctx.moveTo(x + 2, y - 2); ctx.lineTo(x - 2, y + 2); ctx.stroke();
    }
    ctx.save(); ctx.translate(S / 2, S / 2); ctx.rotate(ps.heading);
    ctx.fillStyle = '#f0e0b8'; ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(4, 5); ctx.lineTo(0, 2); ctx.lineTo(-4, 5); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.translate(S - 14, 14); ctx.rotate(w.climate.windRad);
    ctx.strokeStyle = 'rgba(127,194,216,.7)'; ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(0, -6); ctx.lineTo(-3, -2); ctx.moveTo(0, -6); ctx.lineTo(3, -2); ctx.stroke(); ctx.restore();
    document.getElementById('hud-heading').textContent = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((ps.heading * 180 / Math.PI) + 360) % 360 / 45) % 8];
  }
  hitMarker(shot, dmg, killed) {
    if (this._hitCool) return;
    this._hitCool = true;
    const t = document.createElement('div');
    t.style.cssText = 'position:absolute;left:50%;top:38%;transform:translate(-50%,-50%);color:#e8c26a;font-family:Georgia,serif;font-size:18px;text-shadow:0 2px 10px #000;pointer-events:none;transition:all .7s';
    t.textContent = `${Math.round(dmg)}${killed ? ` · ${killed} crew` : ''}`;
    document.getElementById('hud').appendChild(t);
    requestAnimationFrame(() => { t.style.opacity = '0'; t.style.top = '33%'; });
    setTimeout(() => { t.remove(); this._hitCool = false; }, 700);
  }
  setTarget(ship, ps) {
    if (!this._targetEl) {
      this._targetEl = document.createElement('div');
      this._targetEl.style.cssText = 'position:absolute;left:50%;top:82px;transform:translateX(-50%);width:300px;text-align:center;pointer-events:none;opacity:0;transition:opacity .25s';
      document.getElementById('hud').appendChild(this._targetEl);
    }
    if (!ship || !ps) { this._targetEl.style.opacity = '0'; return; }
    this._targetEl.style.opacity = '1';
    const def = SHIP_DEFS[ship.shipId] || SHIP_DEFS.sloop;
    const hull = clamp(ship.hull / (ship.hullMax || def.hull), 0, 1);
    const dist = Math.round(Math.hypot(ship.x - ps.x, ship.z - ps.z) * 1000);
    this._targetEl.innerHTML = `<div style="font-family:Georgia,serif;color:#e8c26a;font-size:12px;letter-spacing:.05em">${esc(ship.name)} <span style="color:#9aa9b2;font-size:10px">${esc(def.name)} · ${dist}m · ${esc(ship.nation)}</span></div>
      <div style="height:5px;background:rgba(255,255,255,.1);border-radius:3px;margin-top:4px;overflow:hidden"><div style="height:100%;width:${hull * 100}%;background:linear-gradient(90deg,#a8323a,#cf5b5b)"></div></div>`;
  }
  setReload(reload) {
    const el = document.getElementById('sail-gauge');
    if (el) el.style.borderColor = reload && (reload.port <= 0 || reload.starboard <= 0) ? 'rgba(232,194,106,.6)' : 'rgba(232,194,106,.2)';
  }
  setShot(type) { document.querySelectorAll('#shot-selector button').forEach((b) => b.classList.toggle('active', b.dataset.shot === type)); }
  setCombat(active) { this.game.combatNear = active; document.getElementById('shot-selector').classList.toggle('hidden', !(active && this.game.mode === 'sea')); }
  // --------------------------------------------------------------- overlays
  _open(html, { wide = false, name = '', onClose = null } = {}) {
    this.activeOverlay = name;
    this.overlay.classList.remove('hidden');
    this.overlay.innerHTML = `<div class="sheet ${wide ? 'wide' : ''}"><button class="close" aria-label="Close">✕</button>${html}</div>`;
    this.overlay.querySelector('.close').onclick = () => this.close();
    this.overlay.onclick = (e) => { if (e.target === this.overlay) this.close(); };
    this._onClose = onClose;
    this.game.input.releaseLock();
    this.game.inputEnabled = false;
    this.game.paused = true;
    this.prompt('');
    return this.overlay.querySelector('.sheet');
  }
  close() {
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
    this.activeOverlay = null;
    this.game.inputEnabled = true;
    this.game.paused = false;
    this._onClose?.();
    this._onClose = null;
    this.game.onOverlayClose?.();
    if ((this.game.mode === 'sea' || this.game.mode === 'port') && !this.game.world?.player?.godMode) this.game.input.requestLock?.();
  }
  refresh() {
    switch (this.activeOverlay) {
      case 'market': this.openMarket(this._lastPort); break;
      case 'shipyard': this.openShipyard(this._lastPort); break;
      case 'tavern': this.openTavern(this._lastPort); break;
      case 'governor': this.openGovernor(this._lastPort); break;
      case 'skills': this.openSkills(); break;
      case 'log': this.openLog(); break;
      case 'fleet': this.openFleet(); break;
      case 'quests': this.openQuests(); break;
    }
  }
  title() {
    const hasSave = !!localStorage.getItem('ga_save_meta');
    const html = `
      <div class="title-screen">
        <div class="crest">⚓</div>
        <h1>GOLDEN AGE</h1>
        <div class="tagline">A Pirate's Tale of the Spanish Main</div>
        <p class="sub" style="margin:0 auto 8px">A living Caribbean of 40 ports, four warring empires and one captain's revenge. Sail, trade, fight, love and retire a legend.</p>
        <div class="btn-row" style="justify-content:center">
          <button class="btn primary" id="btn-new">New Career</button>
          <button class="btn" id="btn-continue" ${hasSave ? '' : 'disabled'}>Continue</button>
          <button class="btn ghost" id="btn-codex">Codex</button>
          <button class="btn ghost" id="btn-settings">Settings</button>
          <button class="btn ghost" id="btn-hall">Hall of Fame</button>
        </div>
        <div class="title-foot">Fan-made spiritual successor · three.js · v1.0</div>
      </div>`;
    const sheet = this._open(html, { name: 'title' });
    sheet.querySelector('.close').style.display = 'none';
    sheet.querySelector('#btn-new').onclick = () => this.characterCreation();
    sheet.querySelector('#btn-continue').onclick = () => { this.close(); this.game.loadGame(); };
    sheet.querySelector('#btn-codex').onclick = () => this.openCodex();
    sheet.querySelector('#btn-settings').onclick = () => this.openSettings();
    sheet.querySelector('#btn-hall').onclick = () => this.openHallOfFame();
  }
  characterCreation() {
    let specialty = 'Navigation', nation = 'England', eraId = '1680', gender = 'male';
    const era0 = ERAS.find((e) => e.id === eraId);
    const html = `
      <h1>Make Your Fortune</h1>
      <p class="sub">The year is ${era0.startYear}. Your family is imprisoned, your name is worthless, and the sea is the only road left.</p>
      <div class="cols">
        <div>
          <label>Captain's Name</label>
          <input type="text" id="cc-name" maxlength="24" value="Captain Blood" />
          <label>Bearing</label>
          <div style="display:flex;gap:8px">
            <button class="btn ${gender === 'male' ? 'primary' : 'ghost'} mini" data-gender="male">Gentleman</button>
            <button class="btn ${gender === 'female' ? 'primary' : 'ghost'} mini" data-gender="female">Gentlewoman</button>
          </div>
          <label>Specialty</label>
          <div class="grid" id="cc-spec" style="grid-template-columns:1fr 1fr">
            ${['Swordfighting', 'Navigation', 'Wit & Charm', 'Gunnery', 'Medicine'].map((s) => `<div class="card ${s === specialty ? 'selected' : ''}" data-spec="${s}"><h4>${s}</h4><p>${{ Swordfighting: 'Duel advantage, parries and stamina.', Navigation: 'Speed, handling and storm-craft.', 'Wit & Charm': 'Dancing, romance and better prices.', Gunnery: 'Faster reloads and truer shot.', Medicine: 'A healthier, happier crew.' }[s]}</p></div>`).join('')}
          </div>
        </div>
        <div>
          <label>Nation</label>
          <div class="grid" id="cc-nation" style="grid-template-columns:1fr 1fr">
            ${['England', 'France', 'Spain', 'Netherlands'].map((n) => `<div class="card ${n === nation ? 'selected' : ''}" data-nation="${n}"><h4>${n}</h4><p>${ { England: 'Friendly ports in the Leewards and Jamaica.', France: 'Tortuga and the Hispaniola coast.', Spain: 'The treasure ports, and the Inquisition.', Netherlands: 'Free trade, free ports, free thinking.' }[n]}</p></div>`).join('')}
          </div>
          <label>Era</label>
          <select id="cc-era">${ERAS.map((e) => `<option value="${e.id}" ${e.id === eraId ? 'selected' : ''}>${e.label}</option>`).join('')}</select>
          <p class="sub" id="cc-era-desc" style="font-size:11px;margin-top:8px">${era0.desc}</p>
          <div class="statline" style="margin-top:14px"><span>Starting ship</span><b id="cc-ship">${SHIP_DEFS[era0.ship].name}</b></div>
          <div class="statline"><span>Starting gold</span><b id="cc-gold">${era0.gold}</b></div>
          <div class="statline"><span>Fame</span><b>${era0.startFame}</b></div>
        </div>
      </div>
      <div class="btn-row"><button class="btn primary" id="cc-start">Set Sail</button><button class="btn ghost" id="cc-back">Back</button></div>`;
    const sheet = this._open(html, { wide: true, name: 'creation' });
    sheet.querySelectorAll('[data-spec]').forEach((el) => { el.onclick = () => { specialty = el.dataset.spec; sheet.querySelectorAll('[data-spec]').forEach((x) => x.classList.toggle('selected', x === el)); }; });
    sheet.querySelectorAll('[data-nation]').forEach((el) => { el.onclick = () => { nation = el.dataset.nation; sheet.querySelectorAll('[data-nation]').forEach((x) => x.classList.toggle('selected', x === el)); }; });
    sheet.querySelectorAll('[data-gender]').forEach((el) => { el.onclick = () => { gender = el.dataset.gender; sheet.querySelectorAll('[data-gender]').forEach((x) => x.classList.toggle('primary', x === el)); }; });
    const eraSel = sheet.querySelector('#cc-era');
    eraSel.onchange = () => {
      eraId = eraSel.value;
      const e = ERAS.find((x) => x.id === eraId);
      sheet.querySelector('#cc-era-desc').textContent = e.desc;
      sheet.querySelector('#cc-ship').textContent = SHIP_DEFS[e.ship].name;
      sheet.querySelector('#cc-gold').textContent = e.gold;
    };
    sheet.querySelector('#cc-back').onclick = () => this.title();
    sheet.querySelector('#cc-start').onclick = () => {
      const name = sheet.querySelector('#cc-name').value.trim() || 'Captain Blood';
      this.close();
      this.game.startCareer({ name, gender, specialty, nation, eraId });
    };
  }
  pause() {
    if (this.activeOverlay) return;
    const html = `
      <h1>Paused</h1><p class="sub">The sea waits. Mostly.</p>
      <div class="btn-row">
        <button class="btn primary" id="p-resume">Resume</button>
        <button class="btn" id="p-save">Save</button>
        <button class="btn" id="p-load">Load</button>
        <button class="btn ghost" id="p-skills">Skills</button>
        <button class="btn ghost" id="p-log">Logbook</button>
        <button class="btn ghost" id="p-settings">Settings</button>
        <button class="btn ghost" id="p-codex">Codex</button>
        <button class="btn ghost" id="p-retire">Retire…</button>
        <button class="btn ghost" id="p-menu">Main Menu</button>
      </div>`;
    const sheet = this._open(html, { name: 'pause' });
    sheet.querySelector('#p-resume').onclick = () => this.close();
    sheet.querySelector('#p-save').onclick = () => { this.game.saveGame(); };
    sheet.querySelector('#p-load').onclick = () => { this.close(); this.game.loadGame(); };
    sheet.querySelector('#p-skills').onclick = () => this.openSkills();
    sheet.querySelector('#p-log').onclick = () => this.openLog();
    sheet.querySelector('#p-settings').onclick = () => this.openSettings();
    sheet.querySelector('#p-codex').onclick = () => this.openCodex();
    sheet.querySelector('#p-retire').onclick = () => this.openRetirement(true);
    sheet.querySelector('#p-menu').onclick = () => { this.close(); this.game.toMainMenu(); };
  }
  openMarket(portId) {
    this._lastPort = portId;
    const game = this.game, w = game.world, port = w.ports[portId];
    const cargo = game.cargoCount(), cap = game.cargoCap();
    const rows = GOODS.map((g) => {
      const price = priceOf(w, portId, g.id, 'buy');
      const sell = priceOf(w, portId, g.id, 'sell');
      const stock = Math.floor(w.markets[portId][g.id].stock);
      const owned = game.cargoCount(g.id);
      const stored = port.warehouseStock?.[g.id] || 0;
      return `<div class="market-row">
        <div class="market-cell name"><span>${g.name}</span><span class="hint">${stock} in port${owned ? ` · ${owned} aboard` : ''}${stored ? ` · ${stored} stored` : ''}</span></div>
        <div class="market-cell">${fmt(price)} <span class="hint">buy</span></div>
        <div class="market-cell">
          <input class="qty" type="number" min="1" max="99" value="1" data-qty="${g.id}" />
          <button class="btn mini" data-buy="${g.id}">Buy</button>
          <button class="btn mini ghost" data-sell="${g.id}">Sell ${fmt(sell)}</button>
          ${port.warehouse ? `<button class="btn mini ghost" data-store="${g.id}">Store</button><button class="btn mini ghost" data-withdraw="${g.id}" ${stored ? '' : 'disabled'}>Take</button>` : ''}
        </div>
      </div>`;
    }).join('');
    const html = `
      <div class="market-head"><div><h2 style="margin:0;border:none">${esc(port.name)} Market</h2><span class="hint">${esc(port.nation)} · Wealth ${port.wealth} ${w.atWar(port.nation, w.player.nation) ? '<span class="pill bad">At war</span>' : '<span class="pill good">Open</span>'}</span></div>
      <div class="market-gold">${fmt(w.player.gold)} 🪙</div></div>
      <div class="market-grid">
        <div class="market-cell" style="border-bottom:1px solid var(--line)"><span class="hint">GOODS</span></div>
        <div class="market-cell" style="border-bottom:1px solid var(--line)"><span class="hint">PRICE</span></div>
        <div class="market-cell" style="border-bottom:1px solid var(--line)"><span class="hint">TRADE · CARGO ${cargo}/${cap}</span></div>
        ${rows}
      </div>
      <div class="btn-row">
        <span class="pill">Hold ${cargo}/${cap} tons</span>
        <button class="btn ghost" id="m-warehouse">${port.warehouse ? 'Warehouse owned' : `Buy warehouse (${fmt(port.warehouseCost)} 🪙)`}</button>
        <button class="btn ghost" id="m-close">Leave</button>
      </div>`;
    const sheet = this._open(html, { wide: true, name: 'market' });
    sheet.querySelectorAll('[data-buy]').forEach((b) => { b.onclick = () => { const qty = Number(sheet.querySelector(`[data-qty="${b.dataset.buy}"]`).value) || 1; if (game.marketBuy(portId, b.dataset.buy, qty)) this.refresh(); }; });
    sheet.querySelectorAll('[data-sell]').forEach((b) => { b.onclick = () => { const qty = Number(sheet.querySelector(`[data-qty="${b.dataset.sell}"]`).value) || 1; if (game.marketSell(portId, b.dataset.sell, qty)) this.refresh(); }; });
    sheet.querySelectorAll('[data-store]').forEach((b) => { b.onclick = () => { const qty = Number(sheet.querySelector(`[data-qty="${b.dataset.store}"]`).value) || 1; if (game.storeGoods(portId, b.dataset.store, qty)) this.refresh(); }; });
    sheet.querySelectorAll('[data-withdraw]').forEach((b) => { b.onclick = () => { const qty = Number(sheet.querySelector(`[data-qty="${b.dataset.withdraw}"]`).value) || 1; if (game.withdrawGoods(portId, b.dataset.withdraw, qty)) this.refresh(); }; });
    sheet.querySelector('#m-close').onclick = () => this.close();
    sheet.querySelector('#m-warehouse').onclick = () => {
      if (port.warehouse) return;
      if (w.player.gold < port.warehouseCost) return this.toast('Not enough gold.', 'bad');
      w.player.gold -= port.warehouseCost;
      port.warehouse = true;
      this.toast('Warehouse purchased. Goods stored here are safe.', 'good');
      this.refresh();
    };
  }
  openShipyard(portId) {
    this._lastPort = portId;
    const game = this.game, w = game.world, ps = game.playerShip, def = ps.def;
    const repairs = Math.ceil((def.hull - ps.state.hull) * 2 + (100 - ps.state.sails) * 3);
    const upgrades = ['copper_plating', 'cotton_sails', 'bronze_cannons', 'iron_scuppers', 'triple_hammocks', 'powder_keg'];
    const forSale = SHIP_LIST.filter((s) => s.eraMin <= w.clock.year && s.price > 0 && !['native'].includes(s.nations?.[0])).slice(0, 16);
    const html = `
      <h2>${esc(w.ports[portId].name)} Shipwright</h2>
      <div class="cols">
        <div>
          <h3>Your Flagship · ${def.name}</h3>
          <div class="statline"><span>Hull</span><b>${Math.round(ps.state.hull)} / ${def.hull}</b></div>
          <div class="statline"><span>Sails</span><b>${Math.round(ps.state.sails)}%</b></div>
          <div class="statline"><span>Crew</span><b>${ps.state.crew} / ${ps.crewCap}</b></div>
          <div class="statline"><span>Guns</span><b>${def.maxGuns}</b></div>
          <div class="statline"><span>Cargo</span><b>${def.cargo}t</b></div>
          <div class="statline"><span>Speed</span><b>${def.speed.toFixed(1)} kn</b></div>
          <div class="statline"><span>Upgrades</span><b>${ps.state.upgrades.length ? ps.state.upgrades.map((u) => ITEMS_BY_ID[u]?.name || u).join(', ') : 'None'}</b></div>
          <div class="btn-row">
            <button class="btn" id="sy-repair" ${repairs <= 0 || w.player.gold < repairs ? 'disabled' : ''}>Repair all (${fmt(repairs)} 🪙)</button>
            <button class="btn ghost" id="sy-rename">Rename ship</button>
          </div>
          <h3 style="margin-top:20px">Ship Upgrades</h3>
          ${upgrades.map((id) => {
            const item = ITEMS_BY_ID[id];
            const owned = ps.state.upgrades.includes(id);
            return `<div class="card ${owned ? 'selected' : ''}" data-upgrade="${id}" style="cursor:${owned ? 'default' : 'pointer'}"><h4>${item.name} · ${owned ? 'installed' : `${fmt(item.price)} 🪙`}</h4><p>${item.desc}</p></div>`;
          }).join('')}
          <h3 style="margin-top:20px">Chandler · Equipment</h3>
          ${ITEMS.filter((i) => ['weapon', 'social', 'disguise', 'instrument', 'tool', 'curio'].includes(i.type) && i.price).map((item) => {
            const owned = (w.player.inventory[item.id] || 0) > 0;
            const equipped = Object.values(w.player.equipment).includes(item.id);
            return `<div class="card" style="cursor:default"><h4>${item.name} · ${owned ? (equipped ? 'equipped' : 'owned') : `${fmt(item.price)} 🪙`}</h4><p>${item.desc}</p>
              <div class="btn-row" style="margin-top:6px">
                ${!owned ? `<button class="btn mini" data-buy-item="${item.id}">Buy</button>` : ''}
                ${owned && ['weapon', 'social', 'disguise', 'instrument'].includes(item.type) ? `<button class="btn mini ghost" data-equip-item="${item.id}">${equipped ? 'Unequip' : 'Equip'}</button>` : ''}
              </div></div>`;
          }).join('')}
        </div>
        <div>
          <h3>Ships for Sale</h3>
          <div class="grid" style="grid-template-columns:1fr">
            ${forSale.map((s) => `<div class="card" data-buy-ship="${s.id}"><h4>${s.name} · ${fmt(s.price)} 🪙</h4><p>${s.desc}</p><div class="meta"><span>${s.maxGuns} guns</span><span>${s.maxCrew} crew</span><span>${s.cargo}t</span><span>${s.speed} kn</span></div></div>`).join('')}
          </div>
        </div>
      </div>`;
    const sheet = this._open(html, { wide: true, name: 'shipyard' });
    sheet.querySelector('#sy-repair').onclick = () => {
      if (w.player.gold < repairs) return;
      w.player.gold -= repairs; ps.repairAll();
      this.toast('The shipwright makes her whole again.', 'good'); this.refresh();
    };
    sheet.querySelector('#sy-rename').onclick = () => {
      const name = prompt('New name for your ship:', w.fleet[w.flagshipIndex].name);
      if (name) { w.fleet[w.flagshipIndex].name = name.slice(0, 32); this.toast('The name is painted anew.', 'good'); this.refresh(); }
    };
    sheet.querySelectorAll('[data-upgrade]').forEach((el) => { el.onclick = () => {
      const id = el.dataset.upgrade;
      if (ps.state.upgrades.includes(id)) return;
      const item = ITEMS_BY_ID[id];
      if (w.player.gold < item.price) return this.toast('Not enough gold.', 'bad');
      w.player.gold -= item.price; ps.state.upgrades.push(id);
      this.toast(`${item.name} installed.`, 'good'); this.refresh();
    }; });
    sheet.querySelectorAll('[data-buy-item]').forEach((el) => { el.onclick = () => { if (game.buyItem(el.dataset.buyItem)) this.refresh(); }; });
    sheet.querySelectorAll('[data-equip-item]').forEach((el) => { el.onclick = () => { game.equipItem(el.dataset.equipItem); this.refresh(); }; });
    sheet.querySelectorAll('[data-buy-ship]').forEach((el) => { el.onclick = () => {
      const s = SHIP_DEFS[el.dataset.buyShip];
      if (w.player.gold < s.price) return this.toast('Not enough gold.', 'bad');
      if (w.fleet.length >= 5) return this.toast('Your fleet is full (5 ships).', 'bad');
      w.player.gold -= s.price; game.buyShip(s.id);
      this.toast(`${s.name} joins your fleet.`, 'good'); this.refresh();
    }; });
  }
  openTavern(portId) {
    this._lastPort = portId;
    const game = this.game, w = game.world, port = w.ports[portId];
    const crew = game.totalCrew();
    const cap = w.fleet.reduce((s, sh) => s + (SHIP_DEFS[sh.defId]?.maxCrew || 0), 0);
    const gold = w.player.gold;
    const specialists = SPECIALISTS.map((s) => ({ ...s, hired: !!w.crew.specialists[s.id] }));
    const legendsHere = LEGENDS.filter((l) => l.port === portId && w.discoveries.legends.includes(l.id));
    const mapsForSale = (w.treasure.mapsForSale || []).slice(0, 3).map((id) => w.treasureDefs[id]).filter(Boolean);
    const html = `
      <h2>${esc(port.tavern)}</h2>
      <p class="sub">Pipe smoke, spilled rum and the low murmur of men who have done worse than you.</p>
      <div class="cols">
        <div>
          <div class="statline"><span>Crew</span><b>${crew} / ${cap}</b></div>
          <div class="statline"><span>Food</span><b>${w.crew.food.toFixed(1)} tons</b></div>
          <div class="statline"><span>Morale</span><b>${Math.round(w.crew.morale)}</b></div>
          <div class="statline"><span>Gold</span><b>${fmt(gold)}</b></div>
          <div class="btn-row">
            <button class="btn" id="tv-recruit10" ${gold < 80 || crew >= cap ? 'disabled' : ''}>Recruit 10 hands (80 🪙)</button>
            <button class="btn ghost" id="tv-food" ${gold < 120 ? 'disabled' : ''}>Buy 5 tons food (120 🪙)</button>
            <button class="btn ghost" id="tv-rum" ${gold < 60 ? 'disabled' : ''}>Buy a round (60 🪙)</button>
          </div>
          <h3 style="margin-top:18px">Specialists</h3>
          ${specialists.map((s) => `<div class="card ${s.hired ? 'selected' : ''}" data-spec-hire="${s.id}" style="cursor:${s.hired ? 'default' : 'pointer'}"><h4>${s.name} · ${s.hired ? 'aboard' : `${fmt(s.cost)} 🪙`}</h4><p>${s.desc} <span class="hint">${s.effect}</span></p></div>`).join('')}
        </div>
        <div>
          <h3>Rumours & Opportunities</h3>
          <div class="card" id="tv-rumor"><h4>Listen for rumours · 20 🪙</h4><p>Buy a round and let the talk flow. May reveal a treasure, a nemesis or a lost-city fragment.</p></div>
          ${mapsForSale.map((t) => `<div class="card" data-buy-map="${t.id}"><h4>Treasure map: ${esc(t.name)} · 400 🪙</h4><p>${esc(t.clue)}</p></div>`).join('')}
          ${legendsHere.map((l) => `<div class="card" data-legend="${l.id}"><h4>${esc(l.name)} · ${fmt(l.recruitCost)} 🪙 to sail with you</h4><p>${esc(l.desc)}</p></div>`).join('')}
          <h3 style="margin-top:16px">Tavern Quest Board</h3>
          <div id="tv-quests"></div>
          <div class="btn-row">
            <button class="btn ghost" id="tv-gamble" ${gold < 50 ? 'disabled' : ''}>Dice (50 🪙)</button>
            <button class="btn ghost" id="tv-route" ${gold < 2000 ? 'disabled' : ''}>Hire a trade captain (2000 🪙)</button>
          </div>
          <p class="sub" style="font-size:10px">${(w.tradeRoutes || []).length ? `Routes: ${w.tradeRoutes.map((r) => `${r.good} ${w.ports[r.from]?.name}→${w.ports[r.to]?.name} (${fmt(r.profit)}g)`).join(' · ')}` : 'No trade routes yet. A hired captain earns gold every day and builds your merchant reputation.'}</p>
        </div>
      </div>`;
    const sheet = this._open(html, { wide: true, name: 'tavern' });
    sheet.querySelector('#tv-recruit10').onclick = () => { if (game.recruitCrew(10, 80)) this.refresh(); };
    sheet.querySelector('#tv-food').onclick = () => { if (game.buyFood(5, 120)) this.refresh(); };
    sheet.querySelector('#tv-rum').onclick = () => { if (w.player.gold < 60) return; w.player.gold -= 60; w.crew.morale = clamp(w.crew.morale + 8, 0, 100); this.toast('The crew sings badly and means it.', 'good'); this.refresh(); };
    sheet.querySelectorAll('[data-spec-hire]').forEach((el) => { el.onclick = () => {
      const s = SPECIALISTS.find((x) => x.id === el.dataset.specHire);
      if (w.crew.specialists[s.id]) return;
      if (w.player.gold < s.cost) return this.toast('Not enough gold.', 'bad');
      w.player.gold -= s.cost; w.crew.specialists[s.id] = true;
      this.toast(`${s.name} signed the articles.`, 'good'); this.refresh();
    }; });
    sheet.querySelector('#tv-rumor').onclick = () => { if (game.buyRumor(portId)) this.refresh(); };
    sheet.querySelectorAll('[data-buy-map]').forEach((el) => { el.onclick = () => { if (game.buyTreasureMap(el.dataset.buyMap)) this.refresh(); }; });
    sheet.querySelectorAll('[data-legend]').forEach((el) => { el.onclick = () => { if (game.recruitLegend(el.dataset.legend)) this.refresh(); }; });
    sheet.querySelector('#tv-gamble').onclick = () => { game.gamble(50); this.refresh(); };
    sheet.querySelector('#tv-route').onclick = () => { if (game.createTradeRoute(portId)) this.refresh(); };
    game.quests.offersFor(portId).forEach((q) => {
      const card = document.createElement('div');
      card.className = 'card';
      card.innerHTML = `<h4>${esc(q.title)}</h4><p>${esc(q.desc)}</p><div class="meta"><span>${q.reward.gold} gold</span><span>+${q.reward.fame} fame</span></div>`;
      card.onclick = () => { game.quests.accept(q); this.refresh(); };
      sheet.querySelector('#tv-quests').appendChild(card);
    });
  }
  openGovernor(portId) {
    this._lastPort = portId;
    const game = this.game, w = game.world, port = w.ports[portId];
    const rep = w.player.reputation[port.nation] ?? 0;
    const offers = game.quests.offersFor(portId);
    const daughter = port.daughterId ? DAUGHTERS[port.daughterId] : null;
    const romance = daughter ? w.player.romances[daughter.id] : null;
    const html = `
      <h2>${esc(port.governor)}</h2>
      <p class="sub">${port.type === 'village' ? `Elder of ${esc(port.name)}. The village remembers who respects it.` : port.type === 'mission' ? `Father Superior of ${esc(port.name)}. The mission feeds the poor and keeps its own counsel.` : `Governor of ${esc(port.name)} for ${esc(port.nation)}. ${rep > 40 ? 'He greets you as a friend of the Crown.' : rep < -30 ? 'His guards watch your hands.' : 'He is civil, and counting your guns.'}`}</p>
      <div class="cols">
        <div>
          <div class="statline"><span>Reputation</span><b>${rep > 0 ? '+' : ''}${Math.round(rep)} · ${rep > 50 ? 'Trusted' : rep > 10 ? 'Respected' : rep > -20 ? 'Neutral' : 'Wanted'}</b></div>
          <div class="statline"><span>Port wealth</span><b>${'●'.repeat(port.wealth)}${'○'.repeat(4 - port.wealth)}</b></div>
          <div class="statline"><span>Port defense</span><b>${'●'.repeat(port.defense)}${'○'.repeat(4 - port.defense)}</b></div>
          <h3 style="margin-top:16px">Governor's Business</h3>
          ${offers.length ? offers.map((q, i) => `<div class="card" data-offer="${i}"><h4>${esc(q.title)}</h4><p>${esc(q.desc)}</p><div class="meta"><span>${q.reward.gold} gold</span><span>+${q.reward.fame} fame</span><span>+${q.reward.rep} rep</span></div></div>`).join('') : '<p>No business today.</p>'}
          <div class="btn-row">
            <button class="btn ghost" id="gov-marque">Request a letter of marque</button>
            <button class="btn ghost" id="gov-nemesis">Ask about the Marquis</button>
            <button class="btn ghost" id="gov-prison">Ask about prisoners</button>
            ${daughter ? `<button class="btn" id="gov-daughter">Call on ${esc(daughter.name)}</button>` : ''}
          </div>
        </div>
        <div>
          <h3>The Governor's Family</h3>
          ${daughter ? `<p class="sub">${esc(daughter.name)}, his ${daughter.personality.toLowerCase()} daughter. ${romance?.met ? `She regards you with ${romance.affection > 60 ? 'undisguised warmth' : romance.affection > 25 ? 'guarded interest' : 'polite distance'}.` : 'You have not yet been introduced.'}</p>
          <div class="statline"><span>Affection</span><b>${Math.round(romance?.affection || 0)}/100</b></div>` : '<p class="sub">The governor keeps his family away from the sea.</p>'}
          <h3 style="margin-top:16px">Port Gossip</h3>
          <p class="sub">${esc(port.tagline)}</p>
          <div class="statline"><span>Warehouse</span><b>${port.warehouse ? 'Owned' : 'Not owned'}</b></div>
          <div class="btn-row"><button class="btn ghost" id="gov-leave">Take your leave</button></div>
        </div>
      </div>`;
    const sheet = this._open(html, { wide: true, name: 'governor' });
    sheet.querySelectorAll('[data-offer]').forEach((el) => { el.onclick = () => { game.quests.accept(offers[Number(el.dataset.offer)]); this.refresh(); }; });
    sheet.querySelector('#gov-marque').onclick = () => game.requestMarque(portId);
    sheet.querySelector('#gov-nemesis').onclick = () => game.askAboutNemesis(portId);
    sheet.querySelector('#gov-prison').onclick = () => game.askAboutFamily(portId);
    if (daughter) sheet.querySelector('#gov-daughter').onclick = () => { this.close(); game.talkToDaughter(daughter.id); };
    sheet.querySelector('#gov-leave').onclick = () => this.close();
  }
  openSkills() {
    const game = this.game, w = game.world, p = w.player;
    const html = `
      <h2>Skills</h2>
      <p class="sub">Fame ${Math.round(p.fame)} · ${p.title} · <b style="color:var(--gold)">${p.skillPoints} skill points</b></p>
      <div class="cols">
        ${Object.entries(SKILL_TREES).map(([tree, data]) => `
          <div>
            <h3>${tree}</h3>
            <p class="sub" style="font-size:11px;margin-bottom:8px">${data.blurb}</p>
            <div class="grid" style="grid-template-columns:1fr">
              ${data.nodes.map((n) => {
                const owned = !!p.skills[n.id];
                const locked = n.requires && !n.requires.every((r) => p.skills[r]);
                return `<div class="skill-node ${owned ? 'owned' : ''} ${locked ? 'locked' : ''}" data-node="${n.id}">
                  <h5>${esc(n.name)} ${owned ? '✓' : ''}</h5><p>${esc(n.desc)}</p>
                  ${owned ? '<div class="cost">Acquired</div>' : `<div class="cost">${n.cost} point${n.cost > 1 ? 's' : ''}${locked ? ' · requires ' + n.requires.map((r) => data.nodes.find((x) => x.id === r)?.name || r).join(', ') : ''}</div>`}
                </div>`;
              }).join('')}
            </div>
          </div>`).join('')}
      </div>`;
    const sheet = this._open(html, { wide: true, name: 'skills' });
    sheet.querySelectorAll('[data-node]').forEach((el) => { el.onclick = () => { if (game.buySkill(el.dataset.node)) this.openSkills(); }; });
  }
  openLog() {
    const game = this.game, w = game.world, p = w.player;
    const html = `
      <h2>Captain's Logbook</h2>
      <div class="cols">
        <div>
          <h3>Chronicle</h3>
          <div style="max-height:420px;overflow:auto">${p.log.length ? p.log.slice(0, 60).map((l) => `<div class="log-entry"><div class="when">${esc(l.date)} · ${l.year}</div>${esc(l.text)}</div>`).join('') : '<p class="sub">Nothing worth writing yet.</p>'}</div>
        </div>
        <div>
          <h3>Career</h3>
          <div class="statline"><span>Fame</span><b>${Math.round(p.fame)} / 126 · ${rankFor(p.fame)}</b></div>
          <div class="statline"><span>Age</span><b>${p.age}</b></div>
          <div class="statline"><span>Gold</span><b>${fmt(p.gold)}</b></div>
          <div class="statline"><span>Ships sunk</span><b>${p.stats.shipsSunk}</b></div>
          <div class="statline"><span>Prizes taken</span><b>${p.stats.shipsCaptured}</b></div>
          <div class="statline"><span>Duels won</span><b>${p.stats.duelsWon}</b></div>
          <div class="statline"><span>Treasures found</span><b>${p.stats.treasuresFound}</b></div>
          <div class="statline"><span>Lost cities</span><b>${w.treasure.citiesFound.length} / 4</b></div>
          <div class="statline"><span>Family rescued</span><b>${p.family.filter((f) => f.rescued).length} / ${p.family.length}</b></div>
          <div class="statline"><span>Nemeses defeated</span><b>${w.nemeses.filter((n) => n.defeated).length} / 4</b></div>
          <div class="btn-row"><button class="btn ghost" id="log-fleet">Fleet</button><button class="btn ghost" id="log-quests">Quests</button><button class="btn ghost" id="log-map">Map</button></div>
        </div>
      </div>`;
    const sheet = this._open(html, { wide: true, name: 'log' });
    sheet.querySelector('#log-fleet').onclick = () => this.openFleet();
    sheet.querySelector('#log-quests').onclick = () => this.openQuests();
    sheet.querySelector('#log-map').onclick = () => this.openMap();
  }
  openFleet() {
    const game = this.game, w = game.world;
    const html = `
      <h2>Your Fleet</h2><p class="sub">One ship is captained in battle. Prize crews sail the rest.</p>
      <table><thead><tr><th>Ship</th><th>Class</th><th>Hull</th><th>Crew</th><th>Cargo</th><th></th></tr></thead><tbody>
      ${w.fleet.map((s, i) => { const d = SHIP_DEFS[s.defId]; return `<tr><td>${esc(s.name)}${i === w.flagshipIndex ? ' <span class="pill">flagship</span>' : ''}</td><td>${d.name}</td><td>${Math.round(s.hull / d.hull * 100)}%</td><td>${s.crew}/${d.maxCrew}</td><td>${Object.values(s.cargo || {}).reduce((a, b) => a + b, 0)}t</td><td><button class="btn mini ghost" data-flagship="${i}" ${i === w.flagshipIndex ? 'disabled' : ''}>Captain</button></td></tr>`; }).join('')}
      </tbody></table>
      <div class="btn-row"><button class="btn ghost" id="fleet-close">Back</button></div>`;
    const sheet = this._open(html, { wide: true, name: 'fleet' });
    sheet.querySelectorAll('[data-flagship]').forEach((el) => { el.onclick = () => { game.setFlagship(Number(el.dataset.flagship)); this.openFleet(); }; });
    sheet.querySelector('#fleet-close').onclick = () => this.close();
  }
  openQuests() {
    const w = this.game.world;
    const html = `
      <h2>Quests</h2>
      <div class="cols">
        <div><h3>Active</h3>${w.quests.active.length ? w.quests.active.map((q) => `<div class="card"><h4>${esc(q.title)}</h4><p>${esc(q.desc)}</p><div class="meta"><span>${esc(q.objective)}</span><span>${q.reward.gold} gold</span></div></div>`).join('') : '<p class="sub">No active quests. Visit a governor or tavern.</p>'}</div>
        <div><h3>Completed</h3>${w.quests.completed.slice(-10).reverse().map((q) => `<div class="log-entry"><div class="when">${esc(q.status)}</div>${esc(q.title)}</div>`).join('') || '<p class="sub">An empty page, for now.</p>'}</div>
      </div>`;
    this._open(html, { wide: true, name: 'quests' });
  }
  openMap() {
    const game = this.game, w = game.world;
    const html = `
      <h2>Chart of the Spanish Main</h2>
      <div style="display:flex;gap:16px;flex-wrap:wrap">
        <div style="flex:1 1 620px">
          <svg id="map-svg" viewBox="0 0 900 540" style="width:100%;border:1px solid var(--line);border-radius:6px;background:#0a1a24;display:block;cursor:crosshair">
            <rect width="900" height="540" fill="#0a1a24"/>
            <g id="map-grid"></g><g id="map-land"></g><g id="map-treasure"></g>
            <line id="map-route" stroke="#e8c26a" stroke-dasharray="5 5" opacity="0.5"/>
            <g id="map-ports"></g><g id="map-player"></g>
          </svg>
          <div class="maphint"><span>Click a port to inspect · double-click to sail</span><span>${esc(w.climate.label)} · ${esc(w.climate.description)}</span></div>
        </div>
        <div style="flex:0 0 250px" id="map-info"><h3>Your Position</h3><p class="sub">Latitude ${game.playerShip ? (32 - game.playerShip.z / 0.35).toFixed(1) : '—'}°N</p></div>
      </div>
      <div class="btn-row"><button class="btn ghost" id="map-close">Back</button></div>`;
    const sheet = this._open(html, { wide: true, name: 'map' });
    const svg = sheet.querySelector('#map-svg');
    const lonMin = -98, lonMax = -58, latMin = 7, latMax = 32;
    const pad = 34, W = 900, H = 540;
    const toXY = (lon, lat) => [pad + ((lon - lonMin) / (lonMax - lonMin)) * (W - pad * 2), H - pad - ((lat - latMin) / (latMax - latMin)) * (H - pad * 2)];
    let selected = null;
    const NS = 'http://www.w3.org/2000/svg';
    const mk = (tag, attrs = {}) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
    const grid = sheet.querySelector('#map-grid');
    for (let lon = lonMin; lon <= lonMax; lon += 5) {
      const [x] = toXY(lon, 0);
      grid.appendChild(mk('line', { x1: x, y1: pad, x2: x, y2: H - pad, stroke: 'rgba(232,194,106,.12)' }));
      grid.appendChild(mk('text', { x: x + 2, y: H - pad + 14, fill: 'rgba(232,194,106,.4)', 'font-size': 10 })).textContent = `${Math.abs(lon)}°W`;
    }
    for (let lat = latMin; lat <= latMax; lat += 5) {
      const [, y] = toXY(0, lat);
      grid.appendChild(mk('line', { x1: pad, y1: y, x2: W - pad, y2: y, stroke: 'rgba(232,194,106,.12)' }));
      grid.appendChild(mk('text', { x: 6, y: y + 3, fill: 'rgba(232,194,106,.4)', 'font-size': 10 })).textContent = `${lat}°N`;
    }
    const land = sheet.querySelector('#map-land');
    for (const [lon, lat, rx, ry, rot] of [[-92, 18, 80, 30, 0.2], [-88, 15.5, 50, 40, 0.2], [-75, 5, 30, 55, 0.1], [-63, 6, 40, 30, 0.2], [-83, 10, 40, 20, 0.1], [-81, 26, 50, 10, 0], [-71, 19, 40, 12, 0.3]]) {
      const [x, y] = toXY(lon, lat);
      land.appendChild(mk('ellipse', { cx: x, cy: y, rx: rx * 1.4, ry: ry * 1.2, fill: 'rgba(70,90,55,.32)', transform: `rotate(${rot * 57} ${x} ${y})` }));
    }
    const ports = sheet.querySelector('#map-ports');
    const colorOf = (p) => p.nation === 'Spain' ? '#d8b13c' : p.nation === 'France' ? '#5a7fd0' : p.nation === 'Netherlands' ? '#e08a3c' : p.nation === 'Pirate' ? '#9a9a9a' : p.nation === 'Native' ? '#6f9a55' : '#d9534f';
    for (const p of Object.values(w.ports)) {
      const [x, y] = toXY(p.lon, p.lat);
      const c = mk('circle', { cx: x, cy: y, r: p.type === 'port' ? 5 : 3.2, fill: colorOf(p), stroke: '#0a1a24', 'stroke-width': 1, 'data-port': p.id, style: 'cursor:pointer' });
      c.addEventListener('click', () => showInfo(p));
      c.addEventListener('dblclick', () => { showInfo(p); game.fastTravel(p.id); });
      ports.appendChild(c);
      if (p.type === 'port') {
        const t = mk('text', { x: x + 7, y: y + 3, fill: 'rgba(234,217,183,.75)', 'font-size': 9, 'pointer-events': 'none' });
        t.textContent = p.name;
        ports.appendChild(t);
      }
    }
    const treasure = sheet.querySelector('#map-treasure');
    for (const id of w.treasure.ownedMaps) {
      const t = w.treasureDefs[id]; if (!t || w.treasure.dug.includes(id)) continue;
      const [x, y] = toXY(t.lon, t.lat);
      treasure.appendChild(mk('path', { d: `M${x - 4} ${y - 4}L${x + 4} ${y + 4}M${x + 4} ${y - 4}L${x - 4} ${y + 4}`, stroke: '#e8c26a', 'stroke-width': 2 }));
    }
    for (const cid of w.treasure.citiesFound || []) {
      const city = game.data.LOST_CITIES.find((x) => x.id === cid); if (!city) continue;
      const [x, y] = toXY(city.lon, city.lat);
      treasure.appendChild(mk('circle', { cx: x, cy: y, r: 5, fill: '#c9a0b4' }));
      const t = mk('text', { x: x + 7, y: y + 3, fill: '#c9a0b4', 'font-size': 9 }); t.textContent = city.name.split(',')[0]; treasure.appendChild(t);
    }
    const playerLayer = sheet.querySelector('#map-player');
    const ps = game.playerShip;
    if (ps) {
      const [x, y] = toXY(-100 + ps.x / 0.35, 32 - ps.z / 0.35);
      playerLayer.appendChild(mk('path', { d: `M${x} ${y - 8}L${x + 5} ${y + 6}L${x} ${y + 3}L${x - 5} ${y + 6}Z`, fill: '#f0e0b8', stroke: '#0a1a24', 'stroke-width': 1, transform: `rotate(${ps.heading * 57.3} ${x} ${y})` }));
    }
    const route = sheet.querySelector('#map-route');
    const showInfo = (p) => {
      selected = p;
      const [x, y] = toXY(p.lon, p.lat);
      if (ps) { const [sx, sy] = toXY(-100 + ps.x / 0.35, 32 - ps.z / 0.35); route.setAttribute('x1', sx); route.setAttribute('y1', sy); route.setAttribute('x2', x); route.setAttribute('y2', y); }
      const info = sheet.querySelector('#map-info');
      info.innerHTML = `<h3>${esc(p.name)}</h3><p class="sub">${esc(p.tagline)}</p>
        <div class="statline"><span>Nation</span><b>${esc(p.nation)}</b></div>
        <div class="statline"><span>Wealth</span><b>${'●'.repeat(p.wealth)}${'○'.repeat(4 - p.wealth)}</b></div>
        <div class="statline"><span>Defense</span><b>${'●'.repeat(p.defense)}${'○'.repeat(4 - p.defense)}</b></div>
        <div class="statline"><span>Distance</span><b>${ps ? Math.round(Math.hypot(p.coords.x - ps.x, p.coords.z - ps.z) * 1000) : '—'} m</b></div>
        <div class="btn-row"><button class="btn primary mini" id="map-sail">Sail there</button></div>`;
      info.querySelector('#map-sail').onclick = () => game.fastTravel(p.id);
    };
    sheet.querySelector('#map-close').onclick = () => this.close();
  }
  openCodex() {
    const pages = [
      { t: 'Sailing', b: 'W/S trim the sails and steer; A/D works the rudder; R raises all sail, F furls. The needle shows your point of sail. You make best speed running before the trade winds and lose almost everything close-hauled. Storms tear canvas and slow you; a navigator finds the safe lane.' },
      { t: 'Naval Combat', b: 'Space fires a broadside at the nearest hostile. Press 1/2/3 for round, chain or grape shot. Round shot holes the hull, chain shreds rigging, grape kills crew. Reload times depend on guns and crew. Close to 45 m and press E to board.' },
      { t: 'Swordfighting', b: 'U/I/O/K attack left/high/right/low. When the enemy telegraphs a direction, press the same key to parry. H is a general parry, N feints, B kicks, P fires a pistol, V dodges. Watch stamina.' },
      { t: 'Trade', b: 'Each port has a live market. Buy cheap where a good is produced; sell where it is scarce. War, blockade and famine distort prices. A warehouse stores goods safely; AI captains run routes.' },
      { t: 'Crew', b: 'One ton of food feeds twenty men for a month. Low food and unpaid wages destroy morale; mutiny builds slowly and is preceded by warnings. Specialists (cooper, cook, surgeon, gunner, navigator, carpenter, quartermaster, musician) have concrete effects.' },
      { t: 'Stealth', b: 'Hostile towns can be entered at night. Stay outside lantern cones, crouch with C to shrink your silhouette, and press E behind a guard for a silent takedown. Disguises and charm reduce suspicion.' },
      { t: 'Courtship', b: 'Governors\u2019 daughters respond to attention: conversation, gifts, and a dance in the ballroom (WASD on the beat). High affection reveals map fragments, nemesis secrets and a marriage ending.' },
      { t: 'Lost Cities', b: 'Collect three map fragments of a chain to reveal a lost city. Land there, survive the traps and guardians, and claim the treasure. Four cities are hidden across the Main.' },
      { t: 'Legacy', b: 'Fame runs from 0 to 126. Every capture, rescue, discovery, romance and villain defeated adds to it. When you retire, your deeds are ranked against the great captains of history; an heir can inherit a portion of your legend.' },
    ];
    const html = `<h1>Codex</h1><p class="sub">Everything a captain needs, in nine short lessons.</p><div class="cols">${pages.map((p) => `<div class="card" style="cursor:default"><h4>${p.t}</h4><p>${p.b}</p></div>`).join('')}</div>`;
    this._open(html, { wide: true, name: 'codex' });
  }
  openSettings() {
    const game = this.game, s = game.settings;
    const bindings = Object.entries(game.input.bindings).slice(0, 18);
    const html = `
      <h2>Settings</h2>
      <div class="cols">
        <div>
          <h3>Simulation</h3>
          <label>Difficulty</label>
          <select id="set-diff">${Object.entries(DIFFICULTY).map(([k, v]) => `<option value="${k}" ${(game.world?.difficulty || s.difficulty) === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
          <label>Language</label>
          <select id="set-lang">${['en', 'es', 'fr'].map((l) => `<option value="${l}" ${s.language === l ? 'selected' : ''}>${ { en: 'English', es: 'Español (stub)', fr: 'Français (stub)' }[l]}</option>`).join('')}</select>
          <label>Mouse sensitivity</label>
          <input type="range" id="set-sens" min="0.4" max="2.5" step="0.05" value="${game.input.sensitivity / 0.0022}" style="width:100%" />
          <div class="checkline"><input type="checkbox" id="set-colorblind" ${s.colorblind ? 'checked' : ''}/> <label for="set-colorblind" style="margin:0">Colour-blind safe markers</label></div>
          <div class="checkline"><input type="checkbox" id="set-subtitles" ${s.subtitles !== false ? 'checked' : ''}/> <label for="set-subtitles" style="margin:0">Subtitles & captions</label></div>
          <div class="checkline"><input type="checkbox" id="set-autosave" ${s.autosave !== false ? 'checked' : ''}/> <label for="set-autosave" style="margin:0">Autosave</label></div>
        </div>
        <div>
          <h3>Audio</h3>
          ${['master', 'music', 'sfx', 'ambient'].map((k) => `<label>${k}</label><input type="range" data-vol="${k}" min="0" max="1" step="0.05" value="${game.audio.volumes[k]}" style="width:100%" />`).join('')}
          <h3 style="margin-top:16px">Controls</h3>
          <p class="sub" style="font-size:11px">Click a binding, then press a key.</p>
          <div style="max-height:150px;overflow:auto">${bindings.map(([action, codes]) => `<div class="statline"><span>${action}</span><b><button class="btn mini ghost" data-rebind="${action}">${codes[0]}</button></b></div>`).join('')}</div>
          <h3>Save</h3>
          <div class="btn-row"><button class="btn" id="set-save">Save now</button><button class="btn ghost" id="set-load">Load</button><button class="btn ghost" id="set-delete">Delete save</button></div>
          <p class="sub" style="font-size:10px">Gamepad: left stick steers, A interacts, X fires. All keyboard actions are remappable.</p>
        </div>
      </div>`;
    const sheet = this._open(html, { wide: true, name: 'settings' });
    const diff = sheet.querySelector('#set-diff');
    diff.onchange = () => { if (game.world) game.world.difficulty = diff.value; game.settings.difficulty = diff.value; game.saveSettings(); };
    sheet.querySelector('#set-lang').onchange = (e) => { game.settings.language = e.target.value; game.saveSettings(); this.toast(e.target.value === 'en' ? 'Language set to English.' : 'Localization stub loaded — strings fall back to English.', 'info'); };
    sheet.querySelector('#set-sens').oninput = (e) => { game.input.sensitivity = 0.0022 * Number(e.target.value); game.saveSettings(); };
    sheet.querySelector('#set-colorblind').onchange = (e) => { game.settings.colorblind = e.target.checked; game.applyAccessibility(); game.saveSettings(); };
    sheet.querySelector('#set-subtitles').onchange = (e) => { game.settings.subtitles = e.target.checked; game.saveSettings(); };
    sheet.querySelector('#set-autosave').onchange = (e) => { game.settings.autosave = e.target.checked; game.saveSettings(); };
    sheet.querySelectorAll('[data-vol]').forEach((el) => { el.oninput = () => { game.audio.setVolumes({ [el.dataset.vol]: Number(el.value) }); game.settings.volumes = game.audio.volumes; game.saveSettings(); }; });
    sheet.querySelectorAll('[data-rebind]').forEach((el) => {
      el.onclick = () => {
        el.textContent = 'Press a key…';
        const handler = (e) => {
          e.preventDefault();
          game.input.setBinding(el.dataset.rebind, e.code);
          el.textContent = e.code;
          game.saveSettings();
          window.removeEventListener('keydown', handler, true);
        };
        window.addEventListener('keydown', handler, true);
      };
    });
    sheet.querySelector('#set-save').onclick = () => { game.saveGame(); };
    sheet.querySelector('#set-load').onclick = () => { this.close(); game.loadGame(); };
    sheet.querySelector('#set-delete').onclick = () => { localStorage.removeItem('ga_save_meta'); indexedDB.deleteDatabase('golden_age'); this.toast('Save deleted.', 'warn'); };
  }
  openRetirement(confirm = false) {
    const game = this.game, w = game.world, p = w.player;
    if (confirm && !game.retirement) {
      const html = `<h1>Retire?</h1><p class="sub">You have sailed for ${Math.round(w.stats.playSeconds / 3600)} hours, won ${p.stats.duelsWon} duels and taken ${p.stats.shipsCaptured} prizes. The sea does not give a man a second youth. Are you ready to be a legend?</p>
        <div class="btn-row"><button class="btn primary" id="r-yes">Retire with honour</button><button class="btn ghost" id="r-no">Not yet</button></div>`;
      const sheet = this._open(html, { name: 'retire-confirm' });
      sheet.querySelector('#r-yes').onclick = () => { this.close(); game.retire(); };
      sheet.querySelector('#r-no').onclick = () => this.close();
      return;
    }
    const title = rankFor(p.fame);
    const legacy = game.buildLegacy();
    const hall = this.hallOfFame();
    const html = `
      <div class="title-screen" style="max-width:840px">
        <div class="crest">⚓</div>
        <h1>${esc(p.name)}</h1>
        <div class="tagline">${esc(title)} · Fame ${Math.round(p.fame)} / 126 · ${esc(w.clock.label)}</div>
        <p class="sub" style="text-align:left">${legacy.map((l) => `<br>· ${esc(l)}`).join('')}</p>
        <h3 style="margin-top:20px">The Hall of Fame</h3>
        <table><thead><tr><th>#</th><th>Captain</th><th>Fame</th><th>Retired</th></tr></thead><tbody>
          ${hall.slice(0, 10).map((h, i) => `<tr><td>${i + 1}</td><td>${esc(h.name)}${h.yours ? ' ★' : ''}</td><td>${h.fame}</td><td>${esc(h.year)}</td></tr>`).join('')}
        </tbody></table>
        <div class="btn-row" style="justify-content:center"><button class="btn primary" id="r-heir">Continue as your heir</button><button class="btn" id="r-menu">Main menu</button></div>
        <div class="title-foot">${p.family.filter((f) => f.rescued).length} of 4 family rescued · ${w.treasure.citiesFound.length} lost cities found · ${w.nemeses.filter((n) => n.defeated).length} nemeses defeated</div>
      </div>`;
    this._open(html, { wide: true, name: 'retirement' });
    const sheet = this.overlay.querySelector('.sheet');
    sheet.querySelector('#r-heir').onclick = () => { this.close(); game.startHeir(); };
    sheet.querySelector('#r-menu').onclick = () => { this.close(); game.toMainMenu(); };
  }
  hallOfFame() { try { return JSON.parse(localStorage.getItem('ga_hall') || '[]'); } catch { return []; } }
  openHallOfFame() {
    const hall = this.hallOfFame();
    const html = `<h1>Hall of Fame</h1><p class="sub">The captains history remembers — and the ones it invents.</p>
      <table><thead><tr><th>#</th><th>Captain</th><th>Fame</th><th>Title</th><th>Retired</th></tr></thead><tbody>
      ${hall.length ? hall.slice(0, 25).map((h, i) => `<tr><td>${i + 1}</td><td>${esc(h.name)}</td><td>${h.fame}</td><td>${esc(h.title)}</td><td>${esc(h.year)}</td></tr>`).join('') : '<tr><td colspan="5">No legends yet. The sea is waiting.</td></tr>'}
      </tbody></table>`;
    this._open(html, { wide: true, name: 'hall' });
  }
  // --------------------------------------------------------------- special HUDs
  showDuel(duel) {
    this.hideDuel();
    const el = document.createElement('div');
    el.className = 'duel-hud';
    el.innerHTML = STANCES.map((s) => `<div class="stance" data-stance="${s.id}">${s.icon}<small>${s.key}</small></div>`).join('');
    const hp = document.createElement('div');
    hp.className = 'hp-enemy';
    hp.innerHTML = `<div style="font-family:Georgia,serif;color:var(--gold);font-size:13px" id="duel-enemy">Enemy</div><div class="bar"><div class="fill" id="duel-enemy-hp" style="width:100%"></div></div><div style="font-size:10px;color:#b03a48;margin-top:3px" id="duel-telegraph">&nbsp;</div>`;
    const stam = document.createElement('div');
    stam.className = 'stamina';
    stam.innerHTML = '<div class="fill" id="duel-stamina" style="width:100%"></div>';
    document.getElementById('hud').append(el, hp, stam);
    this._duelEl = el; this._duelHp = hp; this._duelStam = stam;
    el.querySelectorAll('[data-stance]').forEach((s) => { s.onclick = () => this.game.duel?.stanceInput(s.dataset.stance); });
  }
  updateDuel(duel) {
    if (!this._duelEl) return;
    const e = document.getElementById('duel-enemy');
    if (e) e.textContent = `${duel.enemy.name} · ${Math.max(0, Math.round(duel.enemy.hp))}`;
    const hp = document.getElementById('duel-enemy-hp');
    if (hp) hp.style.width = `${Math.max(0, duel.enemy.hp / duel.enemy.maxHp) * 100}%`;
    const st = document.getElementById('duel-stamina');
    if (st) st.style.width = `${clamp(duel.player.stamina, 0, 100)}%`;
    const tel = document.getElementById('duel-telegraph');
    if (tel) { tel.textContent = duel.telegraph ? `INCOMING: ${duel.telegraph.stance.toUpperCase()} — match it to parry` : ' '; tel.style.color = duel.telegraph ? '#e0a44a' : '#8fa1ac'; }
    this._duelEl.querySelectorAll('[data-stance]').forEach((el) => el.classList.toggle('active', el.dataset.stance === (duel.player?.stance || '')));
  }
  hideDuel() {
    this._duelEl?.remove(); this._duelHp?.remove(); this._duelStam?.remove();
    this._duelEl = this._duelHp = this._duelStam = null;
  }
  flashStance(stance, kind) {
    const el = this._duelEl?.querySelector(`[data-stance="${stance}"]`);
    if (!el) return;
    el.style.background = kind === 'parry' ? 'rgba(127,199,140,.6)' : 'rgba(232,194,106,.6)';
    setTimeout(() => { el.style.background = ''; }, 180);
  }
  showDance(daughter) {
    this.hideDance();
    const el = document.createElement('div');
    el.className = 'dance-note';
    el.innerHTML = '<div class="dance-key" id="dance-left">←</div><div class="dance-key" id="dance-up">↑</div><div class="dance-key" id="dance-right">→</div><div class="dance-key" id="dance-down">↓</div>';
    document.getElementById('hud').appendChild(el);
    this._danceEl = el;
    this.toast(`Dance with ${daughter.name}: press the arrow keys on the beat.`, 'info', 'The Ballroom');
  }
  updateDance(dance) {
    if (!this._danceEl) return;
    const next = dance.notes.find((n) => !n.judged);
    for (const d of ['left', 'up', 'right', 'down']) {
      const el = this._danceEl.querySelector(`#dance-${d}`);
      if (el) el.classList.toggle('hit', !!next && next.dir === d);
    }
    this.prompt(`Combo ${dance.combo} · Score ${dance.score}`);
  }
  hideDance() { this._danceEl?.remove(); this._danceEl = null; this.prompt(''); }
  setStealth(suspicion, disguise) {
    if (!this._stealthEl) {
      this._stealthEl = document.createElement('div');
      this._stealthEl.className = 'stealth-meter panel';
      this._stealthEl.innerHTML = '<div style="font-size:9px;letter-spacing:.15em;color:var(--gold-dim)">SUSPICION</div><div class="bar" style="margin-top:4px"><div class="fill" id="susp-fill" style="width:0%;background:linear-gradient(90deg,#5f8a4c,#cf5b5b)"></div></div>';
      document.getElementById('hud').appendChild(this._stealthEl);
    }
    const fill = this._stealthEl.querySelector('#susp-fill');
    if (fill) fill.style.width = `${suspicion}%`;
  }
  hideStealth() { this._stealthEl?.remove(); this._stealthEl = null; }
  setBattle(b) {
    if (!this._battleEl) {
      this._battleEl = document.createElement('div');
      this._battleEl.className = 'panel';
      this._battleEl.style.cssText = 'position:absolute;left:50%;top:100px;transform:translateX(-50%);width:360px;font-size:11px';
      document.getElementById('hud').appendChild(this._battleEl);
    }
    const allies = b.squads.filter((s) => s.side === 'player' && s.hp > 0).reduce((a, s) => a + s.count, 0);
    const enemies = b.squads.filter((s) => s.side === 'enemy' && s.hp > 0).reduce((a, s) => a + s.count, 0);
    this._battleEl.innerHTML = `<div style="display:flex;justify-content:space-between;color:var(--gold)"><span>LAND BATTLE</span><span>Fort ${Math.round(b.fortHp)}/${b.fortMax}</span></div>
      <div style="display:flex;gap:12px;margin-top:4px"><span style="color:#8fb8d8">Marines ${allies}</span><span style="color:#e69a9a">Garrison ${enemies}</span></div>
      <div style="height:5px;background:rgba(255,255,255,.1);margin-top:5px"><div style="height:100%;width:${b.fortHp / b.fortMax * 100}%;background:#8f6a3c"></div></div>`;
  }
  setBoarding(ally, enemy, name) {
    if (!this._boardingEl) {
      this._boardingEl = document.createElement('div');
      this._boardingEl.className = 'panel';
      this._boardingEl.style.cssText = 'position:absolute;left:50%;top:100px;transform:translateX(-50%);width:360px;text-align:center';
      document.getElementById('hud').appendChild(this._boardingEl);
    }
    this._boardingEl.innerHTML = `<div style="font-family:Georgia,serif;color:var(--gold);font-size:13px">BOARDING ${esc(name)}</div>
      <div style="display:flex;justify-content:space-between;font-size:11px;margin-top:4px"><span style="color:#8fb8d8">Your crew ${Math.round(ally)}</span><span style="color:#e69a9a">Enemy ${Math.round(enemy)}</span></div>
      <div style="height:6px;background:rgba(255,255,255,.1);margin-top:4px;display:flex"><div style="height:100%;width:${ally / (ally + enemy + 1) * 100}%;background:#5a8aa8"></div><div style="height:100%;flex:1;background:#8c3a3a"></div></div>
      <div style="font-size:9px;color:#9aa9b2;margin-top:4px">SPACE — rally the boarders</div>`;
  }
  hideBoarding() { this._boardingEl?.remove(); this._boardingEl = null; }
  showChoices({ title, text, choices }) {
    this.game.dialogue.start({
      name: title,
      text,
      choices: choices.map((c) => ({ label: c.label, action: () => { this.game.dialogue.close(); c.action?.(); } })),
    });
  }
}
function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
