"""Films the simulated fire once, end on, as pictures with a clear background.

blender -b --factory-startup -P models/flames.py -- <fire cache> <out folder>

film.py stands these pictures along the road. Tracing 34 simulations at once
took minutes a frame; this takes a second or two.
"""
import math
import os
import sys

import bpy

FIRE, OUT = sys.argv[sys.argv.index("--") + 1 :][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def _new(t, kind, settings):
    n = t.nodes.new(kind)
    for k, v in settings.items():
        if k == "inputs":
            for i, x in v.items():
                n.inputs[i].default_value = x
        else:
            setattr(n, k, v)
    return n


def burning(suffix):
    m = bpy.data.materials.new("burn")
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    get = lambda name: _new(t, "ShaderNodeAttribute", {"attribute_name": name}).outputs["Fac"]
    flame, soot = get("flame" + suffix), get("density" + suffix)
    tone = t.nodes.new("ShaderNodeValToRGB")
    r = tone.color_ramp
    r.elements[0].position, r.elements[0].color = 0.02, (0, 0, 0, 1)
    r.elements[1].position, r.elements[1].color = 1.0, (1.0, 0.56, 0.05, 1)
    for at, c in ((0.16, (0.35, 0.018, 0.001, 1)), (0.42, (1.0, 0.17, 0.0, 1)), (0.7, (1.0, 0.34, 0.006, 1))):
        r.elements.new(at).color = c
    t.links.new(flame, tone.inputs[0])
    heat = _new(t, "ShaderNodeMath", {"operation": "POWER", "inputs": {1: 1.35}})
    t.links.new(flame, heat.inputs[0])
    power = _new(t, "ShaderNodeMath", {"operation": "MULTIPLY", "inputs": {1: 9.0}})
    t.links.new(heat.outputs[0], power.inputs[0])
    v = t.nodes.new("ShaderNodeVolumePrincipled")
    v.inputs["Color"].default_value = (0.05, 0.045, 0.04, 1)
    thick = _new(t, "ShaderNodeMath", {"operation": "MULTIPLY", "inputs": {1: 1.1}})
    t.links.new(soot, thick.inputs[0])
    t.links.new(thick.outputs[0], v.inputs["Density"])
    t.links.new(tone.outputs[0], v.inputs["Emission Color"])
    t.links.new(power.outputs[0], v.inputs["Emission Strength"])
    t.links.new(v.outputs[0], _new(t, "ShaderNodeOutputMaterial", {}).inputs["Volume"])
    return m


folder = next(d for d, _, fs in os.walk(FIRE) if any(f.startswith("fluid_noise") for f in fs))
files = sorted(f for f in os.listdir(folder) if f.endswith(".vdb"))
vol = bpy.data.volumes.new("fire")
vol.filepath = os.path.join(folder, files[0])
vol.is_sequence = True
vol.sequence_mode = "EXTEND"
vol.frame_duration = len(files)
vol.frame_start = 1
vol.materials.append(burning("_noise"))
fire = bpy.data.objects.new("fire", vol)
# Only a slice of the 3.4 m line, so each picture stays open enough to see into.
fire.scale = (1, 0.42, 1)
scene.collection.objects.link(fire)
cam = bpy.data.cameras.new("cam")
cam.type = "ORTHO"
cam.ortho_scale = 2.0
eye = bpy.data.objects.new("cam", cam)
tilt = math.radians(9)
eye.location = (0.55, 0.7 - 6 * math.cos(tilt), 0.96 + 6 * math.sin(tilt))
eye.rotation_euler = (math.pi / 2 - tilt, 0, 0)
scene.collection.objects.link(eye)
scene.camera = eye
r = scene.render
r.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "OPTIX"
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == "OPTIX"
c = scene.cycles
c.device = "GPU"
c.samples = 128
c.use_denoising = True
c.max_bounces = c.volume_bounces = 0
r.film_transparent = True
r.resolution_x, r.resolution_y = 384, 512
r.image_settings.file_format = "OPEN_EXR"
r.image_settings.color_mode = "RGBA"
r.image_settings.color_depth = "16"
os.makedirs(OUT, exist_ok=True)
for f in range(1, len(files) + 1):
    r.filepath = os.path.join(OUT, f"flame{f:04d}.exr")
    if os.path.exists(r.filepath):
        continue
    scene.frame_set(f)
    bpy.ops.render.render(write_still=True)
    print("FLAME", f, flush=True)
