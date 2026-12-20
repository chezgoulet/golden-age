#!/usr/bin/env python3
"""Golden Age garment foundry: author compliant period garments on the
Quaternius Universal Base Characters mannequin in headless Blender.

Every garment is derived from a duplicated region of the base body mesh:
the body surface is sliced to the garment region, optionally filtered,
smoothed and offset along its normals, finished with extruded hems, cuffs,
collar/neck opening, waistband/belt and boot cuffs, solidified, UV-mapped,
skinned by nearest-face barycentric weight transfer from the base body, and
exported as a skinned GLB sharing the 65-bone Quaternius skeleton and UAL
bone names.  Recipe parameters live in src/data/garment_recipes.json so new
garments/outfits are authored by data rather than one-off meshes.

Run:
  blender --background --python tools/build-foundry-garments.py -- \
      [--src /tmp/opencode/quat] [--out public/assets/quaternius/characters] \
      [--recipes src/data/garment_recipes.json] [--only m_foundry_hero]
"""
import argparse
import json
import math
import os
import struct
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

ROOT = Path(__file__).resolve().parent.parent
RECIPES_PATH = ROOT / 'src/data/garment_recipes.json'
OUT_DEFAULT = ROOT / 'public/assets/quaternius/characters'
DEFAULT_SRC = Path('/tmp/opencode/quat')
BASE_ZIP = Path('/home/c/assets/quaternius/packs/universalbasecharacters__Universal-Base-Characters-Standard-.zip')
BASE_GT = 'basechars/Universal Base Characters[Standard]/Base Characters/Godot - UE/'
BASE_PREFIX = 'Universal Base Characters[Standard]/Base Characters/Godot - UE/'


def ensure_sources(src):
    src = Path(src)
    body_dir = src / BASE_GT
    if body_dir.exists() and (body_dir / 'Superhero_Male_FullBody.gltf').exists() and (body_dir / 'Superhero_Female_FullBody.gltf').exists():
        return src
    print('[foundry] extracting Universal Base Characters sources to', src)
    with zipfile.ZipFile(BASE_ZIP) as zf:
        for info in zf.infolist():
            if not info.is_dir() and (
                info.filename.startswith(BASE_PREFIX) and info.filename.count('/') == 3
            ):
                zf.extract(info, src / 'basechars')
    return src


# ---------------------------------------------------------------------------
# Basic Blender / bmesh helpers
# ---------------------------------------------------------------------------
def load_base_body(path, body_name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    arm_meshes = [o for o in bpy.data.objects if o.type == 'MESH' and o.parent == arm]
    by_name = {o.name: o for o in arm_meshes}
    body = by_name.get(body_name) or max(arm_meshes, key=lambda o: len(o.data.vertices))
    eyes = next((o for o in arm_meshes if o.name == 'Eyes' or any('Eyes' in (m.name if m else '') for m in o.data.materials)), None)
    brows = next((o for o in arm_meshes if o.name == 'Eyebrows' or any('Hair' in (m.name if m else '') for m in o.data.materials)), None)
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and o not in arm_meshes:
            bpy.data.objects.remove(o, do_unlink=True)
    return arm, body, eyes, brows


def bm_weights(obj):
    names = [g.name for g in obj.vertex_groups]
    res = []
    for v in obj.data.vertices:
        d = {}
        for g in v.groups:
            nm = names[g.group]
            d[nm] = d.get(nm, 0.0) + g.weight
        res.append(d)
    return res


def match_bone(bone, patterns):
    for p in patterns:
        if p.endswith('*'):
            if bone.startswith(p[:-1]):
                return True
        elif bone == p:
            return True
    return False


def wsum(weights, patterns):
    if not patterns:
        return 0.0
    return sum(w for b, w in weights.items() if match_bone(b, patterns))


def welded_bm(body):
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    bm.normal_update()
    return bm


def slice_bm(bm, axis, coord, mode):
    """Bisect the whole body copy with a plane and keep one side cleanly.
    mode: above | below | abs_below | abs_above (axis coordinate only)."""
    idx = 'xyz'.index(axis)
    no = Vector((0, 0, 0))
    no[idx] = 1.0
    planes = []
    if mode in ('above', 'below'):
        planes.append((coord, mode, 1.0))
    elif mode == 'abs_below':
        planes.append((coord, 'below', 1.0))
        planes.append((-coord, 'below', -1.0))
    elif mode == 'abs_above':
        planes.append((coord, 'above', 1.0))
        planes.append((-coord, 'above', -1.0))
    else:
        raise ValueError(f'unknown slice mode {mode}')
    for cval, md, sgn in planes:
        co = Vector((0, 0, 0))
        co[idx] = cval
        pno = no * sgn
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=co, plane_no=pno,
                               use_snap_center=False, clear_outer=False, clear_inner=False)
        dele = []
        for f in bm.faces:
            d = (f.calc_center_median() - co).dot(pno)
            if md == 'above' and d < -1e-6:
                dele.append(f)
            elif md == 'below' and d > 1e-6:
                dele.append(f)
        bmesh.ops.delete(bm, geom=dele, context='FACES')
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context='VERTS')
        bm.verts.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        bm.edges.ensure_lookup_table()
        bm.normal_update()


