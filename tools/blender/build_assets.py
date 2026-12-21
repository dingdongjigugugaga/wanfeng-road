"""
晚风路 · Blender 程序化 hero 资产生成脚本（无头运行）

用法：
  blender.exe --background --python tools/blender/build_assets.py
  blender.exe --background --python tools/blender/build_assets.py -- lamp bench

约定：
  - 所有几何都在“glTF 坐标”(X 右 / Y 上 / Z 前) 中建模，写网格前统一转换为 Blender 的 Z-up。
  - 每个资产导出为独立 GLB，材质仅以名字占位（M_xxx），在 Three.js 中按名替换为 PBR 材质。
  - 不烘焙贴图，UV 不导出，控制包体；全部带倒角 / 车削 / 扫掠，平滑角 46°。
"""
import bpy
import bmesh
import math
import os
import random
import sys
import time
from mathutils import Vector, Matrix, Euler

TAU = math.pi * 2.0
HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.normpath(os.path.join(HERE, '..', '..', 'src', 'assets', 'models'))
os.makedirs(OUT_DIR, exist_ok=True)

MAT_DEFS = {
    'M_iron': ((0.09, 0.11, 0.10), 0.85, 0.42),
    'M_iron_dark': ((0.06, 0.06, 0.07), 0.8, 0.5),
    'M_brass': ((0.62, 0.45, 0.20), 0.9, 0.35),
    'M_wood': ((0.42, 0.27, 0.17), 0.0, 0.72),
    'M_wood_dark': ((0.20, 0.12, 0.09), 0.0, 0.8),
    'M_wood_light': ((0.58, 0.42, 0.26), 0.0, 0.7),
    'M_bamboo': ((0.62, 0.45, 0.24), 0.0, 0.68),
    'M_bamboo_dark': ((0.36, 0.24, 0.12), 0.0, 0.75),
    'M_bark': ((0.23, 0.17, 0.16), 0.0, 0.95),
    'M_bark_white': ((0.82, 0.80, 0.78), 0.0, 0.9),
    'M_emit_warm': ((1.0, 0.86, 0.62), 0.0, 0.4),
    'M_emit_globe': ((1.0, 0.82, 0.58), 0.0, 0.4),
    'M_ac_body': ((0.72, 0.70, 0.68), 0.25, 0.55),
    'M_ac_dark': ((0.10, 0.10, 0.12), 0.2, 0.6),
    'M_grille': ((0.30, 0.30, 0.32), 0.6, 0.4),
    'M_chrome': ((0.75, 0.76, 0.80), 0.95, 0.2),
    'M_rubber': ((0.05, 0.05, 0.06), 0.0, 0.9),
    'M_leather': ((0.30, 0.17, 0.10), 0.0, 0.6),
    'M_bike_frame': ((0.06, 0.16, 0.14), 0.5, 0.38),
    'M_stone': ((0.56, 0.52, 0.62), 0.0, 0.88),
    'M_stone_trim': ((0.68, 0.64, 0.74), 0.0, 0.82),
    'M_ceramic': ((0.90, 0.88, 0.84), 0.0, 0.25),
    'M_red': ((0.55, 0.10, 0.08), 0.0, 0.6),
    'M_post_green': ((0.05, 0.25, 0.16), 0.35, 0.45),
    'M_hydrant': ((0.62, 0.08, 0.06), 0.35, 0.45),
    'M_scooter': ((0.72, 0.82, 0.74), 0.25, 0.42),
    'M_scooter_trim': ((0.20, 0.28, 0.30), 0.3, 0.5),
    'M_hedge': ((0.10, 0.24, 0.13), 0.0, 0.9),
    'M_soil': ((0.12, 0.09, 0.08), 0.0, 1.0),
    'M_bloom': ((0.82, 0.42, 0.52), 0.0, 0.7),
    'M_vend_body': ((0.80, 0.84, 0.88), 0.3, 0.4),
    'M_vend_glow': ((0.72, 0.90, 1.0), 0.0, 0.3),
    'M_vend_dark': ((0.10, 0.12, 0.16), 0.2, 0.5),
    'M_fur': ((0.22, 0.19, 0.18), 0.0, 0.92),
    'M_fur_light': ((0.78, 0.72, 0.64), 0.0, 0.9),
    'M_cat_eye': ((0.85, 0.90, 0.35), 0.0, 0.3),
}

_mat_cache = {}


def get_mat(name):
    if name in _mat_cache:
        return _mat_cache[name]
    if name not in MAT_DEFS:
        raise KeyError('unknown material ' + name)
    col, metal, rough = MAT_DEFS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (col[0], col[1], col[2], 1.0)
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = rough
    _mat_cache[name] = m
    return m


def xf(pos=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    if isinstance(scale, (int, float)):
        scale = (scale, scale, scale)
    return Matrix.Translation(Vector(pos)) @ Euler(rot, 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))


# ----------------------------------------------------------------------------
# geometry generators (return verts, faces in glTF coords, outward winding)
# ----------------------------------------------------------------------------

def gen_lathe(profile, segs=16, radial=None, cap_bottom=False, cap_top=False, a0=0.0):
    """Revolve a (radius, y) profile around the Y axis. Profile bottom -> top."""
    verts = []
    rings = []
    for (r, y) in profile:
        if r < 1e-6:
            rings.append([len(verts)])
            verts.append((0.0, y, 0.0))
        else:
            ring = []
            for j in range(segs):
                th = a0 + TAU * j / segs
                rr = r * (radial(th, y) if radial else 1.0)
                ring.append(len(verts))
                verts.append((rr * math.cos(th), y, rr * math.sin(th)))
            rings.append(ring)
    faces = []
    for i in range(len(profile) - 1):
        lo, hi = rings[i], rings[i + 1]
        lo_pole = len(lo) == 1
        hi_pole = len(hi) == 1
        if lo_pole and hi_pole:
            continue
        for j in range(segs):
            j1 = (j + 1) % segs
            if lo_pole:
                faces.append((lo[0], hi[j], hi[j1]))
            elif hi_pole:
                faces.append((lo[j], hi[0], lo[j1]))
            else:
                faces.append((lo[j], hi[j], hi[j1], lo[j1]))
    if cap_bottom and len(rings[0]) > 1:
        c = len(verts)
        verts.append((0.0, profile[0][1], 0.0))
        r0 = rings[0]
        for j in range(segs):
            faces.append((c, r0[(j + 1) % segs], r0[j]))
    if cap_top and len(rings[-1]) > 1:
        c = len(verts)
        verts.append((0.0, profile[-1][1], 0.0))
        r1 = rings[-1]
        for j in range(segs):
            faces.append((c, r1[j], r1[(j + 1) % segs]))
    return verts, faces


def gen_tube(path, radii, segs=10, caps=True, closed=False, radial=None):
    pts = [Vector(p) for p in path]
    n = len(pts)
    if isinstance(radii, (int, float)):
        radii = [radii] * n
    # tangents
    tang = []
    for i in range(n):
        if closed:
            t = pts[(i + 1) % n] - pts[(i - 1) % n]
        elif i == 0:
            t = pts[1] - pts[0]
        elif i == n - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        if t.length < 1e-9:
            t = Vector((0, 1, 0))
        tang.append(t.normalized())
    # parallel transport frame
    t0 = tang[0]
    ref = Vector((0, 0, 1)) if abs(t0.z) < 0.9 else Vector((1, 0, 0))
    nrm = (ref - t0 * ref.dot(t0)).normalized()
    verts = []
    rings = []
    for i in range(n):
        if i > 0:
            q = tang[i - 1].rotation_difference(tang[i])
            nrm = (q @ nrm)
            nrm = (nrm - tang[i] * nrm.dot(tang[i])).normalized()
        b = tang[i].cross(nrm)
        ring = []
        r = radii[i]
        for j in range(segs):
            th = TAU * j / segs
            rr = r * (radial(th, i / max(1, n - 1)) if radial else 1.0)
            p = pts[i] + nrm * (math.cos(th) * rr) + b * (math.sin(th) * rr)
            ring.append(len(verts))
            verts.append((p.x, p.y, p.z))
        rings.append(ring)
    faces = []
    rng_n = n if closed else n - 1
    for i in range(rng_n):
        lo = rings[i]
        hi = rings[(i + 1) % n]
        for j in range(segs):
            j1 = (j + 1) % segs
            faces.append((lo[j], lo[j1], hi[j1], hi[j]))
    if caps and not closed:
        c0 = len(verts)
        verts.append((pts[0].x, pts[0].y, pts[0].z))
        for j in range(segs):
            faces.append((c0, rings[0][(j + 1) % segs], rings[0][j]))
        c1 = len(verts)
        verts.append((pts[-1].x, pts[-1].y, pts[-1].z))
        for j in range(segs):
            faces.append((c1, rings[-1][j], rings[-1][(j + 1) % segs]))
    return verts, faces


def gen_sphere(r, segs=16, rings=10):
    prof = []
    for i in range(rings + 1):
        phi = math.pi * i / rings
        prof.append((r * math.sin(phi), -r * math.cos(phi)))
    prof[0] = (0.0, -r)
    prof[-1] = (0.0, r)
    return gen_lathe(prof, segs)


def gen_box(size, bevel=0.0, seg=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True)
    bm.verts.ensure_lookup_table()
    idx = {v: i for i, v in enumerate(bm.verts)}
    verts = [(v.co.x, v.co.y, v.co.z) for v in bm.verts]
    faces = [tuple(idx[v] for v in f.verts) for f in bm.faces]
    bm.free()
    return verts, faces


def gen_torus(R, r, segs_major=24, segs_minor=10, arc=TAU, start=0.0, plane='xz'):
    """Torus around local Y axis (lies in XZ plane). plane: xz | xy | yz"""
    closed = abs(arc - TAU) < 1e-6
    n = segs_major if closed else segs_major + 1
    path = []
    for i in range(n):
        a = start + arc * (i / segs_major)
        c, s = math.cos(a), math.sin(a)
        if plane == 'xz':
            path.append(Vector((R * c, 0.0, R * s)))
        elif plane == 'xy':
            path.append(Vector((R * c, R * s, 0.0)))
        else:
            path.append(Vector((0.0, R * s, R * c)))
    return gen_tube(path, r, segs_minor, caps=not closed, closed=closed)


