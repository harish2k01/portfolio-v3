"""The DeLorean's departure, as a path-traced film.
blender -b -P models/film.py -- <car.glb> <fire cache> <out folder> <WxH> <first> <last> [samples]"""
import functools
import math
import os
import random
import sys

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

args = sys.argv[sys.argv.index("--") + 1 :]
CAR, FIRE, OUT = args[:3]
W, H = (int(v) for v in args[3].split("x"))
FIRST, LAST = int(args[4]), int(args[5])
SAMPLES = int(args[6]) if len(args) > 6 else 96
FPS, BLAST, END = 30, 3.7, 5.4
TALL = H > W
rnd = random.Random(8)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
scene.frame_start, scene.frame_end = FIRST, LAST
blast = round(BLAST * FPS)


def smooth(x, a=0.0, b=1.0):
    x = max(0.0, min(1.0, (x - a) / (b - a)))
    return x * x * x * (x * (6 * x - 15) + 10)


def mph(t):
    run = min(1, t / BLAST)
    return 88 * (0.12 * run + 0.88 * run**1.7)


# Where the car is at every frame. In the last moments it leaps away.
road, y = {}, 0.0
for f in range(-2, round(END * FPS) + 4):
    t = f / FPS
    y += (3 + mph(max(0, t)) * 0.447 * 0.62) / FPS
    lunge = max(0.0, min(1.0, (t - (BLAST - 0.3)) / 0.3))
    road[f] = (y, y + lunge**3 * 40)


# ---- Materials
def material(name, color=(0.8, 0.8, 0.8), rough=0.5, metal=0.0, emit=None, power=0.0, **more):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = power
    for key, value in more.items():
        b.inputs[key].default_value = value
    return m


def nodes(m):
    t = m.node_tree
    return t, t.nodes["Principled BSDF"], lambda kind, **kw: _new(t, kind, kw)


def _new(t, kind, kw):
    n = t.nodes.new(kind)
    for key, value in kw.items():
        if key in ("inputs",):
            for k, v in value.items():
                n.inputs[k].default_value = v
        else:
            setattr(n, key, value)
    return n


def asphalt():
    """Wet tarmac: stones, a film of water, and puddles like mirrors."""
    m = material("asphalt", (0.011, 0.0115, 0.013), 0.4)
    t, b, new = nodes(m)
    at = new("ShaderNodeNewGeometry").outputs["Position"]
    stones = new("ShaderNodeTexVoronoi", inputs={"Scale": 95.0})
    wet = new("ShaderNodeTexNoise", inputs={"Scale": 0.42, "Detail": 2.5, "Roughness": 0.5})
    stretch = new("ShaderNodeMapping")
    stretch.inputs["Scale"].default_value = (1.7, 0.55, 1)
    t.links.new(at, stretch.inputs["Vector"])
    t.links.new(at, stones.inputs["Vector"])
    t.links.new(stretch.outputs[0], wet.inputs["Vector"])
    pool = new("ShaderNodeMapRange", inputs={1: 0.44, 2: 0.64, 3: 0.0, 4: 1.0}, interpolation_type="SMOOTHERSTEP")
    t.links.new(wet.outputs[0], pool.inputs[0])
    rough = new("ShaderNodeMapRange", inputs={1: 0.0, 2: 1.0, 3: 0.34, 4: 0.07})
    t.links.new(pool.outputs[0], rough.inputs[0])
    t.links.new(rough.outputs[0], b.inputs["Roughness"])
    dry = new("ShaderNodeMath", operation="SUBTRACT", inputs={0: 1.0})
    t.links.new(pool.outputs[0], dry.inputs[1])
    # Only felt up close: further off, stones smaller than a pixel turn into
    # glitter that no amount of cleaning removes.
    near = new("ShaderNodeMapRange", inputs={1: 2.0, 2: 9.0, 3: 0.06, 4: 0.0})
    t.links.new(new("ShaderNodeCameraData").outputs["View Distance"], near.inputs[0])
    depth = new("ShaderNodeMath", operation="MULTIPLY")
    t.links.new(dry.outputs[0], depth.inputs[0])
    t.links.new(near.outputs[0], depth.inputs[1])
    bump = new("ShaderNodeBump", inputs={"Distance": 0.004})
    t.links.new(depth.outputs[0], bump.inputs["Strength"])
    t.links.new(stones.outputs["Distance"], bump.inputs["Height"])
    t.links.new(bump.outputs[0], b.inputs["Normal"])
    b.inputs["Specular IOR Level"].default_value = 0.6
    return m