def smooth_and_offset(bm, offset, clamp_z=None, smooth_iters=0, extra_smooth=None):
    bm.normal_update()
    if smooth_iters:
        for _ in range(smooth_iters):
            bmesh.ops.smooth_vert(bm, verts=list(bm.verts), factor=0.55,
                                  use_axis_x=True, use_axis_y=True, use_axis_z=True)
    if extra_smooth:
        z_lim = extra_smooth['z']
        verts = [v for v in bm.verts if v.co.z < z_lim]
        for _ in range(extra_smooth['iterations']):
            bmesh.ops.smooth_vert(bm, verts=verts, factor=extra_smooth.get('factor', 0.6),
                                  use_axis_x=True, use_axis_y=True, use_axis_z=True)
    if smooth_iters or extra_smooth:
        bm.normal_update()
    for v in bm.verts:
        v.co = v.co + v.normal * offset
        if clamp_z is not None and v.co.z < clamp_z:
            v.co.z = clamp_z
    bm.normal_update()


def boundary_loops(bm):
    bm.verts.index_update()
    bm.edges.index_update()
    bm.faces.index_update()
    bedges = [e for e in bm.edges if len(e.link_faces) == 1]
    bset = {e.index: e for e in bedges}
    seen = set()
    loops = []
    for e in bedges:
        if e.index in seen:
            continue
        st = [e]
        seen.add(e.index)
        edges = []
        while st:
            ee = st.pop()
            edges.append(ee)
            for v in ee.verts:
                for e2 in v.link_edges:
                    if e2.index in bset and e2.index not in seen:
                        seen.add(e2.index)
                        st.append(e2)
        loops.append(edges)
    res = []
    for edges in loops:
        adj = {}
        for e in edges:
            a, b = e.verts
            adj.setdefault(a.index, []).append((b, e))
            adj.setdefault(b.index, []).append((a, e))
        start = edges[0].verts[0]
        ordered = [start]
        cur = start
        visited = set()
        while True:
            nxt = None
            for (o, e) in adj[cur.index]:
                if e.index in visited:
                    continue
                nxt = (o, e)
                break
            if not nxt:
                break
            o, e = nxt
            visited.add(e.index)
            if o.index == ordered[0].index:
                break
            ordered.append(o)
            cur = o
        res.append((edges, ordered))
    return res


def loop_stats(ordered):
    pts = [v.co for v in ordered]
    n = max(1, len(pts))
    cx = sum(p.x for p in pts) / n
    cy = sum(p.y for p in pts) / n
    cz = sum(p.z for p in pts) / n
    return {
        'center': Vector((cx, cy, cz)), 'z': cz, 'n': len(ordered),
        'xmin': min(p.x for p in pts), 'xmax': max(p.x for p in pts),
        'zmin': min(p.z for p in pts), 'zmax': max(p.z for p in pts),
        'r': max(math.hypot(p.x - cx, p.y - cy) for p in pts),
    }


def find_loop(bm, pred):
    for edges, ordered in boundary_loops(bm):
        st = loop_stats(ordered)
        if pred(st, ordered):
            return edges, ordered, st
    return None


def flatten_loop(ordered, axis, value):
    idx = 'xyz'.index(axis)
    for v in ordered:
        v.co[idx] = value


def extrude_loop(bm, edges, move_fn, mat_index=None):
    old_verts = []
    for e in edges:
        for v in e.verts:
            if v not in old_verts:
                old_verts.append(v)
    ctr = sum((v.co for v in old_verts), Vector()) / max(1, len(old_verts))
    newmap = {v: bm.verts.new(move_fn(v, ctr)) for v in old_verts}
    new_edges = []
    for e in edges:
        f = e.link_faces[0]
        va = vb = None
        for l in f.loops:
            if l.edge == e:
                va = l.vert
                vb = l.link_loop_next.vert
                break
        if va is None or vb is None:
            continue
        nva, nvb = newmap[va], newmap[vb]
        try:
            nf = bm.faces.new((vb, va, nva, nvb))
            if mat_index is not None:
                nf.material_index = mat_index
            bm.edges.ensure_lookup_table()
            ne = bm.edges.get((nva, nvb))
            if ne is not None:
                new_edges.append(ne)
        except ValueError:
            pass
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    bm.normal_update()
    return newmap, new_edges, ctr


