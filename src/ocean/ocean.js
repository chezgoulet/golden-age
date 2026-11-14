// GPU FFT ocean (WebGL2 float render targets), multi-LOD geometry and a CPU
// buoyancy sampler running the same spectrum. Physically-based shading with
// fresnel sky reflection, sun specular, depth-tinted water, two-layer foam,
// caustics and storm roughness.
import * as THREE from 'three';
import { OceanFFT } from './fft.js';
import { clamp, lerp } from '../core/rng.js';

const N = 128;
const PATCH = 300; // metres of unique wave field before tiling

const FULLSCREEN_VERT = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const SPECTRUM_FRAG = /* glsl */`
precision highp float;
uniform float uN;
uniform float uPatch;
uniform float uWindSpeed;
uniform float uWindDir;
uniform float uSeed;
varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
vec2 gauss(vec2 uv){
  vec2 s = vec2(hash(uv + uSeed), hash(uv + uSeed + 17.31));
  return (s - 0.5) * 1.732;
}
float phillips(vec2 k){
  float ks = length(k);
  if(ks < 1e-6) return 0.0;
  float L = uWindSpeed*uWindSpeed/9.81;
  vec2 w = vec2(cos(uWindDir), sin(uWindDir));
  float kd = dot(normalize(k), w);
  float P = exp(-1.0/(ks*L*ks*L)) / pow(ks,4.0) * kd*kd * exp(-ks*ks*0.0009);
  return max(P,0.0);
}
vec2 h0(vec2 k, vec2 id){
  float P = phillips(k) * 0.00009;
  return gauss(id) * sqrt(P*0.5);
}
void main(){
  vec2 id = floor(vUv * uN);
  vec2 k = (id - uN*0.5) * (6.2831853 / uPatch);
  vec2 a = h0(k, id);
  vec2 b = h0(-k, id + 43.0);
  gl_FragColor = vec4(a, b);
}
`;

const EVOLVE_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uSpectrum;
uniform float uTime;
uniform float uN;
uniform float uPatch;
varying vec2 vUv;
void main(){
  vec2 id = floor(vUv * uN);
  vec2 k = (id - uN*0.5) * (6.2831853 / uPatch);
  float w = sqrt(9.81 * length(k));
  vec4 s = texture2D(uSpectrum, vUv);
  float c = cos(w*uTime), sn = sin(w*uTime);
  // h0(k)e^{iwt} + conj(h0(-k))e^{-iwt}
  vec2 a = vec2(s.r*c - s.g*sn, s.r*sn + s.g*c);
  vec2 b = vec2(s.b*c + s.a*sn, -s.b*sn + s.a*c);
  gl_FragColor = vec4(a + b, 0.0, 1.0);
}
`;

const FFT_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uTex;
uniform float uN;
uniform int uDir;
uniform int uStage;
uniform float uSign;
varying vec2 vUv;
vec2 cmul(vec2 a, vec2 b){ return vec2(a.x*b.x-a.y*b.y, a.x*b.y+a.y*b.x); }
vec2 texAt(int line, int i){
  vec2 uv = (uDir == 0) ? vec2((float(i)+0.5)/uN, (float(line)+0.5)/uN)
                        : vec2((float(line)+0.5)/uN, (float(i)+0.5)/uN);
  return texture2D(uTex, uv).xy;
}
void main(){
  int i = (uDir == 0) ? int(gl_FragCoord.x) : int(gl_FragCoord.y);
  int line = (uDir == 0) ? int(gl_FragCoord.y) : int(gl_FragCoord.x);
  int m = int(uN) >> uStage;
  int halfSize = m / 2;
  int j = i - (i / m) * m;
  vec2 outv;
  if (j < halfSize) {
    outv = texAt(line, i) + texAt(line, i + halfSize);
  } else {
    vec2 d = texAt(line, i - halfSize) - texAt(line, i);
    float ang = uSign * 6.28318530718 * float(j - halfSize) / float(m);
    outv = cmul(d, vec2(cos(ang), sin(ang)));
  }
  gl_FragColor = vec4(outv, 0.0, 1.0);
}
`;

