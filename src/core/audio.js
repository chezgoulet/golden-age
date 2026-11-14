// Adaptive WebAudio score and spatial sound effects, synthesised at runtime so
// the game ships with no audio assets. Music is a mode-driven sequencer
// (sail / port / combat / dance / storm / tense / retire) that layers
// instruments as intensity rises. SFX are positional PannerNodes attached to
// ships, guns and crowds.
import { RNG } from './rng.js';

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

const MODES = {
  title: { root: 50, scale: [0, 3, 5, 7, 10], bpm: 62, layers: ['pad', 'harp'], mood: 'Dorian' },
  sail: { root: 50, scale: [0, 2, 3, 7, 9], bpm: 76, layers: ['pad', 'harp', 'shanty'], mood: 'Minor pentatonic' },
  port: { root: 55, scale: [0, 2, 4, 7, 9], bpm: 92, layers: ['harp', 'fiddle', 'pad'], mood: 'Major pentatonic' },
  combat: { root: 45, scale: [0, 1, 3, 5, 7], bpm: 132, layers: ['drums', 'brass', 'pad'], mood: 'Phrygian' },
  dance: { root: 57, scale: [0, 2, 4, 5, 7, 9, 11], bpm: 108, layers: ['harpsichord', 'fiddle', 'bass'], mood: 'Baroque' },
  storm: { root: 43, scale: [0, 1, 5, 6, 8], bpm: 58, layers: ['pad', 'drums'], mood: 'Locrian' },
  tense: { root: 48, scale: [0, 1, 4, 6, 7], bpm: 68, layers: ['pad', 'bass'], mood: 'Hungarian minor' },
  retire: { root: 52, scale: [0, 2, 4, 7, 11], bpm: 54, layers: ['pad', 'harp', 'fiddle'], mood: 'Lydian' },
};