def paint():
    m = material("paint", (0.62, 0.62, 0.6), 0.45)
    t, b, new = nodes(m)
    n = new("ShaderNodeTexNoise", inputs={"Scale": 38.0, "Detail": 8.0, "Roughness": 0.7})
    t.links.new(new("ShaderNodeNewGeometry").outputs["Position"], n.inputs["Vector"])
    worn = new("ShaderNodeMapRange", inputs={1: 0.36, 2: 0.52, 3: 0.12, 4: 0.95})
    t.links.new(n.outputs[0], worn.inputs[0])
    t.links.new(worn.outputs[0], b.inputs["Alpha"])
    return m


def link(ob):
    scene.collection.objects.link(ob)
    return ob


def slab(name, size, at, mat, rot=(0, 0, 0)):
    x, y, z = (v / 2 for v in size)
    me = bpy.data.meshes.new(name)
    v = [(a * x, b * y, c * z) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    me.from_pydata(v, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    me.materials.append(mat)
    ob = link(bpy.data.objects.new(name, me))
    ob.location, ob.rotation_euler = at, rot
    return ob


def area(at, size, power, color, rot=(0, 0, 0), shape="RECTANGLE"):
    d = bpy.data.lights.new("area", "AREA")
    d.shape = shape
    d.size, d.size_y = size
    d.energy, d.color = power, color
    ob = link(bpy.data.objects.new("area", d))
    ob.location, ob.rotation_euler = at, rot
    return ob


# ---- The road
wet, white, rail, post = asphalt(), paint(), material("rail", (0.42, 0.44, 0.46), 0.34, 1.0), material("post", (0.02, 0.022, 0.025), 0.4, 0.6)
yellow = paint()
yellow.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.75, 0.42, 0.06, 1)
FROM, TO = -40, 300
long, mid = TO - FROM, (TO + FROM) / 2
slab("road", (400, long + 200, 0.2), (0, mid, -0.1), wet)
for x in (-4.6, 7.6):
    slab("edge", (0.13, long, 0.004), (x, mid, 0.002), white)
for x in (2.42, 2.66):
    slab("centre", (0.11, long, 0.004), (x, mid, 0.002), yellow)
# Steel barrier: a folded profile on posts, both sides.
fold = [(0, 0.42), (0.05, 0.45), (0.05, 0.52), (0, 0.56), (0, 0.61), (0.05, 0.65), (0.05, 0.72), (0, 0.75)]
for s, x in ((1, -6.4), (-1, 9.4)):
    me = bpy.data.meshes.new("rail")
    v = [(x + s * a, yy, z) for yy in (FROM, TO) for a, z in fold]
    n = len(fold)
    me.from_pydata(v, [], [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)])
    me.materials.append(rail)
    link(bpy.data.objects.new("rail", me))
    for k in range(int(long / 3)):
        slab("p", (0.1, 0.12, 0.75), (x - s * 0.08, FROM + k * 3, 0.37), rail)
# Street lamps, warm on one side and cool on the other.
glow = {c: material(f"lamp{i}", (0, 0, 0), 0.5, emit=c, power=70) for i, c in enumerate(((1.0, 0.62, 0.3), (0.62, 0.8, 1.0)))}
for k in range(int(long / 15)):
    left = k % 2 == 0
    x, s = (-7.0, 1) if left else (10.0, -1)
    yy = FROM + k * 15
    tone = (1.0, 0.62, 0.3) if left else (0.62, 0.8, 1.0)
    slab("post", (0.13, 0.13, 7), (x, yy, 3.5), post)
    slab("arm", (2.8, 0.1, 0.1), (x + s * 1.35, yy, 7.0), post)
    slab("head", (1.0, 0.34, 0.11), (x + s * 3.0, yy, 7.0), post)
    slab("bulb", (0.86, 0.24, 0.02), (x + s * 3.0, yy, 6.935), glow[tone])
    area((x + s * 3.0, yy, 6.9), (0.9, 0.3), 620 if left else 520, tone)
