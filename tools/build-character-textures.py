#!/usr/bin/env python3
"""Build role-styled character textures from the native Quaternius atlases.

The native Modular Character Outfits atlases (T_Peasant_*, T_Ranger_*) are
segmented into cloth / leather / metal regions and recoloured per role from
src/data/character_styles.json.  Skin, eye and hair maps come unchanged from
Universal Base Characters.  No third-party colour data or generated art is
used; every output pixel is a recolour or wear/pattern modulation of a native
Quaternius texture.

Usage:
  python3 tools/build-character-textures.py [--out DIR]
"""
import argparse
import io
import json
import os
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUTFITS_ZIP = Path('/home/c/assets/quaternius/packs/modularcharacteroutfitsfantasy__Modular-Character-Outfits---Fantasy-Standard-.zip')
BASE_ZIP = Path('/home/c/assets/quaternius/packs/universalbasecharacters__Universal-Base-Characters-Standard-.zip')
OUT_DIR = ROOT / 'public/assets/quaternius/characters/tex'
STYLES_PATH = ROOT / 'src/data/character_styles.json'

OUTFIT_PREFIX = 'Modular Character Outfits - Fantasy[Standard]/Exports/glTF (Godot-Unreal)/Modular Parts/'
BASE_PREFIX = 'Universal Base Characters[Standard]/Base Characters/Godot - UE/'


def hex2rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=np.float32)


def read_zip_image(zf, path, size, quality=88):
    data = zf.read(path)
    im = Image.open(io.BytesIO(data)).convert('RGB')
    return resize_and_save(im, size, quality), im


def resize_and_save(im, size, quality=88):
    out = im.resize((size, size), Image.LANCZOS)
    return out


def save_jpg(im, path, quality=88):
    im.save(path, 'JPEG', quality=quality, optimize=True, progressive=True)


def masks_for(atlas_name, arr):
    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
    mx = arr.max(-1)
    mn = arr.min(-1)
    df = mx - mn
    s = np.where(mx > 1e-5, df / np.maximum(mx, 1e-5), 0)
    v = mx
    y = 0.299 * r + 0.587 * g + 0.114 * b
    h = np.zeros_like(mx)
    m = df > 1e-5
    ri = (mx == r) & m
    gi = (mx == g) & m & ~ri
    bi = (mx == b) & m & ~ri & ~gi
    h[ri] = ((g[ri] - b[ri]) / df[ri]) % 6
    h[gi] = ((b[gi] - r[gi]) / df[gi]) + 2
    h[bi] = ((r[bi] - g[bi]) / df[bi]) + 4
    h *= 60
    if 'Ranger' in atlas_name:
        cloth = (g > r * 1.02) & (g > b * 1.02) & (y > 0.02) & (h > 55) & (h < 175) & (s > 0.18)
        metal = (~cloth) & (((s < 0.30) & (v > 0.34)) | ((b >= r * 0.97) & (v > 0.38) & (s < 0.34)))
        leather = (~cloth) & (~metal) & (y > 0.015)
    else:
        metal = ((s < 0.20) & (v > 0.40)) | ((b >= r * 0.96) & (v > 0.34) & (s < 0.30))
        cloth = (~metal) & (y > 0.23) & (s < 0.65) & ~((r > g * 1.28) & (g > b * 1.08) & (y < 0.32)) & (g >= b * 0.92)
        leather = (~metal) & (~cloth) & (y > 0.015)
    return cloth, leather, metal


def soft(mask, blur=0.6):
    m = Image.fromarray((mask.astype(np.float32) * 255).astype(np.uint8))
    if blur > 0:
        m = m.filter(ImageFilter.GaussianBlur(blur))
    return np.asarray(m).astype(np.float32) / 255.0


def colorize(arr, mask_weight, target_hex, contrast=0.65, floor=0.12, gain=1.0):
    y = 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]
    sel = mask_weight > 0.15
    if not sel.any():
        return arr
    lref = np.percentile(y[sel], 55)
    f = np.clip((np.maximum(y, 1e-4) / max(lref, 1e-4)), 0.03, 3.0) ** contrast
    f = np.clip(floor + gain * f * (1 - floor), 0, 1.8)
    tgt = hex2rgb(target_hex)
    out = np.clip(tgt[None, None, :] * f[..., None], 0, 1)
    return arr * (1 - mask_weight[..., None]) + out * mask_weight[..., None]