def bez(p0, p1, p2, p3, n=10):
    p0, p1, p2, p3 = Vector(p0), Vector(p1), Vector(p2), Vector(p3)
    out = []
    for i in range(n + 1):
        t = i / n
        mt = 1 - t
        out.append(p0 * (mt ** 3) + p1 * (3 * mt * mt * t) + p2 * (3 * mt * t * t) + p3 * (t ** 3))
    return out


def catmull(points, n=6, closed=False):
    P = [Vector(p) for p in points]
    out = []
    m = len(P)
    rng_n = m if closed else m - 1
    for i in range(rng_n):
        p0 = P[(i - 1) % m] if (closed or i > 0) else P[0] * 2 - P[1]
        p1 = P[i]
        p2 = P[(i + 1) % m]
        p3 = P[(i + 2) % m] if (closed or i + 2 < m) else P[-1] * 2 - P[-2]
        for k in range(n):
            t = k / n
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    if not closed:
        out.append(P[-1])
    return out


def spiral(center, r0, turns, a0, n=24, plane='xy', decay=0.72):
    c = Vector(center)
    out = []
    for i in range(n + 1):
        t = i / n
        a = a0 + turns * TAU * t
        r = r0 * (1.0 - decay * t)
        if plane == 'xy':
            out.append(c + Vector((math.cos(a) * r, math.sin(a) * r, 0)))
        elif plane == 'xz':
            out.append(c + Vector((math.cos(a) * r, 0, math.sin(a) * r)))
        else:
            out.append(c + Vector((0, math.sin(a) * r, math.cos(a) * r)))
    return out


class MB:
    def __init__(self, name):
        self.name = name
        self.verts = []
        self.faces = []
        self.fmat = []
        self.mats = []
        self.tris = 0

    def _mat(self, name):
        if name not in self.mats:
            self.mats.append(name)
        return self.mats.index(name)

    def add(self, vf, mat, pos=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), M=None):
        verts, faces = vf
        if M is None:
            M = xf(pos, rot, scale)
        base = len(self.verts)
        for v in verts:
            p = M @ Vector(v)
            self.verts.append((p.x, p.y, p.z))
        mi = self._mat(mat)
        for f in faces:
            self.faces.append(tuple(base + i for i in f))
            self.fmat.append(mi)
            self.tris += max(0, len(f) - 2)

    # convenience wrappers
    def lathe(self, profile, mat, pos=(0, 0, 0), rot=(0, 0, 0), segs=16, radial=None, cap_bottom=False, cap_top=False, scale=(1, 1, 1)):
        self.add(gen_lathe(profile, segs, radial, cap_bottom, cap_top), mat, pos, rot, scale)

    def tube(self, path, radii, mat, segs=10, caps=True, closed=False, radial=None):
        self.add(gen_tube(path, radii, segs, caps, closed, radial), mat)

    def sphere(self, r, mat, pos=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), segs=16, rings=10):
        self.add(gen_sphere(r, segs, rings), mat, pos, rot, scale)

    def torus(self, R, r, mat, pos=(0, 0, 0), rot=(0, 0, 0), segs_major=24, segs_minor=10, arc=TAU, start=0.0, plane='xz', scale=(1, 1, 1)):
        self.add(gen_torus(R, r, segs_major, segs_minor, arc, start, plane), mat, pos, rot, scale)

    def box(self, size, mat, pos=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, seg=2):
        self.add(gen_box(size, bevel, seg), mat, pos, rot)

    def build(self, smooth_angle=math.radians(46.0)):
        mesh = bpy.data.meshes.new(self.name)
        # convert glTF (x, y, z) -> Blender (x, -z, y)
        bverts = [(v[0], -v[2], v[1]) for v in self.verts]
        mesh.from_pydata(bverts, [], self.faces)
        mesh.update()
        for mn in self.mats:
            mesh.materials.append(get_mat(mn))
        for i, poly in enumerate(mesh.polygons):
            poly.material_index = self.fmat[i]
            poly.use_smooth = True
        # sharp edges by angle
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bm.normal_update()
        for e in bm.edges:
            if len(e.link_faces) == 2:
                try:
                    ang = e.calc_face_angle()
                except Exception:
                    ang = 0.0
                if ang > smooth_angle:
                    e.smooth = False
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        return obj


def export(mb):
    obj = mb.build()
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    path = os.path.join(OUT_DIR, mb.name + '.glb')
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_texcoords=False,
        export_normals=True,
        export_tangents=False,
        export_materials='EXPORT',
        export_vertex_color='NONE',
        export_extras=False,
        export_skins=False,
        export_morph=False,
    )
    size = os.path.getsize(path)
    print(f'ASSET {mb.name:16s} tris={mb.tris:6d} verts={len(mb.verts):6d} mats={len(mb.mats)} size={size / 1024:.1f} kB')
    bpy.data.objects.remove(obj, do_unlink=True)
    return mb.tris, size


# ----------------------------------------------------------------------------
# assets
# ----------------------------------------------------------------------------

def build_lamp():
    mb = MB('street_lamp')
    # octagonal plinth
    mb.lathe([(0.0, 0.0), (0.34, 0.0), (0.34, 0.085), (0.31, 0.115), (0.0, 0.115)], 'M_iron', segs=8, cap_bottom=False)
    # stepped base (turned)
    base = [
        (0.0, 0.10), (0.30, 0.10), (0.30, 0.15), (0.27, 0.19), (0.26, 0.25), (0.245, 0.27),
        (0.21, 0.30), (0.185, 0.36), (0.175, 0.46), (0.165, 0.52), (0.175, 0.545), (0.16, 0.575),
        (0.135, 0.60), (0.135, 0.64), (0.0, 0.64),
    ]
    mb.lathe(base, 'M_iron', segs=20)
    mb.torus(0.168, 0.022, 'M_brass', pos=(0, 0.555, 0), segs_major=20, segs_minor=8)
    mb.torus(0.145, 0.018, 'M_brass', pos=(0, 0.64, 0), segs_major=20, segs_minor=8)

    def flute(th, y):
        if y < 0.72 or y > 4.2:
            return 1.0
        fade = min(1.0, (y - 0.72) / 0.18, (4.2 - y) / 0.18)
        return 1.0 - 0.085 * fade * (0.5 + 0.5 * math.cos(th * 8.0))

    col = [
        (0.128, 0.64), (0.132, 0.72), (0.126, 1.2), (0.12, 2.2), (0.114, 3.2), (0.11, 4.05),
        (0.118, 4.18), (0.132, 4.24), (0.142, 4.30), (0.142, 4.35), (0.12, 4.39), (0.105, 4.44),
        (0.112, 4.50), (0.135, 4.56), (0.155, 4.62), (0.16, 4.68), (0.14, 4.74), (0.10, 4.80),
        (0.085, 4.86), (0.0, 4.86),
    ]
    mb.lathe(col, 'M_iron', segs=48, radial=flute)
    mb.torus(0.124, 0.02, 'M_brass', pos=(0, 4.16, 0), segs_major=24, segs_minor=8)
    mb.torus(0.142, 0.022, 'M_brass', pos=(0, 4.33, 0), segs_major=24, segs_minor=8)
    mb.torus(0.148, 0.02, 'M_brass', pos=(0, 4.70, 0), segs_major=24, segs_minor=8)
    # finial above the capital
    fin = [
        (0.082, 4.86), (0.11, 4.90), (0.125, 4.96), (0.11, 5.02), (0.07, 5.07), (0.045, 5.12),
        (0.06, 5.17), (0.075, 5.24), (0.06, 5.31), (0.028, 5.37), (0.0, 5.44),
    ]
    mb.lathe(fin, 'M_iron', segs=20)

    # main curved arm over the road (-X)
    arm = bez((0.0, 4.92, 0.0), (-0.2, 5.62, 0.0), (-0.95, 5.78, 0.0), (-1.62, 5.48, 0.0), 18)
    radii = [0.058 - 0.012 * (i / 18) for i in range(19)]
    mb.tube(arm, radii, 'M_iron', segs=12)
    mb.sphere(0.09, 'M_iron', pos=(0.0, 4.95, 0.0), scale=(1.15, 1.0, 1.15))
    # scroll brace under the arm
    brace = bez((-0.03, 4.30, 0.0), (-0.60, 4.72, 0.0), (-0.92, 5.12, 0.0), (-0.86, 5.52, 0.0), 16)
    mb.tube(brace, [0.034 - 0.012 * (i / 16) for i in range(17)], 'M_iron', segs=10)
    curl = spiral((-0.46, 4.86, 0.0), 0.17, 1.35, -0.4, 26, plane='xy', decay=0.78)
    mb.tube(curl, [0.022 - 0.006 * (i / 26) for i in range(27)], 'M_iron', segs=8)

    # lantern head at arm tip
    hx, hy = -1.62, 5.48
    stem = [(0.0, 0.02), (0.03, 0.02), (0.032, -0.04), (0.045, -0.09), (0.06, -0.13), (0.085, -0.16), (0.10, -0.17), (0.0, -0.17)]
    mb.lathe([(r, y) for r, y in reversed(stem)], 'M_iron', pos=(hx, hy, 0), segs=14)
    # pagoda-style shade shell: inner top -> rim -> outer -> top
    shell = [
        (0.062, -0.115), (0.09, -0.19), (0.28, -0.32), (0.335, -0.39), (0.352, -0.425),
        (0.376, -0.43), (0.372, -0.40), (0.315, -0.33), (0.105, -0.175), (0.072, -0.125), (0.05, -0.10),
    ]
    mb.lathe([(r, y) for r, y in shell], 'M_iron', pos=(hx, hy, 0), segs=20)
    mb.torus(0.364, 0.016, 'M_brass', pos=(hx, hy - 0.43, 0), segs_major=24, segs_minor=8)
    mb.torus(0.345, 0.008, 'M_brass', pos=(hx, hy - 0.345, 0), segs_major=24, segs_minor=6)
    # roof ribs
    for k in range(8):
        a = TAU * k / 8
        p0 = Vector((hx + 0.075 * math.cos(a), hy - 0.12, 0.075 * math.sin(a)))
        p1 = Vector((hx + 0.24 * math.cos(a), hy - 0.25, 0.24 * math.sin(a)))
        p2 = Vector((hx + 0.37 * math.cos(a), hy - 0.405, 0.37 * math.sin(a)))
        mb.tube(bez(p0, p0.lerp(p1, 1.3), p1.lerp(p2, 0.6), p2, 5), 0.011, 'M_iron', segs=6)
    mb.sphere(0.042, 'M_brass', pos=(hx, hy - 0.085, 0))
    # glowing bulb
    mb.sphere(0.145, 'M_emit_warm', pos=(hx, hy - 0.485, 0), scale=(1.0, 1.18, 1.0), segs=18, rings=12)
    mb.torus(0.07, 0.012, 'M_brass', pos=(hx, hy - 0.35, 0), segs_major=16, segs_minor=6)

    # small promenade globe on a short arm (+X)
    garm = bez((0.07, 4.62, 0.0), (0.42, 4.66, 0.0), (0.62, 4.82, 0.0), (0.64, 5.02, 0.0), 14)
    mb.tube(garm, [0.038 - 0.01 * (i / 14) for i in range(15)], 'M_iron', segs=10)
    gbrace = bez((0.06, 4.22, 0.0), (0.28, 4.42, 0.0), (0.44, 4.66, 0.0), (0.48, 4.88, 0.0), 12)
    mb.tube(gbrace, [0.026 - 0.008 * (i / 12) for i in range(13)], 'M_iron', segs=8)
    gcurl = spiral((0.33, 4.62, 0.0), 0.11, 1.2, 0.5, 20, plane='xy', decay=0.75)
    mb.tube(gcurl, [0.016 - 0.004 * (i / 20) for i in range(21)], 'M_iron', segs=6)
    gx, gy = 0.64, 5.02
    cup = [(0.0, -0.10), (0.06, -0.10), (0.085, -0.06), (0.115, -0.02), (0.15, 0.0), (0.155, 0.03), (0.11, 0.04), (0.0, 0.04)]
    mb.lathe(cup, 'M_iron', pos=(gx, gy, 0), segs=16)
    mb.sphere(0.185, 'M_emit_globe', pos=(gx, gy + 0.20, 0), segs=22, rings=14)
    gcap = [(0.145, 0.34), (0.175, 0.375), (0.155, 0.42), (0.10, 0.45), (0.07, 0.48), (0.045, 0.52), (0.06, 0.55), (0.035, 0.60), (0.0, 0.65)]
    mb.lathe(gcap, 'M_iron', pos=(gx, gy, 0), segs=16)
    mb.torus(0.152, 0.016, 'M_brass', pos=(gx, gy + 0.345, 0), segs_major=20, segs_minor=8)
    return mb


