// FFT ocean. A Phillips-spectrum height field is evolved and inverse-
// transformed on the CPU each frame (64x64), uploaded as a data texture, and
// displaced on the GPU with multi-LOD meshes, foam, caustics, sun glitter and
// shoreline surf. Buoyancy samples the same height field, so physics and
// visuals agree exactly.
//
// When the renderer is WebGPU the spectrum step can be dispatched to a compute
// shader (see oceanCompute.js); the CPU path remains the reference and fallback.
import {
  MeshBuilder, ShaderMaterial, Effect, RawTexture, Texture, Vector3, Vector4,
  Color3, Constants, VertexBuffer, Vector2,
} from '@babylonjs/core';
import { RNG } from '../core/rng.js';

const N = 64;
const G = 9.81;

Effect.ShadersStore['gaOceanVertexShader'] = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 world;
uniform mat4 worldViewProjection;
uniform sampler2D heightMap;
uniform vec2 uOffset;
uniform float uAmp;
uniform float uTile;
uniform float uLod;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vHeight;
varying float vFoam;
varying vec2 vUv;

vec3 sampleOcean(vec2 worldXZ) {
  vec2 tuv = worldXZ / uTile + 0.5;
  vec4 s = texture2D(heightMap, tuv);
  float h = (s.r - 0.5) * uAmp;
  return vec3((s.g - 0.5) * uAmp * 0.6, h, (s.b - 0.5) * uAmp * 0.6);
}

