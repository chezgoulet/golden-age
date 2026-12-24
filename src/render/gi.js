// Runtime image-based lighting probes for ports, plus screen-space volumetric
// light scattering (god rays) on WebGL2. A port probe captures the actual town
// into a 128px cube once on entry and again at dusk, and feeds it to every PBR
// material in that town. This is real-time local GI (specular IBL), not just the
// global sky probe.
import {
  ReflectionProbe, RenderTargetTexture, Vector3, Color4, MeshBuilder,
  StandardMaterial, Color3, Texture, VolumetricLightScatteringPostProcess,
} from '@babylonjs/core';

export function createTownGI(scene, portVisual, { night = false } = {}) {
  if (!portVisual?.root) return null;
  const probe = new ReflectionProbe(`gi_${portVisual.layout.portId}_${Date.now()}`, 128, scene, true);
  const pos = portVisual.root.position;
  probe.position = new Vector3(pos.x, 12, pos.z);
  probe.renderList = portVisual.root.getChildMeshes().filter((m) => m.isVisible && !m.name.startsWith('sky'));
  probe.clearColor = new Color4(night ? 0.028 : 0.58, night ? 0.045 : 0.64, night ? 0.085 : 0.68, 1);
  probe.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  probe.cubeTexture.gammaSpace = true;
  const materials = new Set();
  for (const mesh of probe.renderList) if (mesh.material) materials.add(mesh.material);
  const originals = new Map();
  let applied = 0;
  let attached = false;
  let disposed = false;
  function attach() {
    if (disposed || attached) return;
    attached = true;
    applied = 0;
    for (const m of materials) {
      try {
        if (!originals.has(m)) originals.set(m, { reflection: m.reflectionTexture ?? null, env: m.environmentIntensity });
        if (m.reflectionTexture == null || m.reflectionTexture === scene.environmentTexture || m.reflectionTexture === probe.cubeTexture) {
          m.reflectionTexture = probe.cubeTexture;
          if (m.environmentIntensity != null) m.environmentIntensity = night ? 0.55 : 0.8;
          applied++;
        }
      } catch { /* ignore exotic materials */ }
    }
  }
  function detach() {
    if (!attached) return;
    attached = false;
    for (const m of materials) {
      try {
        const orig = originals.get(m);
        if (orig && m.reflectionTexture === probe.cubeTexture) {
          m.reflectionTexture = orig.reflection;
          if (orig.env != null) m.environmentIntensity = orig.env;
        }
      } catch { /* ignore */ }
    }
  }
  // During the probe's own six-face capture the town materials must sample
  // their original IBL, never the probe target currently being rendered (a
  // framebuffer/WebGPU usage feedback loop). Detach before each capture and
  // reattach after the cube is complete; this is deterministic on both WebGL2
  // and WebGPU regardless of first-frame pipeline compilation speed.
  const onBeforeFace = probe.cubeTexture.onBeforeRenderObservable.add(() => { detach(); });
  const onAfterCube = probe.cubeTexture.onAfterUnbindObservable.add(() => { attach(); });
  attach();
  return {
    probe,
    get materials() { return applied; },
    get night() { return night; },
    get disposed() { return disposed; },
    refresh(isNight = night) {
      if (disposed || !probe.cubeTexture) return;
      night = !!isNight;
      detach();
      probe.clearColor = new Color4(night ? 0.028 : 0.58, night ? 0.045 : 0.64, night ? 0.085 : 0.68, 1);
      probe.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
      try { probe.cubeTexture.resetRefreshCounter(); } catch { /* ignore */ }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      try {
        probe.cubeTexture.onBeforeRenderObservable.remove(onBeforeFace);
        probe.cubeTexture.onAfterUnbindObservable.remove(onAfterCube);
      } catch { /* ignore */ }
      detach();
      probe.dispose();
    },
  };
}

// Screen-space god rays. WebGL2 only: Babylon's volumetric post-process is a
// GLSL effect and the WebGPU engine does not run it, so WebGPU keeps the sky
// shader's volumetric-looking cloud/sun shading instead.
export function createGodRays(scene, camera, engine) {
  if (!engine) return null;
  try {
    const sun = MeshBuilder.CreateSphere('godRaySun', { diameter: 90, segments: 8 }, scene);
    const mat = new StandardMaterial('godRaySunMat', scene);
    mat.emissiveColor = new Color3(1, 0.78, 0.42);
    mat.disableLighting = true;
    sun.material = mat;
    sun.isPickable = false;
    sun.alwaysSelectAsActiveMesh = true;
    sun.infiniteDistance = true;
    const pp = new VolumetricLightScatteringPostProcess(
      'godrays', 1.0, camera, sun, 50, Texture.BILINEAR_SAMPLINGMODE, engine, false, scene,
    );
    pp.exposure = 0.10;
    pp.decay = 0.965;
    pp.weight = 0.5;
    pp.density = 0.8;
    pp.samples = 40;
    return {
      post: pp, sun,
      update(sunDir, { night = 0, storm = 0, camera } = {}) {
        const strength = Math.max(0, 1 - night * 2.2) * (1 - storm * 0.7);
        pp.exposure = 0.10 * strength;
        pp.isEnabled = strength > 0.04;
        if (camera) this.sun.position.copyFrom(camera.position.add(sunDir.scale(700)));
      },
      dispose() { pp.dispose(); sun.dispose(); mat.dispose(); },
    };
  } catch (err) {
    console.warn('[render] volumetric light scattering unavailable', err?.message || err);
    return null;
  }
}
