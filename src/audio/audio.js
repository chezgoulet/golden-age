// Procedural adaptive score and spatial SFX using WebAudio. No audio files:
// shanty motifs, brass swells, drums, wind, rain and cannon fire are synthesized.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.ambientGain = null;
    this.mood = 'menu';
    this.enabled = true;
    this.volumes = { master: 0.7, music: 0.45, sfx: 0.8, ambient: 0.5 };
    this.step = 0;
    this.nextNoteTime = 0;
    this.tempo = 96;
    this.started = false;
    this._timer = null;
    this._storm = 0;
    this._windNode = null;
  }
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volumes.master;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = this.volumes.music; this.musicGain.connect(this.master);
    this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = this.volumes.sfx; this.sfxGain.connect(this.master);
    this.ambientGain = this.ctx.createGain(); this.ambientGain.gain.value = this.volumes.ambient; this.ambientGain.connect(this.master);
    this._initAmbient();
    this.started = true;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this._timer = setInterval(() => this._schedule(), 90);
  }
  resume() { if (this.ctx?.state === 'suspended') this.ctx.resume(); }
  setVolumes(v) {
    Object.assign(this.volumes, v);
    if (!this.ctx) return;
    this.master.gain.value = this.volumes.master;
    this.musicGain.gain.value = this.volumes.music;
    this.sfxGain.gain.value = this.volumes.sfx;
    this.ambientGain.gain.value = this.volumes.ambient;
  }
  _initAmbient() {
    // Ocean/wind bed: filtered noise
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * 0.35;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer; src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 480;
    const gain = this.ctx.createGain(); gain.gain.value = 0.11;
    src.connect(filter).connect(gain).connect(this.ambientGain);
    src.start();
    this._windNode = { filter, gain, src };
  }
  setMood(mood) {
    if (mood === this.mood) return;
    this.mood = mood;
    this.tempo = mood === 'combat' ? 132 : mood === 'dance' ? 108 : mood === 'port' ? 88 : mood === 'menu' ? 72 : 96;
    this.step = 0;
  }
  setStorm(v) { this._storm = v; }
  _schedule() {
    if (!this.ctx || !this.enabled) return;
    const lookahead = 0.25;
    while (this.nextNoteTime < this.ctx.currentTime + lookahead) {
      this._playStep(this.step, this.nextNoteTime);
      this.nextNoteTime += 60 / this.tempo / 2;
      this.step = (this.step + 1) % 32;
    }
    if (this._windNode) {
      this._windNode.filter.frequency.value = 300 + this._storm * 900;
      this._windNode.gain.gain.value = 0.05 + this._storm * 0.16;
    }
  }
  _playStep(step, when) {
    const scale = [0, 2, 3, 5, 7, 8, 10]; // natural minor
    const root = this.mood === 'combat' ? 55 : 73.42; // A1 / D2
    const patterns = {
      menu: [0, 3, 4, 2, 0, 3, 5, 4],
      sea: [0, 2, 4, 5, 4, 2, 3, 0],
      port: [0, 2, 4, 2, 5, 4, 2, 7],
      combat: [0, 0, 3, 0, 5, 3, 0, 6],
      dance: [0, 2, 4, 7, 4, 2, 5, 4],
      storm: [0, 1, 3, 5, 3, 1, 6, 4],
      lost: [0, 3, 1, 4, 2, 5, 3, 6],
    };
    const pat = patterns[this.mood] || patterns.sea;
    const idx = pat[step % 8];
    if (step % 2 === 0) {
      const freq = root * Math.pow(2, scale[idx % 7] / 12) * (step % 8 === 0 ? 1 : 1);
      this._pluck(freq, when, 1.1, 0.12, this.musicGain);
      if (step % 4 === 0) this._pluck(root / 2, when, 1.8, 0.1, this.musicGain);
    }
    if (this.mood === 'combat' || this.mood === 'sea' || this.mood === 'storm') {
      if (step % 4 === 0) this._drum(when, 0.6);
      if (step % 8 === 4) this._drum(when, 0.35, 140);
    }
    if (this.mood === 'dance' && step % 4 === 2) this._pluck(root * 2, when, 0.4, 0.06, this.musicGain);
    if (this.mood === 'port' && step % 8 === 7) this._pluck(root * 3, when, 0.5, 0.05, this.musicGain);
  }
  _pluck(freq, when, dur, gain, dest) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(gain, when + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g).connect(dest || this.sfxGain);
    o.start(when); o.stop(when + dur + 0.05);
    // second harmonic for body
    const o2 = ctx.createOscillator(); const g2 = ctx.createGain();
    o2.type = 'sine'; o2.frequency.value = freq * 2.01;
    g2.gain.setValueAtTime(0, when); g2.gain.linearRampToValueAtTime(gain * 0.25, when + 0.02);
    g2.gain.exponentialRampToValueAtTime(0.0001, when + dur * 0.8);
    o2.connect(g2).connect(dest || this.sfxGain); o2.start(when); o2.stop(when + dur);
  }
  _drum(when, gain, freq = 80) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.setValueAtTime(freq, when);
    o.frequency.exponentialRampToValueAtTime(38, when + 0.18);
    g.gain.setValueAtTime(gain, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.25);
    o.connect(g).connect(this.musicGain);
    o.start(when); o.stop(when + 0.3);
  }
  play(name, opts = {}) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const when = ctx.currentTime + (opts.delay || 0);
    const vol = opts.volume ?? 0.7;
    const dest = this.sfxGain;
    switch (name) {
      case 'broadside': {
        for (let i = 0; i < 4; i++) this._cannon(when + i * 0.06, vol * (0.8 - i * 0.12));
        break;
      }
      case 'enemyfire': this._cannon(when, vol * 0.5); break;
      case 'cannon': this._cannon(when, vol); break;
      case 'hit': this._noise(when, 0.25, 1200, vol * 0.4); this._drum(when, 0.4, 60); break;
      case 'hit_flesh': this._noise(when, 0.18, 500, vol * 0.5); break;
      case 'sink': this._noise(when, 1.6, 300, vol * 0.5, 'lowpass'); break;
      case 'splash': this._noise(when, 0.4, 1800, vol * 0.4); break;
      case 'clang': this._metal(when, 1400, vol); break;
      case 'blocked': this._metal(when, 900, vol * 0.8); break;
      case 'parry': this._metal(when, 1800, vol); break;
      case 'whoosh': this._noise(when, 0.25, 900, vol * 0.25, 'bandpass'); break;
      case 'pistol': this._cannon(when, vol * 0.7); this._noise(when, 0.15, 3000, vol * 0.3); break;
      case 'kick': this._drum(when, 0.5, 90); break;
      case 'coin': this._metal(when, 2600, vol * 0.5); setTimeout(() => this._metal(ctx.currentTime, 3200, vol * 0.4), 80); break;
      case 'quest_complete': [0, 4, 7, 12].forEach((semi, i) => this._pluck(440 * Math.pow(2, semi / 12), when + i * 0.11, 0.7, 0.14, dest)); break;
      case 'fame': [0, 7, 12].forEach((semi, i) => this._pluck(520 * Math.pow(2, semi / 12), when + i * 0.08, 0.6, 0.1, dest)); break;
      case 'victory': [0, 4, 7, 12, 7, 12].forEach((semi, i) => this._pluck(330 * Math.pow(2, semi / 12), when + i * 0.16, 1.1, 0.16, dest)); break;
      case 'defeat': [0, -3, -7, -12].forEach((semi, i) => this._pluck(220 * Math.pow(2, semi / 12), when + i * 0.3, 1.4, 0.13, dest)); break;
      case 'dance_start': [0, 4, 7].forEach((semi, i) => this._pluck(392 * Math.pow(2, semi / 12), when + i * 0.1, 0.9, 0.12, dest)); break;
      case 'dance_hit': this._pluck(660, when, 0.15, 0.12, dest); break;
      case 'dance_miss': this._pluck(220, when, 0.2, 0.1, dest); break;
      case 'die': this._noise(when, 0.6, 300, vol * 0.4); break;
      case 'duel_start': this._metal(when, 1200, 0.8); break;
      case 'boarding': this._drum(when, 0.7); this._drum(when + 0.2, 0.5); break;
      case 'takedown': this._noise(when, 0.2, 600, 0.4); break;
      case 'lightning': this._cannon(when, vol * 0.8); break;
      default: this._pluck(440, when, 0.3, 0.08, dest);
    }
  }
  _cannon(when, vol) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(120, when); o.frequency.exponentialRampToValueAtTime(28, when + 0.5);
    g.gain.setValueAtTime(vol, when); g.gain.exponentialRampToValueAtTime(0.001, when + 0.7);
    o.connect(g).connect(this.sfxGain); o.start(when); o.stop(when + 0.8);
    this._noise(when, 0.6, 800, vol * 0.8);
  }
  _noise(when, dur, freq, vol, type = 'lowpass') {
    const ctx = this.ctx;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    const src = ctx.createBufferSource(); src.buffer = buffer;
    const filter = ctx.createBiquadFilter(); filter.type = type; filter.frequency.value = freq;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, when); g.gain.exponentialRampToValueAtTime(0.001, when + dur);
    src.connect(filter).connect(g).connect(this.sfxGain);
    src.start(when);
  }
  _metal(when, freq, vol) {
    const ctx = this.ctx;
    for (const [f, gv] of [[freq, 1], [freq * 1.51, 0.5], [freq * 2.73, 0.25]]) {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(vol * gv * 0.2, when + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.5);
      o.connect(g).connect(this.sfxGain); o.start(when); o.stop(when + 0.55);
    }
  }
  setEnabled(v) { this.enabled = v; if (this.master) this.master.gain.value = v ? this.volumes.master : 0; }
}