// A short sea-shanty motif (scale degrees) used by the sail layer.
const SHANTY = [0, 2, 4, 2, 0, -3, 0, 2, 4, 7, 4, 2, 0, 2, 0, -3];
const DANCE_MELODY = [0, 2, 4, 7, 4, 2, 5, 4, 2, 0, 2, 4, 9, 7, 4, 2];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.mode = 'title';
    this.intensity = 0.3;
    this.muted = false;
    this.volumes = { music: 0.55, sfx: 0.8, ambient: 0.5 };
    this.rng = new RNG('audio');
    this.listeners = null;
    this._tempoClock = 0;
    this._beat = 0;
    this._ambient = null;
    this._listener = { x: 0, y: 0, z: 0 };
  }
  async start() {
    if (this.started) return;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC({ latencyHint: 'interactive' });
    await this.ctx.resume?.();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.master.connect(this.ctx.destination);
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = this.volumes.music;
    this.musicBus.connect(this.master);
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = this.volumes.sfx;
    this.sfxBus.connect(this.master);
    this.ambientBus = this.ctx.createGain();
    this.ambientBus.gain.value = this.volumes.ambient;
    this.ambientBus.connect(this.master);
    this.noise = this._makeNoise();
    this.started = true;
    this._startAmbient();
    this._schedule();
  }
  _makeNoise() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = this.rng.float(-1, 1);
    return buf;
  }
  setVolumes(v = {}) {
    Object.assign(this.volumes, v);
    if (!this.started) return;
    this.musicBus.gain.value = this.volumes.music;
    this.sfxBus.gain.value = this.volumes.sfx;
    this.ambientBus.gain.value = this.volumes.ambient;
  }
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 1;
  }
  setMode(mode, intensity = 0.35) {
    if (!MODES[mode]) return;
    if (this.mode !== mode) this._beat = 0;
    this.mode = mode;
    this.intensity = Math.max(0, Math.min(1, intensity));
  }
  setListener(pos, forward) {
    if (!this.started) return;
    const l = this.ctx.listener;
    this._listener = { ...pos };
    if (l.positionX) {
      l.positionX.value = pos.x; l.positionY.value = pos.y; l.positionZ.value = pos.z;
      if (forward) {
        l.forwardX.value = forward.x; l.forwardY.value = forward.y; l.forwardZ.value = forward.z;
        l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
      }
    } else if (l.setPosition) {
      l.setPosition(pos.x, pos.y, pos.z);
      if (forward) l.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);
    }
  }
  _startAmbient() {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noise; src.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 500;
    const gain = c.createGain(); gain.gain.value = 0.12;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.08;
    const lfoGain = c.createGain(); lfoGain.gain.value = 0.05;
    lfo.connect(lfoGain).connect(gain.gain);
    src.connect(filter).connect(gain).connect(this.ambientBus);
    src.start(); lfo.start();
    this._ambient = { src, filter, gain };
  }
  setWeatherAmbient({ wind = 8, storm = 0 } = {}) {
    if (!this._ambient) return;
    const t = this.ctx.currentTime;
    this._ambient.filter.frequency.setTargetAtTime(300 + wind * 30 + storm * 900, t, 1.5);
    this._ambient.gain.gain.setTargetAtTime(0.05 + storm * 0.22, t, 2);
  }
  _schedule() {
    if (!this.started) return;
    const tick = () => {
      if (this.started) {
        this._beatClock();
        this._timer = setTimeout(tick, 60);
      }
    };
    tick();
  }
  _beatClock() {
    const mode = MODES[this.mode];
    const spb = 60 / mode.bpm;
    this._tempoClock += 0.06;
    while (this._tempoClock >= spb) {
      this._tempoClock -= spb;
      this._beat++;
      this._playBeat(mode, this._beat);
    }
  }
  _playBeat(mode, beat) {
    const bar = Math.floor(beat / 4) % 8;
    const layers = mode.layers;
    if (layers.includes('pad') && beat % 8 === 0) {
      const chord = [0, 3, 7][bar % 3];
      this._pad(mode.root + chord, mode.scale, 4.5);
    }
    if (layers.includes('bass') && beat % 2 === 0) {
      this._pluck(mode.root - 12 + mode.scale[bar % mode.scale.length], 0.45, 'triangle', 0.08);
    }
    if (layers.includes('harp') && beat % 2 === 0) {
      const deg = mode.scale[(beat * 3 + bar) % mode.scale.length];
      this._pluck(mode.root + deg + 12, 0.7, 'sine', 0.05);
    }
    if (layers.includes('shanty') && this.intensity > 0.25) {
      const step = SHANTY[beat % SHANTY.length];
      this._pluck(mode.root + step + 12, 0.6, 'triangle', 0.06);
    }
    if (layers.includes('fiddle') && beat % 4 === 1) {
      const step = mode.scale[(beat + bar) % mode.scale.length];
      this._bowed(mode.root + step + 12, 1.4, 0.045);
    }
    if (layers.includes('harpsichord') && beat % 1 === 0) {
      const m = DANCE_MELODY[beat % DANCE_MELODY.length];
      this._pluck(mode.root + m + 12, 0.24, 'square', 0.028);
    }
    if (layers.includes('brass') && beat % 4 === 0) {
      this._brass(mode.root + mode.scale[bar % mode.scale.length], 0.7, 0.05);
    }
    if (layers.includes('drums')) {
      if (beat % 4 === 0) this._kick(0.22);
      if (beat % 4 === 2) this._snare(0.08);
      if (this.intensity > 0.6 && beat % 2 === 1) this._snare(0.04);
    }
  }
  _env(node, gain, attack = 0.01, decay = 0.6) {
    const t = this.ctx.currentTime;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    node.connect(g).connect(this.musicBus);
    node.start(t); node.stop(t + decay + 0.05);
  }
  _envGain(gain, attack, decay) {
    const t = this.ctx.currentTime;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    g.connect(this.musicBus);
    return g;
  }
  _pluck(freq, dur, type = 'sine', gain = 0.06) {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.value = NOTE(freq);
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2600;
    const g = this._envGain(gain, 0.005, dur);
    o.connect(f).connect(g);
    o.start(t); o.stop(t + dur + 0.05);
  }
  _pad(freq, scale, dur) {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    const g = this._envGain(0.035, 1.2, dur);
    for (const semis of [0, 7, 12]) {
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = NOTE(freq + semis);
      o.detune.value = this.rng.float(-6, 6);
      const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
      o.connect(f).connect(g); o.start(t); o.stop(t + dur + 0.1);
    }
  }
  _bowed(freq, dur, gain) {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth'; o.frequency.value = NOTE(freq);
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 5.2;
    const lg = this.ctx.createGain(); lg.gain.value = 4;
    lfo.connect(lg).connect(o.detune); lfo.start(t); lfo.stop(t + dur + 0.05);
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1200; f.Q.value = 2;
    const g = this._envGain(gain, 0.12, dur);
    o.connect(f).connect(g);
    o.start(t); o.stop(t + dur + 0.05);
  }
  _brass(freq, dur, gain) {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth'; o.frequency.value = NOTE(freq);
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(400, t);
    f.frequency.exponentialRampToValueAtTime(1800, t + 0.15);
    const g = this._envGain(gain, 0.02, dur);
    o.connect(f).connect(g);
    o.start(t); o.stop(t + dur + 0.05);
  }
  _kick(gain) {
    if (!this.started) return;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, this.ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(42, this.ctx.currentTime + 0.18);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.25);
    o.connect(g).connect(this.musicBus); o.start(); o.stop(this.ctx.currentTime + 0.26);
  }
  _snare(gain) {
    if (!this.started) return;
    const src = this.ctx.createBufferSource(); src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1200;
    const g = this.ctx.createGain();
    const t = this.ctx.currentTime;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    src.connect(f).connect(g).connect(this.musicBus);
    src.start(t); src.stop(t + 0.2);
  }
  // ---- SFX ----
  _noiseBurst({ dur = 0.25, freq = 800, q = 1, type = 'bandpass', gain = 0.3, pos = null, sweep = null } = {}) {
    if (!this.started) return;
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, c.currentTime + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    let out = g;
    if (pos) {
      const p = c.createPanner();
      p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 20;
      p.maxDistance = 3000; p.rolloffFactor = 1.2;
      setPannerPos(p, pos, c.currentTime);
      out = g.connect(p).connect ? p : p;
      p.connect(this.sfxBus);
    } else g.connect(this.sfxBus);
    src.connect(f).connect(g);
    src.start(); src.stop(c.currentTime + dur + 0.05);
  }
  _tone({ freq = 440, dur = 0.15, type = 'sine', gain = 0.2, slide = null, pos = null } = {}) {
    if (!this.started) return;
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, c.currentTime + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    let out = g;
    if (pos) {
      const p = c.createPanner();
      p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 25; p.rolloffFactor = 1.1;
      setPannerPos(p, pos, c.currentTime);
      p.connect(this.sfxBus); out = p;
    } else g.connect(this.sfxBus);
    o.connect(g); o.start(); o.stop(c.currentTime + dur + 0.05);
  }
  sfx(name, opts = {}) {
    if (!this.started) return;
    switch (name) {
      case 'cannon':
        this._noiseBurst({ dur: 0.9, freq: 180, sweep: 60, gain: 0.55, pos: opts.pos });
        this._tone({ freq: 90, slide: 30, dur: 0.5, type: 'sine', gain: 0.35 });
        break;
      case 'splash': this._noiseBurst({ dur: 0.5, freq: 900, sweep: 300, gain: 0.18, pos: opts.pos }); break;
      case 'sword': this._tone({ freq: 1800, slide: 1200, dur: 0.09, type: 'square', gain: 0.12 }); break;
      case 'clash':
        this._tone({ freq: 2400, dur: 0.14, type: 'triangle', gain: 0.16 });
        this._noiseBurst({ dur: 0.1, freq: 3800, q: 4, gain: 0.1 });
        break;
      case 'hit': this._noiseBurst({ dur: 0.18, freq: 300, sweep: 100, gain: 0.3 }); break;
      case 'coin': this._tone({ freq: 1320, dur: 0.1, type: 'triangle', gain: 0.14 }); setTimeout(() => this._tone({ freq: 1760, dur: 0.12, type: 'triangle', gain: 0.1 }), 60); break;
      case 'ui': this._tone({ freq: 660, dur: 0.05, type: 'sine', gain: 0.06 }); break;
      case 'error': this._tone({ freq: 180, dur: 0.2, type: 'sawtooth', gain: 0.1 }); break;
      case 'ding': this._tone({ freq: 880, dur: 0.4, type: 'sine', gain: 0.12 }); break;
      case 'bell': this._tone({ freq: 523, dur: 1.6, type: 'sine', gain: 0.16 }); setTimeout(() => this._tone({ freq: 784, dur: 1.4, type: 'sine', gain: 0.1 }), 200); break;
      case 'thunder':
        this._noiseBurst({ dur: 2.4, freq: 90, sweep: 40, gain: 0.45 });
        this._tone({ freq: 55, slide: 28, dur: 2.0, type: 'sine', gain: 0.3 });
        break;
      case 'wind': this._noiseBurst({ dur: 1.5, freq: 600, sweep: 1200, gain: 0.1 }); break;
      case 'chain': this._noiseBurst({ dur: 0.35, freq: 2600, q: 3, gain: 0.14 }); break;
      case 'board': this._noiseBurst({ dur: 0.6, freq: 400, gain: 0.3 }); this._tone({ freq: 130, slide: 60, dur: 0.4, gain: 0.2 }); break;
      case 'dance': this._tone({ freq: NOTE(72), dur: 0.3, type: 'triangle', gain: 0.1 }); break;
      case 'miss': this._tone({ freq: 220, dur: 0.25, type: 'sawtooth', gain: 0.08 }); break;
      case 'discover':
        [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this._tone({ freq: f, dur: 0.6, type: 'sine', gain: 0.12 }), i * 110));
        break;
      case 'treasure': this._tone({ freq: 1047, dur: 0.8, type: 'triangle', gain: 0.16 }); break;
      case 'sail': this._noiseBurst({ dur: 0.7, freq: 500, sweep: 900, gain: 0.08 }); break;
      case 'gull': this._tone({ freq: 1500, slide: 800, dur: 0.3, type: 'sine', gain: 0.05 }); break;
      default: break;
    }
  }
}

function setPannerPos(p, pos, t) {
  if (p.positionX) {
    p.positionX.setValueAtTime(pos.x, t);
    p.positionY.setValueAtTime(pos.y, t);
    p.positionZ.setValueAtTime(pos.z, t);
  } else if (p.setPosition) p.setPosition(pos.x, pos.y, pos.z);
}