def fix_orientation(bm, spec):
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    dots = []
    mode = spec.get('mode', 'radial_z')
    yr = spec.get('z_range', [0.0, 99.0])
    for f in bm.faces:
        c = f.calc_center_median()
        if not (yr[0] <= c.z <= yr[1]):
            continue
        if mode == 'radial_z':
            ref = Vector((c.x - spec.get('x_center', 0.0), c.y - spec.get('y_center', 0.02), 0.0))
        elif mode == 'radial_legs':
            sx = spec.get('leg_x', 0.11) * (1.0 if c.x >= 0 else -1.0)
            ref = Vector((c.x - sx, c.y - spec.get('y_center', 0.03), 0.0))
        else:
            ref = Vector((c.x, c.y, 0.0))
        if ref.length > 1e-5:
            dots.append(f.normal.dot(ref.normalized()))
    if sum(dots) < 0:
        bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
    bm.normal_update()


def planar_uv(bm, scale=1.0, offset=(0.0, 0.0)):
    """Continuous per-vertex planar projection (x, z) so glTF never splits
    vertices on UV seams; fabric/leather textures are isotropic weaves."""
    while bm.loops.layers.uv:
        bm.loops.layers.uv.remove(bm.loops.layers.uv[0])
    uv = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        for l in f.loops:
            p = l.vert.co
            l[uv].uv = (p.x * scale + offset[0], p.z * scale + offset[1])


def clear_uv_layers(obj, keep_name='UVMap'):
    me = obj.data
    while len(me.uv_layers) > 1:
        me.uv_layers.remove(me.uv_layers[-1])
    if len(me.uv_layers) == 1:
        me.uv_layers[0].name = keep_name
    for attr in list(me.color_attributes):
        try:
            me.color_attributes.remove(attr)
        except Exception:
            pass


# ---------------------------------------------------------------------------
# Materials / landmarks
# ---------------------------------------------------------------------------
def hex_linear(hex_color):
    h = hex_color.lstrip('#')
    rgb = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return [c ** 2.2 for c in rgb]


def make_clean_material(name, color=(0.5, 0.5, 0.5), rough=0.75, metal=0.0):
    old = bpy.data.materials.get(name)
    if old is not None:
        bpy.data.materials.remove(old)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (*[c ** 2.2 for c in color], 1.0)
        bsdf.inputs['Roughness'].default_value = rough
        bsdf.inputs['Metallic'].default_value = metal
    mat.diffuse_color = (*color, 1.0)
    return mat


def resolve_landmarks(arm, body, specs):
    vals = {}
    for name, spec in specs.items():
        if 'value' in spec:
            vals[name] = float(spec['value'])
            continue
        off = float(spec.get('offset', 0.0))
        if 'bone' in spec:
            bone = arm.data.bones.get(spec['bone'])
            if bone is None:
                raise RuntimeError(f'missing bone {spec["bone"]}')
            p = arm.matrix_world @ bone.head_local
            comp = spec.get('component', 'z')
            vals[name] = float(p['xyz'.index(comp)]) + off
        elif 'ref' in spec:
            vals[name] = float(vals[spec['ref']]) + off
        elif 'body' in spec:
            mat = body.matrix_world
            coords = [mat @ v.co for v in body.data.vertices]
            comp = spec['body']  # min_z / max_z / min_x ...
            which, axis = comp.split('_')
            idx = 'xyz'.index(axis)
            arr = [p[idx] for p in coords]
            vals[name] = (min(arr) if which == 'min' else max(arr)) + off
        else:
            raise ValueError(f'bad landmark spec {name}: {spec}')
    return vals


# ---------------------------------------------------------------------------
# Garment construction
# ---------------------------------------------------------------------------
def apply_weight_filter(bm, body, weights, kd, filter_spec):
    bones = filter_spec['bones']
    threshold = filter_spec.get('threshold', 0.35)
    dele = []
    for f in bm.faces:
        ws = [weights[kd.find(v.co)[1]] for v in f.verts]
        aw = sum(wsum(d, bones) for d in ws) / max(1, len(ws))
        if aw > threshold:
            dele.append(f)
    if dele:
        bmesh.ops.delete(bm, geom=dele, context='FACES')
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context='VERTS')
        bm.verts.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        bm.edges.ensure_lookup_table()
        bm.normal_update()


