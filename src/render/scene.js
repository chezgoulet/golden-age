// Babylon bootstrap: WebGPU where available, WebGL2 fallback, adaptive quality,
// lighting, fog, shadow and post-processing. Everything else (ocean, sky,
// ships, towns) attaches to the scene created here.
import { createEnvironment } from './materials.js';
import {
  Engine, Scene, Vector3, Color3, Color4, HemisphericLight, DirectionalLight,
  ShadowGenerator, ArcRotateCamera, DefaultRenderingPipeline, GlowLayer, ImageProcessingConfiguration,
} from '@babylonjs/core';

export function autoQualityFor(backend) {
  return backend === 'webgpu' ? 'high' : 'medium';
}

export async function createRenderer(canvas, { quality = 'auto' } = {}) {
  let engine = null;
  let backend = 'webgl2';
  const wantWebGPU = quality !== 'low' && typeof navigator !== 'undefined' && navigator.gpu;
  if (wantWebGPU) {
    let gpu = null;
    try {
      // Probe for an adapter first: `navigator.gpu` can exist on a machine
      // with no usable WebGPU adapter, and constructing WebGPUEngine in that
      // case logs a fatal error before we can fall back to WebGL2.
      const adapter = (await navigator.gpu.requestAdapter?.())
        || (await navigator.gpu.requestAdapter?.({ powerPreference: 'high-performance' }));
      if (!adapter) throw new Error('No WebGPU adapter');
      const { WebGPUEngine } = await import('@babylonjs/core/Engines/webgpuEngine');
      gpu = new WebGPUEngine(canvas, { antialias: true, stencil: true, adaptToDeviceRatio: true });
      await Promise.race([
        gpu.initAsync(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('WebGPU init timeout')), 4000)),
      ]);
      engine = gpu;
      backend = 'webgpu';
    } catch (err) {
      console.info('[render] WebGPU unavailable, falling back to WebGL2:', err?.message);
      try { gpu?.dispose?.(); } catch { /* ignore cleanup errors */ }
      engine = null;
    }
  }
  if (!engine) {
    engine = new Engine(canvas, true, {
      preserveDrawingBuffer: false, stencil: true, antialias: true,
      powerPreference: 'high-performance', adaptToDeviceRatio: true,
      doNotHandleContextLost: false,
    });
  }
  const scene = new Scene(engine);
  scene.autoClear = true;
  scene.autoClearColor = true;
  scene.autoClearDepthAndStencil = true;
  scene.clearColor = new Color4(0.16, 0.27, 0.36, 1);
  scene.ambientColor = new Color3(0.16, 0.19, 0.22);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.00011;
  scene.fogColor = new Color3(0.74, 0.74, 0.68);
  const env = createEnvironment(scene);
  const ip = scene.imageProcessingConfiguration;
  ip.toneMappingEnabled = true;
  ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  ip.exposure = 1.14;
  ip.contrast = 1.12;
  // Dithering avoids banding in the golden-hour sky/haze gradient on PBR
  // materials; sky/ocean are custom shaders and grade themselves.
  ip.ditheringEnabled = true;

  const camera = new ArcRotateCamera('playerCamera', -Math.PI / 2, 1.18, 38, new Vector3(0, 6, 0), scene);
  camera.minZ = 0.4;
  camera.maxZ = 12000;
  camera.lowerBetaLimit = 0.15;
  camera.upperBetaLimit = 1.52;
  camera.lowerRadiusLimit = 6;
  camera.upperRadiusLimit = 600;
  camera.wheelPrecision = 2.2;
  camera.panningSensibility = 0;
  camera.fov = 0.92;
  camera.attachControl(canvas, true);

  const hemi = new HemisphericLight('hemi', new Vector3(0.3, 1, -0.2), scene);
  hemi.intensity = 0.82;
  hemi.diffuse = new Color3(0.66, 0.79, 1);
  hemi.groundColor = new Color3(0.30, 0.25, 0.18);

  const sun = new DirectionalLight('sun', new Vector3(-0.4, -1, -0.3), scene);
  sun.intensity = 1.72;
  sun.diffuse = new Color3(1, 0.84, 0.62);
  sun.position = new Vector3(200, 400, 200);
  const createShadows = () => {
    const generator = new ShadowGenerator(1024, sun);
    generator.usePercentageCloserFiltering = true;
    generator.filteringQuality = ShadowGenerator.QUALITY_LOW;
    generator.bias = 0.002;
    return generator;
  };
  let shadows = createShadows();

  // Glow is the single largest per-frame cost on mid-range GPUs when run at
  // full resolution. Render its intermediate target at 0.4x and a small blur
  // kernel; it stays subtle and off on low/medium presets.
  const glow = new GlowLayer('glow', scene, { mainTextureRatio: 0.25, blurKernelSize: 8 });
  glow.intensity = 0.28;
  // Only emissive meshes (lanterns, lit windows, muzzle flashes, gallery glass)
  // need to enter the glow pass. By default GlowLayer re-renders the entire
  // scene into its target (~1.5 ms/frame at 1080p WebGPU); restricting it to
  // lit materials keeps the bloom while drawing a handful of meshes.
  glow.setExcludedByDefault(true);
  const glowIncluded = new Set();
  const considerGlow = (mesh) => {
    const mat = mesh?.material;
    if (!mat) return;
    const e = mat.emissiveColor;
    const lit = !!mat.emissiveTexture || (e && Math.max(e.r, e.g, e.b) > 0.05);
    if (lit) {
      if (!glowIncluded.has(mesh.uniqueId)) { glowIncluded.add(mesh.uniqueId); glow.addIncludedOnlyMesh(mesh); }
    } else if (glowIncluded.has(mesh.uniqueId)) {
      glowIncluded.delete(mesh.uniqueId); glow.removeIncludedOnlyMesh(mesh);
    }
  };
  for (const m of scene.meshes) considerGlow(m);
  scene.onNewMeshAddedObservable.add((mesh) => {
    considerGlow(mesh);
    mesh.onMaterialChangedObservable?.add?.(() => considerGlow(mesh));
  });
  glow.isEnabled = false;

  // The DefaultRenderingPipeline in Babylon 9 can leave scene.autoClear
  // disabled after a rebuild, producing a stale framebuffer in some drivers.
  // We prefer the engine's MSAA and a clean, always-cleared backbuffer.
  const pipeline = null;

  const renderer = {
    engine, scene, camera, sun, hemi, shadows, glow, pipeline, backend, env,
    quality: 'high',
    glowWanted: true,
    autoQuality() { return autoQualityFor(backend); },
    applyQuality(level) {
      renderer.quality = level;
      const scale = { low: 0.6, medium: 0.8, high: 1 }[level] ?? 1;
      engine.setHardwareScalingLevel(1 / scale);
      scene.fogDensity = level === 'low' ? 0.00024 : 0.00011;
      // Keep the glow layer available on high (low-res target) for emissive
      // lanterns/glints, but leave it off on low/medium where it costs frames.
      glow.isEnabled = !!renderer.glowWanted && level === 'high';
      if (level === 'low') {
        if (shadows) { shadows.dispose(); shadows = null; renderer.shadows = null; }
      } else if (!shadows) {
        shadows = createShadows();
        renderer.shadows = shadows;
      }
    },
    setQuality: (level) => renderer.applyQuality(level),
    setGlow: (v) => { renderer.glowWanted = !!v; glow.isEnabled = renderer.glowWanted && renderer.quality === 'high'; },
    resize() { engine.resize(); },
    render() { scene.render(); },
    dispose() { scene.dispose(); engine.dispose(); },
  };
  renderer.applyQuality(quality === 'auto' ? renderer.autoQuality() : quality);
  window.addEventListener('resize', () => engine.resize());
  return renderer;
}

// Adaptive quality by measured frame time. Never drops below 30 fps target.
export class QualityController {
  constructor(renderer, { target = 60, floor = 30 } = {}) {
    this.renderer = renderer;
    this.target = target;
    this.floor = floor;
    this.samples = [];
    this.level = renderer.quality || 'high';
    this.timer = 0;
  }
  update(dt) {
    this.samples.push(dt);
    if (this.samples.length > 90) this.samples.shift();
    this.timer += dt;
    if (this.timer < 2.5) return this.level;
    this.timer = 0;
    const avg = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
    const fps = 1 / avg;
    if (fps < 48 && this.level !== 'low') {
      this.level = this.level === 'high' ? 'medium' : 'low';
      this.renderer.setQuality(this.level);
    } else if (fps > 58 && this.level !== 'high' && this.samples.length > 60) {
      this.level = this.level === 'low' ? 'medium' : 'high';
      this.renderer.setQuality(this.level);
    }
    return this.level;
  }
}

export function colorFromHex(hex, alpha = 1) {
  return Color4.FromHexString(hex.length === 7 ? hex + 'ff' : hex);
}
export function c3(hex) { return Color3.FromHexString(hex); }