def apply_pattern(out, mask, pattern, amount, seed=1):
    if not pattern or pattern == 'plain' or not amount:
        return out
    h, w = mask.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    if pattern == 'damask':
        px = 0.085 * (512.0 / w)
        p = 0.5 + 0.5 * np.sin((xx + yy) * px) * np.sin((xx - yy) * px)
        p = (p - 0.5) * 2
    elif pattern == 'stripe':
        px = 0.20 * (512.0 / w)
        p = np.sin(yy * px) * 0.5 + 0.5
        p = (p - 0.5) * 2
    elif pattern == 'weave':
        px = 0.55 * (512.0 / w)
        p = 0.25 * np.sin(xx * px) + 0.25 * np.sin(yy * px)
        p = p * 2
    elif pattern == 'patch':
        p = np.zeros_like(xx)
        rng = np.random.default_rng(seed + 71)
        sc = w / 512.0
        for k in range(16):
            x0 = int(rng.integers(0, max(1, w - 40 * sc)))
            y0 = int(rng.integers(0, max(1, h - 40 * sc)))
            ww = int(rng.integers(18, 42) * sc)
            hh = int(rng.integers(16, 38) * sc)
            tone = 1.0 if rng.random() < 0.55 else -1.0
            p[y0:y0 + hh, x0:x0 + ww] = tone
            edge = max(1, int(1.5 * sc))
            p[y0:y0 + edge, x0:x0 + ww] = -tone * 1.5
            p[y0 + hh - edge:y0 + hh, x0:x0 + ww] = -tone * 1.5
            p[y0:y0 + hh, x0:x0 + edge] = -tone * 1.5
            p[y0:y0 + hh, x0 + ww - edge:x0 + ww] = -tone * 1.5
    else:
        return out
    shade = 1.0 + p * amount
    return np.clip(out * ((1 - mask) + mask * shade)[..., None], 0, 1)


