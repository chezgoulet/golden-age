// Sky, sun, moon, stars, volumetric-looking clouds and weather. A single dome
// shader does gradient, sun glow, fBm clouds, stars, lightning flashes and
// storm darkening; particle systems add rain and spray. Lighting is driven from
// the same solar model so ocean, ships and towns stay consistent.
import {
  MeshBuilder, ShaderMaterial, Effect, Vector3, Color3, Color4,
  ParticleSystem, DynamicTexture, Texture, TransformNode,
} from '@babylonjs/core';

Effect.ShadersStore['gaSkyVertexShader'] = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}
`;

Effect.ShadersStore['gaSkyFragmentShader'] = `
precision highp float;
varying vec3 vDir;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 cloudColor;
uniform float cloudCover;
uniform float time;
uniform float night;
uniform float flash;
uniform float storm;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}

void main() {
  vec3 dir = normalize(vDir);
  float h = clamp(dir.y, -1.0, 1.0);
  float horizonMix = pow(clamp(1.0 - abs(h), 0.0, 1.0), 2.4);
  vec3 col = mix(zenith, horizon, horizonMix);
  col = mix(col, horizon * 0.4, night * 0.65);

  // Sun disc and glow.
  float sd = max(dot(dir, sunDir), 0.0);
  col += sunColor * pow(sd, 900.0) * 6.0;
  col += sunColor * pow(sd, 18.0) * 0.35 * (1.0 - night * 0.7);

  // Stars.
  if (night > 0.05 && h > -0.05) {
    vec2 sp = vec2(atan(dir.z, dir.x), asin(clamp(dir.y, -1.0, 1.0))) * 38.0;
    float star = pow(noise(sp * 4.0), 18.0) * 3.0;
    star += pow(noise(sp * 7.0 + 3.1), 24.0) * 2.0;
    col += vec3(0.85, 0.92, 1.0) * star * night;
  }

  // Clouds on a virtual plane.
  if (h > -0.02) {
    vec2 cuv = dir.xz / max(0.08, h + 0.12) * 0.55 + vec2(time * 0.004, time * 0.002);
    float c = fbm(cuv);
    float c2 = fbm(cuv * 1.7 + 4.2);
    float cover = smoothstep(0.62 - cloudCover * 0.35, 0.8, c * 0.65 + c2 * 0.35);
    vec3 cc = mix(cloudColor, vec3(0.24, 0.26, 0.3), storm * 0.7);
    cc += sunColor * pow(sd, 6.0) * 0.18 * (1.0 - storm);
    col = mix(col, cc, cover * (0.55 + storm * 0.4) * smoothstep(-0.02, 0.16, h));
  }

  col += vec3(0.8, 0.85, 1.0) * flash * 0.5;
  col = mix(col, vec3(0.05, 0.06, 0.08), storm * 0.45 * (1.0 - night * 0.4));
  gl_FragColor = vec4(col, 1.0);
}
`;

export class SkySystem {
  constructor(scene, { renderer } = {}) {
    this.scene = scene;
    this.renderer = renderer;
    this.time = 0;
    this.dome = MeshBuilder.CreateSphere('skyDome', { diameter: 9000, segments: 24, sideOrientation: 1 }, scene);
    this.dome.isPickable = false;
    this.dome.infiniteDistance = true;
    this.mat = new ShaderMaterial('skyMat', scene, {
      vertex: 'gaSky', fragment: 'gaSky',
      uniforms: ['worldViewProjection', 'sunDir', 'sunColor', 'zenith', 'horizon', 'cloudColor', 'cloudCover', 'time', 'night', 'flash', 'storm'],
      attributes: ['position'],
      backFaceCulling: false,
      needAlphaBlending: false,
    }, scene);
    this.mat.setVector3('sunDir', new Vector3(0.4, 0.8, 0.3).normalize());
    this.mat.setColor3('zenith', new Color3(0.15, 0.36, 0.6));
    this.mat.setColor3('horizon', new Color3(0.68, 0.78, 0.82));
    this.mat.setColor3('cloudColor', new Color3(0.92, 0.94, 0.97));
    this.mat.setColor3('sunColor', new Color3(1, 0.9, 0.7));
    this.mat.setFloat('cloudCover', 0.35);
    this.mat.setFloat('time', 0);
    this.mat.setFloat('night', 0);
    this.mat.setFloat('flash', 0);
    this.mat.setFloat('storm', 0);
    this.dome.material = this.mat;

    this.sunLight = renderer?.sun;
    this.hemi = renderer?.hemi;
    this.stars = null;
    this.flash = 0;
    this._rain = null;
    this._spray = null;
    this.state = { night: 0, sunDir: new Vector3(0, 1, 0), fogColor: new Color3(0.6, 0.7, 0.8), skyColor: new Color3(0.6, 0.7, 0.8) };
  }

  _makeRain() {
    const dt = new DynamicTexture('rainTex', { width: 32, height: 64 }, this.scene, false);
    const ctx = dt.getContext();
    ctx.clearRect(0, 0, 32, 64);
    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, 'rgba(200,225,255,0)');
    g.addColorStop(0.6, 'rgba(200,225,255,0.75)');
    g.addColorStop(1, 'rgba(255,255,255,0.1)');
    ctx.fillStyle = g;
    ctx.fillRect(12, 0, 4, 64);
    dt.update();
    const ps = new ParticleSystem('rain', 4000, this.scene);
    ps.particleTexture = dt;
    ps.emitter = new Vector3(0, 0, 0);
    ps.minEmitBox = new Vector3(-160, 20, -160);
    ps.maxEmitBox = new Vector3(160, 60, 160);
    ps.color1 = new Color4(0.7, 0.8, 0.95, 0.45);
    ps.color2 = new Color4(0.8, 0.85, 1, 0.35);
    ps.minSize = 0.25; ps.maxSize = 0.7;
    ps.minLifeTime = 0.35; ps.maxLifeTime = 0.6;
    ps.emitRate = 900;
    ps.gravity = new Vector3(0, -90, 0);
    ps.direction1 = new Vector3(-3, -30, -3);
    ps.direction2 = new Vector3(3, -30, 3);
    ps.minAngularSpeed = 0; ps.maxAngularSpeed = 0;
    ps.blendMode = ParticleSystem.BLENDMODE_ADD;
    ps.start();
    ps.stop();
    return { ps, dt };
  }

  _makeSpray() {
    const dt = new DynamicTexture('sprayTex', { width: 32, height: 32 }, this.scene, false);
    const ctx = dt.getContext();
    const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 32, 32);
    dt.update();
    const ps = new ParticleSystem('spray', 600, this.scene);
    ps.particleTexture = dt;
    ps.emitter = new Vector3(0, 0, 0);
    ps.minEmitBox = new Vector3(-12, 0, -12);
    ps.maxEmitBox = new Vector3(12, 1, 12);
    ps.color1 = new Color4(1, 1, 1, 0.35);
    ps.color2 = new Color4(0.8, 0.9, 1, 0.2);
    ps.minSize = 0.5; ps.maxSize = 1.8;
    ps.minLifeTime = 0.5; ps.maxLifeTime = 1.4;
    ps.emitRate = 0;
    ps.gravity = new Vector3(0, -4, 0);
    ps.direction1 = new Vector3(-2, 1, -2);
    ps.direction2 = new Vector3(2, 5, 2);
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.start();
    return { ps, dt };
  }

  update(dt, world, camera, playerPos) {
    this.time += dt;
    const w = world.weather;
    const hour = world.time.hour;
    const solar = (hour - 6) / 24 * Math.PI * 2;
    const elevation = Math.sin(solar);
    const night = Math.max(0, Math.min(1, -elevation * 2.2 + 0.15));
    const dawnDusk = Math.max(0, 1 - Math.abs(elevation) * 4);
    const dir = new Vector3(Math.cos(solar) * 0.65, Math.max(-0.2, elevation), Math.sin(solar) * 0.4).normalize();
    this.state.sunDir = dir;
    this.state.night = night;

    const warm = new Color3(1, 0.55 + 0.35 * Math.max(0, elevation), 0.3);
    const day = new Color3(1, 0.95, 0.86);
    const sunColor = day.scale(1 - dawnDusk * 0.35).add(warm.scale(dawnDusk * 0.5));
    const stormDim = 1 - w.storm * 0.6;

    this.mat.setVector3('sunDir', dir);
    this.mat.setColor3('sunColor', sunColor);
    this.mat.setFloat('night', night);
    this.mat.setFloat('storm', w.storm);
    this.mat.setFloat('cloudCover', Math.min(0.95, 0.25 + w.cloud * 0.6 + w.storm * 0.3));
    this.mat.setFloat('time', this.time);

    const zenith = new Color3(0.06, 0.22, 0.48).scale(1 - night * 0.8);
    const horizon = new Color3(0.62, 0.73, 0.8).scale(1 - night * 0.75);
    this.mat.setColor3('zenith', zenith);
    this.mat.setColor3('horizon', horizon);
    this.mat.setColor3('cloudColor', new Color3(0.92, 0.94, 0.97).scale((1 - night * 0.65) * (1 - w.storm * 0.45)));
    this.state.fogColor = horizon.clone().scale(0.9);
    this.state.skyColor = horizon.clone();

    if (this.sunLight) {
      this.sunLight.direction = dir.scale(-1);
      this.sunLight.intensity = (0.15 + Math.max(0, elevation) * 1.35) * stormDim;
      this.sunLight.diffuse = sunColor.clone().scale(0.9 + 0.1);
      this.sunLight.position = camera.position.add(dir.scale(300));
    }
    if (this.hemi) {
      this.hemi.intensity = (0.12 + Math.max(0, elevation) * 0.5) * stormDim + 0.08;
      this.hemi.diffuse = new Color3(0.55, 0.7, 0.95).scale(0.5 + Math.max(0, elevation) * 0.5);
      this.hemi.groundColor = new Color3(0.08, 0.12, 0.16);
    }
    // Lightning.
    if (w.lightning > 0.05) {
      this.flash = Math.max(this.flash, w.lightning);
      this.mat.setFloat('flash', this.flash);
      if (this.sunLight) this.sunLight.intensity += this.flash * 1.6;
    }
    this.flash = Math.max(0, this.flash - dt * 3.5);
    this.mat.setFloat('flash', this.flash);

    if (this.scene.fogColor) this.scene.fogColor.copyFrom(this.state.fogColor);
    this.scene.fogDensity = 0.00016 + w.storm * 0.0004;
    this.dome.position.copyFrom(camera.position);

    // Rain.
    if (w.rain > 0.15) {
      if (!this._rain) this._rain = this._makeRain();
      this._rain.ps.emitter = camera.position.clone();
      this._rain.ps.emitRate = 1800 * w.rain;
      if (!this._rain.ps.isStarted?.()) { /* started below */ }
      this._rain.ps.start();
    } else if (this._rain) this._rain.ps.stop();

    if (w.storm > 0.3) {
      if (!this._spray) this._spray = this._makeSpray();
      this._spray.ps.emitter = new Vector3(playerPos?.x ?? 0, 1, playerPos?.z ?? 0);
      this._spray.ps.emitRate = 240 * w.storm;
      this._spray.ps.start();
    } else if (this._spray) this._spray.ps.stop();
    return this.state;
  }

  setVisible(v) {
    this.dome.setEnabled(v);
    if (this._rain) this._rain.ps.stop();
  }
  dispose() {
    this.dome.dispose();
    this._rain?.ps.dispose();
    this._spray?.ps.dispose();
  }
}
