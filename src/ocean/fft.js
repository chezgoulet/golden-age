// Phillips-spectrum ocean and a CPU inverse FFT used for buoyancy sampling.
// The renderer runs the same math on the GPU (see ocean.js); this module keeps
// the physics authoritative and testable headlessly.
import { RNG, mulberry32 } from '../core/rng.js';

export class OceanFFT {
  constructor({ N = 64, size = 90, windSpeed = 12, windDir = 0.6, seed = 1, amplitude = 1.0 } = {}) {
    this.N = N;
    this.size = size; // metres covered by the patch
    this.windSpeed = windSpeed;
    this.windDir = windDir;
    this.amplitude = amplitude;
    this.seed = seed;
    this.h0 = new Float64Array(N * N * 2);
    this.h0conj = new Float64Array(N * N * 2);
    this.omega = new Float64Array(N * N);
    this.field = new Float64Array(N * N);
    this._initSpectrum();
    this.time = 0;
    this._lastUpdate = -1;
  }
  _initSpectrum() {
    const N = this.N;
    const rng = new RNG(this.seed, 'ocean');
    const g = 9.81;
    const L = (this.windSpeed * this.windSpeed) / g; // largest wave
    const l = 0.08 * L * 0.3;
    const A = 1.4e-4 * this.amplitude;
    const wind = { x: Math.cos(this.windDir), y: Math.sin(this.windDir) };
    for (let my = 0; my < N; my++) {
      for (let mx = 0; mx < N; mx++) {
        const kx = (mx - N / 2) * (2 * Math.PI) / this.size;
        const ky = (my - N / 2) * (2 * Math.PI) / this.size;
        const k2 = kx * kx + ky * ky;
        const k = Math.sqrt(k2);
        if (k < 1e-8) continue;
        const kd = kx * wind.x + ky * wind.y;
        let P = A * (Math.exp(-1 / (k * L) ** 2) / (k ** 4)) * (kd * kd / (k * k)) * Math.exp(-k * k * l * l);
        P *= Math.exp(-k2 * 0.35 * 0.35);
        const std = Math.sqrt(Math.max(0, P) * 0.5);
        const i = (my * N + mx) * 2;
        const h0r = rng.gauss(0, std), h0i = rng.gauss(0, std);
        this.h0[i] = h0r; this.h0[i + 1] = h0i;
        this.omega[my * N + mx] = Math.sqrt(g * k);
      }
    }
    // Conjugate spectrum: h0(-k) for the counter-propagating wave
    for (let my = 0; my < N; my++) {
      for (let mx = 0; mx < N; mx++) {
        const imx = (N - mx) % N, imy = (N - my) % N;
        const src = (imy * N + imx) * 2, dst = (my * N + mx) * 2;
        this.h0conj[dst] = this.h0[src];
        this.h0conj[dst + 1] = -this.h0[src + 1];
      }
    }
  }
  _fft1d(re, im, stride, offset, n, inverse) {
    // Bit reversal
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        let ti = offset + i * stride, tj = offset + j * stride;
        let tr = re[ti]; re[ti] = re[tj]; re[tj] = tr;
        tr = im[ti]; im[ti] = im[tj]; im[tj] = tr;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (inverse ? 2 : -2) * Math.PI / len;
      const wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let j = 0; j < len / 2; j++) {
          const a = offset + (i + j) * stride, b = offset + (i + j + len / 2) * stride;
          const xr = re[b] * cr - im[b] * ci;
          const xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
          const ncr = cr * wr - ci * wi;
          ci = cr * wi + ci * wr; cr = ncr;
        }
      }
    }
  }
  update(t) {
    this.time = t;
    const N = this.N;
    const re = new Float64Array(N * N), im = new Float64Array(N * N);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = (y * N + x) * 2;
        const w = this.omega[y * N + x];
        const c = Math.cos(w * t), s = Math.sin(w * t);
        const ar = this.h0[i], ai = this.h0[i + 1];
        const br = this.h0conj[i], bi = this.h0conj[i + 1];
        // h(k,t) = h0(k)e^{iwt} + conj(h0(-k))e^{-iwt}
        re[y * N + x] = ar * c - ai * s + br * c + bi * s;
        im[y * N + x] = ar * s + ai * c - br * s + bi * c;
      }
    }
    // Inverse 2D FFT
    for (let y = 0; y < N; y++) this._fft1d(re, im, 1, y * N, N, true);
    for (let x = 0; x < N; x++) this._fft1d(re, im, N, x, N, true);
    const norm = 1 / (N * N);
    for (let i = 0; i < N * N; i++) this.field[i] = re[i] * norm * 150.0 * this.amplitude;
    this._lastUpdate = t;
  }
  /** Sample world-space height in metres. Patch tiles infinitely. */
  heightAt(x, z) {
    const N = this.N;
    const u = ((x / this.size) % 1 + 1) % 1;
    const v = ((z / this.size) % 1 + 1) % 1;
    const fx = u * N, fz = v * N;
    const x0 = Math.floor(fx) % N, z0 = Math.floor(fz) % N;
    const x1 = (x0 + 1) % N, z1 = (z0 + 1) % N;
    const tx = fx - Math.floor(fx), tz = fz - Math.floor(fz);
    const a = this.field[z0 * N + x0], b = this.field[z0 * N + x1];
    const c = this.field[z1 * N + x0], d = this.field[z1 * N + x1];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  }
  /** Height gradient for normals/slope. */
  slopeAt(x, z) {
    const e = this.size / this.N;
    return {
      dx: (this.heightAt(x + e, z) - this.heightAt(x - e, z)) / (2 * e),
      dz: (this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e),
    };
  }
  /** CPU mirror of the render texture, for tests and water-particle heights. */
  getStats() {
    let min = Infinity, max = -Infinity, sum = 0;
    for (const h of this.field) { if (h < min) min = h; if (h > max) max = h; sum += h; }
    return { min, max, mean: sum / this.field.length, N: this.N };
  }
}

// Shared GLSL: Phillips spectrum + complex inverse FFT butterfly helpers.
export const GLSL_SPECTRUM = /* glsl */`
#define PI 3.14159265359
uniform float uTime;
uniform float uWindSpeed;
uniform float uWindDir;
uniform float uPatchSize;
uniform float uAmplitude;
uniform float uSeed;

vec2 gauss2(vec2 uv){
  float a = fract(sin(dot(uv, vec2(12.9898,78.233)) + uSeed) * 43758.5453);
  float b = fract(sin(dot(uv, vec2(39.3467,11.135)) + uSeed*1.7) * 24634.6345);
  return vec2(a,b) * 2.0 - 1.0;
}
vec2 spectrum(vec2 k){
  float ks = length(k);
  if(ks < 1e-6) return vec2(0.0);
  float L = uWindSpeed*uWindSpeed/9.81;
  float l = 0.03;
  vec2 w = vec2(cos(uWindDir), sin(uWindDir));
  float kd = dot(normalize(k), w);
  float P = exp(-1.0/(ks*L*ks*L))/(pow(ks,4.0)) * kd*kd * exp(-ks*ks*l*l);
  P *= uAmplitude;
  vec2 g = gauss2(k);
  return g * sqrt(max(P,0.0)*0.5);
}
`;

export const GLSL_FFT = /* glsl */`
vec2 cmul(vec2 a, vec2 b){ return vec2(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }
vec2 cexp_i(float a){ return vec2(cos(a), sin(a)); }
`;
