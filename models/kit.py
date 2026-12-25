"""Small modelling kit for the rack's machines, used by Blender only.

Everything is written in the site's own coordinates: centimetres, x to the
right, y up, z towards the viewer. `finish` turns that into a compressed GLB
with shading baked into a second texture.
"""
import bpy, bmesh, math, os
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
MATERIALS = {
    # name: colour, roughness, metalness, clearcoat (for previews; the site has its own)
    "shell": ("#17181a", 0.5, 0.0, 0), "metal": ("#1c1d20", 0.42, 0.5, 0), "dark": ("#050506", 0.9, 0, 0),
    "chrome": ("#c9ccd0", 0.18, 1, 0), "steel": ("#a9adb2", 0.34, 1, 0), "alu": ("#b9bbbe", 0.38, 0.85, 0),
    "key": ("#aeb0b3", 0.5, 0.35, 0), "gold": ("#d3a94c", 0.28, 1, 0), "usb": ("#1446a8", 0.45, 0, 0),
    "ink": ("#d9dbde", 0.6, 0, 0), "inkdark": ("#26282c", 0.6, 0, 0), "white": ("#e6e4df", 0.42, 0, 0),
    "red": ("#b80f35", 0.4, 0, 0), "glass": ("#030304", 0.06, 0, 1), "back": ("#08090b", 0.1, 0.25, 1),
    "frame": ("#1a1b1e", 0.24, 0.75, 0), "pcb": ("#0d4a2a", 0.42, 0, 0.2), "pcbblack": ("#0c0d0f", 0.4, 0, 0.2),
    "chip": ("#111214", 0.55, 0, 0), "fan": ("#26282c", 0.42, 0, 0), "sleeve": ("#121315", 0.75, 0, 0),
    "wirered": ("#8d1420", 0.5, 0, 0), "wireyellow": ("#c49a1e", 0.5, 0, 0), "led": ("#0e2a16", 0.3, 0, 0), "ledoff": ("#2c3630", 0.25, 0, 0.5),
    "ledred": ("#3a0d0a", 0.3, 0, 0), "ledamber": ("#3a2509", 0.3, 0, 0), "sticker": ("#d9d9d4", 0.6, 0, 0),
    "orange": ("#d8481c", 0.5, 0, 0), "rubber": ("#0d0d0e", 0.85, 0, 0), "vga": ("#1d4fb5", 0.45, 0, 0),
}


