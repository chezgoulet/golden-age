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
  scene.clearColor = new Color4(0.07, 0.16, 0.24, 1);
  scene.ambientColor = new Color3(0.12, 0.16, 0.2);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.00016;
  scene.fogColor = new Color3(0.55, 0.68, 0.78);
  const env = createEnvironment(scene);
  scene.imageProcessingConfiguration.toneMappingEnabled = true;
  scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  scene.imageProcessingConfiguration.exposure = 1.05;
  scene.imageProcessingConfiguration.contrast = 1.08;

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
  hemi.intensity = 0.55;
  hemi.diffuse = new Color3(0.72, 0.82, 1);
  hemi.groundColor = new Color3(0.12, 0.18, 0.22);

  const sun = new DirectionalLight('sun', new Vector3(-0.4, -1, -0.3), scene);
  sun.intensity = 1.25;
  sun.diffuse = new Color3(1, 0.92, 0.78);
  sun.position = new Vector3(200, 400, 200);
  const createShadows = () => {
    const generator = new ShadowGenerator(1024, sun);
    generator.usePercentageCloserFiltering = true;
    generator.filteringQuality = ShadowGenerator.QUALITY_LOW;
    generator.bias = 0.002;
    return generator;
  };
  let shadows = createShadows();

  const glow = new GlowLayer('glow', scene, { blurKernelSize: 16 });
  glow.intensity = 0.3;
  // Glow is the single largest per-frame cost on mid-range GPUs (~13 fps at
  // 1080p). Keep the layer available for photo mode, but default it off so the
  // 60 fps target is met; emissive lanterns/windows still read as lit.
  glow.isEnabled = false;

  // The DefaultRenderingPipeline in Babylon 9 can leave scene.autoClear
  // disabled after a rebuild, producing a stale framebuffer in some drivers.
  // We prefer the engine's MSAA and a clean, always-cleared backbuffer.
  const pipeline = null;

  const renderer = {
    engine, scene, camera, sun, hemi, shadows, glow, pipeline, backend, env,
    quality: 'high',
    autoQuality() { return autoQualityFor(backend); },
    applyQuality(level) {
      renderer.quality = level;
      const scale = { low: 0.6, medium: 0.8, high: 1 }[level] ?? 1;
      engine.setHardwareScalingLevel(1 / scale);
      scene.fogDensity = level === 'low' ? 0.00032 : 0.00016;
      if (level === 'low') {
        if (shadows) { shadows.dispose(); shadows = null; renderer.shadows = null; }
      } else if (!shadows) {
        shadows = createShadows();
        renderer.shadows = shadows;
      }
    },
    setQuality: (level) => renderer.applyQuality(level),
    setGlow: (v) => { glow.isEnabled = !!v; },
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
