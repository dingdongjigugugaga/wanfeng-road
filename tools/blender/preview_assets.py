"""Render quick Cycles previews of the hero GLBs for visual QA."""
import bpy
import os
import sys
import math
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
MODELS = os.path.join(ROOT, 'src', 'assets', 'models')
OUT = os.path.join(ROOT, 'shots')
os.makedirs(OUT, exist_ok=True)

GROUPS = {
    'heroes_tall': [
        ('street_lamp', 0.0, 0.0, 0.0, 0.0),
        ('camphor_tree', 3.2, 0.0, 0.0, 0.0),
        ('railing', -4.2, 0.0, 0.0, 0.0),
        ('bench', 6.4, 0.0, 0.0, 0.0),
        ('bike_frame', 8.2, 0.0, 0.0, 0.9),
    ],
    'heroes_small': [
        ('ac_unit', 0.0, 0.7, 0.0, 0.0),
        ('snack_table', 1.3, 0.0, 0.0, 0.0),
        ('stool', 2.6, 0.0, 0.0, 0.0),
        ('steamer_stack', 3.4, 0.75, 0.0, 0.0),
        ('trash_bin', 4.4, 0.0, 0.0, 0.0),
    ],
    'heroes_street': [
        ('stone_bollard', -3.3, 0.0, 0.0, 0.0),
        ('planter', -2.45, 0.0, 0.0, 0.0),
        ('postbox', -1.35, 0.0, 0.0, 0.25),
        ('hydrant', -0.55, 0.0, 0.0, 0.0),
        ('cat', 0.0, 0.0, 0.0, 0.3),
        ('scooter', 1.35, 0.0, 0.0, 0.55),
        ('vending_machine', 3.25, 0.0, 0.0, -0.35),
    ],
}


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_world():
    w = bpy.data.worlds.new('W')
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.18, 0.16, 0.26, 1)
    bg.inputs[1].default_value = 0.7


def add_light(loc, energy, color=(1, 1, 1), size=4.0):
    ld = bpy.data.lights.new('L', 'AREA')
    ld.energy = energy
    ld.color = color
    ld.size = size
    ob = bpy.data.objects.new('L', ld)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    d = Vector((0, 0, 0.8)) - Vector(loc)
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def render_group(name, items, cam_loc, cam_target, lens=35, res=(1600, 760)):
    clear()
    setup_world()
    scn = bpy.context.scene
    # ground
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
    g = bpy.context.object
    gm = bpy.data.materials.new('ground')
    gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.12, 0.11, 0.16, 1)
    gm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.8
    g.data.materials.append(gm)
    for (fname, x, y, z, ry) in items:
        path = os.path.join(MODELS, fname + '.glb')
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        new = [o for o in bpy.data.objects if o not in before]
        roots = [o for o in new if o.parent is None]
        for r in roots:
            r.location.x += x
            r.location.y += y
            r.location.z += z
            r.rotation_euler.z += ry
    add_light((3, -7, 7), 2200, (1.0, 0.82, 0.68), 6)
    add_light((-6, -4, 4), 900, (0.55, 0.6, 1.0), 5)
    add_light((0, 5, 5), 1200, (1.0, 0.7, 0.85), 4)
    cam_d = bpy.data.cameras.new('C')
    cam_d.lens = lens
    cam = bpy.data.objects.new('C', cam_d)
    scn.collection.objects.link(cam)
    cam.location = cam_loc
    d = Vector(cam_target) - Vector(cam_loc)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    scn.camera = cam
    scn.render.engine = 'CYCLES'
    scn.cycles.samples = 24
    scn.cycles.use_denoising = True
    scn.cycles.device = 'CPU'
    scn.render.resolution_x, scn.render.resolution_y = res
    scn.render.film_transparent = False
    scn.render.image_settings.file_format = 'JPEG'
    scn.render.image_settings.quality = 88
    scn.render.filepath = os.path.join(OUT, name + '.jpg')
    scn.view_settings.view_transform = 'Filmic'
    bpy.ops.render.render(write_still=True)
    print('RENDERED', scn.render.filepath)


only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if not only or 'tall' in only:
    render_group('heroes_tall', GROUPS['heroes_tall'], (2.0, -13.5, 4.2), (1.6, 0, 2.3), lens=30, res=(1600, 800))
if not only or 'small' in only:
    render_group('heroes_small', GROUPS['heroes_small'], (2.2, -4.6, 2.0), (2.2, 0, 0.55), lens=36, res=(1600, 760))
if 'street' in only:
    render_group('heroes_street', GROUPS['heroes_street'], (0.2, -7.4, 2.1), (0.2, 0, 0.95), lens=34, res=(1600, 760))
