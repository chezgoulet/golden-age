// Sky, sun, moon, stars, volumetric-looking clouds and weather. A single dome
// shader does gradient, sun glow, layered fBm clouds, stars, lightning flashes
// and storm darkening; particle systems add rain and spray. Lighting is driven
// from the same solar model so ocean, ships and towns stay consistent.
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
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 1.7; a *= 0.5; }
  return v;
}

void main() {
  vec3 dir = normalize(vDir);
  float h = clamp(dir.y, -1.0, 1.0);
  float up = clamp(h, 0.0, 1.0);

  // Three-stop sky gradient: warm/teal horizon -> mid sky -> deep zenith.
  vec3 mid = mix(horizon, zenith, 0.48);
  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.14, up));
  col = mix(col, zenith, smoothstep(0.10, 0.68, up));

  // Sun azimuth and layered horizon haze that blends into the ocean.
  vec2 sunXZ = normalize(sunDir.xz + vec2(1e-4, 0.0));
  vec2 dirXZ = normalize(dir.xz + vec2(1e-4, 0.0));
  float azimuth = max(dot(dirXZ, sunXZ), 0.0);
  float horizonHaze = exp(-up * 8.0);
  vec3 warmHaze = mix(horizon, sunColor, 0.42);
  col = mix(col, warmHaze, horizonHaze * (0.40 + 0.30 * azimuth) * (1.0 - night * 0.7));

  // Sun disc, tight halo and broad golden glow.
  float sd = max(dot(dir, sunDir), 0.0);
  float sunVisible = smoothstep(-0.04, 0.06, sunDir.y) * (1.0 - night * 0.95);
  col += sunColor * pow(sd, 1400.0) * 14.0 * sunVisible;
  col += sunColor * pow(sd, 130.0) * 1.35 * sunVisible * (1.0 - storm * 0.75);
  col += sunColor * pow(sd, 11.0) * 0.38 * sunVisible * (1.0 - storm * 0.65);
  // Warm sun-path reflection along the horizon.
  col += sunColor * pow(azimuth, 9.0) * horizonHaze * 0.22 * (1.0 - night * 0.75) * (1.0 - storm * 0.6);

  // Stars with subtle twinkle.
  if (night > 0.05 && h > -0.05) {
    vec2 sp = vec2(atan(dir.z, dir.x), asin(clamp(dir.y, -1.0, 1.0))) * 38.0;
    float twinkle = 0.78 + 0.22 * sin(time * 2.1 + sp.x * 7.3 + sp.y * 3.1);
    float star = pow(noise(sp * 4.0), 18.0) * 3.0;
    star += pow(noise(sp * 7.0 + 3.1), 24.0) * 2.2;
    col += vec3(0.78, 0.88, 1.0) * star * night * twinkle;
    // Faint Milky Way band.
    float band = exp(-abs(dir.y - 0.35 + dir.x * 0.35) * 7.0) * 0.055;
    col += vec3(0.34, 0.4, 0.58) * band * night;
  }

  // Layered clouds on a virtual plane: low cumulus deck + high stretched wisps.
  if (h > -0.03) {
    float horizonFade = smoothstep(-0.02, 0.16, h);
    vec2 cuv = dir.xz / max(0.11, h + 0.16) * 1.7 + vec2(time * 0.004, time * 0.002);
    float c = fbm(cuv);
    float c2 = fbm(cuv * 1.7 + 4.2);
    float density = c * 0.64 + c2 * 0.36;
    float thresh = 0.54 - cloudCover * 0.34;
    float cover = smoothstep(thresh, thresh + 0.12, density);

    // High wispy layer (stretched, translucent, cool).
    vec2 huv = cuv * vec2(1.8, 0.65) + vec2(17.3, 3.1) + vec2(-time * 0.006, time * 0.002);
    float hc = fbm(huv);
    float high = smoothstep(0.60 - cloudCover * 0.16, 0.86, hc) * 0.28 * (1.0 - storm * 0.5);

    // Cloud shading: cool shaded base, warm sunlit top and silver lining.
    float lit = smoothstep(thresh - 0.14, thresh + 0.28, density);
    vec3 cloudBase = mix(cloudColor * 0.30, cloudColor * 1.16, lit);
    vec3 viewDir = normalize(vec3(dir.x, max(h, 0.04), dir.z));
    float sunEdge = pow(max(dot(viewDir, normalize(sunDir)), 0.0), 8.0);
    cloudBase = mix(cloudBase, sunColor, sunEdge * 0.42 * (1.0 - night * 0.8));
    cloudBase = mix(cloudBase, vec3(0.22, 0.25, 0.3), storm * 0.72);
    cloudBase *= 1.0 - night * 0.5;

    vec3 wispColor = mix(cloudColor * 0.74, sunColor, 0.22) * (1.0 - night * 0.55);
    col = mix(col, wispColor, high * horizonFade * (1.0 - storm * 0.45));
    col = mix(col, cloudBase, cover * horizonFade * (0.78 + storm * 0.2));
  }

  col += vec3(0.8, 0.85, 1.0) * flash * 0.5;
  col = mix(col, vec3(0.05, 0.06, 0.08), storm * 0.45 * (1.0 - night * 0.4));
  gl_FragColor = vec4(col, 1.0);
}
`;

function mixC3(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return new Color3(a.r + (b.r - a.r) * k, a.g + (b.g - a.g) * k, a.b + (b.b - a.b) * k);
}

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
    this._lightClock = 1;
    this._lastFogDensity = -1;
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
    const sinElev = Math.sin(solar);
    // Slightly lower solar arc plus stronger warm bias = golden-hour feel.
    const elevation = Math.max(-0.2, sinElev * 0.88);
    const night = Math.max(0, Math.min(1, -sinElev * 2.4 + 0.14));
    const lowSun = Math.max(0, Math.min(1, 1 - Math.max(0, sinElev) * 1.85));
    const dir = new Vector3(Math.cos(solar) * 0.65, elevation, Math.sin(solar) * 0.38).normalize();
    this.state.sunDir = dir;
    this.state.night = night;

    const sunHigh = new Color3(1.0, 0.93, 0.81);
    const sunGold = new Color3(1.0, 0.67, 0.36);
    const sunColor = mixC3(sunHigh, sunGold, lowSun * 0.85 + night * 0.1);
    const stormDim = 1 - w.storm * 0.6;

    this.mat.setVector3('sunDir', dir);
    this.mat.setColor3('sunColor', sunColor);
    this.mat.setFloat('night', night);
    this.mat.setFloat('storm', w.storm);
    this.mat.setFloat('cloudCover', Math.min(0.95, 0.25 + w.cloud * 0.6 + w.storm * 0.3));
    this.mat.setFloat('time', this.time);

    const dayZenith = new Color3(0.045, 0.22, 0.49);
    const duskZenith = new Color3(0.12, 0.23, 0.45);
    const dayHorizon = new Color3(0.68, 0.80, 0.84);
    const duskHorizon = new Color3(0.98, 0.66, 0.41);
    const zenith = mixC3(dayZenith, duskZenith, lowSun).scale((1 - night * 0.82));
    const horizon = mixC3(dayHorizon, duskHorizon, lowSun * 0.68).scale(1 - night * 0.76);
    // Night keeps a faint cool horizon rather than going pure black.
    horizon.addInPlace(new Color3(0.012, 0.02, 0.035).scale(night));
    zenith.addInPlace(new Color3(0.004, 0.008, 0.02).scale(night));
    this.mat.setColor3('zenith', zenith);
    this.mat.setColor3('horizon', horizon);
    const cloudDay = new Color3(0.94, 0.93, 0.90);
    const cloudWarm = new Color3(1.0, 0.82, 0.64);
    const cloudColor = mixC3(cloudDay, cloudWarm, lowSun * 0.6)
      .scale((1 - night * 0.6) * (1 - w.storm * 0.42));
    this.mat.setColor3('cloudColor', cloudColor);
    const fogColor = mixC3(horizon, sunColor.scale(0.55), lowSun * 0.12 * (1 - night));
    this.state.fogColor = fogColor;
    this.state.skyColor = fogColor.clone();

    // Light property setters mark every PBR sub-mesh dirty in Babylon; the sun
    // moves slowly, so refresh light colour/direction on a 0.2 s cadence (or
    // immediately during lightning) while still tracking the camera each frame
    // so the shadow frustum stays centred.
    this._lightClock += dt;
    const refreshLights = this._lightClock >= 0.2 || w.lightning > 0.05;
    if (refreshLights) this._lightClock = 0;
    if (this.sunLight) {
      if (refreshLights) {
        this.sunLight.direction = dir.scale(-1);
        const sunPower = 0.16 + Math.pow(Math.max(0, elevation), 0.62) * 1.72;
        this.sunLight.intensity = sunPower * stormDim;
        this.sunLight.diffuse = mixC3(sunColor.scale(0.95), new Color3(0.62, 0.72, 1.0), night * 0.55);
      }
      this.sunLight.position.copyFrom(camera.position);
      this.sunLight.position.x += dir.x * 300;
      this.sunLight.position.y += dir.y * 300;
      this.sunLight.position.z += dir.z * 300;
    }
    if (this.hemi && refreshLights) {
      // Cool sky fill + warm sand/sea bounce so shadow sides aren't flat grey.
      const fill = 0.34 + Math.pow(Math.max(0, elevation), 0.7) * 0.72;
      this.hemi.intensity = (fill * stormDim + 0.10) * (1 - night * 0.35);
      const skyFill = mixC3(new Color3(0.62, 0.77, 1.0), new Color3(0.76, 0.84, 1.0), lowSun * 0.35);
      this.hemi.diffuse = mixC3(skyFill, new Color3(0.36, 0.45, 0.7), night * 0.7).scale(0.7 + Math.max(0, elevation) * 0.45);
      this.hemi.groundColor = mixC3(new Color3(0.30, 0.25, 0.18), new Color3(0.06, 0.09, 0.13), night * 0.85);
    }
    // Image-processing exposure/contrast stay at the scene's golden-hour grade
    // (1.14 / 1.12). Mutating them at runtime marks every PBR sub-mesh dirty in
    // Babylon and caused a 150 ms hitch at each dusk/night bucket boundary;
    // the sky, ocean, fog and light intensities already convey dusk and night.
    // Lightning.
    if (w.lightning > 0.05) {
      this.flash = Math.max(this.flash, w.lightning);
      this.mat.setFloat('flash', this.flash);
      if (this.sunLight) this.sunLight.intensity += this.flash * 1.6;
    }
    this.flash = Math.max(0, this.flash - dt * 3.5);
    this.mat.setFloat('flash', this.flash);

    if (this.scene.fogColor) this.scene.fogColor.copyFrom(this.state.fogColor);
    const quality = this.renderer?.quality;
    const baseFog = quality === 'low' ? 0.00024 : 0.00011;
    const fogDensity = baseFog + w.storm * 0.00030;
    if (Math.abs(fogDensity - this._lastFogDensity) > 1e-6) {
      this._lastFogDensity = fogDensity;
      this.scene.fogDensity = fogDensity;
    }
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