const OCEAN_VERT = /* glsl */`
precision highp float;
uniform sampler2D uHeight;
uniform float uN;
uniform float uPatch;
uniform float uTime;
uniform float uStorm;
uniform float uLod;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vCrest;
varying float vFoam;

vec2 revUv(vec2 uv){
  float n = uN;
  vec2 i = floor(uv * n);
  vec2 r = vec2(0.0);
  for(int b=0;b<7;b++){ r = r*2.0 + mod(i,2.0); i = floor(i/2.0); }
  return (r + 0.5) / n;
}
float sampleH(vec2 world, float scale){
  vec2 uv = fract(world / (uPatch*scale));
  return texture2D(uHeight, revUv(uv)).x;
}
void main(){
  vec3 wp = (modelMatrix * vec4(position,1.0)).xyz;
  float scale = uLod;
  float h = sampleH(wp.xz, scale) * 0.16;
  float e = 2.0;
  float hx = sampleH(wp.xz + vec2(e,0.0), scale) * 0.16;
  float hz = sampleH(wp.xz + vec2(0.0,e), scale) * 0.16;
  vec3 n = normalize(vec3(-(hx-h)/e, 1.0, -(hz-h)/e));
  // Long swell detail far from camera
  float swell = sin(wp.x*0.011 + uTime*0.5) * cos(wp.z*0.008 - uTime*0.35);
  h += swell * 2.2 * uStorm;
  vCrest = h;
  vNormal = n;
  vWorld = wp + vec3(0.0, h, 0.0);
  vFoam = smoothstep(0.9, 3.0, h) + smoothstep(0.16, 0.5, 1.0 - n.y);
  vec3 p = position;
  p.y += h;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p,1.0);
}
`;

const OCEAN_FRAG = /* glsl */`
precision highp float;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uFoamColor;
uniform float uTime;
uniform float uStorm;
uniform vec3 uCameraPos;
uniform float uFogDensity;
uniform vec3 uFogColor;
uniform float uLightning;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vCrest;
varying float vFoam;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y);
}
float fbm(vec2 p){
  float v=0.0, a=0.5;
  for(int i=0;i<4;i++){ v += a*noise(p); p *= 2.03; a *= 0.5; }
  return v;
}
void main(){
  vec3 V = normalize(uCameraPos - vWorld);
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  // Small-scale ripple detail breaks up the mirror surface.
  float n1 = noise(vWorld.xz * 0.45 + vec2(uTime * 0.22, uTime * 0.13));
  float n2 = noise(vWorld.xz * 1.7 - vec2(uTime * 0.17, uTime * 0.29));
  float n3 = noise(vWorld.xz * 0.11 + vec2(uTime * 0.05, -uTime * 0.04));
  vec3 ripple = normalize(vec3((n1 - 0.5) * 0.55 + (n2 - 0.5) * 0.35, 1.0, (n2 - 0.5) * 0.55 - (n1 - 0.5) * 0.25));
  N = normalize(mix(N, ripple, 0.55));
  vec3 L = normalize(uSunDir);
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
  fres = mix(0.02, 0.5, fres);
  vec3 water = mix(uDeepColor, uShallowColor, clamp(vCrest * 0.09 + 0.24 + n3 * 0.12, 0.0, 1.0));
  float caus = noise(vWorld.xz * 0.7 + uTime * 0.12);
  water += uSunColor * caus * 0.02;
  vec3 R = reflect(-V, N);
  float skyMix = clamp(R.y * 0.7 + 0.3, 0.0, 1.0);
  vec3 sky = mix(uSkyColor * 0.85, uSkyColor * 1.15, skyMix);
  vec3 col = mix(water, sky, fres);
  // Sun glitter
  float spec = pow(max(dot(R, L), 0.0), 240.0) * 3.2;
  float glit = pow(max(dot(R, L), 0.0), 28.0) * 0.22;
  col += uSunColor * (spec + glit) * (0.7 + uStorm * 0.6);
  // Foam on crests and around steep faces
  float foamNoise = noise(vWorld.xz * 2.1 + uTime * 0.42);
  float foamNoise2 = noise(vWorld.xz * 5.3 - uTime * 0.7);
  float crest = smoothstep(0.55, 1.7, vCrest - 0.15);
  float foam = smoothstep(0.72, 0.98, crest * 0.52 + foamNoise * 0.26 + foamNoise2 * 0.14 + uStorm * 0.16);
  foam *= smoothstep(0.45, 0.85, foamNoise2 + 0.18);
  foam = clamp(foam, 0.0, 1.0);
  col = mix(col, uFoamColor, foam * 0.7);
  // Distance fog
  float d = length(uCameraPos - vWorld);
  float fog = 1.0 - exp(-d * d * uFogDensity * uFogDensity);
  col = mix(col, uFogColor + uLightning * 0.35, clamp(fog, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}
`;

