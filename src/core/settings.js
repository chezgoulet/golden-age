// Player settings: difficulty, accessibility, audio, locale and remappable
// controls. Persisted locally; deliberately separate from save games.
import { DEFAULT_BINDINGS } from './input.js';

const KEY = 'golden-age:settings:v1';

export const DEFAULT_SETTINGS = {
  difficulty: 'normal',
  locale: 'en',
  subtitles: true,
  captions: true,
  colorblind: 'off',        // off | protan | deutan | tritan
  screenReader: false,
  reduceMotion: false,
  musicVolume: 0.55,
  sfxVolume: 0.8,
  ambientVolume: 0.5,
  sensitivity: 0.0022,
  invertY: false,
  showTutorial: true,
  showFps: false,
  quality: 'auto',          // auto | low | medium | high
  bindings: structuredClone(DEFAULT_BINDINGS),
};

export class Settings {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.data = structuredClone(DEFAULT_SETTINGS);
    this.load();
  }
  load() {
    try {
      const raw = this.storage?.getItem(KEY);
      if (raw) this.data = mergeDeep(structuredClone(DEFAULT_SETTINGS), JSON.parse(raw));
    } catch (err) {
      console.warn('[settings] load failed', err);
    }
    return this.data;
  }
  save() {
    try { this.storage?.setItem(KEY, JSON.stringify(this.data)); } catch (err) { console.warn('[settings] save failed', err); }
  }
  set(key, value) {
    this.data[key] = value;
    this.save();
    if (key === 'colorblind' || key === 'reduceMotion' || key === 'screenReader') this.applyAccessibility();
    return value;
  }
  applyAccessibility(doc = globalThis.document) {
    if (!doc?.documentElement) return;
    const root = doc.documentElement;
    root.dataset.colorblind = this.data.colorblind;
    root.dataset.reduceMotion = String(this.data.reduceMotion);
    root.dataset.screenReader = String(this.data.screenReader);
  }
}

function mergeDeep(base, patch) {
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) {
      mergeDeep(base[k], v);
    } else base[k] = v;
  }
  return base;
}