def rgb(code):
    c = [int(code[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c] + [1]


def material(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    colour, rough, metal, coat = MATERIALS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = rgb(colour)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    return m


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _fonts.clear()
    _placed.clear()
    node("body")


_at = {"node": None}


def node(name, at=(0, 0, 0), parent=None):
    """Later parts belong to this node, so the site can move it on its own."""
    e = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(e)
    e.location = at
    if parent:
        e.parent = parent
    _at["node"] = e
    return e


def use(e):
    _at["node"] = e


def put(ob, mat, at=(0, 0, 0), rot=(0, 0, 0)):
    ob.data.materials.clear()
    ob.data.materials.append(material(mat))
    if ob.name not in bpy.context.collection.objects:
        bpy.context.collection.objects.link(ob)
    ob.parent = _at["node"]
    return place(ob, Matrix.Translation(at) @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X") @ Matrix.Rotation(rot[2], 4, "Z"))


def from_bm(bm, name="part", smooth=True):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    if smooth:
        soften(me)
    return bpy.data.objects.new(name, me)


def soften(me, limit=48):
    """Rounded edges blend, but a flat face stays perfectly flat right up to them."""
    me.shade_smooth()
    limit = math.cos(math.radians(limit))
    faces = me.polygons
    normals = [f.normal.copy() for f in faces]
    around, sides = {}, {}
    for f in faces:
        for v in f.vertices:
            around.setdefault(v, []).append(f.index)
        for k in f.edge_keys:
            sides.setdefault(k, []).append(f.index)
    region, area = [-1] * len(faces), []
    for start in range(len(faces)):
        if region[start] >= 0:
            continue
        region[start], stack, total = len(area), [start], 0
        while stack:
            i = stack.pop()
            total += faces[i].area
            for k in faces[i].edge_keys:
                for j in sides[k]:
                    if region[j] < 0 and normals[i].dot(normals[j]) > 0.99999:
                        region[j] = len(area)
                        stack.append(j)
        area.append(total)
    out = []
    for f in faces:
        for v in f.vertices:
            near = {region[j]: normals[j] for j in around[v] if normals[j].dot(normals[f.index]) > limit}
            big = max(area[r] for r in near)
            n = Vector()
            for r, d in near.items():
                if area[r] * 6 >= big:
                    n += d * area[r]
            out.append(n.normalized() if n.length > 0 else normals[f.index])
    me.normals_split_custom_set(out)


_placed = {}


def place(ob, m):
    """Blender only refreshes matrices later, so remember them here."""
    _placed[ob.name] = m
    ob.matrix_local = m
    return ob


def placed(ob):
    return _placed[ob.name]


def box(w, h, d, mat, at=(0, 0, 0), r=0.05, seg=2, rot=(0, 0, 0), only=None):
    """A block with rounded edges. `only` limits rounding to edges along an axis."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(w, h, d), verts=bm.verts)
    r = min(r, w / 2.05, h / 2.05, d / 2.05)
    if r > 0.004:
        edges = bm.edges[:]
        if only is not None:
            edges = [e for e in edges if abs((e.verts[0].co - e.verts[1].co).normalized()[only]) > 0.9]
        bmesh.ops.bevel(bm, geom=edges, offset=r, segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True)
    return put(from_bm(bm), mat, at, rot)


def slab(w, h, d, corner, edge, mat, at=(0, 0, 0), rot=(0, 0, 0), seg=8, eseg=3):
    """A flat block lying on x-z: big rounded corners, small rounded edges."""
    return plate(rrect(0, 0, w, d, corner, seg), [], h, mat, at, (rot[0] - math.pi / 2, rot[1], rot[2]), edge, eseg, centred=True)


def cyl(r, h, mat, at=(0, 0, 0), axis="z", seg=32, r2=None, edge=0.02):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    if edge:
        rim = [e for e in bm.edges if any(len(f.verts) > 4 for f in e.link_faces)]
        bmesh.ops.bevel(bm, geom=rim, offset=min(edge, h / 2.1, r / 3), segments=2, profile=0.5, affect="EDGES", clamp_overlap=True)
    return put(from_bm(bm), mat, at, {"z": (0, 0, 0), "y": (-math.pi / 2, 0, 0), "x": (0, math.pi / 2, 0)}[axis])


def rename(ob, name):
    _placed[name] = _placed.pop(ob.name)
    ob.name = name


# ---- Flat outlines
def rrect(x, y, w, h, r, seg=4):
    r = min(r, w / 2 - 1e-4, h / 2 - 1e-4)
    if r <= 0:
        return [(x - w / 2, y - h / 2), (x + w / 2, y - h / 2), (x + w / 2, y + h / 2), (x - w / 2, y + h / 2)]
    out = []
    for cx, cy, a in ((1, -1, -90), (1, 1, 0), (-1, 1, 90), (-1, -1, 180)):
        for i in range(seg + 1):
            t = math.radians(a + 90 * i / seg)
            out.append((x + cx * (w / 2 - r) + math.cos(t) * r, y + cy * (h / 2 - r) + math.sin(t) * r))
    return out


def disc(x, y, r, seg=24, turn=0):
    return [(x + math.cos(turn + i / seg * math.tau) * r, y + math.sin(turn + i / seg * math.tau) * r) for i in range(seg)]


def plate(outline, holes, t, mat, at=(0, 0, 0), rot=(0, 0, 0), edge=0.02, eseg=1, centred=False):
    """A sheet facing +z with real openings and softened edges. Its front is at z = 0."""
    cu = bpy.data.curves.new("plate", "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    for ring in [outline, *holes]:
        s = cu.splines.new("POLY")
        s.points.add(len(ring) - 1)
        for p, (x, y) in zip(s.points, ring):
            p.co = (x, y, 0, 1)
        s.use_cyclic_u = True
    edge = min(edge, t / 2.05)
    cu.extrude = t / 2 - edge
    cu.bevel_depth = edge
    cu.bevel_resolution = eseg - 1
    cu.offset = -edge
    ob = bpy.data.objects.new("plate", cu)
    bpy.context.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if not centred:
        bmesh.ops.translate(bm, vec=(0, 0, -t / 2), verts=bm.verts)
    return put(from_bm(bm), mat, at, rot)


def tube(points, r, mat, seg=10, smooth=10, closed=False):
    cu = bpy.data.curves.new("tube", "CURVE")
    cu.dimensions = "3D"
    s = cu.splines.new("NURBS" if len(points) > 2 else "POLY")
    s.points.add(len(points) - 1)
    for p, c in zip(s.points, points):
        p.co = (*c, 1)
    if s.type == "NURBS":
        s.order_u = min(4, len(points))
        s.use_endpoint_u = not closed
    s.use_cyclic_u = closed
    s.resolution_u = smooth
    cu.bevel_depth = r
    cu.bevel_resolution = max(0, seg // 2 - 2)
    cu.use_fill_caps = True
    ob = bpy.data.objects.new("tube", cu)
    bpy.context.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob)
    me.shade_smooth()
    return put(bpy.data.objects.new("tube", me), mat)


def loft(rings, mat, at=(0, 0, 0), rot=(0, 0, 0)):
    """Skins closed outlines stacked upwards: [(outline on x-z, height), ...]."""
    bm = bmesh.new()
    rows = [[bm.verts.new((x, h, -y)) for x, y in ring] for ring, h in rings]
    for a, b in zip(rows, rows[1:]):
        for i in range(len(a)):
            j = (i + 1) % len(a)
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(rows[0][::-1])
    bm.faces.new(rows[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return put(from_bm(bm), mat, at, rot)


def blades(count, r0, r1, depth, mat, sweep=0.5, twist=0.62, thick=0.11):
    """Curved fan blades around z."""
    bm = bmesh.new()
    for b in range(count):
        turn = b / count * math.tau
        sheets = []
        for side in (0.5, -0.5):
            grid = []
            for i in range(9):
                u = i / 8
                r = r0 + (r1 - r0) * u
                chord = (0.95 + 0.35 * math.sin(u * math.pi * 0.75)) * math.tau / count * 0.92
                line = []
                for k in range(8):
                    v = k / 7 - 0.5
                    a = turn + sweep * u * u + v * chord
                    z = -v * depth * (1 - 0.25 * u) + 0.35 * depth * (0.25 - v * v) * twist
                    line.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r, z + side * thick * (1 - 1.6 * abs(v) ** 2))))
                grid.append(line)
            sheets.append(grid)
        for s, grid in enumerate(sheets):
            for i in range(8):
                for k in range(7):
                    q = (grid[i][k], grid[i][k + 1], grid[i + 1][k + 1], grid[i + 1][k])
                    bm.faces.new(q if s else q[::-1])
        top, low = sheets
        rim = [(i, 0) for i in range(9)] + [(8, k) for k in range(1, 8)] + [(i, 7) for i in range(7, -1, -1)] + [(0, k) for k in range(6, 0, -1)]
        for (i, k), (j, l) in zip(rim, rim[1:] + rim[:1]):
            bm.faces.new((top[i][k], top[j][l], low[j][l], low[i][k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return put(from_bm(bm), mat)


_fonts = {}


def text(words, size, mat, at, rot=(0, 0, 0), font="arial", align="CENTER", depth=0.004, shear=0, detail=2):
    """Real printed lettering, so it stays sharp however close you look."""
    if font not in _fonts:
        _fonts[font] = bpy.data.fonts.load(f"C:/Windows/Fonts/{font}.ttf")
    cu = bpy.data.curves.new("text", "FONT")
    cu.body = words
    cu.font = _fonts[font]
    cu.size = size
    cu.align_x = align
    cu.align_y = "CENTER"
    cu.extrude = depth
    cu.shear = shear
    cu.resolution_u = detail
    ob = bpy.data.objects.new("text", cu)
    bpy.context.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob)
    return put(bpy.data.objects.new("text", me), mat, at, rot)


def badge(r, at, rot=(0, 0, 0), ring="chrome", letters="shell"):
    """The round maker's badge."""
    m = Matrix.Translation(at) @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X") @ Matrix.Rotation(rot[2], 4, "Z")
    a = plate(disc(0, 0, r, 64), [], 0.05, ring, edge=0.018, eseg=3)
    b = text("hp", r * 1.62, letters, (0, 0, 0), font="ariali", shear=0.12, detail=5)
    place(a, m)
    place(b, m @ Matrix.Translation((-r * 0.03, r * 0.04, 0.003)))


# ---- Connectors. Each returns the opening its panel needs; the panel is at z = 0.
class Panel:
    """Places connectors on a face that looks along +z, then cuts the sheet."""

    def __init__(self, face=None):
        self.holes, self.kept, self.face = [], [], face or Matrix()

    def _keep(self, *obs):
        for o in obs:
            place(o, self.face @ placed(o))
            self.kept.append(o)

    def usb(self, x, y, colour="usb", w=1.31, h=0.57, up=False):
        rot = (0, 0, math.pi / 2) if up else (0, 0, 0)
        W, HH = (h, w) if up else (w, h)
        self.holes.append(rrect(x, y, W + 0.05, HH + 0.05, 0.05))
        self._keep(
            plate(rrect(0, 0, w, h, 0.05), [rrect(0, 0, w - 0.09, h - 0.09, 0.03)], 1.0, "steel", (x, y, 0.03), rot, 0.012),
            box(w - 0.16, 0.2, 0.8, colour, (x + (0 if not up else -0.1), y + (0.1 if not up else 0), -0.47), 0.02, 1, rot),
            box(w, h, 0.05, "dark", (x, y, -0.97), 0, rot=rot),
            *[
                box(0.1, 0.012, 0.6, "gold", (x + (i - 1.5) * 0.25, y - 0.006, -0.42), 0)
                for i in range(4 if not up else 0)
            ],
        )

    def usbc(self, x, y):
        self.holes.append(rrect(x, y, 0.94, 0.36, 0.18, 8))
        self._keep(
            plate(rrect(0, 0, 0.9, 0.32, 0.16, 8), [rrect(0, 0, 0.83, 0.25, 0.125, 8)], 0.7, "steel", (x, y, 0.02), edge=0.01),
            box(0.62, 0.07, 0.55, "chip", (x, y, -0.33), 0.02, 1), box(0.9, 0.32, 0.04, "dark", (x, y, -0.68), 0))

    def jack(self, x, y, r=0.18):
        self.holes.append(disc(x, y, r + 0.075, 24))
        self._keep(plate(disc(0, 0, r + 0.065, 24), [disc(0, 0, r, 24)], 0.7, "rubber", (x, y, 0.015), edge=0.02, eseg=2),
                   cyl(r + 0.05, 0.04, "dark", (x, y, -0.66), edge=0), cyl(0.03, 0.3, "gold", (x + r * 0.7, y, -0.4), "z", 8, edge=0))

    def rj45(self, x, y, name, left="ledoff", right="ledoff", w=1.5, h=1.28, shell="chip"):
        """A network socket with its two small lights in the corners."""
        iw, ih = 1.17, 0.78
        self.holes.append(rrect(x, y, w + 0.02, h + 0.02, 0.04))
        opening = [(-iw / 2, -h / 2 + 0.13), (iw / 2, -h / 2 + 0.13), (iw / 2, -h / 2 + 0.13 + ih), (0.33, -h / 2 + 0.13 + ih),
                   (0.33, -h / 2 + 0.29 + ih), (0.17, -h / 2 + 0.29 + ih), (0.17, -h / 2 + 0.4 + ih), (-0.17, -h / 2 + 0.4 + ih),
                   (-0.17, -h / 2 + 0.29 + ih), (-0.33, -h / 2 + 0.29 + ih), (-0.33, -h / 2 + 0.13 + ih), (-iw / 2, -h / 2 + 0.13 + ih)]
        self._keep(plate(rrect(0, 0, w, h, 0.04), [opening], 1.35, shell, (x, y, 0.035), edge=0.014),
                   box(w, h, 0.05, "dark", (x, y, -1.3), 0))
        for i in range(8):
            wire = box(0.045, 0.03, 0.75, "gold", (x + (i - 3.5) * 0.102, y - h / 2 + 0.36, -0.62), 0, rot=(math.radians(-24), 0, 0))
            self._keep(wire)
        for side, tone in ((-1, left), (1, right)):
            lamp = box(0.2, 0.11, 0.06, tone, (x + side * (w / 2 - 0.16), y + h / 2 - 0.12, 0.045), 0.025, 2)
            self._keep(lamp)
            rename(lamp, f"led_{name}_{'l' if side < 0 else 'r'}")

    def hdmi(self, x, y):
        w, h = 1.5, 0.56
        o = lambda g: [(-w / 2 + g, h / 2 - g), (-w / 2 + g, -0.02), (-w / 2 + 0.22 + g * 0.6, -h / 2 + g), (w / 2 - 0.22 - g * 0.6, -h / 2 + g), (w / 2 - g, -0.02), (w / 2 - g, h / 2 - g)]
        self.holes.append(rrect(x, y, w + 0.06, h + 0.06, 0.05))
        self._keep(plate(o(0), [o(0.05)], 0.9, "steel", (x, y, 0.03), edge=0.012),
                   box(1.1, 0.14, 0.7, "chip", (x, y + 0.03, -0.45), 0.02, 1), box(w, h, 0.04, "dark", (x, y, -0.9), 0))

    def dp(self, x, y):
        w, h = 1.62, 0.52
        o = lambda g: [(-w / 2 + g, h / 2 - g), (-w / 2 + g, -h / 2 + 0.18), (-w / 2 + 0.18 + g * 0.6, -h / 2 + g), (w / 2 - g, -h / 2 + g), (w / 2 - g, h / 2 - g)]
        self.holes.append(rrect(x, y, w + 0.06, h + 0.06, 0.05))
        self._keep(plate(o(0), [o(0.05)], 0.9, "steel", (x, y, 0.03), edge=0.012),
                   box(1.2, 0.12, 0.7, "chip", (x, y + 0.05, -0.45), 0.02, 1), box(w, h, 0.04, "dark", (x, y, -0.9), 0))

    def vga(self, x, y):
        self._keep(plate(rrect(0, 0, 3.0, 1.05, 0.25), [], 0.08, "steel", (x, y, 0.07), edge=0.02),
                   plate(rrect(0, 0, 1.75, 0.82, 0.24), [], 0.3, "vga", (x, y, 0.34), edge=0.03),
                   *[cyl(0.045, 0.02, "dark", (x + (i % 5 - 2) * 0.28 + (i // 5 % 2) * 0.12 - 0.06, y + (1 - i // 5) * 0.22, 0.345), seg=8, edge=0) for i in range(15)],
                   *[cyl(0.2, 0.4, "steel", (x + s * 1.24, y, 0.25), seg=6) for s in (-1, 1)])

    def dc(self, x, y, r=0.38):
        self.holes.append(disc(x, y, r + 0.12, 32))
        self._keep(plate(disc(0, 0, r + 0.11, 32), [disc(0, 0, r, 32)], 0.9, "rubber", (x, y, 0.03), edge=0.02),
                   cyl(0.07, 0.8, "steel", (x, y, -0.45), seg=12), cyl(r + 0.05, 0.04, "dark", (x, y, -0.86), edge=0))


def screw(x, y, z, face=(0, 0, 0), r=0.2, mat="chip"):
    m = Matrix.Translation((x, y, z)) @ Matrix.Rotation(face[1], 4, "Y") @ Matrix.Rotation(face[0], 4, "X")
    head = cyl(r, 0.07, mat, seg=20, edge=0.03)
    a, b = box(r * 1.2, r * 0.24, 0.03, "dark", r=0), box(r * 0.24, r * 1.2, 0.03, "dark", r=0)
    turn = Matrix.Rotation(x * 7.1 + y * 3.3 + z, 4, "Z")
    place(head, m)
    for s in (a, b):
        place(s, m @ turn @ Matrix.Translation((0, 0, 0.028)))


# ---- Baking and export
def _select(obs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]


def gpu():
    p = bpy.context.preferences.addons["cycles"].preferences
    p.compute_device_type = "OPTIX"
    p.get_devices()
    for d in p.devices:
        d.use = d.type == "OPTIX"
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "GPU"
    return s


def finish(name, size=2048, posed=None, samples=96, reach=6, simplify=None):
    """Joins parts, bakes how much light reaches every point, and writes the GLB."""
    scene = gpu()
    lamps = [o for o in bpy.data.objects if o.name.startswith("led_")]
    nodes = [o for o in bpy.data.objects if o.type == "EMPTY"]
    joined = []
    for n in nodes:
        parts = [o for o in bpy.data.objects if o.type == "MESH" and o.parent == n and o not in lamps]
        if not parts:
            continue
        _select(parts)
        bpy.ops.object.join()
        ob = bpy.context.view_layer.objects.active
        ob.name = ob.data.name = f"{n.name}_mesh"
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        ob.data.uv_layers.new(name="shade") if not ob.data.uv_layers else None
        joined.append(ob)
    # The site puts parts where they belong when the machine is shown off; bake it that way.
    undo = {}
    for key, turn in (posed or {}).items():
        e = bpy.data.objects[key]
        undo[key] = e.matrix_local.copy()
        e.matrix_local = e.matrix_local @ turn
    _select(joined)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0006, area_weight=0.2, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=0.0012, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    img = bpy.data.images.new(f"{name}_shade", size, size, float_buffer=False)
    img.colorspace_settings.name = "Non-Color"
    added = []
    for m in bpy.data.materials:
        if not m.use_nodes:
            continue
        t = m.node_tree.nodes.new("ShaderNodeTexImage")
        t.image = img
        m.node_tree.nodes.active = t
        added.append((m, t))
    scene.world = bpy.data.worlds.new("w")
    scene.world.light_settings.distance = reach
    scene.cycles.samples = samples
    scene.render.bake.margin = 6
    scene.render.bake.use_clear = True
    first = True
    for ob in joined:
        _select([ob])
        scene.render.bake.use_clear = first
        bpy.ops.object.bake(type="AO")
        first = False
    for m, t in added:
        m.node_tree.nodes.remove(t)
    out = os.environ["MODELS_OUT"]
    img.filepath_raw = os.path.join(out, f"{name}.png")
    img.file_format = "PNG"
    img.save()
    for key, m in undo.items():
        bpy.data.objects[key].matrix_local = m
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(out, f"{name}.glb"), export_format="GLB", export_yup=False, export_apply=True,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
        export_draco_position_quantization=14, export_draco_normal_quantization=9, export_draco_texcoord_quantization=12,
        export_materials="EXPORT", export_image_format="NONE", export_animations=False, export_extras=True)
    tris = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for p in o.data.polygons)
    print("DONE", name, tris, "triangles", os.path.getsize(os.path.join(out, f"{name}.glb")) // 1024, "KB")


def preview(path, look=(0, 0, 0), eye=(20, 14, 40), hdri=None, size=(1400, 900), lens=70, samples=96, posed=None):
    scene = gpu()
    for key, turn in (posed or {}).items():
        e = bpy.data.objects[key]
        e.matrix_local = e.matrix_local @ turn
    w = bpy.data.worlds.new("studio")
    scene.world = w
    w.use_nodes = True
    n = w.node_tree
    env = n.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(hdri)
    turn = n.nodes.new("ShaderNodeMapping")
    turn.inputs["Rotation"].default_value = (-math.pi / 2, 0, math.radians(200))
    co = n.nodes.new("ShaderNodeTexCoord")
    n.links.new(co.outputs["Generated"], turn.inputs["Vector"])
    n.links.new(turn.outputs["Vector"], env.inputs["Vector"])
    bg = next(x for x in n.nodes if x.type == "BACKGROUND")
    n.links.new(env.outputs["Color"], bg.inputs["Color"])
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    cam.data.lens = lens
    e, l = Vector(eye), Vector(look)
    z = (e - l).normalized()
    x = Vector((0, 1, 0)).cross(z).normalized()
    y = z.cross(x)
    cam.matrix_world = Matrix((( x.x, y.x, z.x, e.x), (x.y, y.y, z.y, e.y), (x.z, y.z, z.z, e.z), (0, 0, 0, 1)))
    scene.camera = cam
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.view_settings.view_transform = "AgX"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