def apply_front_v_cut(bm, y_max, z_start, z_end, half_width):
    """Cut a clean triangular front V opening using two targeted plane cuts."""
    if z_end <= z_start + 1e-4:
        return
    dz = z_end - z_start
    w = half_width
    # left and right side planes: keep |x| >= w * (z-z_start)/dz above z_start
    for sign in (1.0, -1.0):
        n = Vector((dz * sign, 0.0, -w))
        plane_co = Vector((0.0, 0.0, z_start))
        # Only faces on the front and around the V region participate.
        geom_faces = []
        for f in bm.faces:
            c = f.calc_center_median()
            if c.y > y_max:
                continue
            if c.z < z_start - 0.08 or c.z > z_end + 0.04:
                continue
            if c.x * sign < -0.035 or abs(c.x) > w + 0.08:
                continue
            geom_faces.append(f)
        if not geom_faces:
            continue
        fset = set(geom_faces)
        geom_edges = set()
        geom_verts = set()
        for f in geom_faces:
            geom_verts.update(f.verts)
            geom_edges.update(f.edges)
        geom = list(geom_verts) + list(geom_edges) + list(geom_faces)
        bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=plane_co, plane_no=n,
                               use_snap_center=False, clear_outer=False, clear_inner=False)
        bm.verts.ensure_lookup_table()
        bm.edges.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        # Remove faces on the inside of the V: front, z>z_start, signed value < 0
        dele = []
        for f in bm.faces:
            c = f.calc_center_median()
            if c.y >= y_max or c.z <= z_start + 0.003:
                continue
            if c.z > z_end + 0.03:
                continue
            if c.x * sign < -0.01:
                continue
            val = (Vector(c) - plane_co).dot(n)
            if val < -1e-4:
                dele.append(f)
        if dele:
            bmesh.ops.delete(bm, geom=dele, context='FACES')
            loose = [v for v in bm.verts if not v.link_faces]
            if loose:
                bmesh.ops.delete(bm, geom=loose, context='VERTS')
        bm.verts.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        bm.edges.ensure_lookup_table()
        bm.normal_update()


