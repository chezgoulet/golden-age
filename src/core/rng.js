// Deterministic pseudo-random utilities. Every simulation stream is seeded so
// saves, replays and tests are reproducible.

export function hashString(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return (h ^ (h >>> 16)) >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class RNG {
  constructor(seed = 1, stream = 'main') {
    this.seed = typeof seed === 'string' ? hashString(seed) : seed >>> 0;
    this.stream = stream;
    this.state = (this.seed ^ hashString(stream)) >>> 0;
    this._rng = mulberry32(this.state);
  }
  next() { return this._rng(); }
  int(min, max) { return Math.floor(this.next() * (max - min + 1)) + min; }
  float(min = 0, max = 1) { return this.next() * (max - min) + min; }
  bool(p = 0.5) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  weighted(entries, weightOf = (e) => e.weight ?? 1) {
    const total = entries.reduce((s, e) => s + weightOf(e), 0);
    let r = this.next() * total;
    for (const e of entries) { r -= weightOf(e); if (r <= 0) return e; }
    return entries[entries.length - 1];
  }
  shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  // Box–Muller
  gauss(mean = 0, sd = 1) {
    const u = Math.max(1e-9, this.next()), v = this.next();
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  fork(stream) { return new RNG(this.seed, `${this.stream}:${stream}`); }
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (v - a) / (b - a);
export const smoothstep = (t) => t * t * (3 - 2 * t);
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
export const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
export const fmt = (n) => Math.round(n).toLocaleString('en-US');
export const roman = (n) => ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n] || String(n);