def build_railing():
    """One module: pillar at z=0, spans 11.17 m toward -Z. Origin at pillar base (promenade top)."""
    mb = MB('railing')
    L = 11.17
    # --- pillar ---
    mb.box((0.56, 0.16, 0.56), 'M_stone_trim', pos=(0, 0.08, 0), bevel=0.025)
    mb.box((0.46, 0.10, 0.46), 'M_stone', pos=(0, 0.21, 0), bevel=0.02)
    mb.box((0.40, 0.92, 0.40), 'M_stone', pos=(0, 0.72, 0), bevel=0.03)
    # recessed panel frames on the four faces + diamond bosses
    for k in range(4):
        a = k * math.pi / 2
        nx, nz = math.cos(a), math.sin(a)
        cxp, czp = nx * 0.205, nz * 0.205
        rot = (0, a, 0)
        for (dy, hh) in [(0.44, 0.035), (1.0, 0.035)]:
            mb.box((0.02, hh, 0.28), 'M_stone_trim', pos=(cxp, dy, czp), rot=rot)
        for dz in (-0.14, 0.14):
            mb.box((0.02, 0.56, 0.035), 'M_stone_trim', pos=(cxp + -nz * dz, 0.72, czp + nx * dz), rot=rot)
        mb.box((0.035, 0.14, 0.14), 'M_stone_trim', pos=(cxp, 0.72, czp), rot=(0.7854, a, 0), bevel=0.012)
    mb.box((0.50, 0.07, 0.50), 'M_stone_trim', pos=(0, 1.215, 0), bevel=0.02)
    mb.box((0.60, 0.085, 0.60), 'M_stone_trim', pos=(0, 1.29, 0), bevel=0.025)
    mb.box((0.50, 0.07, 0.50), 'M_stone_trim', pos=(0, 1.365, 0), bevel=0.02)
    urn = [
        (0.0, 1.40), (0.17, 1.40), (0.19, 1.43), (0.13, 1.47), (0.095, 1.51), (0.14, 1.56),
        (0.21, 1.63), (0.225, 1.70), (0.20, 1.77), (0.12, 1.82), (0.075, 1.86), (0.10, 1.90),
        (0.085, 1.94), (0.04, 1.975), (0.0, 2.0),
    ]
    mb.lathe(urn, 'M_stone_trim', pos=(0, 0, 0), segs=18)

    # --- rails and bays ---
    z0 = -0.24
    z1 = -(L - 0.24)
    span = z0 - z1
    zc = (z0 + z1) / 2
    mb.box((0.28, 0.22, span), 'M_stone', pos=(0, 0.11, zc), bevel=0.025)
    mb.box((0.24, 0.10, span), 'M_stone_trim', pos=(0, 1.25, zc), bevel=0.03)
    mb.box((0.11, 0.06, span), 'M_stone_trim', pos=(0, 0.955, zc), bevel=0.015)
    mb.box((0.15, 0.085, span), 'M_stone', pos=(0, 0.34, zc), bevel=0.02)
    # intermediate posts
    bay = span / 4.0
    posts = [z0 - bay, z0 - bay * 2, z0 - bay * 3]
    for pz in posts:
        mb.box((0.24, 1.08, 0.24), 'M_stone', pos=(0, 0.74, pz), bevel=0.025)
        mb.box((0.31, 0.07, 0.31), 'M_stone_trim', pos=(0, 1.30, pz), bevel=0.02)
        mb.sphere(0.105, 'M_stone_trim', pos=(0, 1.385, pz), scale=(1, 1.15, 1), segs=14, rings=8)
    # turned balusters
    bal = [
        (0.048, 0.0), (0.062, 0.03), (0.048, 0.07), (0.052, 0.11), (0.072, 0.18), (0.082, 0.25),
        (0.078, 0.31), (0.058, 0.36), (0.036, 0.40), (0.034, 0.435), (0.048, 0.47), (0.06, 0.50),
        (0.05, 0.535), (0.042, 0.56),
    ]
    for b in range(4):
        za = z0 - bay * b - 0.16
        zb = z0 - bay * (b + 1) + 0.16
        cnt = max(2, int(round((za - zb) / 0.32)))
        for i in range(cnt):
            zz = za - (za - zb) * (i + 0.5) / cnt
            mb.lathe(bal, 'M_stone', pos=(0, 0.375, zz), segs=10)
    return mb


def build_bench():
    mb = MB('bench')
    # wooden slats
    zlen = 1.84
    for i in range(5):
        x = -0.24 + i * 0.118
        mb.box((0.105, 0.042, zlen), 'M_wood', pos=(x, 0.455, 0), bevel=0.014)
    # backrest slats leaning back
    for i in range(4):
        t = i / 3.0
        x = -0.285 - 0.135 * t
        y = 0.655 + 0.405 * t
        mb.box((0.042, 0.105, zlen), 'M_wood', pos=(x, y, 0), rot=(0, 0, 0.32), bevel=0.014)
    # iron frames
    for zc in (-0.80, 0.80):
        # front leg up into armrest support
        legF = catmull([(0.335, 0.03, zc), (0.32, 0.12, zc), (0.285, 0.28, zc), (0.245, 0.41, zc), (0.235, 0.50, zc), (0.255, 0.60, zc), (0.27, 0.655, zc)], 5)
        mb.tube(legF, [0.032] * len(legF), 'M_iron', segs=10)
        # rear leg into back upright
        legR = catmull([(-0.34, 0.03, zc), (-0.33, 0.14, zc), (-0.30, 0.30, zc), (-0.255, 0.43, zc)], 5)
        mb.tube(legR, [0.032] * len(legR), 'M_iron', segs=10)
        back = catmull([(-0.265, 0.43, zc), (-0.295, 0.56, zc), (-0.36, 0.80, zc), (-0.44, 1.04, zc), (-0.47, 1.13, zc)], 5)
        mb.tube(back, [0.03 - 0.006 * (i / (len(back) - 1)) for i in range(len(back))], 'M_iron', segs=10)
        # back top curl
        bc = spiral((-0.47, 1.09, zc), 0.065, 1.1, 1.9, 18, plane='xy', decay=0.7)
        mb.tube(bc, 0.019, 'M_iron', segs=8)
        # seat rail
        mb.tube([(-0.27, 0.425, zc), (0.0, 0.415, zc), (0.24, 0.425, zc)], 0.028, 'M_iron', segs=10)
        # armrest iron curve
        arm = catmull([(-0.40, 0.71, zc), (-0.2, 0.69, zc), (0.05, 0.675, zc), (0.27, 0.665, zc), (0.34, 0.62, zc), (0.33, 0.565, zc)], 5)
        mb.tube(arm, 0.024, 'M_iron', segs=10)
        sc = spiral((0.31, 0.60, zc), 0.055, 1.05, 0.4, 16, plane='xy', decay=0.7)
        mb.tube(sc, 0.017, 'M_iron', segs=8)
        # armrest wooden pad
        mb.box((0.56, 0.034, 0.078), 'M_wood', pos=(-0.035, 0.705, zc), bevel=0.014)
        # under-seat scroll
        ucs = spiral((-0.03, 0.29, zc), 0.135, 1.5, 2.4, 24, plane='xy', decay=0.76)
        mb.tube(ucs, [0.02 - 0.005 * (i / 24) for i in range(25)], 'M_iron', segs=8)
        # feet pads
        mb.box((0.10, 0.03, 0.085), 'M_iron_dark', pos=(0.335, 0.015, zc), bevel=0.01)
        mb.box((0.10, 0.03, 0.085), 'M_iron_dark', pos=(-0.34, 0.015, zc), bevel=0.01)
        # bolts along slats
        for i in range(5):
            x = -0.24 + i * 0.118
            mb.sphere(0.012, 'M_brass', pos=(x, 0.478, zc), segs=8, rings=5)
        for i in range(4):
            t = i / 3.0
            x = -0.285 - 0.135 * t
            y = 0.655 + 0.405 * t
            mb.sphere(0.012, 'M_brass', pos=(x + 0.026, y, zc), segs=8, rings=5)
    # stretcher with decorative rings
    mb.tube([(0.02, 0.19, -0.80), (0.02, 0.19, 0.80)], 0.024, 'M_iron', segs=10)
    for zz in (-0.45, -0.15, 0.15, 0.45):
        mb.torus(0.032, 0.011, 'M_iron_dark', pos=(0.02, 0.19, zz), rot=(math.pi / 2, 0, 0), segs_major=12, segs_minor=6)
    return mb


