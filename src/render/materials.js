// PBR material layer. Every surface uses Babylon PBRMaterial (metallic/roughness
// workflow, image-based lighting from a procedurally generated sky cube). The
// subclass keeps the StandardMaterial property names used throughout the
// procedural builders (diffuseColor/diffuseTexture/specularColor/specularPower)
// so existing content code stays readable while the renderer is fully PBR.
// Procedural canvas textures (cached per scene) add wood planks, sailcloth,
// plaster/stone, roof tile/thatch and cobble detail without external assets.
import { PBRMaterial, Color3, CubeTexture, Texture, DynamicTexture } from '@babylonjs/core';
import { hashString, mulberry32, clamp } from '../core/rng.js';

const texCache = new Map();

function seeded(key) {
  return mulberry32(hashString(key));
}

function toRgb(hex) {
  const h = hex.replace('#', '');
  const s = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}
function rgba(hex, a) {
  const [r, g, b] = toRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
function shadeHex(hex, amount) {
  const [r, g, b] = toRgb(hex);
  const f = (v) => clamp(Math.round(amount >= 0 ? v + (255 - v) * amount : v * (1 + amount)), 0, 255);
  return `#${[f(r), f(g), f(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export function proceduralTexture(scene, key, width, height, draw) {
  const k = `${scene.uid || 0}:${key}`;
  if (texCache.has(k)) return texCache.get(k);
  const dt = new DynamicTexture(`proc_${key}`, { width, height }, scene, true);
  const ctx = dt.getContext();
  draw(ctx, width, height);
  dt.update();
  dt.wrapU = Texture.WRAP_ADDRESSMODE;
  dt.wrapV = Texture.WRAP_ADDRESSMODE;
  try { dt.anisotropicFilteringLevel = 4; } catch { /* optional */ }
  // Procedural textures are shared across materials and scene rebuilds; do not
  // let one material/root dispose tear down the cached GPU texture. The engine
  // releases it when the scene itself is disposed.
  const realDispose = dt.dispose.bind(dt);
  dt.dispose = () => {};
  scene.onDisposeObservable?.addOnce?.(() => { try { realDispose(); } catch { /* ignore */ } });
  texCache.set(k, dt);
  return dt;
}

function noiseBlotches(ctx, w, h, rand, count, color, maxAlpha, minR = 14, maxR = 56) {
  for (let i = 0; i < count; i++) {
    const x = rand() * w, y = rand() * h, r = minR + rand() * (maxR - minR);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(color, maxAlpha * (0.35 + rand() * 0.65)));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

// Neutral plaster/stucco detail multiplied by a style colour.
export function plasterTexture(scene) {
  return proceduralTexture(scene, 'plaster', 256, 256, (ctx, w, h) => {
    const rand = seeded('plaster');
    ctx.fillStyle = '#f5f0e5'; ctx.fillRect(0, 0, w, h);
    noiseBlotches(ctx, w, h, rand, 18, '#7a6650', 0.12, 18, 70);
    noiseBlotches(ctx, w, h, rand, 10, '#ffffff', 0.14, 10, 46);
    // Fine grain.
    for (let i = 0; i < 1100; i++) {
      ctx.fillStyle = rand() < 0.5 ? `rgba(70,55,40,${0.025 + rand() * 0.04})` : `rgba(255,255,255,${0.03 + rand() * 0.04})`;
      ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2);
    }
    // Hairline cracks and a damp base band.
    ctx.strokeStyle = 'rgba(66,52,38,0.16)'; ctx.lineWidth = 1;
    for (let c = 0; c < 4; c++) {
      let x = rand() * w, y = rand() * h * 0.7;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 0; s < 7; s++) { x += (rand() - 0.5) * 16; y += 8 + rand() * 16; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    const g = ctx.createLinearGradient(0, h * 0.72, 0, h);
    g.addColorStop(0, 'rgba(58,44,30,0)'); g.addColorStop(1, 'rgba(58,44,30,0.22)');
    ctx.fillStyle = g; ctx.fillRect(0, h * 0.72, w, h * 0.28);
  });
}

// Neutral stone/brick courses multiplied by a stone colour.
export function stoneTexture(scene) {
  return proceduralTexture(scene, 'stone', 256, 256, (ctx, w, h) => {
    const rand = seeded('stone');
    ctx.fillStyle = '#f1ede2'; ctx.fillRect(0, 0, w, h);
    const rowH = 32;
    for (let y = 0, row = 0; y < h; y += rowH, row++) {
      const off = row % 2 ? 20 : 0;
      for (let x = -40; x < w; x += 40) {
        const bx = x + off + rand() * 4, bw = 38 + rand() * 4;
        ctx.fillStyle = `rgba(${rand() < 0.5 ? '40,34,26' : '255,250,238'},${0.03 + rand() * 0.08})`;
        ctx.fillRect(bx, y, bw, rowH);
        ctx.fillStyle = 'rgba(48,40,30,0.28)';
        ctx.fillRect(bx, y, bw, 1.5);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(bx, y + 2, bw, 1.5);
      }
      ctx.fillStyle = 'rgba(45,37,28,0.30)';
      ctx.fillRect(0, y, w, 2);
    }
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = `rgba(64,88,44,${0.05 + rand() * 0.12})`;
      ctx.beginPath(); ctx.arc(rand() * w, rand() * h, 1 + rand() * 5, 0, Math.PI * 2); ctx.fill();
    }
    noiseBlotches(ctx, w, h, rand, 8, '#4c4234', 0.10, 12, 42);
  });
}

// Neutral roof tile rows (rounded terracotta courses) multiplied by roof colour.
export function roofTileTexture(scene) {
  return proceduralTexture(scene, 'rooftile', 256, 256, (ctx, w, h) => {
    const rand = seeded('rooftile');
    ctx.fillStyle = '#f2e9dc'; ctx.fillRect(0, 0, w, h);
    const rowH = 26;
    for (let y = 0, row = 0; y < h; y += rowH, row++) {
      const off = row % 2 ? 14 : 0;
      for (let x = -28; x < w; x += 28) {
        const bx = x + off, bw = 26;
        ctx.fillStyle = `rgba(${rand() < 0.5 ? '60,36,22' : '255,246,230'},${0.04 + rand() * 0.12})`;
        ctx.fillRect(bx + 1, y + 1, bw - 2, rowH - 2);
        // Rounded tile lip highlight.
        ctx.fillStyle = 'rgba(255,250,240,0.20)';
        ctx.fillRect(bx + 2, y + rowH - 7, bw - 4, 3);
        ctx.fillStyle = 'rgba(44,26,16,0.34)';
        ctx.fillRect(bx, y, 2, rowH);
      }
      ctx.fillStyle = 'rgba(42,25,15,0.38)';
      ctx.fillRect(0, y + rowH - 2, w, 3);
    }
    noiseBlotches(ctx, w, h, rand, 10, '#3a2416', 0.12, 10, 44);
  });
}

// Thatch / straw streaks multiplied by thatch colour.
export function thatchTexture(scene) {
  return proceduralTexture(scene, 'thatch', 256, 256, (ctx, w, h) => {
    const rand = seeded('thatch');
    ctx.fillStyle = '#f1e6cc'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 22) {
      ctx.fillStyle = 'rgba(64,42,18,0.16)';
      ctx.fillRect(0, y, w, 3);
    }
    for (let i = 0; i < 1500; i++) {
      const x = rand() * w, y = rand() * h, len = 8 + rand() * 24;
      const lean = (rand() - 0.5) * 7;
      ctx.strokeStyle = rand() < 0.5 ? `rgba(78,52,22,${0.10 + rand() * 0.20})` : `rgba(255,246,212,${0.10 + rand() * 0.22})`;
      ctx.lineWidth = 1 + rand() * 1.2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + lean, y + len); ctx.stroke();
    }
  });
}

// Neutral wood grain / planking for materials that keep their own tint.
export function woodGrainTexture(scene) {
  return proceduralTexture(scene, 'woodgrain', 256, 256, (ctx, w, h) => {
    const rand = seeded('woodgrain');
    ctx.fillStyle = '#f2ede3'; ctx.fillRect(0, 0, w, h);
    const plankW = 32;
    for (let x = 0; x < w; x += plankW) {
      const tone = rand();
      ctx.fillStyle = tone < 0.5 ? `rgba(60,38,20,${0.03 + rand() * 0.07})` : `rgba(255,250,235,${0.04 + rand() * 0.08})`;
      ctx.fillRect(x, 0, plankW, h);
      ctx.fillStyle = 'rgba(45,28,14,0.34)';
      ctx.fillRect(x, 0, 2, h);
      ctx.fillStyle = 'rgba(255,250,235,0.20)';
      ctx.fillRect(x + 2, 0, 1.5, h);
      for (let g = 0; g < 9; g++) {
        const gx = x + 4 + rand() * (plankW - 8);
        ctx.strokeStyle = `rgba(62,40,20,${0.05 + rand() * 0.07})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        let y = 0, xx = gx;
        ctx.moveTo(xx, y);
        while (y < h) { y += 18 + rand() * 18; xx += (rand() - 0.5) * 3; ctx.lineTo(xx, y); }
        ctx.stroke();
      }
      // Occasional knot.
      if (rand() < 0.45) {
        const ky = rand() * h, kx = x + 8 + rand() * (plankW - 16);
        ctx.strokeStyle = 'rgba(50,32,16,0.30)'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.ellipse(kx, ky, 2.2 + rand() * 2, 4 + rand() * 3, 0, 0, Math.PI * 2); ctx.stroke();
      }
      // Nails near the seams.
      ctx.fillStyle = 'rgba(35,28,22,0.42)';
      for (let y = 14; y < h; y += 64) {
        ctx.beginPath(); ctx.arc(x + 7, y + rand() * 6, 1.6, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(x + plankW - 7, y + rand() * 6, 1.6, 0, Math.PI * 2); ctx.fill();
      }
    }
  });
}