def build_garment_piece(body, gname, gspec, landmarks, planes, materials, body_weights, kd):
    bm = welded_bm(body)
    # 1. slice the mannequin surface to the garment region
    for sl in gspec.get('slices', []):
        coord = landmarks[sl['landmark']]
        slice_bm(bm, sl['axis'], coord, sl['mode'])
        planes[sl['name']] = abs(coord) if sl['axis'] == 'x' else coord
    # 2. optional face filters (e.g. sleeveless armholes, front V opening)
    for flt in gspec.get('filters', []):
        if flt['type'] == 'weight_remove':
            apply_weight_filter(bm, body, body_weights, kd, flt)
        elif flt['type'] == 'front_v':
            apply_front_v_cut(bm, flt.get('y_max', -0.02),
                              landmarks[flt['z_start']], landmarks[flt['z_end']],
                              flt.get('half_width', 0.08))
    # 3. smooth + offset along body normals
    extra = None
    if 'extraSmooth' in gspec:
        es = gspec['extraSmooth']
        extra = {'z': landmarks[es['landmark']], 'iterations': es.get('iterations', 10), 'factor': es.get('factor', 0.6)}
    clamp_z = landmarks[gspec['clampZ']] if 'clampZ' in gspec else None
    smooth_and_offset(bm, gspec.get('offset', 0.015), clamp_z=clamp_z,
                      smooth_iters=gspec.get('smooth', 0), extra_smooth=extra)
    # material slot list: primary first, then extra materials
    mat_names = [gspec['material']] + list(gspec.get('extraMaterials', []))
    mat_index = {mn: i for i, mn in enumerate(mat_names)}
    # 4. extruded garment features
    for feat in gspec.get('features', []):
        ftype = feat['type']
        plane_name = feat.get('plane')
        plane_coord = planes.get(plane_name) if plane_name else None
        if ftype == 'collar':
            found = find_loop(bm, lambda st, o: st['z'] > plane_coord - 0.09 and abs(st['center'].x) < 0.06)
            if not found:
                print(f'  [warn] {gname}: collar loop not found')
                continue
            edges, ordered, st = found
            n0 = st['n']
            for _ in range(int(feat.get('subdivide', 0))):
                bmesh.ops.subdivide_edges(bm, edges=edges, cuts=1, use_grid_fill=False)
                bm.verts.ensure_lookup_table()
                bm.edges.ensure_lookup_table()
                bm.faces.ensure_lookup_table()
                found = find_loop(bm, lambda st, o: st['z'] > plane_coord - 0.09 and abs(st['center'].x) < 0.06 and st['n'] > n0)
                if not found:
                    break
                edges, ordered, st = found
                n0 = st['n']
            flatten_loop(ordered, 'z', plane_coord)
            cur_edges = edges
            for row in feat.get('rows', []):
                out = row.get('out', 0.0)
                up = row.get('up', 0.0)
                mi = mat_index.get(row.get('material')) if row.get('material') else None
                def mv(v, ctr, out=out, up=up):
                    p = v.co.copy()
                    rad = Vector((p.x - ctr.x, p.y - ctr.y, 0.0))
                    if rad.length > 1e-5:
                        rad.normalize()
                    return p + rad * out + Vector((0.0, 0.0, up))
                _, cur_edges, _ = extrude_loop(bm, cur_edges, mv, mat_index=mi)
        elif ftype == 'cuff':
            for sign in (1, -1):
                found = find_loop(bm, lambda st, o, sign=sign: st['center'].x * sign > 0.6 * plane_coord and abs(st['center'].x) > 0.5 * plane_coord)
                if not found:
                    continue
                edges, ordered, st = found
                flatten_loop(ordered, 'x', sign * plane_coord)
                cy, cz = st['center'].y, st['center'].z
                cur_edges = edges
                for row in feat.get('rows', []):
                    along = row.get('along', 0.0) * sign
                    out = row.get('out', 0.0)
                    mi = mat_index.get(row.get('material')) if row.get('material') else None
                    def mv(v, ctr, along=along, out=out, cy=cy, cz=cz):
                        p = v.co.copy()
                        rad = Vector((0.0, p.y - cy, p.z - cz))
                        if rad.length > 1e-5:
                            rad.normalize()
                        return p + Vector((along, 0.0, 0.0)) + rad * out
                    _, cur_edges, _ = extrude_loop(bm, cur_edges, mv, mat_index=mi)
        elif ftype == 'hem':
            found = find_loop(bm, lambda st, o: st['z'] < plane_coord + 0.05)
            if not found:
                print(f'  [warn] {gname}: hem loop not found')
                continue
            edges, ordered, st = found
            flatten_loop(ordered, 'z', plane_coord)
            cur_edges = edges
            for row in feat.get('rows', []):
                out = row.get('out', 0.0)
                down = row.get('down', 0.0)
                mi = mat_index.get(row.get('material')) if row.get('material') else None
                def mv(v, ctr, out=out, down=down):
                    p = v.co.copy()
                    rad = Vector((p.x - ctr.x, p.y - ctr.y, 0.0))
                    if rad.length > 1e-5:
                        rad.normalize()
                    return p + rad * out + Vector((0.0, 0.0, -down))
                _, cur_edges, _ = extrude_loop(bm, cur_edges, mv, mat_index=mi)
        elif ftype == 'waistband':
            found = find_loop(bm, lambda st, o: st['z'] > plane_coord - 0.05)
            if not found:
                print(f'  [warn] {gname}: waistband loop not found')
                continue
            edges, ordered, st = found
            flatten_loop(ordered, 'z', plane_coord)
            cur_edges = edges
            for row in feat.get('rows', []):
                out = row.get('out', 0.0)
                up = row.get('up', 0.0)
                mi = mat_index.get(row.get('material')) if row.get('material') else None
                def mv(v, ctr, out=out, up=up):
                    p = v.co.copy()
                    rad = Vector((p.x - ctr.x, p.y - ctr.y, 0.0))
                    if rad.length > 1e-5:
                        rad.normalize()
                    return p + rad * out + Vector((0.0, 0.0, up))
                _, cur_edges, _ = extrude_loop(bm, cur_edges, mv, mat_index=mi)
        elif ftype == 'boot_cuff':
            for sign in (1, -1):
                found = find_loop(bm, lambda st, o, sign=sign: st['z'] > plane_coord - 0.06 and st['center'].x * sign > 0)
                if not found:
                    continue
                edges, ordered, st = found
                flatten_loop(ordered, 'z', plane_coord)
                cur_edges = edges
                for row in feat.get('rows', []):
                    out = row.get('out', 0.0)
                    up = row.get('up', 0.0)
                    mi = mat_index.get(row.get('material')) if row.get('material') else None
                    def mv(v, ctr, out=out, up=up):
                        p = v.co.copy()
                        rad = Vector((p.x - ctr.x, p.y - ctr.y, 0.0))
                        if rad.length > 1e-5:
                            rad.normalize()
                        return p + rad * out + Vector((0.0, 0.0, up))
                    _, cur_edges, _ = extrude_loop(bm, cur_edges, mv, mat_index=mi)
        else:
            raise ValueError(f'unknown feature type {ftype}')
    # 5. consistent outward normals + box-projected UVs
    fix_orientation(bm, gspec.get('orient', {'mode': 'radial_z', 'y_center': 0.02, 'z_range': [0.9, 1.5]}))
    off = gspec.get('uvOffset', [0.0, 0.0])
    planar_uv(bm, gspec.get('uvScale', 1.0), (off[0], off[1]))
    me = bpy.data.meshes.new(f'{gname}_mesh')
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(gname, me)
    bpy.context.scene.collection.objects.link(ob)
    for mn in mat_names:
        me.materials.append(materials[mn])
    # 6. solidify inward (outer surface stays at garment offset)
    mod = ob.modifiers.new('solid', 'SOLIDIFY')
    mod.thickness = gspec.get('solidify', 0.004)
    mod.offset = -1.0
    mod.use_rim = True
    mod.use_quality_normals = True
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    new_me = bpy.data.meshes.new_from_object(ev)
    ob.modifiers.clear()
    old = ob.data
    ob.data = new_me
    bpy.data.meshes.remove(old)
    new_me.name = f'{gname}_mesh'
    for p in new_me.polygons:
        p.use_smooth = True
    return ob


