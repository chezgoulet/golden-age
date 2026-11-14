// WebGPU compute ocean backend. Runs the Phillips spectrum evolution and the
// full 2D inverse FFT in WGSL on the GPU, then reads back a compact height/
// gradient/foam field for the render texture and buoyancy sampler. The CPU FFT
// in ocean.js remains the reference and fallback; scripts/compute-check.mjs
// verifies that both produce the same wave field.
//
// One workgroup handles one FFT line (64 invocations). Passes:
//   evolve (8x8) -> fftRows (64 groups) -> fftCols (64 groups) -> encode (8x8)
// Buffers are 64x64 f32. Readback is a 64 KB staging buffer at 30 Hz.

const WGSL = /* wgsl */`
struct Params {
  time: f32,
  gain: f32,
  n: f32,
  tile: f32,
};

@group(0) @binding(0) var<storage, read> h0re: array<f32>;
@group(0) @binding(1) var<storage, read> h0im: array<f32>;
@group(0) @binding(2) var<storage, read_write> workRe: array<f32>;
@group(0) @binding(3) var<storage, read_write> workIm: array<f32>;
@group(0) @binding(4) var<storage, read_write> outData: array<vec4<f32>>;
@group(0) @binding(5) var<uniform> params: Params;

const N: u32 = 64u;
const PI: f32 = 3.14159265359;
const G: f32 = 9.81;

var<workgroup> ar: array<f32, 64>;
var<workgroup> ai: array<f32, 64>;
var<workgroup> sr: array<f32, 64>;
var<workgroup> si: array<f32, 64>;

@compute @workgroup_size(8, 8)
fn evolve(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= N || gid.y >= N) { return; }
  let i = gid.y * N + gid.x;
  let jx = (N - gid.x) % N;
  let jy = (N - gid.y) % N;
  let j = jy * N + jx;
  let kx = (2.0 * PI * (f32(gid.x) - 32.0)) / params.tile;
  let ky = (2.0 * PI * (f32(gid.y) - 32.0)) / params.tile;
  let k = sqrt(kx * kx + ky * ky);
  let w = sqrt(G * k);
  let c = cos(w * params.time);
  let s = sin(w * params.time);
  let aRe = h0re[i];
  let aIm = h0im[i];
  let bRe = h0re[j];
  let bIm = -h0im[j];
  workRe[i] = aRe * c - aIm * s + bRe * c + bIm * s;
  workIm[i] = aRe * s + aIm * c - bRe * s + bIm * c;
}

fn reverseBits(x: u32) -> u32 {
  var r: u32 = 0u;
  for (var b: u32 = 0u; b < 6u; b = b + 1u) {
    r = (r << 1u) | ((x >> b) & 1u);
  }
  return r;
}

// In-place radix-2 FFT of 64 complex samples held in ar/ai by this workgroup.
// Every invocation participates; barriers are outside divergent branches.
fn fft64(x: u32) {
  workgroupBarrier();
  let rev = reverseBits(x);
  sr[x] = ar[rev];
  si[x] = ai[rev];
  workgroupBarrier();

  for (var len: u32 = 2u; len <= N; len = len << 1u) {
    let half = len >> 1u;
    if (x < (N >> 1u)) {
      let block = x / half;
      let j = x % half;
      let a = block * len + j;
      let b = a + half;
      let ang = -2.0 * PI * f32(j) / f32(len);
      let wr = cos(ang);
      let wi = sin(ang);
      let br = sr[b] * wr - si[b] * wi;
      let bi = sr[b] * wi + si[b] * wr;
      sr[b] = sr[a] - br;
      si[b] = si[a] - bi;
      sr[a] = sr[a] + br;
      si[a] = si[a] + bi;
    }
    workgroupBarrier();
  }
}

@compute @workgroup_size(64)
fn fftRows(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_id) lid: vec3<u32>) {
  let row = wid.x;
  let x = lid.x;
  ar[x] = workRe[row * N + x];
  ai[x] = workIm[row * N + x];
  fft64(x);
  workRe[row * N + x] = sr[x];
  workIm[row * N + x] = si[x];
}

@compute @workgroup_size(64)
fn fftCols(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_id) lid: vec3<u32>) {
  let col = wid.x;
  let y = lid.x;
  ar[y] = workRe[y * N + col];
  ai[y] = workIm[y * N + col];
  fft64(y);
  workRe[y * N + col] = sr[y];
  workIm[y * N + col] = si[y];
}

@compute @workgroup_size(8, 8)
fn encode(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= N || gid.y >= N) { return; }
  let i = gid.y * N + gid.x;
  let n2 = f32(N * N);
  let h = clamp(workRe[i] / n2 * params.gain, -5.0, 5.0);
  let xr = (gid.x + 1u) % N;
  let yd = (gid.y + 1u) % N;
  let hx = clamp(workRe[gid.y * N + xr] / n2 * params.gain, -5.0, 5.0);
  let hz = clamp(workRe[yd * N + gid.x] / n2 * params.gain, -5.0, 5.0);
  let gx = (hx - h) * 0.5;
  let gz = (hz - h) * 0.5;
  let slope = sqrt(gx * gx + gz * gz);
  let foam = clamp(slope * 1.9 - 0.35, 0.0, 1.0);
  outData[i] = vec4<f32>(h, gx, gz, foam);
}
`;

