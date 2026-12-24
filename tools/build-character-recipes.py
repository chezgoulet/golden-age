#!/usr/bin/env python3
"""Assemble native Quaternius modular outfits into role recipe GLTFs.

Run with Blender (5.x):
  blender --background --python tools/build-character-recipes.py -- \
      [--out public/assets/quaternius/characters] [--src /tmp/opencode/quat]

Every recipe is built only from the native Modular Character Outfits: Fantasy
meshes (Peasant/Ranger Body, Arms, Arms_Bracer, Legs, Feet/Boots, Kneepads,
Body_Belts, Head_Hood, Acc_Pauldron(s)) plus the Universal Base Characters
head and hands, eyes and eyebrows.  No procedural garment geometry is created
here.  Textures are applied at runtime from characters/tex/.
"""
import argparse
import json
import os
import sys
import zipfile
from pathlib import Path

import bpy
import bmesh

ROOT = Path(__file__).resolve().parent.parent
STYLES_PATH = ROOT / 'src/data/character_styles.json'
OUTFITS_ZIP = Path('/home/c/assets/quaternius/packs/modularcharacteroutfitsfantasy__Modular-Character-Outfits---Fantasy-Standard-.zip')
BASE_ZIP = Path('/home/c/assets/quaternius/packs/universalbasecharacters__Universal-Base-Characters-Standard-.zip')
DEFAULT_SRC = Path('/tmp/opencode/quat')
OUTFIT_GLTF = 'outfits/Modular Character Outfits - Fantasy[Standard]/Exports/glTF (Godot-Unreal)/Outfits/'
OUTFIT_PARTS = 'outfits/Modular Character Outfits - Fantasy[Standard]/Exports/glTF (Godot-Unreal)/Modular Parts/'
BASE_GT = 'basechars/Universal Base Characters[Standard]/Base Characters/Godot - UE/'
HAIR_GT = 'basechars/Universal Base Characters[Standard]/Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)/'


def ensure_sources(src):
    src = Path(src)
    if (src / OUTFIT_PARTS).exists() and (src / BASE_GT).exists():
        return src
    print('[build] extracting source archives to', src)
    prefixes_out = [
        'Modular Character Outfits - Fantasy[Standard]/Exports/glTF (Godot-Unreal)/',
    ]
    prefixes_base = [
        'Universal Base Characters[Standard]/Base Characters/Godot - UE/',
        'Universal Base Characters[Standard]/Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)/',
    ]
    with zipfile.ZipFile(OUTFITS_ZIP) as zf:
        for info in zf.infolist():
            if any(info.filename.startswith(p) for p in prefixes_out) and not info.is_dir():
                zf.extract(info, src / 'outfits')
    with zipfile.ZipFile(BASE_ZIP) as zf:
        for info in zf.infolist():
            if any(info.filename.startswith(p) for p in prefixes_base) and not info.is_dir():
                zf.extract(info, src / 'basechars')
    return src