def build_tree():
    mb = MB('camphor_tree')
    rnd = random.Random(77)

    def bump(th, t):
        return 1.0 + 0.035 * math.sin(th * 5.0 + t * 6.0) + 0.02 * math.sin(th * 3.0 - t * 11.0)

    # whitewashed base
    mb.tube([(0, 0, 0), (0.01, 0.35, 0.01), (0.02, 0.8, 0.0), (0.03, 1.34, 0.01)], [0.60, 0.51, 0.455, 0.42], 'M_bark_white', segs=18, caps=True, radial=bump)
    # bark trunk
    mb.tube(
        [(0.03, 1.3, 0.01), (0.02, 1.9, -0.01), (0.05, 2.6, 0.02), (0.10, 3.2, 0.03), (0.14, 3.75, 0.0), (0.16, 4.05, 0.0)],
        [0.425, 0.40, 0.375, 0.35, 0.32, 0.27], 'M_bark', segs=18, caps=True, radial=bump,
    )
    # buttress roots
    for k in range(5):
        a = k / 5 * TAU + 0.3 + rnd.uniform(-0.12, 0.12)
        c, s = math.cos(a), math.sin(a)
        pts = [(0.34 * c, 0.66, 0.34 * s), (0.55 * c, 0.36, 0.55 * s), (0.78 * c, 0.13, 0.78 * s), (1.0 * c, 0.0, 1.0 * s)]
        mb.tube(pts, [0.18, 0.15, 0.105, 0.055], 'M_bark_white', segs=10, caps=True)

    # primary limbs
    for k in range(5):
        a = k / 5 * TAU + 0.55 + rnd.uniform(-0.16, 0.16)
        reach = rnd.uniform(2.15, 2.7)
        rise = rnd.uniform(1.45, 2.15)
        c, s = math.cos(a), math.sin(a)
        p0 = Vector((0.13 * c, rnd.uniform(3.35, 3.72), 0.13 * s))
        p1 = Vector((p0.x + c * reach * 0.34, p0.y + rise * 0.62, p0.z + s * reach * 0.34))
        p2 = Vector((p0.x + c * reach * 0.74, p0.y + rise * 0.98, p0.z + s * reach * 0.74))
        p3 = Vector((p0.x + c * reach, p0.y + rise * 1.18, p0.z + s * reach))
        pts = bez(p0, p1, p2, p3, 9)
        mb.tube(pts, [0.20, 0.175, 0.155, 0.135, 0.115, 0.10, 0.085, 0.07, 0.055, 0.04], 'M_bark', segs=10, caps=True)
        for sb in range(2):
            idx = 4 + sb * 3
            base = pts[idx]
            side = 1 if (sb + k) % 2 == 0 else -1
            ang = a + side * rnd.uniform(0.68, 1.12)
            d2 = Vector((math.cos(ang), 0, math.sin(ang)))
            l2 = rnd.uniform(1.15, 1.7)
            q1 = base + d2 * l2 * 0.45 + Vector((0, 0.5, 0))
            q2 = base + d2 * l2 + Vector((0, rnd.uniform(0.7, 1.1), 0))
            sp = bez(base, base.lerp(q1, 0.85) + Vector((0, 0.32, 0)), q1, q2, 6)
            mb.tube(sp, [0.075, 0.066, 0.056, 0.048, 0.04, 0.032, 0.024], 'M_bark', segs=8, caps=True)
            for w in range(2):
                bb = sp[3 + w * 2]
                ang2 = ang + (0.62 if w == 0 else -0.7) + rnd.uniform(-0.3, 0.3)
                d3 = Vector((math.cos(ang2), 0, math.sin(ang2)))
                l3 = rnd.uniform(0.75, 1.2)
                e = bb + d3 * l3 + Vector((0, rnd.uniform(0.35, 0.72), 0))
                tw = bez(bb, bb.lerp(e, 0.5) + Vector((0, 0.14, 0)), bb.lerp(e, 0.8) + Vector((0, 0.26, 0)), e, 4)
                mb.tube(tw, [0.03, 0.023, 0.017, 0.012, 0.006], 'M_bark', segs=6, caps=True)
    # central leader
    mb.tube([(0.15, 3.8, 0), (0.26, 4.5, 0.12), (0.2, 5.2, -0.1), (0.3, 5.9, 0.05), (0.36, 6.35, 0.0)], [0.24, 0.19, 0.15, 0.10, 0.05], 'M_bark', segs=10, caps=True)
    for k in range(3):
        a = k * 2.1 + 0.4
        p0 = Vector((0.24 + 0.05 * math.cos(a), 5.25 + k * 0.22, 0.05 * math.sin(a)))
        p3 = Vector((0.24 + 1.3 * math.cos(a), 6.0 + k * 0.18, 1.3 * math.sin(a)))
        pts = bez(p0, p0 + Vector((0.3 * math.cos(a), 0.5, 0.3 * math.sin(a))), p3 - Vector((0.4 * math.cos(a), 0.35, 0.4 * math.sin(a))), p3, 6)
        mb.tube(pts, [0.09, 0.075, 0.06, 0.05, 0.04, 0.03, 0.02], 'M_bark', segs=8, caps=True)
    return mb


def build_ac():
    mb = MB('ac_unit')
    # body, back at z=0, front at z=+0.30
    mb.box((0.84, 0.58, 0.30), 'M_ac_body', pos=(0, 0, 0.15), bevel=0.03, seg=3)
    mb.box((0.86, 0.03, 0.33), 'M_ac_body', pos=(0, 0.295, 0.16), bevel=0.012)
    # front fan recess
    mb.torus(0.215, 0.018, 'M_grille', pos=(-0.12, -0.01, 0.305), rot=(math.pi / 2, 0, 0), segs_major=28, segs_minor=8)
    mb.add(gen_lathe([(0.0, 0.0), (0.2, 0.0)], 28), 'M_ac_dark', pos=(-0.12, -0.01, 0.302), rot=(math.pi / 2, 0, 0))
    # fan blades
    for k in range(5):
        a = TAU * k / 5
        mb.box((0.155, 0.012, 0.06), 'M_grille', pos=(-0.12 + math.cos(a) * 0.1, -0.01 + math.sin(a) * 0.1, 0.312), rot=(0, 0, a + 0.45), bevel=0.005, seg=1)
    mb.lathe([(0.0, 0.0), (0.055, 0.0), (0.055, 0.035), (0.03, 0.045), (0.0, 0.045)], 'M_grille', pos=(-0.12, -0.01, 0.315), rot=(math.pi / 2, 0, 0), segs=16)
    # concentric grille rings + spokes
    for rr in (0.08, 0.13, 0.18):
        mb.torus(rr, 0.006, 'M_grille', pos=(-0.12, -0.01, 0.338), rot=(math.pi / 2, 0, 0), segs_major=24, segs_minor=6)
    for k in range(8):
        a = TAU * k / 8
        mb.tube([(-0.12 + math.cos(a) * 0.05, -0.01 + math.sin(a) * 0.05, 0.334), (-0.12 + math.cos(a) * 0.21, -0.01 + math.sin(a) * 0.21, 0.334)], 0.005, 'M_grille', segs=6, caps=False)
    # louver slats on the right
    for i in range(6):
        mb.box((0.26, 0.016, 0.022), 'M_grille', pos=(0.26, 0.17 - i * 0.068, 0.308), rot=(0.5, 0, 0), bevel=0.004, seg=1)
    # brand plate
    mb.box((0.14, 0.035, 0.01), 'M_chrome', pos=(0.26, 0.235, 0.305), bevel=0.003, seg=1)
    # side vents
    for sx in (-0.421, 0.421):
        for i in range(4):
            mb.box((0.012, 0.02, 0.16), 'M_ac_dark', pos=(sx, 0.16 - i * 0.05, 0.14), bevel=0.003, seg=1)
    # mounting brackets
    for sx in (-0.29, 0.29):
        mb.box((0.05, 0.045, 0.44), 'M_iron_dark', pos=(sx, -0.31, 0.22), bevel=0.01)
        mb.box((0.05, 0.36, 0.04), 'M_iron_dark', pos=(sx, -0.17, 0.02), bevel=0.01)
        mb.tube([(sx, -0.32, 0.42), (sx, -0.18, 0.05)], 0.014, 'M_iron_dark', segs=6)
    # drain hose + valve cover
    mb.tube(catmull([(0.30, -0.29, 0.16), (0.34, -0.38, 0.2), (0.4, -0.5, 0.15), (0.44, -0.58, 0.06)], 5), 0.014, 'M_ac_dark', segs=8)
    mb.tube([(-0.42, -0.12, 0.12), (-0.50, -0.12, 0.06), (-0.54, -0.15, 0.01)], 0.035, 'M_ac_body', segs=10)
    return mb


