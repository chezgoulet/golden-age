// Procedural canvas textures, shared across every model. Keeps the game a
// zero-asset download while still giving PBR materials real detail.
import * as THREE from 'three';
import { mulberry32 } from '../core/rng.js';

const cache = new Map();
function tex(name, draw, { repeat = [1, 1], size = 256, srgb = true } = {}) {
  if (cache.has(name)) return cache.get(name);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  draw(ctx, size);
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  cache.set(name, t);
  return t;
}
function noise(ctx, size, rng, alpha = 0.06, light = false) {
  for (let i = 0; i < size * size * 0.35; i++) {
    const x = rng() * size, y = rng() * size;
    ctx.fillStyle = `rgba(${light ? '255,255,255' : '0,0,0'},${rng() * alpha})`;
    ctx.fillRect(x, y, 1 + rng() * 2, 1 + rng() * 2);
  }
}
export function woodTexture() {
  return tex('wood', (ctx, s) => {
    const rng = mulberry32(11);
    ctx.fillStyle = '#5a3d27'; ctx.fillRect(0, 0, s, s);
    for (let row = 0; row < 8; row++) {
      const y = (row / 8) * s;
      ctx.fillStyle = `rgb(${70 + rng() * 25},${45 + rng() * 18},${26 + rng() * 12})`;
      ctx.fillRect(0, y + 1, s, s / 8 - 2);
      for (let i = 0; i < 30; i++) {
        ctx.strokeStyle = `rgba(25,15,8,${0.06 + rng() * 0.12})`;
        ctx.beginPath();
        const yy = y + rng() * (s / 8);
        ctx.moveTo(0, yy);
        ctx.bezierCurveTo(s * 0.3, yy + rng() * 4 - 2, s * 0.6, yy - rng() * 4 + 2, s, yy + rng() * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(20,12,6,.5)'; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke();
    }
    noise(ctx, s, rng, 0.08);
  }, { repeat: [2, 2] });
}
export function deckTexture() {
  return tex('deck', (ctx, s) => {
    const rng = mulberry32(22);
    ctx.fillStyle = '#9a7a4e'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 14; i++) {
      const y = (i / 14) * s;
      ctx.fillStyle = `rgb(${140 + rng() * 30},${105 + rng() * 22},${65 + rng() * 15})`;
      ctx.fillRect(0, y, s, s / 14 - 1);
      ctx.strokeStyle = 'rgba(60,38,20,.55)';
      ctx.strokeRect(-1, y, s + 2, s / 14);
      for (let j = 0; j < 12; j++) {
        ctx.fillStyle = 'rgba(80,55,30,.25)';
        ctx.fillRect(rng() * s, y + rng() * (s / 14), 2 + rng() * 8, 1);
      }
    }
    noise(ctx, s, rng, 0.06);
  }, { repeat: [3, 3] });
}
export function sailTexture() {
  return tex('sail', (ctx, s) => {
    const rng = mulberry32(33);
    ctx.fillStyle = '#e9e0c8'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 8; i++) {
      const x = (i / 8) * s;
      ctx.strokeStyle = 'rgba(150,135,105,.35)';
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, s); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,235,.25)';
      ctx.beginPath(); ctx.moveTo(x + 2, 0); ctx.lineTo(x + 2, s); ctx.stroke();
    }
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = 'rgba(120,110,85,.25)';
      ctx.beginPath(); ctx.moveTo(0, (i / 3) * s); ctx.lineTo(s, (i / 3) * s); ctx.stroke();
    }
    // patches and stains
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = `rgba(160,140,105,${0.12 + rng() * 0.15})`;
      ctx.fillRect(rng() * s, rng() * s, 10 + rng() * 40, 8 + rng() * 30);
    }
    noise(ctx, s, rng, 0.04);
  }, { repeat: [1, 1] });
}
export function stoneTexture(color = '#b7a98c') {
  return tex(`stone_${color}`, (ctx, s) => {
    const rng = mulberry32(44);
    ctx.fillStyle = color; ctx.fillRect(0, 0, s, s);
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 6; c++) {
        const x = c * (s / 6) + (r % 2 ? s / 12 : 0);
        const y = r * (s / 8);
        ctx.fillStyle = `rgba(${rng() * 40 - 20 + 160},${rng() * 35 - 15 + 150},${rng() * 30 - 15 + 125},.55)`;
        ctx.fillRect(x + 1, y + 1, s / 6 - 2, s / 8 - 2);
      }
    }
    ctx.strokeStyle = 'rgba(70,60,48,.4)'; ctx.lineWidth = 2;
    for (let r = 0; r <= 8; r++) { ctx.beginPath(); ctx.moveTo(0, r * s / 8); ctx.lineTo(s, r * s / 8); ctx.stroke(); }
    noise(ctx, s, rng, 0.08);
  }, { repeat: [2, 2] });
}
export function roofTexture(style = 'spanish') {
  const cols = style === 'dutch' ? ['#7a4a3a', '#8a5a44', '#6b3f32'] : style === 'english' ? ['#3d3f42', '#4a4c50', '#33363a'] : ['#a0522d', '#b3603a', '#8f4a2b'];
  return tex(`roof_${style}`, (ctx, s) => {
    const rng = mulberry32(55);
    ctx.fillStyle = cols[0]; ctx.fillRect(0, 0, s, s);
    const rows = 10;
    for (let r = 0; r < rows; r++) {
      const y = (r / rows) * s;
      for (let c = 0; c < 12; c++) {
        const x = (c / 12) * s + (r % 2) * (s / 24);
        ctx.fillStyle = cols[Math.floor(rng() * cols.length)];
        ctx.fillRect(x + 1, y + 1, s / 12 - 2, s / rows - 1);
      }
      ctx.fillStyle = 'rgba(30,20,15,.35)';
      ctx.fillRect(0, y, s, 2);
    }
    noise(ctx, s, rng, 0.07);
  }, { repeat: [2, 2] });
}
export function plasterTexture(color = '#d8c9a8') {
  return tex(`plaster_${color}`, (ctx, s) => {
    const rng = mulberry32(66);
    ctx.fillStyle = color; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = `rgba(${rng() * 50 + 100},${rng() * 40 + 90},${rng() * 40 + 70},${rng() * 0.12})`;
      ctx.beginPath(); ctx.arc(rng() * s, rng() * s, rng() * 12, 0, 7); ctx.fill();
    }
    noise(ctx, s, rng, 0.09);
  }, { repeat: [2, 2] });
}
export function thatchTexture() {
  return tex('thatch', (ctx, s) => {
    const rng = mulberry32(77);
    ctx.fillStyle = '#9c8549'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 900; i++) {
      ctx.strokeStyle = `rgba(${140 + rng() * 60},${115 + rng() * 45},${50 + rng() * 30},.55)`;
      ctx.lineWidth = 1 + rng();
      ctx.beginPath();
      const x = rng() * s, y = rng() * s;
      ctx.moveTo(x, y); ctx.lineTo(x + (rng() - 0.5) * 8, y + 10 + rng() * 14); ctx.stroke();
    }
    noise(ctx, s, rng, 0.1);
  }, { repeat: [2, 2] });
}
export function cobbleTexture() {
  return tex('cobble', (ctx, s) => {
    const rng = mulberry32(88);
    ctx.fillStyle = '#5f5b52'; ctx.fillRect(0, 0, s, s);
    const cols = 20, rows = 16;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const px = (x + 0.5) * s / cols + (y % 2 ? s / (cols * 2) : 0) + rng() * 2;
        const py = (y + 0.5) * s / rows + rng() * 2;
        const v = 96 + rng() * 34;
        ctx.fillStyle = `rgb(${v + 6},${v},${v - 12})`;
        ctx.beginPath();
        ctx.ellipse(px, py, s / (cols * 2) - 1.2, s / (rows * 2) - 1.1, rng(), 0, 7);
        ctx.fill();
        ctx.strokeStyle = 'rgba(35,32,28,.35)'; ctx.stroke();
      }
    }
    noise(ctx, s, rng, 0.12);
  }, { repeat: [12, 12] });
}
export function sandTexture() {
  return tex('sand', (ctx, s) => {
    const rng = mulberry32(99);
    ctx.fillStyle = '#d8c08a'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 4000; i++) {
      ctx.fillStyle = `rgba(${180 + rng() * 50},${160 + rng() * 40},${110 + rng() * 40},.4)`;
      ctx.fillRect(rng() * s, rng() * s, 1.5, 1.5);
    }
  }, { repeat: [6, 6] });
}
export function flagTexture(nation) {
  const colors = { England: ['#f2f2ee', '#c0392b'], France: ['#2f4a9e', '#f2f2ee'], Spain: ['#c9a227', '#a83232'], Netherlands: ['#d97b29', '#f2f2ee'], Pirate: ['#121212', '#e8e8e8'], Native: ['#5f8a4c', '#d8c08a'] }[nation] || ['#ccc', '#333'];
  return tex(`flag_${nation}`, (ctx, s) => {
    const rng = mulberry32(101);
    ctx.fillStyle = colors[0]; ctx.fillRect(0, 0, s, s);
    if (nation === 'England') {
      ctx.fillStyle = '#c0392b'; ctx.fillRect(s * 0.42, 0, s * 0.16, s); ctx.fillRect(0, s * 0.42, s, s * 0.16);
      ctx.fillStyle = '#f2f2ee'; ctx.fillRect(s * 0.46, 0, s * 0.08, s); ctx.fillRect(0, s * 0.46, s, s * 0.08);
    } else if (nation === 'France') {
      ctx.fillStyle = '#f2f2ee'; ctx.fillRect(0, 0, s * 0.22, s); ctx.fillRect(s * 0.78, 0, s * 0.22, s);
      ctx.fillStyle = '#c0392b'; ctx.fillRect(s * 0.39, 0, s * 0.22, s);
    } else if (nation === 'Spain') {
      ctx.fillStyle = '#a83232'; ctx.fillRect(0, s * 0.25, s, s * 0.5);
      ctx.fillStyle = '#e5c76b'; ctx.beginPath(); ctx.arc(s * 0.3, s * 0.5, s * 0.08, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(s * 0.7, s * 0.5, s * 0.08, 0, 7); ctx.fill();
    } else if (nation === 'Netherlands') {
      ctx.fillStyle = '#f2f2ee'; ctx.fillRect(0, s * 0.33, s, s * 0.34);
      ctx.fillStyle = '#2f4a9e'; ctx.fillRect(0, s * 0.5, s, s * 0.2);
    } else if (nation === 'Pirate') {
      ctx.fillStyle = '#e8e8e8';
      ctx.beginPath(); ctx.arc(s * 0.5, s * 0.42, s * 0.16, 0, 7); ctx.fill();
      ctx.fillStyle = '#121212';
      ctx.beginPath(); ctx.arc(s * 0.43, s * 0.4, s * 0.035, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(s * 0.57, s * 0.4, s * 0.035, 0, 7); ctx.fill();
      ctx.strokeStyle = '#e8e8e8'; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(s * 0.32, s * 0.75); ctx.lineTo(s * 0.68, s * 0.6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s * 0.68, s * 0.75); ctx.lineTo(s * 0.32, s * 0.6); ctx.stroke();
    }
    // Fly wear
    for (let i = 0; i < 200; i++) { ctx.fillStyle = `rgba(0,0,0,${rng() * 0.08})`; ctx.fillRect(rng() * s, rng() * s, 1, 1 + rng() * 3); }
  });
}
export function parchmentTexture() {
  return tex('parchment', (ctx, s) => {
    const rng = mulberry32(111);
    ctx.fillStyle = '#e6d5ae'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `rgba(${140 + rng() * 40},${110 + rng() * 40},${60 + rng() * 30},${rng() * 0.12})`;
      ctx.beginPath(); ctx.arc(rng() * s, rng() * s, rng() * 20, 0, 7); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(90,60,30,.2)'; ctx.lineWidth = 3; ctx.strokeRect(8, 8, s - 16, s - 16);
  });
}
export function clearTextureCache() { cache.clear(); }