export class Ocean {
  constructor(renderer, seed = 1) {
    this.renderer = renderer;
    this.seed = seed;
    this.time = 0;
    this.cpu = new OceanFFT({ N: 64, size: PATCH, windSpeed: 12, windDir: 0.6, seed, amplitude: 1 });
    this._lastCpu = -1;
    this._initGPU();
    this._initUniforms();
    this._initMeshes();
    this.lightning = 0;
  }
  _initGPU() {
    const r = this.renderer;
    const opts = {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
    };
    this.spectrumRT = new THREE.WebGLRenderTarget(N, N, opts);
    this.evolveRT = new THREE.WebGLRenderTarget(N, N, opts);
    this.pingA = new THREE.WebGLRenderTarget(N, N, opts);
    this.pingB = new THREE.WebGLRenderTarget(N, N, opts);
    this._quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this._quad.frustumCulled = false;
    this._quadScene = new THREE.Scene();
    this._quadScene.add(this._quad);
    this._quadCam = new THREE.Camera();
    this.spectrumMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT, fragmentShader: SPECTRUM_FRAG,
      uniforms: { uN: { value: N }, uPatch: { value: PATCH }, uWindSpeed: { value: 12 }, uWindDir: { value: 0.6 }, uSeed: { value: this.seed } },
      depthTest: false, depthWrite: false,
    });
    this.evolveMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT, fragmentShader: EVOLVE_FRAG,
      uniforms: { uSpectrum: { value: this.spectrumRT.texture }, uTime: { value: 0 }, uN: { value: N }, uPatch: { value: PATCH } },
      depthTest: false, depthWrite: false,
    });
    this.fftMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT, fragmentShader: FFT_FRAG,
      uniforms: { uTex: { value: null }, uN: { value: N }, uDir: { value: 0 }, uStage: { value: 0 }, uSign: { value: 1 } },
      depthTest: false, depthWrite: false,
    });
    // Initialize the spectrum once.
    this._quad.material = this.spectrumMat;
    r.setRenderTarget(this.spectrumRT); r.render(this._quadScene, this._quadCam); r.setRenderTarget(null);
    this.heightRT = this.pingA;
  }
  _initUniforms() {
    this.uniforms = {
      uHeight: { value: this.heightRT.texture },
      uN: { value: N },
      uPatch: { value: PATCH },
      uTime: { value: 0 },
      uStorm: { value: 0 },
      uLod: { value: 1 },
      uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3) },
      uSunColor: { value: new THREE.Color(0xfff0cf) },
      uSkyColor: { value: new THREE.Color(0x9fc8e0) },
      uDeepColor: { value: new THREE.Color(0x061f2e) },
      uShallowColor: { value: new THREE.Color(0x0f4d5e) },
      uFoamColor: { value: new THREE.Color(0xdceff2) },
      uCameraPos: { value: new THREE.Vector3() },
      uFogDensity: { value: 0.00022 },
      uFogColor: { value: new THREE.Color(0x9fb8c8) },
      uLightning: { value: 0 },
    };
  }
  _initMeshes() {
    this.group = new THREE.Group();
    const nearGeo = new THREE.PlaneGeometry(900, 900, 150, 150);
    nearGeo.rotateX(-Math.PI / 2);
    this.near = new THREE.Mesh(nearGeo, new THREE.ShaderMaterial({
      vertexShader: OCEAN_VERT, fragmentShader: OCEAN_FRAG, uniforms: this.uniforms,
    }));
    this.near.frustumCulled = false;
    this.near.renderOrder = 0;
    const midGeo = new THREE.PlaneGeometry(4000, 4000, 64, 64);
    midGeo.rotateX(-Math.PI / 2);
    const midUniforms = THREE.UniformsUtils.clone(this.uniforms);
    midUniforms.uHeight.value = this.heightRT.texture;
    midUniforms.uLod.value = 1;
    this.mid = new THREE.Mesh(midGeo, new THREE.ShaderMaterial({ vertexShader: OCEAN_VERT, fragmentShader: OCEAN_FRAG, uniforms: midUniforms }));
    this.mid.position.y = -0.4;
    this.mid.frustumCulled = false;
    const farGeo = new THREE.CircleGeometry(24000, 64);
    farGeo.rotateX(-Math.PI / 2);
    this.farMil = new THREE.Mesh(farGeo, new THREE.MeshStandardMaterial({
      color: 0x0a2a38, roughness: 0.25, metalness: 0.1, transparent: false,
    }));
    this.farMil.position.y = -3.5;
    this.farMil.frustumCulled = false;
    this.group.add(this.near, this.mid, this.farMil);
    this.midUniforms = midUniforms;
    this.farMat = this.farMil.material;
  }
  /** Advance simulation. weather: {windSpeed, windDir, storm}; sun: {dir,color,sky,fogColor} */
  update(camera, dt, weather, sun) {
    this.time += dt;
    if (this.time - this._lastCpu > 0.1) {
      this._lastCpu = this.time;
      this.cpu.windSpeed = weather.windSpeed;
      this.cpu.windDir = weather.windDir;
      this.cpu.amplitude = 0.75 + weather.storm * 0.55;
      // Re-seed spectrum when wind shifts significantly (cheap approximation).
      if (Math.abs((this.cpu.windDir || 0) - weather.windDir) > 0.4) {
        this.cpu.windDir = weather.windDir;
        this.cpu._initSpectrum();
      }
      this.cpu.update(this.time);
    }
    // GPU time evolution + 2D inverse FFT
    this.evolveMat.uniforms.uTime.value = this.time;
    this._quad.material = this.evolveMat;
    this.renderer.setRenderTarget(this.evolveRT);
    this.renderer.render(this._quadScene, this._quadCam);
    let src = this.evolveRT, dst = this.pingA;
    this.fftMat.uniforms.uSign.value = 1;
    this.fftMat.uniforms.uTex.value = src.texture;
    for (let stage = 0; stage < 7; stage++) {
      this.fftMat.uniforms.uDir.value = 0;
      this.fftMat.uniforms.uStage.value = stage;
      this._quad.material = this.fftMat;
      this.renderer.setRenderTarget(dst); this.renderer.render(this._quadScene, this._quadCam);
      [src, dst] = [dst, dst === this.pingA ? this.pingB : this.pingA];
      this.fftMat.uniforms.uTex.value = src.texture;
    }
    for (let stage = 0; stage < 7; stage++) {
      this.fftMat.uniforms.uDir.value = 1;
      this.fftMat.uniforms.uStage.value = stage;
      this._quad.material = this.fftMat;
      this.renderer.setRenderTarget(dst); this.renderer.render(this._quadScene, this._quadCam);
      [src, dst] = [dst, dst === this.pingA ? this.pingB : this.pingA];
      this.fftMat.uniforms.uTex.value = src.texture;
    }
    this.renderer.setRenderTarget(null);
    this.heightRT = src;
    const tex = src.texture;
    this.uniforms.uHeight.value = tex;
    this.midUniforms.uHeight.value = tex;
    // Position LODs around camera
    const snap = (v, s) => Math.round(v / s) * s;
    this.group.position.set(snap(camera.position.x, 8), 0, snap(camera.position.z, 8));
    this.near.position.y = 0;
    this.mid.position.y = -0.4;
    this.uniforms.uTime.value = this.time;
    this.uniforms.uStorm.value = weather.storm;
    this.uniforms.uCameraPos.value.copy(camera.position);
    this.uniforms.uSunDir.value.copy(sun.dir);
    this.uniforms.uSunColor.value.copy(sun.color);
    this.uniforms.uSkyColor.value.copy(sun.sky);
    this.uniforms.uFogColor.value.copy(sun.fogColor);
    this.uniforms.uFogDensity.value = sun.fogDensity;
    this.uniforms.uLightning.value = this.lightning;
    this.midUniforms.uTime.value = this.time;
    this.midUniforms.uStorm.value = weather.storm;
    this.midUniforms.uCameraPos.value.copy(camera.position);
    this.midUniforms.uSunDir.value.copy(sun.dir);
    this.midUniforms.uSunColor.value.copy(sun.color);
    this.midUniforms.uSkyColor.value.copy(sun.sky);
    this.midUniforms.uFogColor.value.copy(sun.fogColor);
    this.midUniforms.uFogDensity.value = sun.fogDensity;
    this.midUniforms.uLightning.value = this.lightning;
    this.farMat.color.copy(sun.deepFar || new THREE.Color(0x0a2a38));
    this.farMat.emissive = this.farMat.emissive || new THREE.Color(0);
    this.lightning = Math.max(0, this.lightning - dt * 2.5);
  }
  /** World-space (km) height sample for buoyancy and particles. */
  heightAt(xKm, zKm) {
    return this.cpu.heightAt(xKm * 1000, zKm * 1000) * 1.0;
  }
  heightAtMeters(x, z) { return this.cpu.heightAt(x, z); }
  slopeAt(xKm, zKm) { return this.cpu.slopeAt(xKm * 1000, zKm * 1000); }
  triggerLightning() { this.lightning = 1; }
  serialize() { return {}; }
  load() {}
}