def build_bicycle():
    mb = MB('bike_frame')
    # wheels in YZ plane, axis X
    for wz in (-0.54, 0.54):
        mb.torus(0.322, 0.024, 'M_rubber', pos=(0, 0.346, wz), rot=(0, 0, math.pi / 2), segs_major=36, segs_minor=10)
        mb.torus(0.298, 0.012, 'M_chrome', pos=(0, 0.346, wz), rot=(0, 0, math.pi / 2), segs_major=36, segs_minor=8)
        mb.add(gen_lathe([(0.0, -0.045), (0.03, -0.045), (0.035, -0.02), (0.035, 0.02), (0.03, 0.045), (0.0, 0.045)], 12), 'M_chrome', pos=(0, 0.346, wz), rot=(0, 0, math.pi / 2))
        for k in range(20):
            a = TAU * k / 20
            side = 0.028 if k % 2 == 0 else -0.028
            p0 = (side, 0.346 + 0.026 * math.sin(a), wz + 0.026 * math.cos(a))
            p1 = (0.0, 0.346 + 0.292 * math.sin(a), wz + 0.292 * math.cos(a))
            mb.tube([p0, p1], 0.0035, 'M_chrome', segs=4, caps=False)

    def T(p0, p1, r, mat='M_bike_frame', segs=8):
        mb.tube([p0, p1], r, mat, segs=segs)

    # frame
    BB = (0, 0.315, 0.075)
    SEAT = (0, 0.86, 0.25)
    HEAD_LO = (0, 0.66, -0.36)
    HEAD_HI = (0, 0.875, -0.33)
    T(BB, SEAT, 0.019)
    T(BB, HEAD_LO, 0.021)
    T((0, 0.805, 0.21), (0, 0.815, -0.335), 0.019)
    T(HEAD_LO, HEAD_HI, 0.024)
    for sx in (-0.05, 0.05):
        T((sx, 0.315, 0.075), (sx * 0.8, 0.346, 0.54), 0.013)
        T((sx * 0.5, 0.815, 0.225), (sx * 0.8, 0.346, 0.54), 0.011)
        fork = catmull([(sx * 0.5, 0.66, -0.36), (sx * 0.75, 0.54, -0.41), (sx * 0.85, 0.42, -0.49), (sx * 0.85, 0.346, -0.54)], 4)
        mb.tube(fork, 0.013, 'M_bike_frame', segs=8)
    # bottom bracket shell
    mb.add(gen_lathe([(0.0, -0.055), (0.035, -0.055), (0.035, 0.055), (0.0, 0.055)], 14), 'M_bike_frame', pos=BB, rot=(0, 0, math.pi / 2))
    # seat post + saddle
    T((0, 0.845, 0.24), (0, 0.955, 0.275), 0.014, 'M_chrome')
    mb.sphere(0.13, 'M_leather', pos=(0, 0.985, 0.30), scale=(0.78, 0.26, 1.05), segs=16, rings=10)
    mb.sphere(0.08, 'M_leather', pos=(0, 0.982, 0.18), scale=(0.6, 0.3, 1.2), segs=14, rings=8)
    for sx in (-0.06, 0.06):
        mb.tube([(sx, 0.955, 0.34), (sx, 0.925, 0.36), (sx, 0.93, 0.40), (sx, 0.955, 0.41)], 0.008, 'M_chrome', segs=6)
    # stem + handlebar (swept back city bar)
    T((0, 0.875, -0.33), (0, 1.02, -0.30), 0.014, 'M_chrome')
    bar = catmull([(-0.29, 1.025, -0.12), (-0.23, 1.03, -0.22), (-0.13, 1.025, -0.29), (0.0, 1.02, -0.30), (0.13, 1.025, -0.29), (0.23, 1.03, -0.22), (0.29, 1.025, -0.12)], 5)
    mb.tube(bar, 0.012, 'M_chrome', segs=8)
    for sx in (-0.285, 0.285):
        mb.tube([(sx, 1.025, -0.135), (sx + (0.02 if sx > 0 else -0.02), 1.026, -0.06)], 0.017, 'M_rubber', segs=10)
    # bell + headlamp
    mb.sphere(0.032, 'M_chrome', pos=(-0.16, 1.05, -0.26), segs=12, rings=8)
    mb.add(gen_lathe([(0.0, 0.0), (0.045, 0.0), (0.052, 0.02), (0.052, 0.07), (0.03, 0.095), (0.0, 0.095)], 16), 'M_chrome', pos=(0, 0.63, -0.43), rot=(math.pi / 2, 0, 0))
    # chainring, cranks, pedals
    mb.torus(0.088, 0.009, 'M_chrome', pos=(0.055, 0.315, 0.075), rot=(0, 0, math.pi / 2), segs_major=26, segs_minor=6)
    mb.torus(0.045, 0.008, 'M_chrome', pos=(0.06, 0.346, 0.54), rot=(0, 0, math.pi / 2), segs_major=16, segs_minor=6)
    mb.tube([(0.06, 0.315 + 0.085, 0.075), (0.06, 0.346 + 0.04, 0.54)], 0.006, 'M_iron_dark', segs=5, caps=False)
    mb.tube([(0.06, 0.315 - 0.085, 0.075), (0.06, 0.346 - 0.04, 0.54)], 0.006, 'M_iron_dark', segs=5, caps=False)
    mb.tube([(0.065, 0.315, 0.075), (0.1, 0.23, 0.02)], 0.011, 'M_chrome', segs=6)
    mb.box((0.09, 0.022, 0.065), 'M_rubber', pos=(0.14, 0.225, 0.02), bevel=0.006, seg=1)
    mb.tube([(-0.065, 0.315, 0.075), (-0.1, 0.40, 0.13)], 0.011, 'M_chrome', segs=6)
    mb.box((0.09, 0.022, 0.065), 'M_rubber', pos=(-0.14, 0.405, 0.13), bevel=0.006, seg=1)
    # fenders (arcs)
    for wz, a0, arc in ((0.54, -0.15, 2.35), (-0.54, 0.55, 2.2)):
        pts = []
        for i in range(15):
            a = a0 + arc * i / 14
            pts.append((0, 0.346 + 0.365 * math.sin(a), wz + 0.365 * math.cos(a)))
        mb.tube(pts, 0.03, 'M_bike_frame', segs=8, caps=True, radial=lambda th, t: 1.0)
    # rear rack
    for sx in (-0.075, 0.075):
        mb.tube(catmull([(sx, 0.72, 0.30), (sx, 0.74, 0.5), (sx, 0.73, 0.82), (sx, 0.60, 0.9), (sx, 0.36, 0.56)], 4), 0.008, 'M_chrome', segs=6)
    for zz in (0.42, 0.56, 0.70, 0.84):
        mb.tube([(-0.075, 0.735, zz), (0.075, 0.735, zz)], 0.007, 'M_chrome', segs=6)
    # kickstand
    mb.tube([(-0.06, 0.31, 0.2), (-0.19, 0.015, 0.30)], 0.01, 'M_chrome', segs=6)
    return mb


def build_stool():
    mb = MB('stool')
    mb.box((0.31, 0.038, 0.31), 'M_wood', pos=(0, 0.45, 0), bevel=0.014, seg=3)
    for sx in (-0.115, 0.115):
        for sz in (-0.115, 0.115):
            mb.tube([(sx * 1.28, 0.0, sz * 1.28), (sx, 0.435, sz)], 0.022, 'M_wood_dark', segs=8)
    for yy in (0.14, 0.30):
        s = 1.0 - (yy / 0.435) * 0.22
        for a in range(4):
            if a == 0:
                p0, p1 = (-0.115 * s, yy, -0.115 * s), (0.115 * s, yy, -0.115 * s)
            elif a == 1:
                p0, p1 = (-0.115 * s, yy, 0.115 * s), (0.115 * s, yy, 0.115 * s)
            elif a == 2:
                p0, p1 = (-0.115 * s, yy, -0.115 * s), (-0.115 * s, yy, 0.115 * s)
            else:
                p0, p1 = (0.115 * s, yy, -0.115 * s), (0.115 * s, yy, 0.115 * s)
            mb.tube([p0, p1], 0.013, 'M_wood_dark', segs=6)
    return mb