// Baked-colour planked wood (ship hulls, docks, crates, barrels).
export function woodPlankTexture(scene, key, { base = '#6b4a2f', plank = '#8a6238', grain = '#3a2617', accent = null } = {}) {
  return proceduralTexture(scene, `woodplank_${key}`, 256, 256, (ctx, w, h) => {
    const rand = seeded(`woodplank:${key}`);
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    const plankW = 32;
    for (let x = 0; x < w; x += plankW) {
      const t = 0.25 + rand() * 0.5;
      ctx.fillStyle = t < 0.5 ? rgba(plank, 0.25 + rand() * 0.35) : rgba(grain, 0.06 + rand() * 0.14);
      ctx.fillRect(x, 0, plankW, h);
      ctx.fillStyle = rgba(grain, 0.55);
      ctx.fillRect(x, 0, 2, h);
      ctx.fillStyle = 'rgba(255,235,205,0.10)';
      ctx.fillRect(x + 2, 0, 1.5, h);
      for (let g = 0; g < 10; g++) {
        let y = 0, xx = x + 4 + rand() * (plankW - 8);
        ctx.strokeStyle = rgba(grain, 0.10 + rand() * 0.16);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(xx, y);
        while (y < h) { y += 16 + rand() * 22; xx += (rand() - 0.5) * 4; ctx.lineTo(xx, y); }
        ctx.stroke();
      }
      if (rand() < 0.5) {
        const ky = rand() * h, kx = x + 8 + rand() * (plankW - 16);
        ctx.strokeStyle = rgba(grain, 0.42); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(kx, ky, 2.5, 5, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(20,14,10,0.48)';
      for (let y = 12; y < h; y += 64) {
        ctx.beginPath(); ctx.arc(x + 7, y + rand() * 5, 1.7, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(x + plankW - 7, y + rand() * 5, 1.7, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (accent) {
      // Hull stripe: u=0 and u=.5 are the two sides of the hull.
      ctx.fillStyle = rgba(accent, 0.82);
      for (const x of [0, w / 2]) {
        ctx.fillRect(x - 7, 0, 14, h);
        ctx.fillRect((x + w) % w - 1, 0, 2, h);
      }
      ctx.fillStyle = 'rgba(255,240,205,0.22)';
      for (const x of [0, w / 2]) ctx.fillRect(x - 8, 0, 2, h);
    }
    // A little wear/salt near the top edge of the tile.
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,240,215,0.05)'); g.addColorStop(1, 'rgba(10,8,6,0.08)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

// Sailcloth with seams, patches and a nation trim band.
export function sailTexture(scene, nation = 'Neutral') {
  const accent = {
    England: '#a83d34', France: '#3f62a8', Spain: '#c99b34', Netherlands: '#d07432',
    Pirate: '#8a2f2b', Native: '#5f8a4c', Neutral: '#b08a58',
  }[nation] || '#b08a58';
  return proceduralTexture(scene, `sail_${nation}`, 256, 256, (ctx, w, h) => {
    const rand = seeded(`sail:${nation}`);
    ctx.fillStyle = '#e9dfc7'; ctx.fillRect(0, 0, w, h);
    // Subtle weave.
    for (let y = 0; y < h; y += 4) {
      ctx.fillStyle = `rgba(120,100,70,${0.025 + (y % 8 ? 0 : 0.02)})`;
      ctx.fillRect(0, y, w, 1);
    }
    for (let x = 0; x < w; x += 4) {
      ctx.fillStyle = `rgba(120,100,70,${0.02 + (x % 8 ? 0 : 0.015)})`;
      ctx.fillRect(x, 0, 1, h);
    }
    // Vertical cloth panels / seams.
    for (let x = 32; x < w; x += 32) {
      ctx.fillStyle = 'rgba(128,108,76,0.28)'; ctx.fillRect(x - 1, 0, 2, h);
      ctx.fillStyle = 'rgba(255,248,226,0.28)'; ctx.fillRect(x + 1, 0, 1.5, h);
      ctx.fillStyle = 'rgba(90,72,48,0.30)';
      for (let y = 6; y < h; y += 16) ctx.fillRect(x - 3, y, 6, 1);
    }
    for (const y of [88, 176]) {
      ctx.fillStyle = 'rgba(128,108,76,0.22)'; ctx.fillRect(0, y, w, 2);
      ctx.fillStyle = 'rgba(255,248,226,0.16)'; ctx.fillRect(0, y + 2, w, 1);
    }
    // Sun-bleached patches and weathering.
    for (let i = 0; i < 7; i++) {
      const pw = 18 + rand() * 34, ph = 14 + rand() * 28;
      ctx.fillStyle = i % 2 ? `rgba(160,140,104,${0.10 + rand() * 0.10})` : `rgba(255,246,222,${0.10 + rand() * 0.14})`;
      ctx.fillRect(rand() * (w - pw), rand() * (h - ph), pw, ph);
      ctx.strokeStyle = 'rgba(100,82,56,0.18)'; ctx.lineWidth = 1;
      ctx.strokeRect(rand() * (w - pw), rand() * (h - ph), pw, ph);
    }
    noiseBlotches(ctx, w, h, rand, 8, '#8a7654', 0.12, 20, 64);
    const g = ctx.createLinearGradient(0, h * 0.72, 0, h);
    g.addColorStop(0, 'rgba(110,92,62,0)'); g.addColorStop(1, 'rgba(110,92,62,0.26)');
    ctx.fillStyle = g; ctx.fillRect(0, h * 0.72, w, h * 0.28);
    // Woven trim band.
    ctx.fillStyle = rgba(accent, 0.58); ctx.fillRect(0, h - 22, w, 12);
    ctx.fillStyle = 'rgba(255,240,210,0.16)'; ctx.fillRect(0, h - 24, w, 2);
    ctx.fillStyle = rgba(accent, 0.32); ctx.fillRect(0, 18, w, 4);
  });
}

// Neutral sand grain/ripples for dig sites and beaches.
export function sandTexture(scene) {
  return proceduralTexture(scene, 'sand', 256, 256, (ctx, w, h) => {
    const rand = seeded('sand');
    ctx.fillStyle = '#f2ecdf'; ctx.fillRect(0, 0, w, h);
    noiseBlotches(ctx, w, h, rand, 14, '#7a6648', 0.13, 14, 52);
    noiseBlotches(ctx, w, h, rand, 8, '#ffffff', 0.14, 10, 40);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = rand() < 0.5 ? `rgba(90,72,44,${0.04 + rand() * 0.08})` : `rgba(255,255,248,${0.06 + rand() * 0.08})`;
      ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2);
    }
    ctx.strokeStyle = 'rgba(116,92,58,0.13)'; ctx.lineWidth = 1.5;
    for (let r = 0; r < 7; r++) {
      const y0 = rand() * h;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 16) ctx.lineTo(x, y0 + Math.sin(x * 0.045 + r) * 5);
      ctx.stroke();
    }
  });
}

// Neutral grass/moss tone variation.
export function grassTexture(scene) {
  return proceduralTexture(scene, 'grass', 256, 256, (ctx, w, h) => {
    const rand = seeded('grass');
    ctx.fillStyle = '#eef0e0'; ctx.fillRect(0, 0, w, h);
    noiseBlotches(ctx, w, h, rand, 20, '#31481f', 0.18, 12, 58);
    noiseBlotches(ctx, w, h, rand, 10, '#e8f0c8', 0.12, 10, 42);
    for (let i = 0; i < 1200; i++) {
      const x = rand() * w, y = rand() * h;
      ctx.strokeStyle = rand() < 0.5 ? `rgba(40,62,24,${0.08 + rand() * 0.16})` : `rgba(235,244,196,${0.06 + rand() * 0.12})`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - 0.5) * 3, y - 2 - rand() * 4); ctx.stroke();
    }
  });
}

// Baked tropical foliage (palms and bushes).
export function foliageTexture(scene) {
  return proceduralTexture(scene, 'foliage', 128, 128, (ctx, w, h) => {
    const rand = seeded('foliage');
    ctx.fillStyle = '#3e7a38'; ctx.fillRect(0, 0, w, h);
    noiseBlotches(ctx, w, h, rand, 12, '#1f4a24', 0.35, 8, 34);
    noiseBlotches(ctx, w, h, rand, 8, '#84b858', 0.30, 6, 28);
    ctx.strokeStyle = 'rgba(24,58,22,0.55)'; ctx.lineWidth = 0.8;
    for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 5 + rand() * 3, y + (rand() - 0.5) * 4); ctx.stroke();
    }
  });
}

// Warm emissive window pane (used as albedo + emissive map).
export function windowTexture(scene) {
  return proceduralTexture(scene, 'window', 128, 192, (ctx, w, h) => {
    ctx.fillStyle = '#2b1f16'; ctx.fillRect(0, 0, w, h);
    // Frame.
    ctx.fillStyle = '#4a3422'; ctx.fillRect(5, 5, w - 10, h - 10);
    const g = ctx.createLinearGradient(0, 14, 0, h - 14);
    g.addColorStop(0, '#ffe1a2'); g.addColorStop(0.55, '#f7b866'); g.addColorStop(1, '#c97a3a');
    ctx.fillStyle = g; ctx.fillRect(14, 14, w - 28, h - 28);
    // Reflection highlight.
    ctx.fillStyle = 'rgba(255,250,225,0.28)';
    ctx.beginPath(); ctx.moveTo(20, 14); ctx.lineTo(48, 14); ctx.lineTo(24, h - 14); ctx.lineTo(14, h - 14); ctx.closePath(); ctx.fill();
    // Mullions.
    ctx.fillStyle = '#3a281b'; ctx.fillRect(w / 2 - 3, 14, 6, h - 28); ctx.fillRect(14, h * 0.46, w - 28, 5);
    ctx.fillRect(10, 10, w - 20, 4);
    // Shutters / sill hints.
    ctx.fillStyle = '#5a4028'; ctx.fillRect(0, h - 12, w, 10);
    ctx.fillStyle = 'rgba(25,18,12,0.35)'; ctx.fillRect(0, h - 4, w, 4);
  });
}

// Irregular cobblestone paving.
export function cobbleTexture(scene, key, hex) {
  return proceduralTexture(scene, `cobble_${key}`, 256, 256, (ctx, w, h) => {
    const rand = seeded(`cobble:${key}`);
    ctx.fillStyle = shadeHex(hex, -0.35); ctx.fillRect(0, 0, w, h);
    const rowH = 30;
    for (let y = 0, row = 0; y < h; y += rowH, row++) {
      const off = row % 2 ? 18 : 0;
      for (let x = -44; x < w + 20; x += 36) {
        const bx = x + off + rand() * 5, by = y + 2 + rand() * 3;
        const bw = 30 + rand() * 7, bh = rowH - 5 - rand() * 4;
        const tone = shadeHex(hex, (rand() - 0.5) * 0.34);
        ctx.fillStyle = tone;
        ctx.beginPath();
        const r = 6;
        ctx.moveTo(bx + r, by); ctx.lineTo(bx + bw - r, by); ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + r);
        ctx.lineTo(bx + bw, by + bh - r); ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - r, by + bh);
        ctx.lineTo(bx + r, by + bh); ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - r);
        ctx.lineTo(bx, by + r); ctx.quadraticCurveTo(bx, by, bx + r, by); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,248,0.12)';
        ctx.fillRect(bx + 4, by + 2, bw - 8, 3);
        ctx.fillStyle = 'rgba(20,15,10,0.16)';
        ctx.fillRect(bx + 4, by + bh - 4, bw - 8, 3);
      }
    }
    noiseBlotches(ctx, w, h, rand, 10, '#2e271c', 0.12, 14, 48);
  });
}