export class OceanCompute {
  static async create(engine, { n = 64, tile = 620, wind, gain = 1 } = {}) {
    const device = engine?._device;
    if (!device || n !== 64) return null;
    const compute = new OceanCompute(device, n, tile, gain);
    await compute._init(wind);
    return compute;
  }

  constructor(device, n, tile, gain) {
    this.device = device;
    this.n = n;
    this.tile = tile;
    this.gain = gain;
    this.frames = 0;
    this.pending = false;
    this.latest = null;
    this.maxAbs = 0;
    this.dispatched = 0;
    this.errors = [];
    this._lastSubmit = 0;
  }

  async _init(wind) {
    const device = this.device;
    const n = this.n;
    const count = n * n;
    const bytes = count * 4;
    const make = (size, usage) => device.createBuffer({ size, usage });
    const S = GPUBufferUsage.STORAGE;
    const C = GPUBufferUsage.COPY_DST;
    const M = GPUBufferUsage.MAP_READ;
    this.h0re = make(bytes, S | C);
    this.h0im = make(bytes, S | C);
    this.workRe = make(bytes, S | C | GPUBufferUsage.COPY_SRC);
    this.workIm = make(bytes, S | C | GPUBufferUsage.COPY_SRC);
    this.out = make(count * 16, S | GPUBufferUsage.COPY_SRC);
    this.readback = make(count * 16, M | GPUBufferUsage.COPY_DST);
    this.params = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | C });
    this.spectrum = this._spectrum(wind);
    device.queue.writeBuffer(this.h0re, 0, this.spectrum.re);
    device.queue.writeBuffer(this.h0im, 0, this.spectrum.im);
    const module = device.createShaderModule({ code: WGSL, label: 'ga-ocean-fft' });
    if (module.getCompilationInfo) {
      const info = await module.getCompilationInfo();
      if (info?.messages?.length) {
        for (const m of info.messages) if (m.type === 'error') this.errors.push(`${m.lineNum}:${m.linePos} ${m.message}`);
        if (this.errors.length) throw new Error(`WGSL compile: ${this.errors[0]}`);
      }
    }
    const layout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 5, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
      ],
    });
    const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
    const pipe = (entryPoint) => device.createComputePipeline({
      layout: pipelineLayout,
      compute: { module, entryPoint },
    });
    this.pipelines = {
      evolve: pipe('evolve'), rows: pipe('fftRows'), cols: pipe('fftCols'), encode: pipe('encode'),
    };
    this.bindGroup = device.createBindGroup({
      layout,
      entries: [
        { binding: 0, resource: { buffer: this.h0re } },
        { binding: 1, resource: { buffer: this.h0im } },
        { binding: 2, resource: { buffer: this.workRe } },
        { binding: 3, resource: { buffer: this.workIm } },
        { binding: 4, resource: { buffer: this.out } },
        { binding: 5, resource: { buffer: this.params } },
      ],
    });
    await device.queue.onSubmittedWorkDone?.();
  }

  _spectrum(wind = { dir: 0.8, speed: 12 }) {
    const n = this.n, L = this.tile;
    const count = n * n;
    const re = new Float32Array(count);
    const im = new Float32Array(count);
    const windSpeed = Math.max(3, wind.speed || 12);
    const wdir = wind.dir || 0;
    const Lw = (windSpeed * windSpeed) / 9.81;
    let s = 0x9e3779b9 >>> 0;
    const rand = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let iy = 0; iy < n; iy++) {
      for (let ix = 0; ix < n; ix++) {
        const kx = (2 * Math.PI * (ix - n / 2)) / L;
        const ky = (2 * Math.PI * (iy - n / 2)) / L;
        const i = iy * n + ix;
        const k2 = kx * kx + ky * ky;
        const k = Math.sqrt(k2);
        if (k < 1e-6) continue;
        const dirDot = (kx * Math.cos(wdir) + ky * Math.sin(wdir)) / k;
        let P = Math.exp(-1 / (k2 * Lw * Lw)) / (k2 * k2) * dirDot * dirDot;
        P *= Math.exp(-k2 * 0.0000004) * 0.02;
        const mag = Math.sqrt(Math.max(0, P)) * 0.5;
        const a = rand() * Math.PI * 2;
        re[i] = Math.cos(a) * mag;
        im[i] = Math.sin(a) * mag;
      }
    }
    return { re, im };
  }

  setSpectrum(re, im) {
    if (!re || !im) return;
    this.spectrum = { re: new Float32Array(re), im: new Float32Array(im) };
    this.device.queue.writeBuffer(this.h0re, 0, this.spectrum.re);
    this.device.queue.writeBuffer(this.h0im, 0, this.spectrum.im);
  }

  setWind(wind) {
    this.spectrum = this._spectrum(wind);
    this.device.queue.writeBuffer(this.h0re, 0, this.spectrum.re);
    this.device.queue.writeBuffer(this.h0im, 0, this.spectrum.im);
  }

  setGain(g) { this.gain = Math.max(0.01, Math.min(100000, g)); }

  update(time) {
    if (this.pending || !this.device) return false;
    this.pending = true;
    const device = this.device;
    const n = this.n;
    const groups = n / 8;
    device.queue.writeBuffer(this.params, 0, new Float32Array([time, this.gain, n, this.tile]));
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setBindGroup(0, this.bindGroup);
    pass.setPipeline(this.pipelines.evolve);
    pass.dispatchWorkgroups(groups, groups);
    pass.setPipeline(this.pipelines.rows);
    pass.dispatchWorkgroups(n);
    pass.setPipeline(this.pipelines.cols);
    pass.dispatchWorkgroups(n);
    pass.setPipeline(this.pipelines.encode);
    pass.dispatchWorkgroups(groups, groups);
    pass.end();
    encoder.copyBufferToBuffer(this.out, 0, this.readback, 0, n * n * 16);
    device.queue.submit([encoder.finish()]);
    this.dispatched++;
    this.readback.mapAsync(GPUMapMode.READ).then(() => {
      const src = new Float32Array(this.readback.getMappedRange());
      const count = n * n;
      if (!this.latest) this.latest = { height: new Float32Array(count), gx: new Float32Array(count), gz: new Float32Array(count), foam: new Float32Array(count) };
      let maxAbs = 0;
      for (let i = 0; i < count; i++) {
        const h = src[i * 4];
        const gx = src[i * 4 + 1];
        const gz = src[i * 4 + 2];
        const foam = src[i * 4 + 3];
        this.latest.height[i] = h;
        this.latest.gx[i] = gx;
        this.latest.gz[i] = gz;
        this.latest.foam[i] = foam;
        const a = Math.abs(h);
        if (a > maxAbs) maxAbs = a;
      }
      this.readback.unmap();
      this.maxAbs = maxAbs;
      this.frames++;
      this.pending = false;
    }).catch((err) => {
      this.errors.push(err.message);
      this.pending = false;
    });
    return true;
  }

  sampleHeight(x, z, tile) {
    if (!this.latest) return null;
    const n = this.n;
    let u = (x / (tile || this.tile) + 0.5) * n;
    let v = (z / (tile || this.tile) + 0.5) * n;
    u = ((u % n) + n) % n;
    v = ((v % n) + n) % n;
    const x0 = Math.floor(u), y0 = Math.floor(v);
    const x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
    const fx = u - x0, fy = v - y0;
    const h = this.latest.height;
    return ((h[y0 * n + x0] * (1 - fx) + h[y0 * n + x1] * fx) * (1 - fy)
      + (h[y1 * n + x0] * (1 - fx) + h[y1 * n + x1] * fx) * fy);
  }

  dispose() {
    for (const key of ['h0re', 'h0im', 'workRe', 'workIm', 'out', 'readback', 'params']) this[key]?.destroy?.();
    this.device = null;
  }
}

export { WGSL };
