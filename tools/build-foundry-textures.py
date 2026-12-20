#!/usr/bin/env python3
"""Generate native-convention PBR textures for the foundry garments.

Reads material specs from src/data/garment_recipes.json and writes
  T_Foundry_<Key>_BaseColor.jpg
  T_Foundry_<Key>_Normal.jpg
  T_Foundry_<Key>_ORM.jpg   (R=AO, G=roughness, B=metallic)
into public/assets/quaternius/characters/tex/, matching the naming and PBR
layout used by the native Quaternius Peasant/Ranger atlases.

Run: python3 tools/build-foundry-textures.py [--out DIR]
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RECIPES = ROOT / 'src/data/garment_recipes.json'
OUT_DEFAULT = ROOT / 'public/assets/quaternius/characters/tex'


def hex_rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=np.float32)


def periodic_noise(shape, rng, octaves=((2, 0.5), (4, 0.25), (8, 0.15), (16, 0.1))):
    h, w = shape
    yy = np.arange(h, dtype=np.float32)[:, None] / h
    xx = np.arange(w, dtype=np.float32)[None, :] / w
    out = np.zeros(shape, dtype=np.float32)
    tot = 0.0
    for freq, amp in octaves:
        for _ in range(3):
            kx = int(rng.integers(1, max(2, freq + 1)))
            ky = int(rng.integers(1, max(2, freq + 1)))
            ph = float(rng.random() * 2 * np.pi)
            out += amp * np.sin(2 * np.pi * (kx * xx + ky * yy) + ph)
            tot += amp
    out = out / max(tot, 1e-5)
    return 0.5 + 0.5 * out / 1.2


def height_field(kind, size, threads, seed):
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    N = float(threads)
    if kind == 'linen':
        u = xx * N
        v = yy * N
        warp = 0.5 + 0.5 * np.cos(2 * np.pi * u)
        weft = 0.5 + 0.5 * np.cos(2 * np.pi * v)
        toggle = 0.5 + 0.5 * np.sin(2 * np.pi * (u + v))
        h = warp * toggle + weft * (1.0 - toggle)
        h = 0.55 + 0.35 * (h - np.mean(h)) / max(np.std(h), 1e-5) * 0.25
        h += 0.08 * (periodic_noise((size, size), rng, ((3, 0.6), (7, 0.4))) - 0.5)
        # slub streaks
        sl = np.zeros_like(h)
        for k in range(10):
            y0 = int(rng.integers(0, size))
            sl[y0:y0 + int(rng.integers(1, 3)), :] += 0.04
            x0 = int(rng.integers(0, size))
            sl[:, x0:x0 + int(rng.integers(1, 3))] += 0.03
        h = h + sl * 0.5
    elif kind == 'twill':
        u = xx * N
        v = yy * N
        diag = 0.5 + 0.5 * np.sin(2 * np.pi * (u + 2.0 * v))
        warp = 0.5 + 0.5 * np.cos(2 * np.pi * u)
        weft = 0.5 + 0.5 * np.cos(2 * np.pi * v)
        h = 0.55 * diag + 0.25 * warp + 0.20 * weft
        h = 0.5 + 0.32 * (h - np.mean(h)) / max(np.std(h), 1e-5) * 0.3
        h += 0.16 * (periodic_noise((size, size), rng, ((4, 0.55), (9, 0.3), (18, 0.15))) - 0.5)
    elif kind == 'leather':
        base = periodic_noise((size, size), rng, ((3, 0.45), (7, 0.3), (15, 0.15), (31, 0.1)))
        pores = periodic_noise((size, size), rng, ((40, 0.5), (80, 0.5)))
        grain = np.abs(periodic_noise((size, size), rng, ((12, 0.6), (25, 0.4))) - 0.5)
        h = 0.5 + 0.35 * (base - 0.5) + 0.12 * (pores - 0.5) + 0.20 * grain
        # creases
        for _ in range(7):
            cx, cy = rng.random(), rng.random()
            ang = rng.random() * np.pi
            d = np.abs((xx - cx) * np.cos(ang) + (yy - cy) * np.sin(ang))
            d = np.minimum(d, 1 - d)
            h -= 0.10 * np.exp(-(d / 0.012) ** 2)
    else:  # plain
        h = 0.5 + 0.1 * (periodic_noise((size, size), rng, ((6, 0.6), (14, 0.4))) - 0.5)
    h = (h - np.min(h)) / max(1e-5, np.max(h) - np.min(h))
    return h.astype(np.float32)


def normal_from_height(h, strength):
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5
    grad = np.sqrt(dx * dx + dy * dy)
    p90 = float(np.percentile(grad, 90)) or 1e-5
    scale = (0.055 * max(0.2, strength)) / p90
    nx = -dx * scale
    ny = -dy * scale
    nz = np.ones_like(h)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx, ny, nz = nx / ln, ny / ln, nz / ln
    rgb = np.stack([0.5 + 0.5 * nx, 0.5 + 0.5 * ny, 0.5 + 0.5 * nz], axis=-1)
    return np.clip(rgb, 0, 1)


def make_material_textures(key, spec, out_dir):
    size = int(spec.get('textureSize', 512))
    kind = spec.get('weave', 'linen')
    threads = int(spec.get('threads', 96))
    seed = sum(ord(c) for c in key) + 17
    rng = np.random.default_rng(seed)
    h = height_field(kind, size, threads, seed)
    target = hex_rgb(spec.get('color', '#808080'))
    wear = float(spec.get('wear', 0.15))
    # subtle tonal variation from weave height and patina (plain, readable cloth)
    hz = (h - float(np.mean(h))) / max(float(np.std(h)), 1e-5)
    weave_amp = 0.020 if kind in ('linen', 'twill') else 0.026
    tone = 1.0 + hz * weave_amp * (0.5 + 0.5 * float(spec.get('normalStrength', 0.6)))
    patina = periodic_noise((size, size), rng, ((2, 0.5), (5, 0.3), (11, 0.2)))
    tone *= 1.0 - wear * (0.12 * (1.0 - patina))
    fine = rng.normal(0.0, 0.006, (size, size)).astype(np.float32)
    tone += fine
    col = np.clip(target[None, None, :] * tone[..., None], 0, 1)
    if wear > 0:
        col[..., 0] *= 1.0 + 0.025 * wear * (patina - 0.5)
        col[..., 2] *= 1.0 - 0.035 * wear * (patina - 0.5)
    col = np.clip(col, 0, 1)
    Image.fromarray((col * 255).astype(np.uint8)).save(out_dir / f'T_Foundry_{key}_BaseColor.jpg', 'JPEG', quality=88, optimize=True, progressive=True)
    nrm = normal_from_height(h, float(spec.get('normalStrength', 0.6)))
    Image.fromarray((nrm * 255).astype(np.uint8)).save(out_dir / f'T_Foundry_{key}_Normal.jpg', 'JPEG', quality=86, optimize=True, progressive=True)
    rough = float(spec.get('roughness', 0.8)) + (0.5 - h) * (0.06 if kind == 'leather' else 0.03)
    rough = np.clip(rough, 0.25, 0.98)
    ao = np.clip(0.90 + 0.10 * h, 0, 1)
    orm = np.stack([ao, rough, np.zeros_like(h)], axis=-1)
    Image.fromarray((orm * 255).astype(np.uint8)).save(out_dir / f'T_Foundry_{key}_ORM.jpg', 'JPEG', quality=86, optimize=True, progressive=True)
    return size


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=str(OUT_DEFAULT))
    ap.add_argument('--recipes', default=str(RECIPES))
    args = ap.parse_args()
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    recipes = json.loads(Path(args.recipes).read_text())
    total = 0
    for mname, spec in recipes['materials'].items():
        key = spec.get('key') or mname.replace('MI_Foundry_', '')
        size = make_material_textures(key, spec, out_dir)
        files = [out_dir / f'T_Foundry_{key}_{k}.jpg' for k in ('BaseColor', 'Normal', 'ORM')]
        sz = sum(f.stat().st_size for f in files)
        total += sz
        print(f'[textures] T_Foundry_{key}: {size}px, {sz // 1024} KB')
    print(f'[textures] wrote {len(recipes["materials"]) * 3} foundry texture maps ({total / 1024:.0f} KB)')


if __name__ == '__main__':
    main()
