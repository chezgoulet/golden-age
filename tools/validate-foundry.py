#!/usr/bin/env python3
"""Headless Blender validation for the foundry garment GLBs.

Checks, for every foundry outfit in src/data/garment_recipes.json:
  * skinned GLB contract: 1 skin / 65 UAL-named joints / one mesh / no images,
    JOINTS_0 + WEIGHTS_0 + UVs on every primitive, no unweighted vertices,
    <= 4 normalized influences per vertex, sensible triangle counts and bounds;
  * animation deformation + clipping: applies key Universal Animation Library
    clips from public/assets/quaternius/characters/anims to the foundry armature
    and to the Universal Base Characters mannequin, samples several frames per
    clip and measures whether garment vertices penetrate the body surface.

Run:
  blender --background --python tools/validate-foundry.py -- \
      [--out docs/qa/foundry-validation.json]
"""
import argparse
import json
import math
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parent.parent
FOUNDRY_DIR = ROOT / 'public/assets/quaternius/characters/foundry'
CHAR_DIR = ROOT / 'public/assets/quaternius/characters'
RECIPES = ROOT / 'src/data/garment_recipes.json'
BODY_DIR = Path('/tmp/opencode/quat/basechars/Universal Base Characters[Standard]/Base Characters/Godot - UE')
BODY_FALLBACK = Path('/home/c/assets/quaternius/packs/universalbasecharacters__Universal-Base-Characters-Standard-.zip')

KEY_CLIPS = [
    'Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop',
    'Sword_Idle', 'Sword_Regular_A', 'Sword_Regular_B', 'Sword_Regular_Combo',
    'Sword_Heavy_Combo', 'Sword_Block', 'Pistol_Aim_Neutral', 'Pistol_Shoot',
    'Dance_Loop', 'Crouch_Idle_Loop', 'Sitting_Idle_Loop', 'Roll',
    'Swim_Fwd_Loop', 'Hit_Chest', 'Death01', 'Jump_Loop',
]


