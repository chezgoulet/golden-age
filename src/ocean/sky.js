// Sky dome, sun/moon, stars, volumetric-looking clouds, storm lightning and
// rain/snow-free tropical precipitation. Also owns the scene's lights.
import * as THREE from 'three';
import { clamp, lerp } from '../core/rng.js';

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main(){
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}
`;

const SKY_FRAG = /* glsl */`
precision highp float;
uniform vec3 uSunDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform float uTime;
uniform float uStorm;
uniform float uNight;
uniform float uLightning;
uniform float uRain;
uniform vec3 uSunColor;
varying vec3 vDir;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y);
}
float fbm(vec2 p){ float v=0.0,a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.03; a*=0.5; } return v; }

void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -1.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.65, h));
  col = mix(col, uGround, smoothstep(0.0, -0.18, h));
  // Sun disc & halo
  float sd = max(dot(d, normalize(uSunDir)), 0.0);
  float disc = smoothstep(0.9993, 0.99975, sd);
  col += uSunColor * (pow(sd, 900.0)*1.4 + pow(sd, 18.0)*0.20);
  col += uSunColor * disc * smoothstep(-0.05, 0.15, uSunDir.y) * 3.0;
  // Moon
  vec3 moonDir = normalize(-uSunDir);
  float md = max(dot(d, moonDir), 0.0);
  col += vec3(0.72,0.80,0.95) * (smoothstep(0.9990,0.9996,md) * uNight * 0.9 + pow(md, 200.0)*0.12*uNight);
  // Stars
  if (uNight > 0.02 && h > -0.02) {
    vec2 sp = d.xz / max(0.12, d.y) * 22.0;
    float stars = pow(hash(floor(sp*3.0)), 38.0) * 24.0;
    stars *= smoothstep(0.0,0.35,h) * uNight;
    col += vec3(0.8,0.88,1.0) * stars;
  }
  // Clouds: two layers projected on a high plane
  if (h > 0.02) {
    vec2 cp = d.xz / h * (uStorm > 0.5 ? 1.3 : 2.2) + vec2(uTime*0.004, uTime*0.0015);
    float c1 = fbm(cp*1.15 + 3.1);
    float c2 = fbm(cp*3.3 - 7.2);
    float cloud = smoothstep(0.48 - uStorm*0.12, 0.82, c1*0.75 + c2*0.35);
    cloud *= smoothstep(0.02, 0.22, h);
    vec3 cloudCol = mix(vec3(0.92,0.93,0.94), vec3(0.28,0.31,0.35), uStorm*0.85 + uNight*0.35);
    cloudCol = mix(cloudCol, uSunColor, clamp(pow(sd,3.0)*0.6,0.0,1.0));
    cloudCol += uLightning * vec3(0.7,0.8,1.0) * (0.5 + c2);
    col = mix(col, cloudCol, cloud*0.92);
  }
  // Lightning wash
  col += uLightning * vec3(0.55,0.65,0.9) * 0.9;
  // Rain haze
  col = mix(col, uHorizon*0.8, uRain*0.25);
  gl_FragColor = vec4(col, 1.0);
}
`;

export class Sky {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.group = new THREE.Group();
    const geo = new THREE.SphereGeometry(18000, 32, 20);
    this.uniforms = {
      uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.2) },
      uZenith: { value: new THREE.Color(0x3f7fb8) },
      uHorizon: { value: new THREE.Color(0xcfe0e8) },
      uGround: { value: new THREE.Color(0x16303f) },
      uTime: { value: 0 },
      uStorm: { value: 0 },
      uNight: { value: 0 },
      uLightning: { value: 0 },
      uRain: { value: 0 },
      uSunColor: { value: new THREE.Color(0xfff1d0) },
    };
    const mat = new THREE.ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, fog: false });
    this.dome = new THREE.Mesh(geo, mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    this.group.add(this.dome);
    scene.add(this.group);

    this.sun = new THREE.DirectionalLight(0xffe9c4, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 400;
    this.sun.shadow.camera.left = -90; this.sun.shadow.camera.right = 90;
    this.sun.shadow.camera.top = 90; this.sun.shadow.camera.bottom = -90;
    this.sun.shadow.bias = -0.0008;
    scene.add(this.sun);
    scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0x9fc4de, 0x1a2e38, 0.9);
    scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0x223344, 0.3);
    scene.add(this.ambient);
    this.moon = new THREE.DirectionalLight(0x8fa8d8, 0.0);
    scene.add(this.moon);
    this.out = {
      dir: new THREE.Vector3(0.3, 0.8, 0.2), color: new THREE.Color(0xfff1d0),
      sky: new THREE.Color(0x8fb8d8), fogColor: new THREE.Color(0xa8c0cc), fogDensity: 0.00018,
      deepFar: new THREE.Color(0x0a2a38),
    };
    this.night = 0;
  }
  update(calendar, climate, camera, elapsed) {
    const hour = calendar.hour;
    const dayAngle = ((hour - 6) / 24) * Math.PI * 2;
    const sunDir = new THREE.Vector3(Math.cos(dayAngle) * 0.6, Math.sin(dayAngle), Math.sin(dayAngle * 0.7) * 0.35).normalize();
    // Above horizon during day
    const elev = sunDir.y;
    const night = clamp(-elev * 5, 0, 1);
    this.night = night;
    const dawn = clamp(1 - Math.abs(elev) * 6, 0, 1);
    const storm = climate.storm;
    const zenith = new THREE.Color().setRGB(
      lerp(0.10, 0.26, 1 - night) * (1 - storm * 0.5),
      lerp(0.22, 0.55, 1 - night) * (1 - storm * 0.55),
      lerp(0.42, 0.82, 1 - night) * (1 - storm * 0.45));
    const horizon = new THREE.Color().setRGB(
      lerp(0.10, 0.78, 1 - night) * (1 - storm * 0.45),
      lerp(0.17, 0.84, 1 - night) * (1 - storm * 0.45),
      lerp(0.30, 0.88, 1 - night) * (1 - storm * 0.4));
    if (dawn > 0.2) {
      horizon.lerp(new THREE.Color(0xe8996a), dawn * 0.5 * (1 - storm * 0.7));
      zenith.lerp(new THREE.Color(0x6a5a8a), dawn * 0.25);
    }
    const sunColor = new THREE.Color().setRGB(1, lerp(0.72, 0.95, clamp(elev * 2, 0, 1)), lerp(0.5, 0.8, clamp(elev * 2, 0, 1)));
    this.uniforms.uSunDir.value.copy(sunDir);
    this.uniforms.uZenith.value.copy(zenith);
    this.uniforms.uHorizon.value.copy(horizon);
    this.uniforms.uNight.value = night;
    this.uniforms.uStorm.value = storm;
    this.uniforms.uTime.value = elapsed;
    this.uniforms.uRain.value = climate.rain;
    this.uniforms.uSunColor.value.copy(sunColor);
    const lightning = climate.lightning || 0;
    this.uniforms.uLightning.value = lightning;
    this.sun.position.copy(sunDir).multiplyScalar(120).add(camera.position);
    this.sun.target.position.copy(camera.position);
    this.sun.intensity = clamp(elev * 4.6, 0, 3.4) * (1 - storm * 0.5);
    this.sun.color.copy(sunColor);
    this.moon.position.copy(sunDir).multiplyScalar(-120).add(camera.position);
    this.moon.intensity = night * 0.42 * (1 - storm * 0.6);
    this.hemi.intensity = 0.5 + (1 - night) * 0.95 * (1 - storm * 0.35);
    this.hemi.color.copy(horizon);
    this.hemi.groundColor.setRGB(0.06, 0.11, 0.13);
    this.ambient.intensity = 0.24 + night * 0.18;
    this.dome.position.copy(camera.position);
    this.out.dir.copy(sunDir);
    this.out.color.copy(sunColor);
    this.out.sky = horizon.clone().lerp(zenith, 0.5);
    this.out.fogColor = horizon.clone().lerp(new THREE.Color(0x8899a0), 0.3 + storm * 0.4);
    this.out.fogDensity = 0.00006 + storm * 0.0006 + night * 0.00006 + climate.fog * 0.0007;
    this.out.deepFar = new THREE.Color(0x081e2a).lerp(horizon, 0.15 * (1 - night));
    this.scene.fog = new THREE.FogExp2(this.out.fogColor, this.out.fogDensity);
    this.renderer.setClearColor(this.out.fogColor, 1);
    // Lightning flash
    if (lightning > 0.85) this.uniforms.uLightning.value = lightning;
  }
}

const RAIN_COUNT = 3500;
export class WeatherFX {
  constructor(scene) {
    this.scene = scene;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(RAIN_COUNT * 3);
    for (let i = 0; i < RAIN_COUNT; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 70;
      pos[i * 3 + 1] = Math.random() * 40;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 70;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.mat = new THREE.PointsMaterial({ color: 0xbfd6e0, size: 0.07, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true, fog: false });
    this.rain = new THREE.Points(geo, this.mat);
    this.rain.frustumCulled = false;
    scene.add(this.rain);
    this.group = new THREE.Group();
    scene.add(this.group);
    this.wind = new THREE.Vector2();
  }
  update(dt, camera, climate) {
    const op = clamp((climate.rain - 0.15) * 1.7, 0, 0.85);
    this.mat.opacity = op;
    this.rain.visible = op > 0.02;
    this.rain.position.copy(camera.position);
    const arr = this.rain.geometry.attributes.position.array;
    const speed = 24 + climate.storm * 30;
    const wx = Math.sin(climate.windRad) * 6, wz = -Math.cos(climate.windRad) * 6;
    for (let i = 0; i < RAIN_COUNT; i++) {
      arr[i * 3 + 1] -= speed * dt;
      arr[i * 3] += wx * dt;
      arr[i * 3 + 2] += wz * dt;
      if (arr[i * 3 + 1] < 0) {
        arr[i * 3 + 1] = 38 + Math.random() * 8;
        arr[i * 3] = (Math.random() - 0.5) * 70;
        arr[i * 3 + 2] = (Math.random() - 0.5) * 70;
      }
    }
    this.rain.geometry.attributes.position.needsUpdate = true;
    if (climate.lightning > 0.8) {
      // reuse a persistent light instead of allocating each bolt
      if (!this.bolt) { this.bolt = new THREE.PointLight(0xcfe0ff, 0, 600); this.scene.add(this.bolt); }
      this.bolt.position.copy(camera.position).add(new THREE.Vector3((Math.random() - 0.5) * 200, 80, (Math.random() - 0.5) * 200));
      this.bolt.intensity = 30;
    }
    if (this.bolt) this.bolt.intensity *= 0.82;
  }
}