def import_gltf(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    return [o for o in bpy.data.objects if o not in before]


def bone_world(arm, name):
    b = arm.data.bones.get(name)
    return arm.matrix_world @ b.head_local


def clean_mesh_attributes(mesh):
    me = mesh.data
    while len(me.uv_layers) > 1:
        me.uv_layers.remove(me.uv_layers[-1])
    for attr in list(me.color_attributes):
        try:
            me.color_attributes.remove(attr)
        except Exception:
            pass


def unify_materials(mesh):
    mats = list(mesh.data.materials)
    remap = {}
    by = {}
    for idx, m in enumerate(mats):
        if not m:
            continue
        base = m.name.rsplit('.', 1)[0] if m.name.rsplit('.', 1)[-1].isdigit() else m.name
        if base in by:
            remap[idx] = by[base]
        else:
            by[base] = idx
    if remap:
        for poly in mesh.data.polygons:
            if poly.material_index in remap:
                poly.material_index = remap[poly.material_index]
        bpy.context.view_layer.objects.active = mesh
        try:
            bpy.ops.object.material_slot_remove_unused()
        except Exception:
            pass


def build_recipe(src, recipe_name, recipe, out_recipe_dir):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    join_objs = []
    target_arm = None
    for part in recipe['parts']:
        path = src / OUTFIT_PARTS / f'{part}.gltf'
        objs = import_gltf(path)
        arm = next(o for o in objs if o.type == 'ARMATURE')
        meshes = [o for o in objs if o.type == 'MESH' and o.parent == arm]
        if not meshes:
            raise RuntimeError(f'no mesh imported for {part}')
        if target_arm is None:
            target_arm = arm
        join_objs.extend(meshes)

    gender = recipe.get('gender', 'male')
    base_file = 'Superhero_Male_FullBody.gltf' if gender == 'male' else 'Superhero_Female_FullBody.gltf'
    b_objs = import_gltf(src / BASE_GT / base_file)
    b_arm = next(o for o in b_objs if o.type == 'ARMATURE')
    b_meshes = [o for o in b_objs if o.type == 'MESH' and o.parent == b_arm]
    b_body = max(b_meshes, key=lambda o: len(o.data.vertices))
    b_eyes = None
    b_brow = None
    for o in b_meshes:
        if o is b_body:
            continue
        mats = [m.name for m in o.data.materials if m]
        if any('Eyes' in m for m in mats):
            b_eyes = o
        elif any('Hair' in m for m in mats):
            b_brow = o
    d_head = bone_world(target_arm, 'Head') - bone_world(b_arm, 'Head')
    d_hl = bone_world(target_arm, 'hand_l') - bone_world(b_arm, 'hand_l')
    d_hr = bone_world(target_arm, 'hand_r') - bone_world(b_arm, 'hand_r')
    skin_arms = bool(recipe.get('skinArms', False))

    vg_names = {g.index: g.name for g in b_body.vertex_groups}
    keep = set()
    for v in b_body.data.vertices:
        x, y, z = v.co
        head_w = sum(g.weight for g in v.groups if vg_names.get(g.group) in ('Head', 'neck_01'))
        if head_w > 0.5 and z > 1.44:
            keep.add(v.index)
        elif skin_arms and abs(x) > 0.45:
            keep.add(v.index)
    bm = bmesh.new()
    bm.from_mesh(b_body.data)
    bm.verts.ensure_lookup_table()
    to_del = [bm.verts[i] for i in range(len(bm.verts)) if i not in keep]
    bmesh.ops.delete(bm, geom=to_del, context='VERTS')
    bm.to_mesh(b_body.data)
    bm.free()
    b_body.data.update()
    for v in b_body.data.vertices:
        x, y, z = v.co
        if z > 1.44 and abs(x) < 0.2:
            v.co += d_head
        elif skin_arms and abs(x) > 0.45:
            v.co += d_hl if x > 0 else d_hr
    b_body.data.update()
    for o in (b_eyes, b_brow):
        if o:
            for v in o.data.vertices:
                v.co += d_head
            o.data.update()
    join_objs.append(b_body)
    if b_brow:
        join_objs.append(b_brow)
    if b_eyes:
        join_objs.append(b_eyes)

    bpy.ops.object.select_all(action='DESELECT')
    for o in join_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = join_objs[0]
    bpy.ops.object.join()
    out_mesh = bpy.context.view_layer.objects.active
    out_mesh.name = f'native_{recipe_name}'
    out_mesh.data.name = f'native_{recipe_name}_mesh'
    for m in out_mesh.modifiers:
        if m.type == 'ARMATURE':
            m.object = target_arm
    clean_mesh_attributes(out_mesh)
    unify_materials(out_mesh)

    for o in list(bpy.data.objects):
        if o not in (target_arm, out_mesh):
            bpy.data.objects.remove(o, do_unlink=True)
    target_arm.name = 'Armature'
    bpy.ops.object.select_all(action='DESELECT')
    target_arm.select_set(True)
    out_mesh.select_set(True)
    bpy.context.view_layer.objects.active = target_arm
    out_recipe_dir.mkdir(parents=True, exist_ok=True)
    dst = out_recipe_dir / f'{recipe_name}.gltf'
    bpy.ops.export_scene.gltf(
        filepath=str(dst), export_format='GLTF_SEPARATE', use_selection=True,
        export_animations=False, export_skins=True, export_morph=False,
        export_apply=False, export_yup=True, export_image_format='NONE',
        export_materials='EXPORT', export_texcoords=True, export_normals=True,
        export_tangents=False, export_vertex_color='NONE', export_attributes=False,
    )
    # Add provenance metadata to the glTF asset extras.
    j = json.loads(dst.read_text())
    j.setdefault('asset', {})['extras'] = {
        'nativeParts': recipe['parts'],
        'baseCharacter': 'Universal Base Characters: ' + ('Superhero_Male_FullBody' if gender == 'male' else 'Superhero_Female_FullBody'),
    }
    dst.write_text(json.dumps(j, separators=(',', ':')))
    print(f'[recipe] {recipe_name}: {len(j["meshes"][0]["primitives"])} primitives, '
          f'materials {[m.get("name") for m in j.get("materials", [])]}, '
          f'bin {(dst.with_suffix(".bin")).stat().st_size} bytes')


def build_fp_arm(src, out_acc_dir):
    """Rigid first-person view-model forearm from native Ranger arms/bracer."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    join_objs = []
    for part in ('Male_Ranger_Arms', 'Male_Ranger_Arms_Bracer'):
        objs = import_gltf(src / OUTFIT_PARTS / f'{part}.gltf')
        arm = next(o for o in objs if o.type == 'ARMATURE')
        meshes = [o for o in objs if o.type == 'MESH' and o.parent == arm]
        for m in meshes:
            # Keep the right arm (native model -X side), forearm through glove.
            bm = bmesh.new()
            bm.from_mesh(m.data)
            bm.verts.ensure_lookup_table()
            to_del = [v for v in bm.verts if v.co.x > -0.54]
            bmesh.ops.delete(bm, geom=to_del, context='VERTS')
            bm.to_mesh(m.data)
            bm.free()
            m.data.update()
            join_objs.append(m)
    bpy.ops.object.select_all(action='DESELECT')
    for o in join_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = join_objs[0]
    bpy.ops.object.join()
    mesh = bpy.context.view_layer.objects.active
    for mod in list(mesh.modifiers):
        if mod.type == 'ARMATURE':
            mesh.modifiers.remove(mod)
    for vg in list(mesh.vertex_groups):
        mesh.vertex_groups.remove(vg)
    mesh.parent = None
    clean_mesh_attributes(mesh)
    unify_materials(mesh)
    mesh.name = 'fp_arm'
    mesh.data.name = 'fp_arm_mesh'
    # Canonical camera-local frame: hand centred at (0, 0, +0.12) in glTF,
    # forearm/elbow extending back toward -Z so existing FP arm transforms work.
    hand_pts = [v.co.copy() for v in mesh.data.vertices if v.co.x < -0.72]
    if not hand_pts:
        hand_pts = [v.co.copy() for v in mesh.data.vertices]
    hx = sum(p.x for p in hand_pts) / len(hand_pts)
    hy = sum(p.y for p in hand_pts) / len(hand_pts)
    hz = sum(p.z for p in hand_pts) / len(hand_pts)
    for v in mesh.data.vertices:
        x, y, z = v.co
        rx = -y + hy
        ry = x - hx - 0.12
        rz = z - hz
        # Blender -> glTF: x_g = x_b, y_g = z_b, z_g = -y_b
        v.co = (rx, ry, rz)
    mesh.data.update()
    for o in list(bpy.data.objects):
        if o is not mesh:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.context.view_layer.objects.active = mesh
    mesh.select_set(True)
    out_acc_dir.mkdir(parents=True, exist_ok=True)
    dst = out_acc_dir / 'fp_arm.glb'
    bpy.ops.export_scene.gltf(
        filepath=str(dst), export_format='GLB', use_selection=True,
        export_animations=False, export_skins=False, export_morph=False,
        export_apply=False, export_yup=True, export_image_format='NONE',
        export_materials='EXPORT', export_texcoords=True, export_normals=True,
        export_tangents=False, export_vertex_color='NONE', export_attributes=False,
    )
    print(f'[fp] {dst.name}: {dst.stat().st_size} bytes, {len(mesh.data.vertices)} verts')


def build_hair(src, styles, out_acc_dir):
    out_acc_dir.mkdir(parents=True, exist_ok=True)
    for gender in ('male', 'female'):
        target_part = 'Male_Ranger_Body' if gender == 'male' else 'Female_Ranger_Body'
        # obtain target outfit armature
        bpy.ops.wm.read_factory_settings(use_empty=True)
        objs = import_gltf(src / OUTFIT_PARTS / f'{target_part}.gltf')
        target_arm = next(o for o in objs if o.type == 'ARMATURE')
        for style_name, meta in styles['hairStyles'][gender].items():
            bpy.ops.wm.read_factory_settings(use_empty=True)
            # re-import target armature (factory reset cleared it)
            objs = import_gltf(src / OUTFIT_PARTS / f'{target_part}.gltf')
            target_arm = next(o for o in objs if o.type == 'ARMATURE')
            src_path = src / HAIR_GT / f'{meta["source"]}.gltf'
            h_objs = import_gltf(src_path)
            h_arm = next(o for o in h_objs if o.type == 'ARMATURE')
            h_mesh = next(o for o in h_objs if o.type == 'MESH' and o.parent == h_arm)
            delta = bone_world(target_arm, 'Head') - bone_world(h_arm, 'Head')
            for v in h_mesh.data.vertices:
                v.co += delta
            h_mesh.data.update()
            # rigid head accessory: keep only the mesh in model rest frame
            h_mesh.parent = None
            for mod in list(h_mesh.modifiers):
                if mod.type == 'ARMATURE':
                    h_mesh.modifiers.remove(mod)
            for vg in list(h_mesh.vertex_groups):
                h_mesh.vertex_groups.remove(vg)
            h_mesh.name = f'hair_{gender}_{style_name}'
            h_mesh.data.name = f'hair_{gender}_{style_name}_mesh'
            for o in list(bpy.data.objects):
                if o is not h_mesh:
                    bpy.data.objects.remove(o, do_unlink=True)
            bpy.context.view_layer.objects.active = h_mesh
            h_mesh.select_set(True)
            dst = out_acc_dir / f'hair_{gender}_{style_name}.glb'
            bpy.ops.export_scene.gltf(
                filepath=str(dst), export_format='GLB', use_selection=True,
                export_animations=False, export_skins=False, export_morph=False,
                export_apply=False, export_yup=True, export_image_format='NONE',
                export_materials='EXPORT', export_texcoords=True, export_normals=True,
                export_tangents=False, export_vertex_color='NONE', export_attributes=False,
            )
            print(f'[hair] {dst.name}: {dst.stat().st_size} bytes')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=str(DEFAULT_SRC))
    ap.add_argument('--out', default=str(ROOT / 'public/assets/quaternius/characters'))
    args = ap.parse_args(argv)
    src = ensure_sources(args.src)
    styles = json.loads(STYLES_PATH.read_text())
    out = Path(args.out)
    out_recipe_dir = out / 'recipes'
    out_acc_dir = out / 'accessories'
    for name, recipe in styles['recipes'].items():
        build_recipe(src, name, recipe, out_recipe_dir)
    build_hair(src, styles, out_acc_dir)
    build_fp_arm(src, out_acc_dir)
    print('[build] done')


if __name__ == '__main__':
    main()