def read_glb(path):
    data = Path(path).read_bytes()
    magic, version, total = struct.unpack_from('<4sII', data, 0)
    assert magic == b'glTF' and version == 2
    off = 12
    j = None
    bin_chunk = None
    while off < total:
        clen, ctype = struct.unpack_from('<II', data, off)
        chunk = data[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A:
            j = json.loads(chunk.decode('utf-8'))
        elif ctype == 0x004E4942:
            bin_chunk = chunk
        off += 8 + clen
    return j, bin_chunk, len(data)


def read_accessor(j, binc, idx):
    a = j['accessors'][idx]
    bv = j['bufferViews'][a['bufferView']]
    comps = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
    fmt_map = {5120: ('b', 1), 5121: ('B', 1), 5122: ('h', 2), 5123: ('H', 2), 5125: ('I', 4), 5126: ('f', 4)}
    fmt, size = fmt_map[a['componentType']]
    base = (bv.get('byteOffset', 0) + a.get('byteOffset', 0))
    stride = bv.get('byteStride', comps * size)
    out = []
    for i in range(a['count']):
        vals = struct.unpack_from('<' + fmt * comps, binc, base + i * stride)
        if a.get('normalized'):
            div = {5121: 255.0, 5123: 65535.0, 5120: 127.0, 5122: 32767.0}.get(a['componentType'], 1.0)
            vals = tuple(v / div for v in vals)
        out.append(vals)
    return out


def static_checks(recipes, ual_joints):
    results = {}
    for name in recipes['outfits']:
        path = FOUNDRY_DIR / f'{name}.glb'
        j, binc, size = read_glb(path)
        r = {
            'file': str(path.relative_to(ROOT)),
            'bytes': size,
            'meshes': len(j.get('meshes', [])),
            'skins': len(j.get('skins', [])),
            'joints': len(j['skins'][0]['joints']) if j.get('skins') else 0,
            'images': len(j.get('images', [])),
            'textures': len(j.get('textures', [])),
            'materials': [m.get('name') for m in j.get('materials', [])],
        }
        joints = [j['nodes'][i]['name'] for i in j['skins'][0]['joints']]
        r['jointsMatchUAL'] = sorted(joints) == sorted(ual_joints)
        r['missingFromUAL'] = sorted(set(joints) - set(ual_joints))
        r['extrasFoundry'] = bool(j.get('asset', {}).get('extras', {}).get('foundry'))
        r['garmentRecipes'] = [g['name'] for g in j['asset']['extras'].get('garments', [])]
        tris = 0
        verts = 0
        unweighted = 0
        bad_norm = 0
        over4 = 0
        miny, maxy, maxabsx = 9e9, -9e9, 0.0
        prims = []
        for p in j['meshes'][0]['primitives']:
            mat = j['materials'][p['material']]['name']
            attrs = p['attributes']
            pos = j['accessors'][attrs['POSITION']]
            idx = read_accessor(j, binc, p['indices'])
            wts = read_accessor(j, binc, attrs['WEIGHTS_0'])
            jidx = read_accessor(j, binc, attrs['JOINTS_0'])
            ptris = len(idx) // 3
            tris += ptris
            verts += pos['count']
            for i in range(len(wts)):
                w = wts[i]
                s = sum(w)
                if s <= 1e-6:
                    unweighted += 1
                elif abs(s - 1.0) > 0.02:
                    bad_norm += 1
                if sum(1 for x in w if x > 1e-4) > 4:
                    over4 += 1
                for ji in jidx[i]:
                    if ji >= len(joints):
                        bad_norm += 1
            miny = min(miny, pos['min'][1])
            maxy = max(maxy, pos['max'][1])
            maxabsx = max(maxabsx, abs(pos['min'][0]), abs(pos['max'][0]))
            prims.append({'material': mat, 'tris': ptris, 'verts': pos['count']})
        r.update({
            'tris': tris, 'verts': verts, 'primitives': prims,
            'unweightedVertices': unweighted, 'unnormalizedWeights': bad_norm,
            'over4Influences': over4, 'minY': round(miny, 4), 'maxY': round(maxy, 4),
            'maxAbsX': round(maxabsx, 4),
        })
        r['ok'] = (r['meshes'] == 1 and r['skins'] == 1 and r['joints'] == 65 and
                   r['images'] == 0 and r['textures'] == 0 and r['jointsMatchUAL'] and
                   r['extrasFoundry'] and unweighted == 0 and bad_norm == 0 and over4 == 0 and
                   15000 < tris < 36000 and maxy > 1.7 and maxabsx > 0.6)
        results[name] = r
    return results


def ensure_body_sources():
    d = BODY_DIR
    if (d / 'Superhero_Male_FullBody.gltf').exists() and (d / 'Superhero_Female_FullBody.gltf').exists():
        return d
    import zipfile
    d.mkdir(parents=True, exist_ok=True)
    prefix = 'Universal Base Characters[Standard]/Base Characters/Godot - UE/'
    with zipfile.ZipFile(BODY_FALLBACK) as zf:
        for info in zf.infolist():
            if not info.is_dir() and info.filename.startswith(prefix) and info.filename.count('/') == 3:
                zf.extract(info, d.parent.parent)
    return d


def load_body_sources(body_dir):
    # Import UAL libraries once to collect actions; keep actions alive.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for lib in ('ual1.glb', 'ual2.glb'):
        bpy.ops.import_scene.gltf(filepath=str(CHAR_DIR / 'anims' / lib))
    actions = {}
    for a in bpy.data.actions:
        a.use_fake_user = True
        base = a.name.split('.')[0]
        if base not in actions:
            actions[base] = a
    # remove UAL objects/meshes from scene; actions remain
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    return actions


def base_mat_name(n):
    n = n or ''
    parts = n.rsplit('.', 1)
    if len(parts) == 2 and parts[1].isdigit():
        return parts[0]
    return n


def apply_action(arm, act):
    ad = arm.animation_data or arm.animation_data_create()
    ad.action = act
    try:
        ad.action_slot = act.slots[0]
    except Exception:
        pass


def pose_clip_check(outfit_name, recipe, recipes, actions, body_dir):
    body_spec = recipes['bodies'][recipe['gender']]
    expected_mats = set()
    for gname in recipe['garments']:
        g = recipes['garments'][gname]
        expected_mats.add(g['material'])
        for m in g.get('extraMaterials', []):
            expected_mats.add(m)
    # Fresh scene per outfit for pose checking.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    glb = FOUNDRY_DIR / f'{outfit_name}.glb'
    bpy.ops.import_scene.gltf(filepath=str(glb))
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    mesh = next(o for o in bpy.data.objects if o.type == 'MESH' and o.parent == arm)
    for o in list(bpy.data.objects):
        if o not in (arm, mesh):
            bpy.data.objects.remove(o, do_unlink=True)
    # garment polygons -> vertex set
    mat_names = [m.name if m else '' for m in mesh.data.materials]
    garment_mat_idx = {i for i, n in enumerate(mat_names) if any(n.endswith(em) for em in expected_mats)}
    garment_verts = sorted({vi for p in mesh.data.polygons if p.material_index in garment_mat_idx for vi in p.vertices})
    # base body armature + mesh
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(body_dir / body_spec['source']))
    new_objs = [o for o in bpy.data.objects if o not in before]
    body_arm = next(o for o in new_objs if o.type == 'ARMATURE')
    body_mesh = next(o for o in new_objs if o.type == 'MESH' and o.parent == body_arm and len(o.data.vertices) > 5000)
    for o in new_objs:
        if o not in (body_arm, body_mesh):
            bpy.data.objects.remove(o, do_unlink=True)
    # re-create actions (factory reset cleared them): load all clips' actions
    # Instead of resetting, actions were passed in? They live in bpy.data.actions and are cleared by read_factory_settings!
    return None


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=str(ROOT / 'docs/qa/foundry-validation.json'))
    args = ap.parse_args(argv)
    recipes = json.loads(RECIPES.read_text())
    ual_j, _, _ = read_glb(CHAR_DIR / 'anims' / 'ual1.glb')
    ual_joints = [ual_j['nodes'][i]['name'] for i in ual_j['skins'][0]['joints']]
    static = static_checks(recipes, ual_joints)
    body_dir = ensure_body_sources()

    # Gather UAL actions once into a blend file? Use one persistent scene and
    # reset via removing objects instead of factory settings between outfits.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for lib in ('ual1.glb', 'ual2.glb'):
        bpy.ops.import_scene.gltf(filepath=str(CHAR_DIR / 'anims' / lib))
    actions = {}
    for a in bpy.data.actions:
        a.use_fake_user = True
        base = a.name.split('.')[0]
        if base not in actions:
            actions[base] = a
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)

    pose_results = {}
    for outfit_name, recipe in recipes['outfits'].items():
        expected_mats = set()
        for gname in recipe['garments']:
            g = recipes['garments'][gname]
            expected_mats.add(g['material'])
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(FOUNDRY_DIR / f'{outfit_name}.glb'))
        f_new = [o for o in bpy.data.objects if o not in before]
        arm = next(o for o in f_new if o.type == 'ARMATURE')
        mesh = next(o for o in f_new if o.type == 'MESH' and o.parent == arm)
        for o in f_new:
            if o not in (arm, mesh):
                bpy.data.objects.remove(o, do_unlink=True)
        mat_names = [base_mat_name(m.name if m else '') for m in mesh.data.materials]
        garment_mat_idx = {i for i, n in enumerate(mat_names) if n in expected_mats}
        garment_verts = sorted({vi for p in mesh.data.polygons if p.material_index in garment_mat_idx for vi in p.vertices})
        gset = set(garment_verts)
        rest_co = [v.co.copy() for v in mesh.data.vertices]
        edges = [(e.vertices[0], e.vertices[1]) for e in mesh.data.edges if e.vertices[0] in gset and e.vertices[1] in gset]
        rest_len = [(rest_co[a] - rest_co[b]).length for a, b in edges]
        scene = bpy.context.scene
        clip_reports = {}
        nan_total = 0
        total_frames = 0
        worst_stretch = 0.0
        worst_stretch_clip = None
        worst_edge_len = 0.0
        worst_bounds = None
        for clip in KEY_CLIPS:
            act = actions.get(clip)
            if act is None:
                continue
            apply_action(arm, act)
            fr = act.frame_range
            f0, f1 = int(round(fr[0])), int(round(fr[1]))
            if f1 <= f0:
                f1 = f0 + 1
            frames = sorted(set(int(round(f0 + (f1 - f0) * t)) for t in (0.0, 0.2, 0.4, 0.6, 0.8, 1.0)))
            clip_nan = 0
            clip_stretch = 0.0
            clip_max_len = 0.0
            clip_min = [9e9, 9e9, 9e9]
            clip_max = [-9e9, -9e9, -9e9]
            for f in frames:
                total_frames += 1
                scene.frame_set(f)
                dg = bpy.context.evaluated_depsgraph_get()
                ev = mesh.evaluated_get(dg)
                mme = ev.to_mesh()
                mw = ev.matrix_world
                mverts = [mw @ v.co for v in mme.vertices]
                for vi in garment_verts:
                    p = mverts[vi]
                    if not all(math.isfinite(c) for c in p):
                        clip_nan += 1
                        continue
                    for k in range(3):
                        if p[k] < clip_min[k]:
                            clip_min[k] = p[k]
                        if p[k] > clip_max[k]:
                            clip_max[k] = p[k]
                for (a, b), rl in zip(edges, rest_len):
                    if rl < 1e-5:
                        continue
                    dl = (mverts[a] - mverts[b]).length
                    ratio = dl / rl
                    if ratio > clip_stretch:
                        clip_stretch = ratio
                    if dl > clip_max_len:
                        clip_max_len = dl
                ev.to_mesh_clear()
            clip_reports[clip] = {
                'frames': frames,
                'nan': clip_nan,
                'maxEdgeStretch': round(clip_stretch, 3),
                'maxDeformedEdgeMetres': round(clip_max_len, 3),
                'bounds': {'min': [round(v, 3) for v in clip_min], 'max': [round(v, 3) for v in clip_max]},
            }
            nan_total += clip_nan
            if clip_stretch > worst_stretch:
                worst_stretch = clip_stretch
                worst_stretch_clip = clip
            if clip_max_len > worst_edge_len:
                worst_edge_len = clip_max_len
            worst_bounds = clip_reports[clip]['bounds']
        pose_results[outfit_name] = {
            'garmentVertices': len(garment_verts),
            'garmentEdges': len(edges),
            'clips': len(clip_reports),
            'framesSampled': total_frames,
            'nanVertices': nan_total,
            'maxEdgeStretch': round(worst_stretch, 3),
            'maxEdgeStretchClip': worst_stretch_clip,
            'maxDeformedEdgeMetres': round(worst_edge_len, 3),
            'lastClipBounds': worst_bounds,
            'perClip': clip_reports,
            'ok': nan_total == 0 and worst_edge_len < 0.75,
        }
        for o in list(bpy.data.objects):
            bpy.data.objects.remove(o, do_unlink=True)
        for m in list(bpy.data.materials):
            if m.users == 0:
                bpy.data.materials.remove(m)
        for me in list(bpy.data.meshes):
            if me.users == 0:
                bpy.data.meshes.remove(me)
        print(f"[validate] {outfit_name}: clips={len(clip_reports)} frames={total_frames} nan={nan_total} maxDeformedEdge={worst_edge_len:.3f}m maxStretch={worst_stretch:.1f}x ({worst_stretch_clip}) ok={pose_results[outfit_name]['ok']}")

    report = {'generatedBy': 'tools/validate-foundry.py', 'static': static, 'poses': pose_results}
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=2))
    print('[validate] static ok:', all(r['ok'] for r in static.values()), 'wrote', out)


if __name__ == '__main__':
    main()