def build_table():
    mb = MB('snack_table')
    # top at 0.74, size 1.16 x 0.66, rounded bevel
    mb.box((1.16, 0.042, 0.66), 'M_wood_light', pos=(0, 0.74, 0), bevel=0.018, seg=3)
    mb.box((1.08, 0.03, 0.58), 'M_wood_dark', pos=(0, 0.705, 0), bevel=0.01)
    # folding X legs
    for sx in (-0.44, 0.44):
        mb.tube([(sx, 0.69, -0.24), (sx, 0.03, 0.24)], 0.019, 'M_steel' if False else 'M_chrome', segs=10)
        mb.tube([(sx, 0.69, 0.24), (sx, 0.03, -0.24)], 0.019, 'M_chrome', segs=10)
        mb.box((0.03, 0.03, 0.09), 'M_rubber', pos=(sx, 0.02, 0.24), bevel=0.008)
        mb.box((0.03, 0.03, 0.09), 'M_rubber', pos=(sx, 0.02, -0.24), bevel=0.008)
        mb.sphere(0.03, 'M_brass', pos=(sx, 0.36, 0), segs=10, rings=6)
    mb.tube([(-0.44, 0.36, 0), (0.44, 0.36, 0)], 0.013, 'M_chrome', segs=8)
    mb.tube([(-0.44, 0.67, 0), (0.44, 0.67, 0)], 0.015, 'M_chrome', segs=8)
    # bowls + chopstick pot
    bowl = [(0.0, 0.0), (0.045, 0.0), (0.055, 0.012), (0.095, 0.045), (0.105, 0.075), (0.098, 0.078), (0.088, 0.05), (0.05, 0.02), (0.0, 0.018)]
    for bx, bz in ((-0.28, 0.1), (0.22, -0.12)):
        mb.lathe(bowl, 'M_ceramic', pos=(bx, 0.762, bz), segs=18)
    pot = [(0.0, 0.0), (0.05, 0.0), (0.055, 0.02), (0.05, 0.12), (0.058, 0.125), (0.05, 0.13), (0.0, 0.13)]
    mb.lathe(pot, 'M_red', pos=(0.02, 0.762, 0.18), segs=16)
    for k in range(5):
        a = k * 0.7
        mb.tube([(0.02 + 0.02 * math.cos(a), 0.77, 0.18 + 0.02 * math.sin(a)), (0.02 + 0.035 * math.cos(a), 0.95, 0.18 + 0.035 * math.sin(a))], 0.004, 'M_bamboo_dark', segs=5)
    return mb


def build_steamer():
    mb = MB('steamer_stack')
    R = 0.235
    for k in range(3):
        y0 = k * 0.088
        prof = [
            (0.0, y0), (R - 0.03, y0), (R - 0.008, y0 + 0.006), (R, y0 + 0.02), (R + 0.004, y0 + 0.03),
            (R + 0.008, y0 + 0.055), (R + 0.004, y0 + 0.072), (R, y0 + 0.082), (R - 0.01, y0 + 0.086),
            (R - 0.03, y0 + 0.082), (0.0, y0 + 0.082),
        ]
        mb.lathe(prof, 'M_bamboo', segs=28)
        for yy in (y0 + 0.012, y0 + 0.074):
            mb.torus(R + 0.008, 0.011, 'M_bamboo_dark', pos=(0, yy, 0), segs_major=28, segs_minor=6)
        # vertical weave strips
        for j in range(14):
            a = TAU * j / 14
            mb.box((0.012, 0.062, 0.008), 'M_bamboo_dark', pos=((R + 0.005) * math.cos(a), y0 + 0.044, (R + 0.005) * math.sin(a)), rot=(0, -a, 0))
    # lid
    y0 = 3 * 0.088
    lid = [
        (0.0, y0), (R + 0.004, y0), (R + 0.008, y0 + 0.02), (R - 0.02, y0 + 0.045), (0.15, y0 + 0.07),
        (0.07, y0 + 0.082), (0.035, y0 + 0.085), (0.03, y0 + 0.10), (0.0, y0 + 0.105),
    ]
    mb.lathe(lid, 'M_bamboo', segs=28)
    mb.torus(R + 0.008, 0.011, 'M_bamboo_dark', pos=(0, y0 + 0.016, 0), segs_major=28, segs_minor=6)
    mb.torus(0.055, 0.012, 'M_bamboo_dark', pos=(0, y0 + 0.118, 0), rot=(math.pi / 2, 0, 0), segs_major=18, segs_minor=6)
    return mb


def build_trash_bin():
    mb = MB('trash_bin')
    # inner liner + base
    mb.lathe([(0.0, 0.0), (0.23, 0.0), (0.23, 0.04), (0.20, 0.05), (0.20, 0.66), (0.0, 0.66)], 'M_iron_dark', segs=24)
    mb.lathe([(0.0, 0.66), (0.195, 0.66), (0.195, 0.70), (0.0, 0.70)], 'M_iron_dark', segs=24)
    # wooden slats around
    n = 22
    for i in range(n):
        a = TAU * i / n
        mb.box((0.026, 0.60, 0.07), 'M_wood_dark', pos=(0.238 * math.cos(a), 0.35, 0.238 * math.sin(a)), rot=(0, -a, 0), bevel=0.008, seg=1)
    # iron hoops
    for yy in (0.09, 0.35, 0.62):
        mb.torus(0.25, 0.014, 'M_iron', pos=(0, yy, 0), segs_major=28, segs_minor=8)
    # roof cap
    roof = [
        (0.0, 0.90), (0.05, 0.90), (0.07, 0.86), (0.16, 0.80), (0.27, 0.735), (0.30, 0.72), (0.30, 0.70),
        (0.26, 0.705), (0.16, 0.765), (0.05, 0.82), (0.0, 0.82),
    ]
    mb.lathe(roof, 'M_iron', segs=24)
    mb.sphere(0.04, 'M_iron', pos=(0, 0.93, 0), segs=12, rings=8)
    for yy in (0.70, 0.79):
        mb.torus(0.27 if yy < 0.75 else 0.17, 0.012, 'M_brass', pos=(0, yy, 0), segs_major=24, segs_minor=6)
    # side handle bars
    for s in (-1, 1):
        mb.tube(catmull([(s * 0.27, 0.56, -0.08), (s * 0.33, 0.58, -0.03), (s * 0.33, 0.58, 0.03), (s * 0.27, 0.56, 0.08)], 4), 0.012, 'M_iron', segs=6)
    return mb


def build_bollard():
    mb = MB('stone_bollard')
    # stepped octagonal-ish plinth
    mb.lathe([(0.0, 0.0), (0.27, 0.0), (0.27, 0.05), (0.24, 0.085), (0.20, 0.11), (0.0, 0.11)], 'M_stone', segs=24)
    # fluted shaft
    flute = lambda th, y: 1.0 + 0.035 * math.cos(th * 12.0)
    mb.lathe([(0.0, 0.11), (0.175, 0.11), (0.168, 0.30), (0.152, 0.50), (0.148, 0.60), (0.168, 0.64), (0.192, 0.665), (0.192, 0.71), (0.158, 0.745), (0.0, 0.745)], 'M_stone', segs=24, radial=flute)
    # trim collar + lotus-bud cap
    mb.torus(0.158, 0.024, 'M_stone_trim', pos=(0, 0.632, 0), segs_major=24, segs_minor=8)
    mb.lathe([(0.0, 0.745), (0.13, 0.745), (0.165, 0.78), (0.178, 0.83), (0.158, 0.885), (0.105, 0.935), (0.045, 0.965), (0.0, 0.972)], 'M_stone_trim', segs=24, radial=lambda th, y: 1.0 + 0.045 * math.cos(th * 10.0))
    return mb


def build_planter():
    mb = MB('planter')
    # octagonal stone trough with a rolled rim
    mb.lathe([(0.0, 0.0), (0.44, 0.0), (0.47, 0.05), (0.42, 0.10), (0.40, 0.46), (0.50, 0.49), (0.53, 0.55), (0.48, 0.61), (0.37, 0.61), (0.35, 0.55), (0.0, 0.55)], 'M_stone', segs=8)
    mb.lathe([(0.0, 0.0), (0.46, 0.0), (0.48, 0.03), (0.46, 0.06), (0.0, 0.06)], 'M_stone_trim', pos=(0, 0.0, 0), segs=8)
    # soil mound
    mb.sphere(0.36, 'M_soil', pos=(0, 0.56, 0), scale=(1.0, 0.22, 1.0), segs=16, rings=8)
    # clipped evergreen ball + side lobes
    bump = lambda th, y: 1.0 + 0.055 * math.sin(th * 5.0 + y * 17.0) + 0.03 * math.sin(th * 9.0 - y * 23.0)
    mb.sphere(0.34, 'M_hedge', pos=(0, 0.86, 0), scale=(1.0, 0.92, 1.0), segs=18, rings=12)
    mb.sphere(0.16, 'M_hedge', pos=(0.20, 0.74, 0.12), segs=12, rings=8)
    mb.sphere(0.15, 'M_hedge', pos=(-0.19, 0.73, -0.10), segs=12, rings=8)
    mb.sphere(0.13, 'M_hedge', pos=(-0.05, 0.73, 0.23), segs=12, rings=8)
    # small blossoms poking out of the foliage
    rnd = random.Random(31)
    for i in range(16):
        a = rnd.uniform(0, TAU)
        el = rnd.uniform(0.15, 1.15)
        rr = 0.34 * rnd.uniform(0.98, 1.06)
        x = rr * math.cos(a) * math.cos(el)
        z = rr * math.sin(a) * math.cos(el)
        y = 0.86 + 0.92 * rr * math.sin(el)
        mb.sphere(rnd.uniform(0.028, 0.04), 'M_bloom', pos=(x, y, z), segs=8, rings=6)
    return mb


def build_postbox():
    mb = MB('postbox')
    # foot + flared base
    mb.lathe([(0.0, 0.0), (0.30, 0.0), (0.30, 0.055), (0.26, 0.095), (0.235, 0.13), (0.225, 0.17), (0.0, 0.17)], 'M_post_green', segs=28)
    # pillar body
    mb.lathe([(0.0, 0.17), (0.225, 0.17), (0.225, 1.10), (0.242, 1.12), (0.242, 1.19), (0.205, 1.235), (0.0, 1.235)], 'M_post_green', segs=28)
    # domed roof with brim
    mb.lathe([(0.0, 1.235), (0.255, 1.235), (0.275, 1.265), (0.268, 1.30), (0.225, 1.325), (0.20, 1.385), (0.145, 1.44), (0.06, 1.475), (0.0, 1.485)], 'M_post_green', segs=28)
    mb.sphere(0.036, 'M_brass', pos=(0, 1.50, 0), segs=12, rings=8)
    # brass bands
    for yy, rr in ((0.20, 0.234), (0.92, 0.234), (1.12, 0.246)):
        mb.torus(rr, 0.012, 'M_brass', pos=(0, yy, 0), segs_major=28, segs_minor=6)
    # mail slot with rain hood (front = +Z)
    mb.box((0.27, 0.11, 0.04), 'M_post_green', pos=(0, 0.99, 0.222), bevel=0.012)
    mb.box((0.22, 0.024, 0.022), 'M_iron_dark', pos=(0, 0.995, 0.246))
    mb.box((0.29, 0.022, 0.07), 'M_post_green', pos=(0, 1.06, 0.232), rot=(-0.28, 0, 0), bevel=0.008)
    # collection-time plate
    mb.box((0.21, 0.27, 0.02), 'M_brass', pos=(0, 0.68, 0.226), bevel=0.008)
    mb.box((0.165, 0.215, 0.014), 'M_ceramic', pos=(0, 0.68, 0.239), bevel=0.004)
    # side handle bars
    for sx in (-1, 1):
        mb.tube(catmull([(sx * 0.22, 0.60, -0.05), (sx * 0.27, 0.62, -0.02), (sx * 0.27, 0.62, 0.02), (sx * 0.22, 0.60, 0.05)], 4), 0.011, 'M_brass', segs=6)
    return mb