# A town far away, out of focus, and a dark tree line in front of it.
town = [material(f"town{i}", (0, 0, 0), emit=c, power=p) for i, (c, p) in enumerate((((1, 0.6, 0.28), 60), ((1, 0.82, 0.6), 50), ((0.6, 0.78, 1), 50), ((1, 0.2, 0.12), 40)))]
for i in range(420):
    a = rnd.uniform(0, math.tau)
    r = rnd.uniform(170, 330)
    size = rnd.uniform(0.14, 0.42)
    slab("w", (size, size, size), (math.sin(a) * r, 40 + math.cos(a) * r, rnd.uniform(1.0, 5) + max(0, rnd.gauss(0, 6))), town[rnd.choice((0, 0, 0, 1, 1, 2, 3))])
# Woods: ragged tops at three depths, each a little further into the haze.
for depth, (x, tall) in enumerate(((19, 4.6), (30, 7.5), (46, 11))):
    bark = material("woods", tuple(v * (1 + depth) for v in (0.0016, 0.0022, 0.002)), 1.0)
    for s in (-1, 1):
        me = bpy.data.meshes.new("woods")
        v, yy, h = [], FROM - 120, tall
        while yy < TO + 160:
            h += (tall - h) * 0.25 + rnd.gauss(0, tall * 0.09)
            width, tip = rnd.uniform(0.5, 1.3), h * rnd.uniform(0.86, 1.2)
            for u, k in ((0, 0.66), (0.16, 0.74), (0.24, 0.7), (0.4, 0.92), (0.5, 1), (0.6, 0.9), (0.76, 0.72), (0.86, 0.76)):
                v += [(1.5 + s * (x + rnd.gauss(0, 0.3)), yy + u * width, -0.2), (1.5 + s * (x + rnd.gauss(0, 0.3)), yy + u * width, tip * (k + rnd.gauss(0, 0.025)))]
            yy += width
        me.from_pydata(v, [], [(i, i + 1, i + 3, i + 2) for i in range(0, len(v) - 2, 2)])
        me.materials.append(bark)
        link(bpy.data.objects.new("woods", me))

# Night sky: a trace of blue, warmer at the horizon.
world = scene.world = bpy.data.worlds.new("night")
world.use_nodes = True
t = world.node_tree
bg = t.nodes["Background"]
ramp = t.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].color = (0.034, 0.026, 0.026, 1)
ramp.color_ramp.elements[1].color = (0.0025, 0.004, 0.011, 1)
ramp.color_ramp.elements[1].position = 0.32
split = t.nodes.new("ShaderNodeSeparateXYZ")
t.links.new(t.nodes.new("ShaderNodeTexCoord").outputs["Generated"], split.inputs[0])
t.links.new(split.outputs["Z"], ramp.inputs[0])
t.links.new(ramp.outputs[0], bg.inputs[0])
# Damp air, so lamps and headlights show in it.
air = bpy.data.materials.new("air")
air.use_nodes = True
air.node_tree.nodes.clear()
fog = air.node_tree.nodes.new("ShaderNodeVolumePrincipled")
fog.inputs["Density"].default_value = 0.0024
fog.inputs["Anisotropy"].default_value = 0.55
end = air.node_tree.nodes.new("ShaderNodeOutputMaterial")
air.node_tree.links.new(fog.outputs[0], end.inputs["Volume"])
slab("air", (90, long + 60, 26), (1.5, mid, 12.9), air)

