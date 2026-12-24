"""Still pictures of the machines for the "Ship a change" page, on clear backgrounds.

blender -b --factory-startup -P models/pictures.py -- <hdri> <out folder> <machine>...
"""
import importlib
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit

hdri, out, *names = sys.argv[sys.argv.index("--") + 1 :]
os.makedirs(out, exist_ok=True)
LENS = 85
for name in names:
    module = importlib.import_module(name)
    module.build()
    posed = getattr(module, "POSED", None)
    for key, turn in (posed or {}).items():
        e = bpy.data.objects[key]
        e.matrix_local = e.matrix_local @ turn
    bpy.context.view_layer.update()
    corners = [o.matrix_world @ Vector(c) for o in bpy.data.objects if o.type == "MESH" for c in o.bound_box]
    low, high = (Vector(f(c[i] for c in corners) for i in range(3)) for f in (min, max))
    middle, radius = (low + high) / 2, (high - low).length / 2
    away = Vector((0.5, 0.34, 1)).normalized() * radius / math.sin(math.atan(12 / LENS))
    kit.gpu().render.film_transparent = True
    kit.preview(os.path.join(os.path.abspath(out), name + ".png"), middle, middle + away, hdri, size=(960, 640), lens=LENS, samples=128)
    print("PICTURE", name, flush=True)