def build_skin_piece(body, arm, outfit_spec, landmarks, materials, skin_material_name):
    slices = []
    # head + neck above shirt neckline
    slices.append(('head_neck', body, [('z', landmarks['neck_skin_cut'], 'above', None)]))
    # hands beyond cuffs, built separately per side
    hand_zmin = landmarks['hand_z_min']
    hand_zmax = landmarks['hand_z_max']
    hand_x = landmarks['hand_skin_cut']
    pieces = []
    for key, src_body, sls in slices:
        if key not in outfit_spec.get('skin', []):
            continue
        bm = welded_bm(src_body)
        for axis, coord, mode, _ in sls:
            slice_bm(bm, axis, coord, mode)
        pieces.append((key, bm))
    if 'hands' in outfit_spec.get('skin', []):
        for sign in (1, -1):
            bm = welded_bm(body)
            slice_bm(bm, 'z', hand_zmin, 'above')
            slice_bm(bm, 'z', hand_zmax, 'below')
            slice_bm(bm, 'x', hand_x if sign > 0 else -hand_x, 'above' if sign > 0 else 'below')
            pieces.append((f'hand_{"l" if sign > 0 else "r"}', bm))
    if not pieces:
        return None
    me_tmp = bpy.data.meshes.new('skin_tmp')
    bm_all = bmesh.new()
    for _, bm in pieces:
        bm.to_mesh(me_tmp)
        bm_all.from_mesh(me_tmp)
        bm.free()
    bpy.data.meshes.remove(me_tmp)
    # clean UVs: keep the first UV layer from the body geometry (skin atlas)
    # (bm_all has no uv layers because welded_bm to_mesh? It does have uv layers; clean below)
    while len(bm_all.loops.layers.uv) > 1:
        bm_all.loops.layers.uv.remove(bm_all.loops.layers.uv[-1])
    if not bm_all.loops.layers.uv:
        bm_all.loops.layers.uv.new('UVMap')
    me = bpy.data.meshes.new('skin_mesh')
    bm_all.to_mesh(me)
    bm_all.free()
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new('skin', me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(materials[skin_material_name])
    return ob


def transfer_weights_from_body(obj, body, arm, body_weights, bvh, bverts, bpolys, gnames):
    if gnames is None:
        return
    for gn in gnames:
        if gn not in obj.vertex_groups:
            obj.vertex_groups.new(name=gn)
    gidx = {g.name: g.index for g in obj.vertex_groups}
    me = obj.data
    unweighted = 0
    for v in me.vertices:
        pt, nrm, idx, dist = bvh.find_nearest(v.co)
        if idx is None:
            unweighted += 1
            continue
        tri = bpolys[idx]
        a, b, c = bverts[tri[0]], bverts[tri[1]], bverts[tri[2]]
        v0 = b - a
        v1 = c - a
        v2 = pt - a
        d00 = v0.dot(v0)
        d01 = v0.dot(v1)
        d11 = v1.dot(v1)
        d20 = v2.dot(v0)
        d21 = v2.dot(v1)
        den = d00 * d11 - d01 * d01
        if abs(den) < 1e-12:
            wts = [1.0, 0.0, 0.0]
        else:
            vv = (d11 * d20 - d01 * d21) / den
            ww = (d00 * d21 - d01 * d20) / den
            wts = [1.0 - vv - ww, vv, ww]
        acc = defaultdict(float)
        for k, wi in enumerate(wts):
            if wi <= 0:
                continue
            for bn, bw in body_weights[tri[k]].items():
                acc[bn] += bw * wi
        top = sorted(acc.items(), key=lambda kv: -kv[1])[:4]
        tot = sum(w for _, w in top)
        if tot <= 1e-9:
            unweighted += 1
            continue
        for bn, bw in top:
            w = bw / tot
            if w > 1e-4:
                obj.vertex_groups[gidx[bn]].add([v.index], w, 'REPLACE')
    if unweighted:
        print(f'  [warn] {obj.name}: {unweighted} unweighted vertices after transfer')


def patch_glb_extras(path, extras):
    data = Path(path).read_bytes()
    magic, version, length = struct.unpack_from('<4sII', data, 0)
    assert magic == b'glTF'
    off = 12
    chunks = []
    while off < length:
        clen, ctype = struct.unpack_from('<II', data, off)
        cdata = data[off + 8: off + 8 + clen]
        chunks.append((ctype, cdata))
        off += 8 + clen
    out_chunks = []
    for ctype, cdata in chunks:
        if ctype == 0x4E4F534A:  # JSON
            j = json.loads(cdata.decode('utf-8'))
            j.setdefault('asset', {})['extras'] = extras
            js = json.dumps(j, separators=(',', ':')).encode('utf-8')
            js += b' ' * ((4 - len(js) % 4) % 4)
            out_chunks.append((ctype, js))
        else:
            out_chunks.append((ctype, cdata))
    total = 12 + sum(8 + len(cd) for _, cd in out_chunks)
    buf = bytearray()
    buf += struct.pack('<4sII', b'glTF', 2, total)
    for ctype, cdata in out_chunks:
        buf += struct.pack('<II', len(cdata), ctype)
        buf += cdata
    Path(path).write_bytes(bytes(buf))


def build_outfit(src, outfit_name, outfit_spec, recipes, out_dir):
    body_spec = recipes['bodies'][outfit_spec['gender']]
    arm, body, eyes, brows = load_base_body(src / BASE_GT / body_spec['source'], body_spec['mesh'])
    landmarks = resolve_landmarks(arm, body, recipes['landmarks'])
    # clean material palette for Blender + exact game material names
    materials = {}
    for mname, mspec in recipes['materials'].items():
        hx = mspec.get('color', '#808080').lstrip('#')
        rgb = [int(hx[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
        materials[mname] = make_clean_material(mname, rgb, mspec.get('roughness', 0.8), 0.0)
    materials[body_spec['skinMaterial']] = make_clean_material(body_spec['skinMaterial'], (0.66, 0.45, 0.33), 0.62)
    materials[body_spec['browMaterial']] = make_clean_material(body_spec['browMaterial'], (0.20, 0.14, 0.09), 0.85)
    materials['MI_Eyes'] = make_clean_material('MI_Eyes', (0.9, 0.9, 0.9), 0.35)
    # strip imported materials from body/eyes/brows so only clean game materials remain
    body.data.materials.clear()
    body.data.materials.append(materials[body_spec['skinMaterial']])
    for o, mname in ((eyes, 'MI_Eyes'), (brows, body_spec['browMaterial'])):
        if o is not None:
            o.data.materials.clear()
            o.data.materials.append(materials[mname])
    # original body data for weights / BVH
    body_weights = bm_weights(body)
    kd = KDTree(len(body_weights))
    for i, v in enumerate(body.data.vertices):
        kd.insert(v.co, i)
    kd.balance()
    bm_body = bmesh.new()
    bm_body.from_mesh(body.data)
    bm_body.faces.ensure_lookup_table()
    bverts = [body.matrix_world @ v.co for v in bm_body.verts]
    bpolys = [[v.index for v in f.verts] for f in bm_body.faces]
    bvh = BVHTree.FromPolygons(bverts, bpolys)
    gnames = [g.name for g in body.vertex_groups]

    pieces = []
    planes = {}
    # Build every garment piece referenced by the outfit (fresh per outfit)
    for gname in outfit_spec['garments']:
        gspec = recipes['garments'][gname]
        ob = build_garment_piece(body, gname, gspec, landmarks, planes, materials, body_weights, kd)
        pieces.append(ob)
    skin_ob = build_skin_piece(body, arm, outfit_spec, landmarks, materials, body_spec['skinMaterial'])
    if skin_ob is not None:
        pieces.append(skin_ob)
    if outfit_spec.get('eyes', True) and eyes is not None:
        pieces.append(eyes)
    if outfit_spec.get('eyebrows', True) and brows is not None:
        pieces.append(brows)

    # Weight transfer for all foundry-built pieces (skin + garments); eyes/brows keep native weights.
    for ob in pieces:
        if ob in (eyes, brows):
            continue
        transfer_weights_from_body(ob, body, arm, body_weights, bvh, bverts, bpolys, gnames)
        ob.parent = arm
        am = ob.modifiers.new('Armature', 'ARMATURE')
        am.object = arm

    # Clean UVs/material slots on every piece, parent eyes/brows to arm
    for ob in pieces:
        clear_uv_layers(ob)
        if ob in (eyes, brows):
            ob.parent = arm
            if not any(m.type == 'ARMATURE' for m in ob.modifiers):
                am = ob.modifiers.new('Armature', 'ARMATURE')
                am.object = arm
            else:
                for m in ob.modifiers:
                    if m.type == 'ARMATURE':
                        m.object = arm

    # Join into one skinned foundry mesh
    bpy.ops.object.select_all(action='DESELECT')
    for ob in pieces:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    bpy.ops.object.join()
    out = bpy.context.view_layer.objects.active
    out.name = f'foundry_{outfit_name}'
    out.data.name = f'foundry_{outfit_name}_mesh'
    clear_uv_layers(out)
    # Remove duplicate/unused material slots
    try:
        bpy.context.view_layer.objects.active = out
        bpy.ops.object.material_slot_remove_unused()
    except Exception:
        pass
    # Clean up everything except armature + mesh
    for o in list(bpy.data.objects):
        if o not in (arm, out):
            bpy.data.objects.remove(o, do_unlink=True)
    arm.name = 'Armature'
    arm.data.name = 'Armature'
    # Ensure the mesh is parented to armature with armature modifier pointing at it
    out.parent = arm
    if not any(m.type == 'ARMATURE' for m in out.modifiers):
        am = out.modifiers.new('Armature', 'ARMATURE')
        am.object = arm
    else:
        for m in out.modifiers:
            if m.type == 'ARMATURE':
                m.object = arm
    # Normalize/limit every vertex to <= 4 normalized influences (native eyes/brows may carry more)
    gnames_out = [g.name for g in out.vertex_groups]
    fixed = 0
    for v in out.data.vertices:
        entries = [(g.group, g.weight) for g in v.groups if g.weight > 1e-6]
        tot = sum(w for _, w in entries)
        if len(entries) > 4 or abs(tot - 1.0) > 1e-3:
            top = sorted(entries, key=lambda kv: -kv[1])[:4]
            t2 = sum(w for _, w in top) or 1.0
            for gi, _ in entries:
                out.vertex_groups[gi].remove([v.index])
            for gi, w in top:
                out.vertex_groups[gi].add([v.index], w / t2, 'REPLACE')
            fixed += 1
    if fixed:
        print(f'  [foundry] normalized {fixed} vertex weight sets to <=4 influences')
    # Validate weights
    wnames = [g.name for g in out.vertex_groups]
    unweighted = 0
    overweight = 0
    for v in out.data.vertices:
        tot = sum(g.weight for g in v.groups)
        if tot <= 1e-5 or not v.groups:
            unweighted += 1
        if len([g for g in v.groups if g.weight > 1e-4]) > 4:
            overweight += 1
    tris = sum(len(p.vertices) - 2 for p in out.data.polygons)
    print(f'[foundry] {outfit_name}: tris={tris} verts={len(out.data.vertices)} mats={[m.name for m in out.data.materials]} unweighted={unweighted} overweight={overweight}')
    if unweighted:
        raise RuntimeError(f'{outfit_name}: {unweighted} unweighted vertices')
    if overweight:
        print(f'  [warn] {outfit_name}: {overweight} vertices with >4 influences')

    # export skinned GLB
    for o in list(bpy.data.objects):
        o.select_set(o in (arm, out))
    bpy.context.view_layer.objects.active = arm
    out_dir.mkdir(parents=True, exist_ok=True)
    dst = out_dir / f'{outfit_name}.glb'
    bpy.ops.export_scene.gltf(
        filepath=str(dst), export_format='GLB', use_selection=True,
        export_animations=False, export_skins=True, export_morph=False,
        export_apply=False, export_yup=True, export_image_format='NONE',
        export_materials='EXPORT', export_texcoords=True, export_normals=True,
        export_tangents=False, export_vertex_color='NONE', export_attributes=False,
    )
    extras = {
        'foundry': True,
        'generator': recipes.get('generator', 'tools/build-foundry-garments.py'),
        'recipeVersion': recipes.get('version', 1),
        'outfit': outfit_name,
        'gender': outfit_spec['gender'],
        'garments': [
            {
                'name': gn,
                'material': recipes['garments'][gn]['material'],
                'description': recipes['garments'][gn].get('description', ''),
                'derivedFrom': body_spec['source'],
            } for gn in outfit_spec['garments']
        ],
        'baseCharacter': 'Universal Base Characters: ' + body_spec['source'].replace('.gltf', ''),
        'method': 'body-region duplication + normal offset + feature extrusion + solidify + nearest-face weight transfer',
        'landmarks': {k: round(v, 5) for k, v in landmarks.items()},
    }
    patch_glb_extras(dst, extras)
    print(f'[foundry] wrote {dst.relative_to(ROOT) if str(dst).startswith(str(ROOT)) else dst} ({dst.stat().st_size / 1024:.1f} KB)')
    return {'tris': tris, 'verts': len(out.data.vertices), 'bytes': dst.stat().st_size}


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=str(DEFAULT_SRC))
    ap.add_argument('--out', default=str(OUT_DEFAULT))
    ap.add_argument('--recipes', default=str(RECIPES_PATH))
    ap.add_argument('--only', default=None, help='comma-separated outfit names')
    args = ap.parse_args(argv)
    src = ensure_sources(args.src)
    recipes = json.loads(Path(args.recipes).read_text())
    out_dir = Path(args.out) / 'foundry'
    only = set(args.only.split(',')) if args.only else None
    for name, spec in recipes['outfits'].items():
        if only and name not in only:
            continue
        build_outfit(src, name, spec, recipes, out_dir)
    print('[foundry] done')


if __name__ == '__main__':
    main()