def apply_wear(out, amount, seed=1):
    if amount <= 0:
        return out
    h, w = out.shape[:2]
    rng = np.random.default_rng(1000 + seed)
    coarse = rng.random((max(2, h // 16), max(2, w // 16))).astype(np.float32)
    n = np.asarray(Image.fromarray((coarse * 255).astype(np.uint8)).resize((w, h), Image.BILINEAR)).astype(np.float32) / 255.0
    fine = rng.random((h, w)).astype(np.float32)
    grime = 1.0 - amount * (0.28 * (1 - n) + 0.10 * np.clip(fine - 0.7, 0, 1) * 2)
    lum = (0.299 * out[..., 0] + 0.587 * out[..., 1] + 0.114 * out[..., 2])[..., None]
    out = out * (1 - 0.25 * amount) + lum * (0.25 * amount)
    return np.clip(out * grime[..., None], 0, 1)


def stylize_atlas(native_img, atlas_name, palette, role_name, size=512):
    arr = np.asarray(native_img.resize((size, size), Image.LANCZOS)).astype(np.float32) / 255.0
    cloth, leather, metal = masks_for(atlas_name, arr)
    cw = soft(cloth, 0.7)
    lw = soft(leather, 0.7)
    mw = soft(metal, 0.5)
    tot = cw + lw + mw + 1e-5
    cw = np.clip(cw / np.maximum(1, tot), 0, 1)
    lw = np.clip(lw / np.maximum(1, tot), 0, 1)
    mw = np.clip(mw / np.maximum(1, tot), 0, 1)
    out = arr.copy()
    out = colorize(out, cw, palette.get('coat', '#666666'), contrast=palette.get('cloth_contrast', 0.62), floor=0.10, gain=0.95)
    out = colorize(out, lw, palette.get('leather', '#5a3a24'), contrast=palette.get('leather_contrast', 0.55), floor=0.20, gain=0.85)
    out = colorize(out, mw, palette.get('trim', '#c9a24a'), contrast=palette.get('trim_contrast', 0.35), floor=0.35, gain=1.0)
    seed = sum(ord(c) for c in role_name) + (17 if 'Ranger' in atlas_name else 0)
    out = apply_pattern(out, cw, palette.get('pattern', 'plain'), palette.get('pattern_amount', 0.08), seed)
    out = apply_wear(out, palette.get('wear', 0.25), seed)
    return Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=str(OUT_DIR))
    ap.add_argument('--outfits-zip', default=str(OUTFITS_ZIP))
    ap.add_argument('--base-zip', default=str(BASE_ZIP))
    args = ap.parse_args()
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    styles = json.loads(STYLES_PATH.read_text())

    with zipfile.ZipFile(args.outfits_zip) as oz, zipfile.ZipFile(args.base_zip) as bz:
        native = {}
        for atlas in ('Peasant', 'Ranger'):
            native[atlas] = {}
            for kind in ('BaseColor', 'Normal', 'ORM'):
                data = oz.read(OUTFIT_PREFIX + f'T_{atlas}_{kind}.png')
                native[atlas][kind] = Image.open(io.BytesIO(data)).convert('RGB')

        # Shared PBR maps (1024 for cloth detail; base-colour role variants 512).
        for atlas in ('Peasant', 'Ranger'):
            for kind in ('Normal', 'ORM'):
                save_jpg(native[atlas][kind].resize((1024, 1024), Image.LANCZOS),
                         out_dir / f'T_{atlas}_{kind}.jpg', 86 if kind == 'Normal' else 84)
            for role, spec in styles['roles'].items():
                pal = spec['palette']
                im = stylize_atlas(native[atlas]['BaseColor'], atlas, pal, role, 512)
                save_jpg(im, out_dir / f'T_{atlas}_BaseColor_{role}.jpg', 88)
            for color, pal in styles.get('overrides', {}).items():
                key = 'tint_' + color.lstrip('#').lower()
                im = stylize_atlas(native[atlas]['BaseColor'], atlas, pal, key, 512)
                save_jpg(im, out_dir / f'T_{atlas}_BaseColor_{key}.jpg', 88)
            save_jpg(native[atlas]['BaseColor'].resize((512, 512), Image.LANCZOS),
                     out_dir / f'T_{atlas}_BaseColor.jpg', 88)

        # Universal Base Characters skin / eyes / hair maps (unchanged source).
        tex_jobs = [
            (BASE_PREFIX + 'T_Superhero_Male_Dark.png', 'skin_m_base.jpg', 1024, 88),
            (BASE_PREFIX + 'T_Superhero_Male_Normal.png', 'skin_m_norm.jpg', 512, 84),
            (BASE_PREFIX + 'T_Superhero_Male_Roughness.png', 'skin_m_orm.jpg', 512, 84),
            (BASE_PREFIX + 'T_Superhero_Female_Dark_BaseColor.png', 'skin_f_base.jpg', 1024, 88),
            (BASE_PREFIX + 'T_Superhero_Female_Normal.png', 'skin_f_norm.jpg', 512, 84),
            (BASE_PREFIX + 'T_Superhero_Female_Roughness.png', 'skin_f_orm.jpg', 512, 84),
            (BASE_PREFIX + 'T_Hair_1_BaseColor.png', 'hair1_base.jpg', 512, 88),
            (BASE_PREFIX + 'T_Hair_1_Normal.png', 'hair1_norm.jpg', 512, 84),
            (BASE_PREFIX + 'T_Hair_2_BaseColor.png', 'hair2_base.jpg', 512, 88),
            (BASE_PREFIX + 'T_Hair_2_Normal.png', 'hair2_norm.jpg', 512, 84),
            (BASE_PREFIX + 'T_Eye_Brown.png', 'eye_base.jpg', 256, 88),
            (BASE_PREFIX + 'T_Eye_Normal.png', 'eye_norm.jpg', 256, 84),
        ]
        hair_tints = {'hair1_base.jpg': '#7a5a3e', 'hair2_base.jpg': '#80583a'}
        for src, dst, size, q in tex_jobs:
            im = Image.open(io.BytesIO(bz.read(src))).convert('RGB')
            im = im.resize((size, size), Image.LANCZOS)
            if dst in hair_tints:
                # Native hair maps are neutral masks intended to be multiplied by
                # the character's hair colour; apply the natural Universal Base
                # Characters brown once (fixed, independent of role palettes).
                arr = np.asarray(im).astype(np.float32) / 255.0
                arr = np.clip(arr * hex2rgb(hair_tints[dst])[None, None, :], 0, 1)
                im = Image.fromarray((arr * 255).astype(np.uint8))
            save_jpg(im, out_dir / dst, q)

    total = sum(p.stat().st_size for p in out_dir.glob('*'))
    print(f'wrote {len(list(out_dir.glob("*")))} textures ({total / 1024 / 1024:.2f} MB) to {out_dir}')


if __name__ == '__main__':
    main()
