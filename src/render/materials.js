// PBR material layer. Every surface uses Babylon PBRMaterial (metallic/roughness
// workflow, image-based lighting from a procedurally generated sky cube). The
// subclass keeps the StandardMaterial property names used throughout the
// procedural builders (diffuseColor/diffuseTexture/specularColor/specularPower)
// so existing content code stays readable while the renderer is fully PBR.
import { PBRMaterial, Color3, CubeTexture, Texture } from '@babylonjs/core';

export class Mat extends PBRMaterial {
  constructor(name, scene) {
    super(name, scene);
    this.metallic = 0;
    this.roughness = 0.76;
    this.environmentIntensity = 0.35;
    this.usePhysicalLightFalloff = false;
    this.useHorizonOcclusion = true;
    this.useRadianceOcclusion = true;
    this.forceIrradianceInFragment = false;
    this._rawSpecular = new Color3(0.1, 0.1, 0.1);
  }

  set diffuseColor(v) { this.albedoColor = v.clone().toLinearSpace(); }
  get diffuseColor() { return this.albedoColor; }
  set diffuseTexture(v) {
    this.albedoTexture = v;
    if (v) {
      this.useAlphaFromAlbedoTexture = !!v.hasAlpha;
    }
  }
  get diffuseTexture() { return this.albedoTexture; }
  set specularColor(v) {
    this._rawSpecular = v;
    const l = (v.r + v.g + v.b) / 3;
    // Rough non-metals get bright specular defaults; polished metals get low
    // roughness and a metallic response.
    this.metallic = Math.max(0, Math.min(0.9, (l - 0.25) * 1.1));
    this.roughness = Math.max(0.12, Math.min(1, 1 - l * 0.75));
  }
  get specularColor() { return this._rawSpecular; }
  set specularPower(v) { this.roughness = Math.max(0.08, Math.min(1, 1 / (1 + Math.max(1, v) * 0.02))); }
  get specularPower() { return 32; }
  get useVertexColors() { return true; }
  set useVertexColors(_v) { /* vertex colours are always honoured by PBR */ }
}

export function makePBR(scene, name, hex, { roughness = 0.76, metallic = 0, texture = null, emissive = null } = {}) {
  const m = new Mat(name, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.roughness = roughness;
  m.metallic = metallic;
  if (texture) m.diffuseTexture = texture;
  if (emissive) m.emissiveColor = emissive;
  return m;
}

// Procedural IBL cube: sky above, sea/land below, with a warm sun lobe. Generated
// as six data-URL faces so no external HDR asset is required.
export function createEnvironment(scene) {
  const faces = [];
  const size = 128;
  // Face order: px, py, pz, nx, ny, nz.
  const order = [
    [0.46, 0.66, 0.82], // +X horizon
    [0.3, 0.56, 0.9],   // +Y zenith
    [0.52, 0.7, 0.84],  // +Z horizon (sun)
    [0.44, 0.64, 0.8],  // -X
    [0.16, 0.28, 0.2],  // -Y ground/sea
    [0.3, 0.46, 0.7],   // -Z
  ];
  for (let i = 0; i < 6; i++) {
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    const [r, g, b] = order[i].map((v) => Math.round(v * 255));
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    if (i === 1) {
      grad.addColorStop(0, `rgb(${r},${g},${b})`);
      grad.addColorStop(1, 'rgb(150,190,220)');
    } else if (i === 4) {
      grad.addColorStop(0, `rgb(${r + 10},${g + 20},${b + 10})`);
      grad.addColorStop(1, 'rgb(40,70,55)');
    } else {
      grad.addColorStop(0, `rgb(${Math.min(255, r + 60)},${Math.min(255, g + 50)},${Math.min(255, b + 40)})`);
      grad.addColorStop(0.55, `rgb(${r},${g},${b})`);
      grad.addColorStop(1, 'rgb(35,60,45)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    // Sun glow on +Z.
    if (i === 2) {
      const sun = ctx.createRadialGradient(80, 34, 2, 80, 34, 46);
      sun.addColorStop(0, 'rgba(255,244,210,1)');
      sun.addColorStop(0.25, 'rgba(255,220,150,.55)');
      sun.addColorStop(1, 'rgba(255,220,150,0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, size, size);
    }
    faces.push(c.toDataURL('image/png'));
  }
  const cube = new CubeTexture('', scene, null, false, faces, null, null, undefined, false, undefined, true);
  cube.gammaSpace = true;
  cube.level = 0.4;
  if (cube.getInternalTexture) cube.getInternalTexture().generateMipMaps = true;
  scene.environmentTexture = cube;
  scene.environmentIntensity = 0.35;
  return cube;
}

export { Texture };