// Striped market awning.
export function awningTexture(scene, key, hex) {
  const light = shadeHex(hex, 0.38);
  const dark = shadeHex(hex, -0.16);
  return proceduralTexture(scene, `awning_${key}`, 128, 128, (ctx, w, h) => {
    const rand = seeded(`awning:${key}`);
    ctx.fillStyle = light; ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 24) {
      ctx.fillStyle = dark; ctx.fillRect(x, 0, 12, h);
      ctx.fillStyle = 'rgba(255,250,230,0.10)'; ctx.fillRect(x + 12, 0, 2, h);
    }
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = `rgba(40,28,18,${0.03 + rand() * 0.05})`;
      ctx.fillRect(rand() * w, rand() * h, 2 + rand() * 6, 1);
    }
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,250,230,0.10)'); g.addColorStop(1, 'rgba(20,14,10,0.20)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

// ---- Material -----------------------------------------------------------

export class Mat extends PBRMaterial {
  constructor(name, scene) {
    super(name, scene);
    this.metallic = 0;
    this.roughness = 0.76;
    this.environmentIntensity = 0.4;
    this.usePhysicalLightFalloff = false;
    this.useHorizonOcclusion = true;
    this.useRadianceOcclusion = true;
    this.forceIrradianceInFragment = false;
    this._rawSpecular = new Color3(0.1, 0.1, 0.1);
    // Set-piece builders (scenes.js) and simple AI ships create bare Mat()
    // instances without textures; give those known names neutral procedural
    // detail so they multiply their colour instead of reading flat.
    this._autoKind = autoTextureKind(name);
    const auto = autoTexture(name, scene);
    if (auto) {
      this.albedoTexture = auto;
      this._autoTextured = true;
    }
  }

