// In-world conversation UI with typewriter text, numbered choices and
// keyboard/gamepad selection. Also used for boarding outcomes and duels.
export class DialogueUI {
  constructor(game) {
    this.game = game;
    this.el = document.getElementById('dialogue');
    this.nameEl = null;
    this.textEl = null;
    this.choicesEl = null;
    this.visible = false;
    this.choices = [];
    this.fullText = '';
    this.shown = 0;
    this.typing = false;
    this.onEnd = null;
    this._build();
  }
  _build() {
    this.el.innerHTML = `
      <div class="dlg-wrap">
        <div class="dlg-name"><span id="dlg-speaker"></span><button class="dlg-close" id="dlg-close">✕</button></div>
        <div class="dlg-text" id="dlg-text"></div>
        <div class="dlg-choices" id="dlg-choices"></div>
      </div>`;
    this.nameEl = this.el.querySelector('#dlg-speaker');
    this.textEl = this.el.querySelector('#dlg-text');
    this.choicesEl = this.el.querySelector('#dlg-choices');
    this.el.querySelector('#dlg-close').onclick = () => this.close();
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el || e.target === this.textEl) this.advance();
    });
    window.addEventListener('keydown', (e) => {
      if (!this.visible) return;
      if (e.code === 'Space' || e.code === 'Enter') {
        if (this.typing) { e.preventDefault(); this.finishTyping(); }
      } else if (/^Digit[1-9]$/.test(e.code)) {
        const idx = Number(e.code.slice(5)) - 1;
        if (this.choices[idx]) { e.preventDefault(); this.pick(idx); }
      }
    });
  }
  start({ name = '', text = '', choices = [], onEnd = null }) {
    this.visible = true;
    this.el.classList.remove('hidden');
    this.nameEl.textContent = name;
    this.fullText = text;
    this.shown = 0;
    this.typing = true;
    this.textEl.textContent = '';
    this.choices = choices;
    this.onEnd = onEnd;
    this.renderChoices(choices, false);
    this._tick();
    this.game.input.releaseLock();
    this.game.inputEnabled = false;
    this.game.paused = false;
    this.game.ui?.prompt('');
  }
  renderChoices(choices, enabled) {
    this.choicesEl.innerHTML = '';
    for (let i = 0; i < choices.length; i++) {
      const c = choices[i];
      const btn = document.createElement('button');
      btn.className = 'dlg-choice';
      btn.innerHTML = `${i + 1}. ${c.label}${c.hint ? `<span class="hint">${c.hint}</span>` : ''}`;
      btn.style.opacity = enabled ? '1' : '0.45';
      btn.onclick = () => { if (enabled) this.pick(i); };
      this.choicesEl.appendChild(btn);
    }
  }
  _tick() {
    if (!this.typing) return;
    if (this.shown < this.fullText.length) {
      this.shown += 2;
      this.textEl.textContent = this.fullText.slice(0, this.shown);
      setTimeout(() => this._tick(), 12);
    } else {
      this.finishTyping();
    }
  }
  finishTyping() {
    this.typing = false;
    this.shown = this.fullText.length;
    this.textEl.textContent = this.fullText;
    this.renderChoices(this.choices, true);
  }
  pick(i) {
    const c = this.choices[i];
    if (!c) return;
    c.action?.();
    if (c.keepOpen) {
      // next dialogue is started by the action
    }
  }
  close() {
    this.visible = false;
    this.el.classList.add('hidden');
    this.game.inputEnabled = true;
    this.onEnd?.();
    this.onEnd = null;
  }
  advance() {
    if (this.typing) this.finishTyping();
    else if (!this.choices.length) this.close();
  }
}