def build_hydrant():
    mb = MB('hydrant')
    # flange base + bolts
    mb.lathe([(0.0, 0.0), (0.175, 0.0), (0.175, 0.032), (0.148, 0.048), (0.148, 0.068), (0.0, 0.068)], 'M_hydrant', segs=22)
    for k in range(6):
        a = TAU * k / 6
        mb.sphere(0.016, 'M_brass', pos=(0.128 * math.cos(a), 0.064, 0.128 * math.sin(a)), segs=8, rings=6)
    # barrel with collars
    mb.lathe([(0.0, 0.068), (0.118, 0.068), (0.106, 0.14), (0.106, 0.42), (0.128, 0.455), (0.132, 0.52), (0.10, 0.555), (0.10, 0.585), (0.0, 0.585)], 'M_hydrant', segs=22)
    for yy, rr in ((0.14, 0.112), (0.44, 0.118), (0.55, 0.13)):
        mb.torus(rr, 0.014, 'M_brass', pos=(0, yy, 0), segs_major=22, segs_minor=6)
    # dome + operating nut
    mb.lathe([(0.0, 0.585), (0.10, 0.585), (0.112, 0.625), (0.104, 0.685), (0.072, 0.735), (0.032, 0.765), (0.0, 0.772)], 'M_hydrant', segs=22)
    mb.lathe([(0.0, 0.772), (0.042, 0.772), (0.048, 0.80), (0.03, 0.822), (0.0, 0.83)], 'M_brass', segs=8)
    # two side outlets along X and one pumper outlet facing +Z
    side = [(0.0, 0.0), (0.05, 0.0), (0.055, 0.02), (0.055, 0.07), (0.075, 0.08), (0.075, 0.10), (0.0, 0.10)]
    for sx in (-1, 1):
        mb.add(gen_lathe(side, 16), 'M_hydrant', pos=(sx * 0.085, 0.36, 0), rot=(0, 0, -sx * math.pi / 2))
        mb.add(gen_lathe([(0.0, 0.0), (0.032, 0.0), (0.035, 0.02), (0.0, 0.02)], 8), 'M_brass', pos=(sx * 0.185, 0.36, 0), rot=(0, 0, -sx * math.pi / 2))
        # chain drooping from the cap back to the barrel
        chain = catmull([(sx * 0.185, 0.35, 0.03), (sx * 0.165, 0.27, 0.06), (sx * 0.135, 0.30, 0.05), (sx * 0.115, 0.37, 0.02)], 4)
        mb.tube(chain, 0.007, 'M_brass', segs=5)
    front = [(0.0, 0.0), (0.062, 0.0), (0.066, 0.02), (0.066, 0.08), (0.088, 0.09), (0.088, 0.115), (0.0, 0.115)]
    mb.add(gen_lathe(front, 18), 'M_hydrant', pos=(0, 0.30, 0.085), rot=(math.pi / 2, 0, 0))
    mb.add(gen_lathe([(0.0, 0.0), (0.04, 0.0), (0.042, 0.022), (0.0, 0.022)], 8), 'M_brass', pos=(0, 0.30, 0.20), rot=(math.pi / 2, 0, 0))
    chain = catmull([(0.07, 0.30, 0.17), (0.085, 0.22, 0.13), (0.06, 0.24, 0.10), (0.03, 0.32, 0.095)], 4)
    mb.tube(chain, 0.007, 'M_brass', segs=5)
    return mb


def build_scooter():
    mb = MB('scooter')
    # wheels (front at -Z, rear at +Z)
    for wz in (-0.58, 0.56):
        mb.torus(0.165, 0.045, 'M_rubber', pos=(0, 0.21, wz), rot=(0, 0, math.pi / 2), segs_major=30, segs_minor=10)
        mb.add(gen_lathe([(0.0, -0.045), (0.085, -0.045), (0.105, -0.03), (0.105, 0.03), (0.085, 0.045), (0.0, 0.045)], 18), 'M_scooter_trim', pos=(0, 0.21, wz), rot=(0, 0, math.pi / 2))
        mb.add(gen_lathe([(0.0, -0.052), (0.04, -0.052), (0.045, -0.04), (0.045, 0.04), (0.04, 0.052), (0.0, 0.052)], 12), 'M_chrome', pos=(0, 0.21, wz), rot=(0, 0, math.pi / 2))
        for k in range(6):
            a = TAU * k / 6
            mb.sphere(0.016, 'M_brass', pos=(0.108, 0.21 + 0.075 * math.sin(a), wz + 0.075 * math.cos(a)), segs=6, rings=5)
    # floorboard + grip strips
    mb.box((0.32, 0.055, 0.66), 'M_scooter_trim', pos=(0, 0.30, -0.04), bevel=0.02, seg=3)
    for zz in (-0.26, -0.14, -0.02, 0.10):
        mb.box((0.24, 0.012, 0.055), 'M_iron_dark', pos=(0, 0.333, zz), bevel=0.004, seg=1)
    # front leg shield / apron (leaning back) + inner trim
    mb.box((0.42, 0.66, 0.10), 'M_scooter', pos=(0, 0.64, -0.385), rot=(-0.26, 0, 0), bevel=0.045, seg=3)
    mb.box((0.32, 0.50, 0.07), 'M_scooter_trim', pos=(0, 0.62, -0.325), rot=(-0.26, 0, 0), bevel=0.025, seg=2)
    mb.box((0.46, 0.10, 0.14), 'M_scooter', pos=(0, 0.345, -0.36), bevel=0.04, seg=3)
    # front fender arc
    arc = []
    for i in range(13):
        a = 0.45 + 2.25 * i / 12
        arc.append((0, 0.21 + 0.248 * math.sin(a), -0.58 + 0.248 * math.cos(a)))
    mb.tube(arc, 0.058, 'M_scooter', segs=10)
    # rear body, seat, rear fender
    mb.box((0.38, 0.36, 0.74), 'M_scooter', pos=(0, 0.55, 0.36), bevel=0.07, seg=3)
    mb.sphere(0.2, 'M_scooter', pos=(0, 0.42, 0.70), scale=(0.9, 0.75, 0.7), segs=16, rings=10)
    mb.box((0.31, 0.095, 0.58), 'M_leather', pos=(0, 0.795, 0.30), bevel=0.04, seg=3)
    mb.box((0.26, 0.07, 0.16), 'M_leather', pos=(0, 0.86, 0.60), rot=(0.15, 0, 0), bevel=0.03, seg=2)
    # tail light + rear rack + delivery box
    mb.box((0.16, 0.055, 0.035), 'M_red', pos=(0, 0.62, 0.752), bevel=0.012)
    mb.box((0.30, 0.03, 0.30), 'M_chrome', pos=(0, 0.885, 0.70), bevel=0.01)
    mb.box((0.42, 0.36, 0.40), 'M_scooter_trim', pos=(0, 1.08, 0.70), bevel=0.035, seg=3)
    mb.box((0.44, 0.035, 0.42), 'M_scooter', pos=(0, 1.265, 0.70), bevel=0.014)
    mb.box((0.20, 0.04, 0.012), 'M_red', pos=(0, 1.13, 0.903))
    # rear swingarm + shock
    mb.tube([(0.075, 0.32, 0.12), (0.075, 0.21, 0.56)], 0.024, 'M_iron_dark', segs=8)
    mb.tube([(-0.075, 0.32, 0.12), (-0.075, 0.21, 0.56)], 0.024, 'M_iron_dark', segs=8)
    mb.tube([(0.09, 0.30, 0.52), (0.09, 0.46, 0.40)], 0.018, 'M_chrome', segs=8)
    # fork
    for sx in (-0.07, 0.07):
        mb.tube([(sx, 0.56, -0.36), (sx, 0.40, -0.48), (sx, 0.21, -0.58)], 0.022, 'M_iron_dark', segs=8)
    # steering column + handlebar + grips + mirrors
    mb.tube([(0, 0.86, -0.30), (0, 1.03, -0.25)], 0.026, 'M_scooter_trim', segs=10)
    bar = catmull([(-0.32, 1.045, -0.16), (-0.24, 1.05, -0.21), (-0.12, 1.04, -0.245), (0.0, 1.035, -0.25), (0.12, 1.04, -0.245), (0.24, 1.05, -0.21), (0.32, 1.045, -0.16)], 5)
    mb.tube(bar, 0.015, 'M_chrome', segs=8)
    for sx in (-1, 1):
        mb.tube([(sx * 0.315, 1.045, -0.165), (sx * 0.365, 1.043, -0.11)], 0.021, 'M_rubber', segs=10)
        mb.tube(catmull([(sx * 0.25, 1.05, -0.21), (sx * 0.31, 1.12, -0.19), (sx * 0.35, 1.21, -0.165)], 5), 0.007, 'M_chrome', segs=6)
        mb.sphere(0.055, 'M_scooter_trim', pos=(sx * 0.355, 1.235, -0.16), scale=(1.0, 0.72, 0.32), rot=(0.25, 0, 0), segs=14, rings=8)
        mb.sphere(0.046, 'M_chrome', pos=(sx * 0.355, 1.235, -0.145), scale=(1.0, 0.72, 0.25), rot=(0.25, 0, 0), segs=14, rings=8)
    # headlight (glowing lens faces -Z)
    mb.add(gen_lathe([(0.0, 0.0), (0.055, 0.0), (0.07, 0.02), (0.072, 0.05), (0.06, 0.065), (0.0, 0.065)], 18), 'M_scooter_trim', pos=(0, 0.80, -0.44), rot=(-math.pi / 2, 0, 0))
    mb.add(gen_lathe([(0.0, 0.0), (0.058, 0.0), (0.058, 0.01), (0.0, 0.01)], 18), 'M_emit_warm', pos=(0, 0.80, -0.508), rot=(-math.pi / 2, 0, 0))
    # front basket (wire frame)
    bc = (0, 0.78, -0.53)
    for yy in (0.0, 0.17):
        mb.torus(0.17, 0.008, 'M_iron_dark', pos=(bc[0], bc[1] + yy, bc[2]), segs_major=20, segs_minor=5)
    for k in range(10):
        a = TAU * k / 10
        mb.tube([(bc[0] + 0.17 * math.cos(a), bc[1], bc[2] + 0.17 * math.sin(a)), (bc[0] + 0.17 * math.cos(a), bc[1] + 0.17, bc[2] + 0.17 * math.sin(a))], 0.006, 'M_iron_dark', segs=5, caps=False)
    mb.add(gen_lathe([(0.0, 0.0), (0.17, 0.0), (0.17, 0.012), (0.0, 0.012)], 20), 'M_iron_dark', pos=(bc[0], bc[1] + 0.006, bc[2]))
    # kickstand
    mb.tube([(-0.13, 0.22, 0.12), (-0.27, 0.012, 0.24)], 0.013, 'M_iron_dark', segs=8)
    return mb