  set diffuseColor(v) {
    const lin = v.clone().toLinearSpace();
    if (this._autoKind === 'hullMat') {
      // Low-detail AI ships use very dark one-tone hull colours; lift them so
      // their plank texture catches the low sun instead of reading black.
      const m = Math.max(0.001, lin.r, lin.g, lin.b);
      lin.scaleInPlace(Math.min(4.2, Math.max(1.6, 0.2 / m)));
    } else if (this._autoKind === 'ground') {
      lin.scaleInPlace(1.4);
    }
    this.albedoColor = lin;
  }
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

function autoTextureKind(name) {
  const n = String(name || '');
  if (/^hullMat_/.test(n)) return 'hullMat';
  if (/^(digGrass|ruinMoss)/.test(n)) return 'ground';
  if (/^hull_|^(dtMat|tpostMat|doorMat|xMat)/.test(n)) return 'wood';
  if (/^(sailMat_|sail_)/.test(n)) return 'sail';
  if (/^digSand|^digBeach/.test(n)) return 'sand';
  if (/^ruinStone/.test(n) || /^ruin.*Stone/.test(n)) return 'stone';
  if (/^ballWall|^ceilMat|^ballCeiling/.test(n)) return 'wood';
  return null;
}

function autoTexture(name, scene) {
  const kind = autoTextureKind(name);
  if (kind === 'hullMat' || kind === 'wood') return woodGrainTexture(scene);
  if (kind === 'sail') return sailTexture(scene, 'Neutral');
  if (kind === 'sand') return sandTexture(scene);
  if (kind === 'ground') return grassTexture(scene);
  if (kind === 'stone') return stoneTexture(scene);
  return null;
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

// Procedural IBL cube: golden-hour sky above, warm horizon band, deep teal sea
// below, with a warm sun lobe. Generated as six data-URL faces so no external
// HDR asset is required.
export function createEnvironment(scene) {
  const faces = [];
  const size = 128;
  // Face order: px, py, pz, nx, ny, nz.
  const order = [
    [0.62, 0.74, 0.82], // +X horizon
    [0.4, 0.62, 0.9],   // +Y zenith
    [0.86, 0.78, 0.62], // +Z horizon (sun side)
    [0.55, 0.69, 0.8],  // -X
    [0.1, 0.22, 0.26],  // -Y sea
    [0.42, 0.58, 0.76], // -Z
  ];
  for (let i = 0; i < 6; i++) {
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    const [r, g, b] = order[i].map((v) => Math.round(v * 255));
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    if (i === 1) {
      grad.addColorStop(0, `rgb(${Math.max(0, r - 20)},${Math.max(0, g - 10)},${b})`);
      grad.addColorStop(0.55, `rgb(${r},${g},${b})`);
      grad.addColorStop(1, 'rgb(226,190,156)');
    } else if (i === 4) {
      grad.addColorStop(0, 'rgb(38,92,102)');
      grad.addColorStop(0.5, 'rgb(16,48,62)');
      grad.addColorStop(1, 'rgb(8,26,40)');
    } else {
      grad.addColorStop(0, `rgb(${Math.min(255, r + 28)},${Math.min(255, g + 34)},${Math.min(255, b + 38)})`);
      grad.addColorStop(0.45, `rgb(${r},${g},${b})`);
      grad.addColorStop(0.72, `rgb(${Math.min(255, r + 36)},${Math.min(255, g + 20)},${Math.min(255, b + 6)})`);
      grad.addColorStop(1, 'rgb(24,58,72)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    // Sun glow on +Z and warm horizon bloom.
    if (i === 2) {
      const sun = ctx.createRadialGradient(82, 40, 2, 82, 40, 56);
      sun.addColorStop(0, 'rgba(255,248,224,1)');
      sun.addColorStop(0.22, 'rgba(255,222,158,.62)');
      sun.addColorStop(0.55, 'rgba(255,196,120,.24)');
      sun.addColorStop(1, 'rgba(255,196,120,0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, size, size);
    }
    faces.push(c.toDataURL('image/png'));
  }
  const cube = new CubeTexture('', scene, null, false, faces, null, null, undefined, false, undefined, true);
  cube.gammaSpace = true;
  cube.level = 0.45;
  if (cube.getInternalTexture) cube.getInternalTexture().generateMipMaps = true;
  scene.environmentTexture = cube;
  scene.environmentIntensity = 0.42;
  return cube;
}

export { Texture };