# ---- The car
bpy.ops.import_scene.gltf(filepath=CAR)
parts = list(bpy.context.selected_objects)
top = next(o for o in parts if o.parent is None)
car = link(bpy.data.objects.new("car", None))
top.parent = car
for m in {s.material for o in parts if o.type == "MESH" for s in o.material_slots if s.material}:
    t, b, new = nodes(m)
    if "c3c5c6" in m.name:  # Brushed stainless steel: fine streaks and a stretched shine.
        b.inputs["Base Color"].default_value = (0.66, 0.665, 0.67, 1)
        b.inputs["Anisotropic"].default_value = 0.4
        g = new("ShaderNodeTexCoord").outputs["Object"]
        streak = new("ShaderNodeMapping")
        streak.inputs["Scale"].default_value = (1.2, 1.2, 900)
        n = new("ShaderNodeTexNoise", inputs={"Scale": 1.0, "Detail": 1.0})
        t.links.new(g, streak.inputs[0])
        t.links.new(streak.outputs[0], n.inputs["Vector"])
        r = new("ShaderNodeMapRange", inputs={1: 0.3, 2: 0.7, 3: 0.21, 4: 0.25})
        t.links.new(n.outputs[0], r.inputs[0])
        t.links.new(r.outputs[0], b.inputs["Roughness"])
    elif "050607" in m.name:
        b.inputs["Base Color"].default_value = (0.004, 0.005, 0.006, 1)
        b.inputs["Coat Weight"].default_value = 0.5
    elif "dfe6ea" in m.name:  # Headlamps
        b.inputs["Emission Color"].default_value = (1.0, 0.86, 0.66, 1)
        # The same glass is used for the reversing lamps, which stay off.
        front = new("ShaderNodeMath", operation="GREATER_THAN", inputs={1: 0.0})
        split = new("ShaderNodeSeparateXYZ")
        where = new("ShaderNodeTexCoord", object=car)
        t.links.new(where.outputs["Object"], split.inputs[0])
        t.links.new(split.outputs["Y"], front.inputs[0])
        on = new("ShaderNodeMath", operation="MULTIPLY", inputs={1: 22.0})
        t.links.new(front.outputs[0], on.inputs[0])
        t.links.new(on.outputs[0], b.inputs["Emission Strength"])
    elif "b8121c" in m.name:
        b.inputs["Emission Color"].default_value = (1.0, 0.012, 0.006, 1)
        b.inputs["Base Color"].default_value = (0.4, 0.004, 0.004, 1)
        b.inputs["Emission Strength"].default_value = 1.0
    elif "e88a1c" in m.name:
        b.inputs["Emission Strength"].default_value = 0.5
    elif "26303c" in m.name:  # The bands that light up as it charges.
        b.inputs["Emission Color"].default_value = (0.12, 0.45, 1.0, 1)
        e = b.inputs["Emission Strength"]
        for f in range(-2, blast + 1):
            c = smooth(f / FPS / BLAST, 0.3, 0.9)
            e.default_value = c * (24 + rnd.random() * 14)
            e.keyframe_insert("default_value", frame=f)
wheels = [o for o in parts if o.name.startswith("wheel")]
base = {}
for w in wheels:
    w.rotation_mode = "QUATERNION"
    base[w] = w.rotation_quaternion.copy()
RADIUS = 0.33


def on_car(ob):
    ob.parent = car
    return ob


for s in (-1, 1):  # Headlights
    d = bpy.data.lights.new("head", "SPOT")
    d.energy, d.color, d.spot_size, d.spot_blend, d.shadow_soft_size = 1100, (1, 0.87, 0.68), 0.95, 0.8, 0.07
    ob = on_car(link(bpy.data.objects.new("head", d)))
    ob.location, ob.rotation_euler = (s * 0.62, 2.16, 0.6), (math.radians(84), 0, -s * 0.03)
on_car(area((0, -2.25, 0.62), (1.3, 0.12), 26, (1, 0.04, 0.02), (math.radians(-90), 0, 0)))
# A soft light that travels along, as a camera car would carry.
for at, size, power, tone, turn in (((-3.4, 0.4, 3.0), (3.6, 1.2), 150, (0.74, 0.86, 1.0), (0, -0.85, 0)), ((0.4, -3.4, 3.4), (2.4, 1.0), 90, (1.0, 0.78, 0.56), (-0.75, 0, 0))):
    soft = on_car(area(at, size, power, tone, turn))
    soft.visible_camera = False
    soft.visible_volume_scatter = False
charge = on_car(area((0, 1.7, 1.7), (1.9, 2.2), 0, (0.32, 0.62, 1.0)))
charge.data.use_shadow = True
under = on_car(area((0, 2.6, 0.5), (1.6, 0.5), 0, (0.4, 0.68, 1.0), (math.radians(90), 0, 0)))
for f in range(-2, blast + 2):
    c = smooth(f / FPS / BLAST, 0.52, 0.95) if f < blast else 0
    k = c * rnd.uniform(0.35, 1.25)
    for l, power in ((charge, 420), (under, 260)):
        l.data.energy = k * power
        l.data.keyframe_insert("energy", frame=f)

# ---- Lightning over the nose, new every other frame
bolt = material("bolt", (0, 0, 0), emit=(0.42, 0.7, 1.0), power=120)