void main() {
  vec4 wp = vec4(position + vec3(uOffset.x, 0.0, uOffset.y), 1.0);
  vec3 o = sampleOcean(wp.xz);
  float e = 2.0;
  float hL = sampleOcean(wp.xz - vec2(e, 0.0)).y;
  float hR = sampleOcean(wp.xz + vec2(e, 0.0)).y;
  float hD = sampleOcean(wp.xz - vec2(0.0, e)).y;
  float hU = sampleOcean(wp.xz + vec2(0.0, e)).y;
  vec3 n = normalize(vec3(hL - hR, 2.0 * e, hD - hU));
  vNormal = n;
  vec3 displaced = wp.xyz + vec3(o.x, o.y, o.z);
  vWorld = displaced;
  vHeight = o.y;
  vec4 s = texture2D(heightMap, wp.xz / uTile + 0.5);
  vFoam = s.a;
  vUv = wp.xz;
  gl_Position = worldViewProjection * vec4(position + vec3(o.x, o.y, o.z), 1.0);
}
`;

Effect.ShadersStore['gaOceanFragmentShader'] = `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vHeight;
varying float vFoam;
varying vec2 vUv;
uniform vec3 cameraPosition;
uniform vec3 sunDirection;
uniform vec3 sunColor;
uniform vec3 deepColor;
uniform vec3 shallowColor;
uniform vec3 foamColor;
uniform vec3 skyColor;
uniform float time;
uniform float uStorm;
uniform float uFogDensity;
uniform float uNight;
uniform float uDebug;
uniform vec2 uShipPos;
uniform vec2 uShipDir;
uniform float uWake;
uniform vec4 islands[10];
uniform int islandCount;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorld);
  float NdotV = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(1.0 - NdotV, 3.2);
  float NdotL = clamp(dot(N, sunDirection), 0.0, 1.0);
  vec3 H = normalize(sunDirection + V);
  float NdotH = clamp(dot(N, H), 0.0, 1.0);
  float sparkle = noise(vWorld.xz * 1.25 + vec2(time * 0.55, -time * 0.35));
  float spec = pow(NdotH, 320.0) * (1.05 + sparkle * 1.45);
  float glint = pow(NdotH, 80.0) * 0.22;
  float broad = pow(NdotH, 14.0) * 0.09;

  float crest = smoothstep(0.42, 1.0, vHeight / 3.1 + vFoam * 0.5);
  float sss = pow(clamp(dot(V, sunDirection) * 0.5 + 0.5, 0.0, 1.0), 2.5) * crest;
  vec3 water = mix(deepColor, shallowColor, clamp(0.20 + vHeight * 0.08 + fres * 0.38, 0.0, 1.0));
  water += vec3(0.045, 0.34, 0.30) * sss * (0.28 + 0.72 * (1.0 - uNight));
  vec3 reflTint = mix(vec3(0.10, 0.24, 0.33), skyColor, 0.52);
  water = mix(water, reflTint, clamp(fres * 0.56, 0.0, 0.60));
  water += sunColor * (spec + glint + broad);

  // Shoreline foam and caustic shimmer around islands.
  float shore = 0.0;
  float caustic = 0.0;
  for (int i = 0; i < 10; i++) {
    if (i >= islandCount) break;
    vec4 isl = islands[i];
    float d = distance(vWorld.xz, isl.xy);
    float edge = isl.z;
    shore += smoothstep(edge + 26.0, edge - 6.0, d);
    caustic += smoothstep(edge + 60.0, edge, d);
  }
  float foamPattern = noise(vWorld.xz * 0.22 + time * 0.35) * 0.6 + noise(vWorld.xz * 0.5 - time * 0.2) * 0.4;

  // Wake: churned trail + twin kelvin arms behind the moving ship.
  float wakeFoam = 0.0;
  if (uWake > 0.01) {
    vec2 rel = vWorld.xz - uShipPos;
    vec2 fwd = normalize(uShipDir + vec2(1e-4, 0.0));
    vec2 right = vec2(-fwd.y, fwd.x);
    float along = dot(rel, fwd);
    float side = dot(rel, right);
    float behind = -along;
    float b = max(behind, 0.0);
    float spread = 1.6 + b * 0.15;
    float trail = smoothstep(spread, spread * 0.12, abs(side)) * smoothstep(-2.0, 3.5, behind) * exp(-b * 0.026);
    float arm = exp(-abs(abs(side) - (1.2 + b * 0.32)) * 0.55) * smoothstep(0.0, 5.0, behind) * exp(-b * 0.020);
    float streak = noise(vec2(side * 0.75, behind * 0.16 - time * 1.1) * 1.4);
    float wash = 0.55 + 0.45 * sin(side * 1.2 + b * 0.38 + time * 1.7);
    wakeFoam = clamp((trail * 0.95 + arm * 0.72) * mix(0.45, 1.0, streak) * uWake, 0.0, 1.0);
    water = mix(water, vec3(0.055, 0.36, 0.37), trail * uWake * 0.38 * wash);
  }

  float foam = clamp(crest * (0.38 + foamPattern * 0.65) + shore * (0.5 + foamPattern * 0.7) + wakeFoam * 1.1, 0.0, 1.0);
  vec3 foamTint = mix(foamColor, vec3(0.96, 0.94, 0.86), 0.22);
  water = mix(water, foamTint, foam * 0.86);

  if (caustic > 0.01) {
    float c = noise(vWorld.xz * 0.5 + time * 0.5) * noise(vWorld.xz * 0.31 - time * 0.3);
    water += vec3(0.25, 0.45, 0.4) * c * caustic * 0.35;
  }
  water = mix(water, vec3(0.035, 0.08, 0.12), uStorm * 0.45);
  water *= (1.0 - uNight * 0.58);

  float dist = distance(cameraPosition, vWorld);
  float fog = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  vec3 col = mix(water, skyColor, clamp(fog, 0.0, 1.0));
  if (uDebug > 0.5) col = vec3(1.0, 0.0, 1.0);
  gl_FragColor = vec4(col, 1.0);
}
`;

export class FFTOcean {
  constructor(scene, { size = 9000, tile = 620, quality = 'high' } = {}) {
    this.scene = scene;
    this.size = size;
    this.tile = tile;
    this.rng = new RNG('ocean');
    this.time = 0;
    this.acc = 0;
    this.res = quality === 'low' ? 32 : N;
    this.height = new Float32Array(this.res * this.res);
    this.worldHeight = new Float32Array(this.res * this.res);
    this.foam = new Float32Array(this.res * this.res);
    this.data = new Uint8Array(this.res * this.res * 4);
    this.wind = { dir: 0.8, speed: 12 };
    this._allocSpectrum();
    this._initSpectrum();
    this.texture = RawTexture.CreateRGBATexture(this.data, this.res, this.res, scene, true, false, Texture.BILINEAR_SAMPLINGMODE);
    this.texture.wrapU = Texture.WRAP_ADDRESSMODE;
    this.texture.wrapV = Texture.WRAP_ADDRESSMODE;
    this.islands = Array.from({ length: 10 }, () => new Vector4(1e9, 1e9, 1, 0));
    this._flatIslands = new Array(40).fill(0);
    this.islandCount = 0;
    this.materials = [];
    this.meshes = [];
    this._buildMeshes();
    this.compute = null;
    this.computeStatus = 'cpu';
    this.computeFrames = 0;
    this.computeEnabled = true;
    this.computeLatency = 0;
    this._computeSeen = 0;
    this._computeLast = 0;
    this._computeSlow = 0;
    this._wake = 0;
    this._wakeDirX = 0;
    this._wakeDirZ = 1;
    this._lastFollowPos = null;
    this._lastDt = 1 / 60;
    this.update(0.016);
    this._initCompute();
  }

  async _initCompute() {
    try {
      const engine = this.scene.getEngine();
      if (!engine?._device || !String(engine.name || '').toLowerCase().includes('webgpu')) return;
      const { OceanCompute } = await import('./oceanCompute.js');
      const compute = await OceanCompute.create(engine, { n: this.res, tile: this.tile, wind: this.wind, gain: 1 });
      if (!compute) return;
      // Use the CPU ocean's spectrum so both backends describe the same sea.
      compute.setSpectrum(this.h0re, this.h0im);
      this.compute = compute;
      this.computeStatus = 'webgpu';
      this.compute.setGain(3.6 / (this._rawMax || 1));
    } catch (err) {
      console.warn('[ocean] WebGPU compute unavailable, using CPU FFT:', err?.message || err);
      this.computeStatus = 'cpu';
    }
  }

  _applyComputed() {
    const c = this.compute;
    if (!c?.latest) return false;
    const n = this.res;
    let maxH = 0.001;
    for (let i = 0; i < n * n; i++) {
      const h = c.latest.height[i];
      this.worldHeight[i] = h;
      if (Math.abs(h) > maxH) maxH = Math.abs(h);
    }
    for (let i = 0; i < n * n; i++) {
      const h = c.latest.height[i];
      const gx = c.latest.gx[i];
      const gz = c.latest.gz[i];
      const foam = c.latest.foam[i];
      this.foam[i] = foam;
      this.data[i * 4] = Math.max(0, Math.min(255, (h / 9 + 0.5) * 255));
      this.data[i * 4 + 1] = Math.max(0, Math.min(255, (gx * 0.25 + 0.5) * 255));
      this.data[i * 4 + 2] = Math.max(0, Math.min(255, (gz * 0.25 + 0.5) * 255));
      this.data[i * 4 + 3] = Math.max(0, Math.min(255, foam * 255));
    }
    this.texture.update(this.data);
    this.maxHeight = maxH;
    this.computeFrames = c.frames;
    // Software WebGPU adapters can have >0.25 s mapAsync latency. Rather than
    // freezing the visible sea, fall back to the CPU FFT while keeping the
    // compute pipeline alive for parity checks / capable hardware.
    const now = performance.now();
    if (c.frames !== this._computeSeen) {
      this._computeSeen = c.frames;
      if (this._computeLast) {
        this.computeLatency = now - this._computeLast;
        if (this.computeLatency > 250) this._computeSlow++;
        else this._computeSlow = Math.max(0, this._computeSlow - 1);
      }
      this._computeLast = now;
    }
    if (this._computeSlow >= 3 && this.computeStatus === 'webgpu') {
      this.computeStatus = 'webgpu-degraded';
      this.computeEnabled = false;
      console.info(`[ocean] WebGPU readback latency ${Math.round(this.computeLatency)} ms — using CPU FFT for smoothness`);
    }
    return true;
  }

  _allocSpectrum() {
    const n = this.res;
    this.h0re = new Float32Array(n * n);
    this.h0im = new Float32Array(n * n);
    this.sre = new Float32Array(n * n);
    this.sim = new Float32Array(n * n);
    this.kx = new Float32Array(n);
    this.ky = new Float32Array(n);
    this.omega = new Float32Array(n * n);
  }

  _initSpectrum() {
    const n = this.res, L = this.tile;
    const windSpeed = Math.max(3, this.wind.speed);
    const wdir = this.wind.dir;
    const r = this.rng;
    const Lw = (windSpeed * windSpeed) / G;
    for (let iy = 0; iy < n; iy++) {
      for (let ix = 0; ix < n; ix++) {
        const kx = (2 * Math.PI * (ix - n / 2)) / L;
        const ky = (2 * Math.PI * (iy - n / 2)) / L;
        const i = iy * n + ix;
        this.kx[ix] = kx; this.ky[iy] = ky;
        const k2 = kx * kx + ky * ky;
        const k = Math.sqrt(k2);
        this.omega[i] = Math.sqrt(G * k);
        if (k < 1e-6) { this.h0re[i] = 0; this.h0im[i] = 0; continue; }
        const dirDot = (kx * Math.cos(wdir) + ky * Math.sin(wdir)) / k;
        let P = Math.exp(-1 / (k2 * Lw * Lw)) / (k2 * k2) * dirDot * dirDot;
        P *= Math.exp(-k2 * 0.0000004) * 0.02;
        P = Math.max(P, 0);
        const mag = Math.sqrt(P) * 0.5;
        const a = r.float(0, Math.PI * 2);
        this.h0re[i] = Math.cos(a) * mag;
        this.h0im[i] = Math.sin(a) * mag;
      }
    }
  }

  setWind(dir, speed) {
    this.wind.dir = dir;
    this.wind.speed = speed;
    this._initSpectrum();
  }

  _evolve(t) {
    const n = this.res;
    for (let iy = 0; iy < n; iy++) {
      for (let ix = 0; ix < n; ix++) {
        const i = iy * n + ix;
        // h(k,t) = h0(k) e^{iwt} + conj(h0(-k)) e^{-iwt}
        const jx = (n - ix) % n, jy = (n - iy) % n;
        const j = jy * n + jx;
        const w = this.omega[i];
        const c1 = Math.cos(w * t), s1 = Math.sin(w * t);
        const ar = this.h0re[i], ai = this.h0im[i];
        const br = this.h0re[j], bi = -this.h0im[j];
        this.sre[i] = ar * c1 - ai * s1 + br * c1 - bi * -s1;
        this.sim[i] = ar * s1 + ai * c1 + br * -s1 + bi * c1;
      }
    }
  }

  _fft2(re, im, inverse) {
    const n = this.res;
    const cosT = new Float32Array(n / 2), sinT = new Float32Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      cosT[i] = Math.cos((-2 * Math.PI * i) / n);
      sinT[i] = Math.sin((-2 * Math.PI * i) / n);
    }
    const fft1 = (lineRe, lineIm, off, stride, sign) => {
      // Bit reversal.
      for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) {
          const a = off + i * stride, b = off + j * stride;
          let tmp = lineRe[a]; lineRe[a] = lineRe[b]; lineRe[b] = tmp;
          tmp = lineIm[a]; lineIm[a] = lineIm[b]; lineIm[b] = tmp;
        }
      }
      for (let len = 2; len <= n; len <<= 1) {
        const half = len >> 1;
        const step = n / len;
        for (let i = 0; i < n; i += len) {
          for (let j = 0; j < half; j++) {
            const k = j * step;
            const wr = cosT[k], wi = sinT[k] * sign;
            const a = off + (i + j) * stride;
            const b = off + (i + j + half) * stride;
            const xr = lineRe[b] * wr - lineIm[b] * wi;
            const xi = lineRe[b] * wi + lineIm[b] * wr;
            lineRe[b] = lineRe[a] - xr; lineIm[b] = lineIm[a] - xi;
            lineRe[a] += xr; lineIm[a] += xi;
          }
        }
      }
    };
    // Rows then columns.
    for (let y = 0; y < n; y++) fft1(re, im, y * n, 1, 1);
    for (let x = 0; x < n; x++) fft1(re, im, x, n, 1);
  }

  update(dt, { wind, sun } = {}) {
    this._lastDt = Math.min(0.25, Math.max(0.001, dt || 1 / 60));
    this.time += dt;
    this.acc += dt;
    for (const m of this.materials) m.setFloat('time', this.time);
    if (wind && (Math.abs(wind.dir - this.wind.dir) > 0.05 || Math.abs(wind.speed - this.wind.speed) > 2)) {
      this.setWind(wind.dir, wind.speed);
      if (this.compute) this.compute.setWind({ dir: wind.dir, speed: wind.speed });
    }
    if (this.compute && this.computeEnabled) {
      // The compute backend runs the same spectrum + FFT in WGSL; readback is
      // asynchronous, so keep using the last resolved field while in flight.
      this.compute.setGain(3.6 / (this._rawMax || 1));
      this.compute.update(this.time);
      if (this._applyComputed()) {
        if (sun) this.applySun(sun);
        return;
      }
    }
    if (this.acc < 1 / 20) return;
    this.acc = 0;
    const n = this.res;
    this._evolve(this.time);
    this._fft2(this.sre, this.sim, true);
    let maxH = 0.001;
    for (let i = 0; i < n * n; i++) {
      const h = this.sre[i] / (n * n);
      this.height[i] = h;
      if (Math.abs(h) > maxH) maxH = Math.abs(h);
    }
    const scale = 3.6 / maxH;
    // Fill texture: height, choppy gradient, foam.
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        const h = this.height[i] * scale;
        this.worldHeight[i] = h;
        const hx = this.height[y * n + ((x + 1) % n)] * scale;
        const hz = this.height[((y + 1) % n) * n + x] * scale;
        const gx = (hx - h) * 0.5, gz = (hz - h) * 0.5;
        const slope = Math.hypot(gx, gz);
        const foam = Math.min(1, Math.max(0, slope * 1.9 - 0.35));
        this.foam[i] = foam;
        this.data[i * 4 + 0] = Math.max(0, Math.min(255, (h / 9 + 0.5) * 255));
        this.data[i * 4 + 1] = Math.max(0, Math.min(255, (gx * 0.25 + 0.5) * 255));
        this.data[i * 4 + 2] = Math.max(0, Math.min(255, (gz * 0.25 + 0.5) * 255));
        this.data[i * 4 + 3] = Math.max(0, Math.min(255, foam * 255));
      }
    }
    this.texture.update(this.data);
    this._rawMax = maxH;
    this.maxHeight = maxH * scale;
    if (sun) this.applySun(sun);
  }

  applySun({ direction, color, intensity, night, skyColor, fogDensity, storm }) {
    const sunColor = color.scale(intensity);
    for (const m of this.materials) {
      m.setVector3('sunDirection', direction);
      m.setColor3('sunColor', sunColor);
      m.setFloat('uNight', night);
      if (skyColor) m.setColor3('skyColor', skyColor);
      if (fogDensity != null) m.setFloat('uFogDensity', fogDensity);
      if (storm != null) m.setFloat('uStorm', storm);
    }
  }

  setIslands(list) {
    this.islandCount = Math.min(10, list.length);
    for (let i = 0; i < 10; i++) {
      const isl = list[i];
      this.islands[i] = isl ? new Vector4(isl.x, isl.z, isl.radius, 0) : new Vector4(1e9, 1e9, 1, 0);
    }
    this._flatIslands = this.islands.flatMap((v) => [v.x, v.y, v.z, v.w]);
    for (const m of this.materials) {
      m.setArray4('islands', this._flatIslands);
      m.setInt('islandCount', this.islandCount);
    }
  }

  _buildMeshes() {
    const specs = [
      { name: 'oceanNear', size: 2400, sub: this.res === 32 ? 160 : 260, lod: 1, y: 0 },
      { name: 'oceanFar', size: 16000, sub: 120, lod: 0.35, y: -0.8 },
    ];
    for (const spec of specs) {
      const mesh = MeshBuilder.CreateGround(spec.name, { width: spec.size, height: spec.size, subdivisions: spec.sub, updatable: false }, this.scene);
      mesh.position.y = spec.y;
      mesh.isPickable = false;
      mesh.receiveShadows = false;
      mesh.infiniteDistance = false;
      mesh.alwaysSelectAsActiveMesh = true;
      const mat = new ShaderMaterial(`${spec.name}Mat`, this.scene, {
        vertex: 'gaOcean', fragment: 'gaOcean',
        uniforms: ['uOffset', 'worldViewProjection', 'cameraPosition', 'sunDirection', 'sunColor',
          'deepColor', 'shallowColor', 'foamColor', 'skyColor', 'time', 'uAmp', 'uTile', 'uLod',
          'uStorm', 'uFogDensity', 'uNight', 'uDebug', 'uShipPos', 'uShipDir', 'uWake', 'islands', 'islandCount'],
        samplers: ['heightMap'],
        attributes: ['position', 'uv'],
        needAlphaBlending: false,
      }, this.scene);
      mat.setTexture('heightMap', this.texture);
      mat.setFloat('uAmp', 9.0);
      mat.setFloat('uTile', this.tile);
      mat.setFloat('uLod', spec.lod);
      mat.setFloat('uStorm', 0);
      mat.setFloat('uFogDensity', 0.00016);
      mat.setFloat('uNight', 0);
      mat.setFloat('uDebug', 0);
      mat.setFloat('time', 0);
      mat.setVector2('uOffset', new Vector3(0, 0, 0));
      mat.setVector2('uShipPos', new Vector2(0, 0));
      mat.setVector2('uShipDir', new Vector2(0, 1));
      mat.setFloat('uWake', 0);
      mat.setColor3('deepColor', new Color3(0.010, 0.065, 0.135));
      mat.setColor3('shallowColor', new Color3(0.028, 0.25, 0.31));
      mat.setColor3('foamColor', new Color3(0.90, 0.95, 0.97));
      mat.setColor3('skyColor', new Color3(0.74, 0.74, 0.68));
      mat.setVector3('sunDirection', new Vector3(-0.4, 1, -0.3).normalize());
      mat.setColor3('sunColor', new Color3(1, 0.92, 0.78));
      mat.setArray4('islands', new Array(40).fill(0));
      mat.setInt('islandCount', 0);
      mesh.material = mat;
      this.materials.push(mat);
      this.meshes.push(mesh);
    }
  }

  // World-space bilinear height sample (used by buoyancy).
  sampleHeight(x, z) {
    const n = this.res;
    let u = (x / this.tile + 0.5) * n;
    let v = (z / this.tile + 0.5) * n;
    u = ((u % n) + n) % n;
    v = ((v % n) + n) % n;
    const x0 = Math.floor(u), y0 = Math.floor(v);
    const x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
    const fx = u - x0, fy = v - y0;
    const h00 = this.worldHeight[y0 * n + x0] || 0;
    const h10 = this.worldHeight[y0 * n + x1] || 0;
    const h01 = this.worldHeight[y1 * n + x0] || 0;
    const h11 = this.worldHeight[y1 * n + x1] || 0;
    return ((h00 * (1 - fx) + h10 * fx) * (1 - fy) + (h01 * (1 - fx) + h11 * fx) * fy);
  }

  sampleGround(x, z) { return this.sampleHeight(x, z); }

  follow(player) {
    if (this._lastFollowPos) {
      const dx = player.x - this._lastFollowPos.x, dz = player.z - this._lastFollowPos.z;
      const dist = Math.hypot(dx, dz);
      const dt = this._lastDt || 1 / 60;
      if (dist > 80) {
        this._wake = 0; // teleport / scene change
      } else if (dist > 0.0005) {
        const speed = dist / dt;
        const nx = dx / dist, nz = dz / dist;
        this._wakeDirX = this._wakeDirX * 0.72 + nx * 0.28;
        this._wakeDirZ = this._wakeDirZ * 0.72 + nz * 0.28;
        const target = Math.max(0, Math.min(1, (speed - 3.2) / 4.6));
        this._wake += (target - this._wake) * Math.min(1, dt * 2.8);
        if (speed < 1.0) this._wake += (0 - this._wake) * Math.min(1, dt * 1.5);
      }
    }
    this._lastFollowPos = { x: player.x, z: player.z };
    for (const m of this.meshes) {
      m.position.x = player.x;
      m.position.z = player.z;
      if (m.material) {
        m.material.setVector2('uOffset', new Vector2(player.x, player.z));
        m.material.setVector2('uShipPos', new Vector2(player.x, player.z));
        m.material.setVector2('uShipDir', new Vector2(this._wakeDirX, this._wakeDirZ));
        m.material.setFloat('uWake', this._wake);
      }
    }
  }

  // QA: compare the GPU FFT against the CPU reference with the same spectrum.
  async debugParity() {
    if (!this.compute) return { ok: false, reason: 'WebGPU compute not active', status: this.computeStatus };
    const t = this.time + 0.37;
    this.computeEnabled = false;
    this.update(1 / 30, {});
    // Force the CPU reference at exactly t.
    this._cpuEvolve(t);
    const cpu = new Float32Array(this.worldHeight);
    const gain = 3.6 / (this._rawMax || 1);
    this.compute.setGain(gain);
    // Wait for any in-flight readback, then dispatch exactly at t.
    const waitStart = performance.now();
    while (this.compute.pending && performance.now() - waitStart < 5000) await new Promise((r) => setTimeout(r, 16));
    const before = this.compute.frames;
    this.compute.update(t);
    const started = performance.now();
    while (this.compute.frames <= before && performance.now() - started < 5000) {
      await new Promise((r) => setTimeout(r, 16));
    }
    this.computeEnabled = true;
    const gpu = this.compute.latest?.height;
    if (!gpu) return { ok: false, reason: 'no GPU readback', status: this.computeStatus };
    let sa = 0, sb = 0, sab = 0, diff = 0, max = 0;
    for (let i = 0; i < cpu.length; i++) {
      const a = cpu[i], b = gpu[i];
      sa += a * a; sb += b * b; sab += a * b;
      const d = Math.abs(a - b); diff += d; if (d > max) max = d;
    }
    const corr = sab / Math.max(1e-9, Math.sqrt(sa * sb));
    return {
      ok: corr > 0.9, correlation: corr, meanAbsDiff: diff / cpu.length, maxAbsDiff: max,
      cpuMax: Math.sqrt(sa / cpu.length), gpuMax: Math.sqrt(sb / cpu.length),
      frames: this.compute.frames, status: this.computeStatus, elapsedMs: performance.now() - started,
    };
  }

  _cpuEvolve(t) {
    const n = this.res;
    this._evolve(t);
    this._fft2(this.sre, this.sim, true);
    let maxH = 0.001;
    for (let i = 0; i < n * n; i++) {
      const h = this.sre[i] / (n * n);
      this.height[i] = h;
      if (Math.abs(h) > maxH) maxH = Math.abs(h);
    }
    const scale = 3.6 / maxH;
    this._rawMax = maxH;
    for (let i = 0; i < n * n; i++) {
      this.worldHeight[i] = this.height[i] * scale;
      this.foam[i] = 0;
    }
  }

  setVisible(v) { for (const m of this.meshes) m.setEnabled(v); }
  dispose() { this.compute?.dispose?.(); this.texture.dispose(); for (const m of this.meshes) m.dispose(); for (const m of this.materials) m.dispose(); }
}
