"""Simulates one strip of burning fuel: blender -b -P models/fire.py -- <cache folder>"""
import sys

import bpy
from mathutils import Vector

cache = sys.argv[sys.argv.index("--") + 1]
FRAMES = 78
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30
scene.frame_start, scene.frame_end = 1, FRAMES


def cube(name, size, at):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at)
    ob = bpy.context.object
    ob.name = name
    ob.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return ob


dom = cube("domain", (1.1, 3.4, 1.9), (0, 0, 0.95))
m = dom.modifiers.new("f", "FLUID")
m.fluid_type = "DOMAIN"
d = m.domain_settings
d.domain_type = "GAS"
d.resolution_max = 176
d.use_adaptive_domain = False
d.use_noise = True
d.noise_scale = 2
d.noise_strength = 1.3
d.vorticity = 0.25
d.flame_vorticity = 0.75
d.burning_rate = 0.62
d.flame_smoke = 0.35
d.flame_max_temp = 2.6
d.flame_ignition = 1.4
d.alpha, d.beta = 0.3, 1.6
d.use_dissolve_smoke = True
d.dissolve_speed = 14
d.use_collision_border_bottom = True
d.cache_type = "ALL"
d.cache_data_format = "OPENVDB"
d.cache_directory = cache
d.cache_frame_start, d.cache_frame_end = 1, FRAMES
# Fuel burns in uneven puddles along the line the tyre took.
import random

rnd = random.Random(4)
for i in range(17):
    w = rnd.uniform(0.07, 0.15)
    ob = cube(f"fuel{i}", (w, rnd.uniform(0.14, 0.26), 0.035), (rnd.uniform(-0.05, 0.05), -1.55 + i * 0.194, 0.035))
    f = ob.modifiers.new("f", "FLUID")
    f.fluid_type = "FLOW"
    s = f.flow_settings
    s.flow_type = "FIRE"
    s.flow_behavior = "INFLOW"
    s.surface_distance = 1.0
    s.use_initial_velocity = True
    s.velocity_coord = Vector((rnd.uniform(-0.2, 0.2), 0.5, 0.7))
    for frame in range(1, FRAMES, 7):
        s.fuel_amount = rnd.uniform(0.55, 1.7)
        s.keyframe_insert("fuel_amount", frame=frame)
with bpy.context.temp_override(object=dom, active_object=dom, scene=scene):
    dom.select_set(True)
    bpy.context.view_layer.objects.active = dom
    print(bpy.ops.fluid.bake_all())