def arc(a, b, wild, thick, forks=2):
    a, b = Vector(a), Vector(b)
    pts = [a, b]
    k = wild
    for _ in range(6):
        out = [pts[0]]
        for p, q in zip(pts, pts[1:]):
            jig = Vector([rnd.gauss(0, 1) for _ in range(3)]) * k
            out += [(p + q) / 2 + jig, q]
        pts, k = out, k * 0.52
    c = bpy.data.curves.new("arc", "CURVE")
    c.dimensions = "3D"
    c.bevel_depth, c.bevel_resolution = thick, 1
    s = c.splines.new("POLY")
    s.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        s.points[i].co = (*p, 1)
        s.points[i].radius = 1 - 0.92 * (i / len(pts)) ** 1.5
    c.materials.append(bolt)
    ob = link(bpy.data.objects.new("arc", c))
    out = [ob]
    for _ in range(forks):
        i = rnd.randrange(8, len(pts) - 12)
        tip = pts[i] + (b - a).length * 0.32 * Vector([rnd.gauss(0, 0.7) for _ in range(3)]) + (b - a) * 0.15
        out += arc(pts[i], tip, wild * 0.5, thick * 0.5, 0)
    return out


def only(ob, a, b):
    ob.hide_render = True
    ob.keyframe_insert("hide_render", frame=a - 1)
    ob.hide_render = False
    ob.keyframe_insert("hide_render", frame=a)
    ob.hide_render = True
    ob.keyframe_insert("hide_render", frame=b)


for f in range(round(blast * 0.56), blast, 2):
    c = smooth(f / blast, 0.5, 0.95)
    for i in range(1 + round(c * 6)):
        s = rnd.choice((-1, 1))
        a = (rnd.uniform(-0.6, 0.6), 2.12, rnd.uniform(0.45, 0.75))
        b = (s * rnd.uniform(0.75, 1.06), rnd.uniform(-1.2, 1.4), rnd.uniform(0.35, 1.05))
        if i % 3 == 0:  # Some reach for the road.
            b = (s * rnd.uniform(0.9, 1.9), rnd.uniform(0.2, 3.4), 0.0)
        for ob in arc(a, b, 0.13, 0.0042):
            on_car(ob)
            only(ob, f, f + 2)
gone = road[blast][1]
for f in (blast, blast + 2, blast + 5):  # The sky answers.
    for _ in range(3):
        x = rnd.uniform(-2.5, 3.5)
        for ob in arc((x + rnd.uniform(-7, 7), gone + 6, 25), (x, gone, 0), 1.7, 0.026, 4):
            only(ob, f, f + 2)
flash = area((0.5, gone, 4), (7, 7), 0, (0.7, 0.86, 1.0), (math.radians(-72), 0, 0))
flash.visible_camera = flash.visible_glossy = False
for f, power in ((blast - 2, 0), (blast - 1, 3000), (blast, 30000), (blast + 1, 9000), (blast + 2, 16000), (blast + 5, 7000), (blast + 9, 0)):
    flash.data.energy = power
    flash.data.keyframe_insert("energy", frame=f)

# ---- Two lines of fire, from a simulation of burning fuel
# Pictures of the flames, filmed by flames.py, standing across the road one
# behind another. They skip its first
# frames, a bare ball of gas, and join in at different points so none keep step.
flames = sorted(f for f in os.listdir(FIRE) if f.endswith(".exr"))
TILE = 3.0
START = road[blast - 9][0] - 9
GLOW = 0.005


@functools.cache
def footage(lit, ahead):
    m = bpy.data.materials.new("flame")
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    tex = t.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(os.path.join(FIRE, flames[0]))
    tex.image.source = "SEQUENCE"
    tex.extension = "CLIP"
    user = tex.image_user
    user.frame_duration, user.frame_start, user.use_auto_refresh = len(flames) - ahead, lit, True
    user.frame_offset = ahead
    glow = _new(t, "ShaderNodeEmission", {"inputs": {1: GLOW}})
    clear = t.nodes.new("ShaderNodeBsdfTransparent")
    rest = _new(t, "ShaderNodeMath", {"operation": "SUBTRACT", "inputs": {0: 1.0}})
    both = t.nodes.new("ShaderNodeAddShader")
    # Deepens the gaps between tongues, which would otherwise fill in when
    # several pictures are seen through one another.
    dim = _new(t, "ShaderNodeVectorMath", {"operation": "SCALE", "inputs": {3: 0.09}})
    deep = _new(t, "ShaderNodeGamma", {"inputs": {1: 1.12}})
    t.links.new(tex.outputs["Color"], dim.inputs[0])
    t.links.new(dim.outputs[0], deep.inputs[0])
    t.links.new(deep.outputs[0], glow.inputs["Color"])
    t.links.new(tex.outputs["Alpha"], rest.inputs[1])
    t.links.new(rest.outputs[0], clear.inputs["Color"])
    t.links.new(glow.outputs[0], both.inputs[0])
    t.links.new(clear.outputs[0], both.inputs[1])
    t.links.new(both.outputs[0], _new(t, "ShaderNodeOutputMaterial", {}).inputs["Surface"])
    return m