def build_vending():
    mb = MB('vending_machine')
    # body + plinth + top cap
    mb.box((0.98, 1.86, 0.72), 'M_vend_body', pos=(0, 0.97, -0.02), bevel=0.035, seg=3)
    mb.box((1.02, 0.10, 0.76), 'M_vend_dark', pos=(0, 0.05, -0.02), bevel=0.015)
    mb.box((1.02, 0.10, 0.78), 'M_vend_dark', pos=(0, 1.93, -0.02), bevel=0.02)
    # front door panel
    mb.box((0.90, 1.74, 0.05), 'M_vend_body', pos=(0, 0.99, 0.36), bevel=0.02, seg=2)
    # lit header strip
    mb.box((0.84, 0.07, 0.02), 'M_vend_glow', pos=(0, 1.82, 0.392))
    # display backing (a JS texture plane sits just in front of this)
    mb.box((0.70, 0.98, 0.02), 'M_vend_glow', pos=(-0.06, 1.24, 0.392))
    # glass frame strips around the display
    for yy in (0.73, 1.75):
        mb.box((0.76, 0.035, 0.03), 'M_vend_dark', pos=(-0.06, yy, 0.398), bevel=0.008)
    for xx in (-0.445, 0.325):
        mb.box((0.035, 1.05, 0.03), 'M_vend_dark', pos=(xx, 1.24, 0.398), bevel=0.008)
    # selection buttons + price strip on the right
    for i in range(6):
        yy = 1.62 - i * 0.095
        mb.box((0.075, 0.05, 0.022), 'M_vend_dark', pos=(0.395, yy, 0.395), bevel=0.008)
        mb.sphere(0.013, 'M_vend_glow', pos=(0.395, yy, 0.412), segs=8, rings=5)
    # coin / bill panel
    mb.box((0.16, 0.30, 0.035), 'M_vend_dark', pos=(0.395, 0.92, 0.395), bevel=0.012)
    mb.box((0.10, 0.035, 0.02), 'M_chrome', pos=(0.395, 1.00, 0.418))
    mb.box((0.035, 0.07, 0.02), 'M_chrome', pos=(0.395, 0.90, 0.418))
    mb.box((0.12, 0.05, 0.02), 'M_vend_glow', pos=(0.395, 0.80, 0.415))
    # delivery flap at the bottom
    mb.box((0.58, 0.26, 0.05), 'M_vend_dark', pos=(-0.08, 0.40, 0.395), bevel=0.02, seg=2)
    mb.box((0.48, 0.16, 0.03), 'M_vend_body', pos=(-0.08, 0.41, 0.418), rot=(0.12, 0, 0), bevel=0.012)
    # side vents + feet
    for i in range(6):
        mb.box((0.02, 0.03, 0.34), 'M_vend_dark', pos=(-0.494, 1.45 - i * 0.085, -0.02), bevel=0.006)
        mb.box((0.02, 0.03, 0.34), 'M_vend_dark', pos=(0.494, 1.45 - i * 0.085, -0.02), bevel=0.006)
    for sx in (-0.4, 0.4):
        for sz in (-0.28, 0.24):
            mb.add(gen_lathe([(0.0, 0.0), (0.04, 0.0), (0.04, 0.03), (0.0, 0.03)], 12), 'M_vend_dark', pos=(sx, -0.03, sz))
    return mb


def build_cat():
    mb = MB('cat')
    # haunches, torso, chest
    mb.sphere(0.17, 'M_fur', pos=(0, 0.17, -0.04), scale=(0.95, 1.0, 1.16), segs=18, rings=12)
    mb.sphere(0.14, 'M_fur', pos=(0, 0.36, 0.01), scale=(0.82, 1.32, 0.86), segs=18, rings=12)
    mb.sphere(0.095, 'M_fur_light', pos=(0, 0.40, 0.082), scale=(0.86, 1.3, 0.55), segs=14, rings=10)
    # head + cheeks + muzzle
    mb.sphere(0.115, 'M_fur', pos=(0, 0.605, 0.05), scale=(1.06, 0.95, 0.98), segs=18, rings=12)
    for sx in (-1, 1):
        mb.sphere(0.052, 'M_fur', pos=(sx * 0.068, 0.572, 0.088), scale=(1.0, 0.9, 0.95), segs=12, rings=8)
        # ears
        mb.lathe([(0.0, 0.0), (0.052, 0.0), (0.03, 0.055), (0.008, 0.105), (0.0, 0.11)], 'M_fur', pos=(sx * 0.072, 0.685, 0.03), rot=(0.12, 0, -sx * 0.26), segs=10)
        mb.lathe([(0.0, 0.0), (0.03, 0.0), (0.016, 0.04), (0.004, 0.075), (0.0, 0.08)], 'M_bloom', pos=(sx * 0.070, 0.695, 0.048), rot=(0.12, 0, -sx * 0.26), segs=8)
        # eyes
        mb.sphere(0.019, 'M_cat_eye', pos=(sx * 0.049, 0.622, 0.142), scale=(1.0, 1.0, 0.7), segs=10, rings=7)
    mb.sphere(0.048, 'M_fur_light', pos=(0, 0.562, 0.138), scale=(1.25, 0.8, 0.8), segs=12, rings=8)
    mb.sphere(0.012, 'M_bloom', pos=(0, 0.578, 0.176), segs=8, rings=6)
    # front legs + paws
    for sx in (-1, 1):
        leg = catmull([(sx * 0.06, 0.42, 0.09), (sx * 0.064, 0.26, 0.115), (sx * 0.066, 0.10, 0.13), (sx * 0.066, 0.035, 0.145)], 4)
        mb.tube(leg, [0.042 - 0.012 * (i / (len(leg) - 1)) for i in range(len(leg))], 'M_fur', segs=10)
        mb.sphere(0.046, 'M_fur_light', pos=(sx * 0.066, 0.032, 0.165), scale=(1.0, 0.62, 1.35), segs=12, rings=8)
        # hind paw peeking out
        mb.sphere(0.05, 'M_fur_light', pos=(sx * 0.14, 0.035, 0.045), scale=(0.9, 0.62, 1.5), segs=12, rings=8)
    # collar + bell
    mb.torus(0.088, 0.012, 'M_red', pos=(0, 0.508, 0.032), rot=(0.24, 0, 0), segs_major=20, segs_minor=6)
    mb.sphere(0.022, 'M_brass', pos=(0, 0.466, 0.118), segs=10, rings=7)
    # tail curled around the right side
    tail = catmull([(0.02, 0.07, -0.19), (0.13, 0.055, -0.19), (0.215, 0.045, -0.09), (0.225, 0.042, 0.05), (0.17, 0.042, 0.15), (0.10, 0.04, 0.18)], 5)
    mb.tube(tail, [0.045 - 0.018 * (i / (len(tail) - 1)) for i in range(len(tail))], 'M_fur', segs=10)
    return mb


ASSETS = {
    'street_lamp': build_lamp,
    'railing': build_railing,
    'bench': build_bench,
    'camphor_tree': build_tree,
    'ac_unit': build_ac,
    'bicycle': build_bicycle,
    'stool': build_stool,
    'snack_table': build_table,
    'steamer_stack': build_steamer,
    'trash_bin': build_trash_bin,
    'stone_bollard': build_bollard,
    'planter': build_planter,
    'postbox': build_postbox,
    'hydrant': build_hydrant,
    'scooter': build_scooter,
    'vending_machine': build_vending,
    'cat': build_cat,
}


def main():
    argv = sys.argv
    only = argv[argv.index('--') + 1:] if '--' in argv else []
    bpy.ops.wm.read_factory_settings(use_empty=True)
    t0 = time.time()
    total_tris = 0
    total_size = 0
    for name, fn in ASSETS.items():
        if only and name not in only:
            continue
        mb = fn()
        tris, size = export(mb)
        total_tris += tris
        total_size += size
    print(f'DONE assets={len(only) if only else len(ASSETS)} tris={total_tris} size={total_size / 1024:.1f} kB time={time.time() - t0:.1f}s')


main()