def flame(x, yy, lit, size, flip):
    w, h = 0.75 * size, 2.0 * size
    me = bpy.data.meshes.new("flame")
    me.from_pydata([(-w, 0, 0), (w, 0, 0), (w, 0, h), (-w, 0, h)], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new()
    for i, at in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        uv.data[i].uv = (1 - at[0] if flip else at[0], at[1])
    me.materials.append(footage(lit, rnd.choice((6, 9, 12, 15, 18))))
    ob = link(bpy.data.objects.new("flame", me))
    ob.location = (x, yy, -0.055 * size)
    # Lamps under the flames light the road, so the flames themselves need not.
    ob.visible_shadow = ob.visible_diffuse = ob.visible_volume_scatter = False
    ob.hide_render = True
    ob.keyframe_insert("hide_render", frame=lit - 1)
    ob.hide_render = False
    ob.keyframe_insert("hide_render", frame=lit)


if LAST >= blast - 9:
    for s in (-1, 1):
        yy = START - 1
        while yy < START + 17 * TILE:
            lit = blast - 9 + round((yy - START) / TILE * 0.62)
            flame(s * 0.78 + rnd.gauss(0, 0.07), yy, lit, rnd.uniform(0.55, 0.92), rnd.random() < 0.5)
            yy += rnd.uniform(0.2, 0.32) * (1 + max(0, yy - START - 10) / 20)
    for k in range(17):
        lit = blast - 9 + round(k * 0.62)
        l = area((0, START + k * TILE, 0.7), (1.8, 2.8), 0, (1.0, 0.36, 0.08), (math.pi, 0, 0))
        low = area((0, START + k * TILE, 0.75), (1.8, 2.8), 0, (1.0, 0.36, 0.08))
        for f in range(lit - 1, round(END * FPS) + 2, 2):
            on = max(0, min(1, (f - lit) / 7))
            for each, power_ in ((l, 13), (low, 5)):
                each.data.energy = on * power_ * rnd.uniform(0.65, 1.25)
                each.data.keyframe_insert("energy", frame=f)
    ember = material("ember", (0, 0, 0), emit=(1.0, 0.32, 0.05), power=60)
    for i in range(130):
        ob = slab("e", (0.011, 0.011, 0.011), (0, 0, 0), ember)
        born = blast - 4 + rnd.uniform(0, 48)
        x, yy = rnd.choice((-0.78, 0.78)) + rnd.gauss(0, 0.1), START + rnd.random() ** 1.6 * 30
        sway, up = rnd.gauss(0, 0.5), rnd.uniform(1.0, 2.6)
        for step in range(5):
            u = step / 4
            ob.location = (x + sway * u * u + math.sin(u * 7 + i) * 0.07, yy + 0.5 * u, 0.15 + up * u)
            ob.scale = [max(0.02, 1 - u) * 1.0] * 3
            for path in ("location", "scale"):
                ob.keyframe_insert(path, frame=born + step * 8)
        only(ob, round(born), round(born) + 32)

# ---- Movement: one unbroken shot
cam = bpy.data.cameras.new("cam")
camera = link(bpy.data.objects.new("cam", cam))
scene.camera = camera
cam.sensor_width = 36
cam.lens = 30 if TALL else 48
cam.sensor_fit = "HORIZONTAL" if not TALL else "VERTICAL"
cam.dof.use_dof = True
cam.dof.aperture_fstop = 1.6
cam.dof.aperture_blades = 7
camera.rotation_mode = "QUATERNION"
last = None
for f in range(-2, round(END * FPS) + 4):
    t = f / FPS
    there, where = road[f]
    car.location = (0, where, 0)
    car.keyframe_insert("location", frame=f)
    if f >= blast:
        car.location = (0, where + 400, -50)
        car.keyframe_insert("location", frame=f)
    for w in wheels:
        w.rotation_quaternion = base[w] @ Quaternion((0, 0, 1), (-where / RADIUS * (1 if w.matrix_world.translation.x < 0 else -1)) % math.tau)
        w.keyframe_insert("rotation_quaternion", frame=f)
    run = t / BLAST
    swing = smooth(run, 0.05, 0.86)
    angle = math.radians(152) * (1 - swing) + math.radians(-14) * swing
    reach = (6.9 * (1 - swing) + 7.4 * swing) * (1.42 if TALL else 1) + 1.5 * math.sin(math.pi * swing)
    # After the leap the camera stops chasing and coasts.
    chase = there if f < blast - 9 else road[blast - 9][0] + (there - road[blast - 9][0]) * 0.0 + 5.2 * (1 - math.exp(-(f - blast + 9) / 9))
    high = 0.72 * (1 - swing) + 1.35 * swing + (0.45 * smooth(t, BLAST - 0.3, END) if t > BLAST - 0.3 else 0)
    rush = smooth(run, 0.4, 1) * (1 if f < blast else max(0, 1 - (f - blast) / 14))
    shake = 0.022 * rush
    n = lambda k: math.sin(t * 31.7 * k + k * 5) * 0.6 + math.sin(t * 57.3 * k + k) * 0.4
    camera.location = (math.sin(angle) * reach + n(1.0) * shake, chase - math.cos(angle) * reach, high + n(1.3) * shake)
    aim = Vector((0.0, chase + 0.1 * (1 - swing) + 2.3 * swing**4, 0.62 + 0.12 * swing))
    q = (aim - camera.location).to_track_quat("-Z", "Y") @ Quaternion((0, 0, 1), n(0.7) * shake * 0.35)
    if last and last.dot(q) < 0:
        q.negate()
    camera.rotation_quaternion = last = q
    cam.dof.focus_distance = max(2.0, (Vector((0, chase, 0.6)) - camera.location).length - 1.6 * abs(math.cos(angle)))
    for path in ("location", "rotation_quaternion"):
        camera.keyframe_insert(path, frame=f)
    cam.dof.keyframe_insert("focus_distance", frame=f)
for action in bpy.data.actions:
    try:
        curves = [c for layer in action.layers for strip in layer.strips for bag in strip.channelbags for c in bag.fcurves]
    except AttributeError:
        curves = action.fcurves
    for c in curves:
        for k in c.keyframe_points:
            k.interpolation = "LINEAR"

# ---- Render
r = scene.render
r.engine = "CYCLES"
c = scene.cycles
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "OPTIX"
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == "OPTIX"
c.device = "GPU"
c.samples = SAMPLES
c.use_adaptive_sampling = True
c.adaptive_threshold = 0.02
c.use_denoising = True
c.denoiser = "OPENIMAGEDENOISE"
c.denoising_input_passes = "RGB"
c.denoising_quality = "HIGH"
c.denoising_use_gpu = True
c.max_bounces, c.volume_bounces, c.transparent_max_bounces = 6, 0, 96
c.sample_clamp_indirect = 2
c.sample_clamp_direct = 14
c.caustics_reflective = c.caustics_refractive = False
r.use_motion_blur = True
r.motion_blur_shutter = 0.5
r.use_persistent_data = True
r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = 0.55
# The lens: bright things bleed a little into what is around them.
comp = bpy.data.node_groups.new("lens", "CompositorNodeTree")
comp.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
layer, glare, done = (comp.nodes.new(k) for k in ("CompositorNodeRLayers", "CompositorNodeGlare", "NodeGroupOutput"))
for key, value in {"Type": "Bloom", "Quality": "High", "Threshold": 1.6, "Strength": 0.3, "Size": 0.62, "Maximum": 14.0, "Clamp": True}.items():
    glare.inputs[key].default_value = value
comp.links.new(layer.outputs["Image"], glare.inputs["Image"])
comp.links.new(glare.outputs["Image"], done.inputs[0])
scene.compositing_node_group = comp
r.image_settings.file_format = "PNG"
os.makedirs(OUT, exist_ok=True)
for f in range(FIRST, LAST + 1):
    path = os.path.join(OUT, f"{f:04d}.png")
    if os.path.exists(path):
        continue
    scene.frame_set(f)
    r.filepath = path
    bpy.ops.render.render(write_still=True)
    print("FRAME", f, flush=True)
