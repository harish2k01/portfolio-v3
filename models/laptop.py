"""HP Pavilion 15: silver all over, number pad, big hinge."""
from kit import *

POSED = {"lid": Matrix.Rotation(-1.92, 4, "X")}
UP = (-math.pi / 2, 0, 0)
X0, W, D = -2, 35, 23.5
Z = -11.5


def build():
    reset()
    base = lambda w, d, r: rrect(X0, -Z, w, d, r, 8)
    gap = 9.4  # the straight piece of each side that carries the connectors
    zc = -16.3
    ring = base(W, D, 1.1)
    # Deck, with the keyboard sunk into it.
    keys_z, keys_d = -13.45, 10.9
    well = rrect(X0, -keys_z, 33.5, keys_d, 0.35, 5)
    pad = rrect(X0 - 3.2, 4.05, 11.4, 6.3, 0.25, 5)
    plate(ring, [well, pad], 0.2, "alu", (0, 0.42, 0), UP, 0.06, 3)
    box(33.7, 0.05, keys_d + 0.2, "alu", (X0, 0.27, keys_z), 0)
    plate(rrect(X0 - 3.2, 4.05, 11.3, 6.2, 0.2, 5), [], 0.1, "alu", (0, 0.41, 0), UP, 0.02, 2)
    # Sides: a band with real sockets let into both flanks.
    band = plate(ring, [rrect(X0, -Z, W - 0.4, D - 0.4, 0.95, 8)], 0.42, "alu", (0, 0.21, 0), UP, 0.012)
    cut(band, [(X0 + s * W / 2, 0, zc, 0.8, 2, gap) for s in (-1, 1)])
    left = Panel(Matrix.Translation((X0 - W / 2, 0, zc)) @ Matrix.Rotation(-math.pi / 2, 4, "Y"))
    left.hdmi(-3.4, 0.0)
    left.holes.append(rrect(-0.9, 0, 1.36, 0.4, 0.03))
    left._keep(plate(rrect(0, 0, 1.34, 0.38, 0.03), [rrect(0, -0.02, 1.16, 0.28, 0.02)], 0.8, "chip", (-0.9, 0, 0.01), edge=0.01), box(1.3, 0.36, 0.05, "dark", (-0.9, 0, -0.8), 0))
    for i in range(8):
        left._keep(box(0.05, 0.03, 0.6, "gold", (-0.9 + (i - 3.5) * 0.11, 0.08, -0.4), 0))
    left.usbc(1.35, 0)
    left.jack(3.6, 0, 0.15)
    right = Panel(Matrix.Translation((X0 + W / 2, 0, zc)) @ Matrix.Rotation(math.pi / 2, 4, "Y"))
    right.dc(3.4, 0, 0.13)
    right.usb(1.3, 0, "chip", h=0.38)
    right.usb(-0.7, 0, "chip", h=0.38)
    for p in (left, right):
        place(plate(rrect(0, 0, gap, 0.418, 0.001), [[(x, max(-0.2, min(0.2, y))) for x, y in h] for h in p.holes], 0.2, "alu", edge=0.004), p.face)
    for name, z, tone in (("led_disk", -10.9, "led"), ("led_charge", -10.4, "led")):
        lamp = box(0.05, 0.07, 0.2, tone, (X0 - W / 2 - 0.005, 0, z), 0.02)
        rename(lamp, name)
    front = box(1.1, 0.05, 0.04, "led", (X0 + 13.4, -0.02, 0.255), 0.015)
    rename(front, "led_work")
    # Underside, tucked in a little.
    loft([(base(W - 1.4, D - 1.6, 1.0), -0.62), (base(W - 0.5, D - 0.6, 1.1), -0.42), (base(W - 0.05, D - 0.05, 1.1), -0.2)], "alu")
    for sx in (-14, 14):
        for z in (-20, -3):
            box(3.2, 0.12, 0.7, "rubber", (X0 + sx, -0.66, z), 0.05)
    plate(rrect(X0, -15, 20, 5, 0.2), [rrect(X0 - 9 + i * 0.6, -15, 0.3, 4.2, 0.14, 2) for i in range(31)], 0.05, "chip", (0, -0.63, 0), (math.pi / 2, 0, 0), 0.01)
    # Keys.
    pitch, small = 1.8, 1.53
    x0, z0 = X0 - 16.6, keys_z - keys_d / 2 + 0.12
    rows = [
        (1.02, [("esc", 1), *[(f"f{i}", 1) for i in range(1, 13)], ("prt sc", 1), ("delete", 1)], ["home", "pg up", "pg dn", "end"]),
        (pitch, [*[(c, 1) for c in "`1234567890-="], ("backspace", 2)], ["num lk", "/", "*", "-"]),
        (pitch, [("tab", 1.5), *[(c, 1) for c in "QWERTYUIOP[]"], ("\\", 1.5)], ["7", "8", "9", "+"]),
        (pitch, [("caps lock", 1.75), *[(c, 1) for c in "ASDFGHJKL;'"], ("enter", 2.25)], ["4", "5", "6", None]),
        (pitch, [("shift", 2.25), *[(c, 1) for c in "ZXCVBNM,./"], ("shift", 2.75)], ["1", "2", "3", "enter"]),
        (pitch, [("ctrl", 1.25), ("fn", 1), ("", 1), ("alt", 1), ("", 5.75), ("alt", 1), ("ctrl", 1), ("<", 1), ("^v", 1), (">", 1)], ["0", None, ".", None]),
    ]

    def key(cx, cz, w, d, legend):
        gap2 = 0.24
        loft([(rrect(0, 0, w - gap2, d - gap2, 0.14, 3), 0), (rrect(0, 0, w - gap2, d - gap2, 0.14, 3), 0.1), (rrect(0, 0, w - gap2 - 0.05, d - gap2 - 0.05, 0.12, 3), 0.135)], "key", (cx, 0.33, cz))
        if not legend:
            return
        if legend == "win":
            return
        big = len(legend) == 1
        text(legend, 0.58 if big else 0.35, "inkdark", (cx - (w - gap2) / 2 + (0.42 if big else 0.16), 0.4665, cz + (-0.02 if big else 0.12)), UP, "segoeui", "CENTER" if big else "LEFT", 0.001)

    z = z0
    for depth, main, side in rows:
        x = x0
        cz = z + depth / 2
        for legend, units in main:
            w = units * pitch
            if legend == "^v":
                key(x + w / 2, cz - depth / 4 + 0.05, w, depth / 2 + 0.1, ""), key(x + w / 2, cz + depth / 4 - 0.05, w, depth / 2 + 0.1, "")
            else:
                key(x + w / 2, cz, w, depth, legend)
            if legend == "" and units == 1:
                for a in (-0.1, 0.1):
                    for b in (-0.1, 0.1):
                        box(0.17, 0.004, 0.17, "inkdark", (x + w / 2 + a, 0.466, cz + b), 0)
            x += w
        for i, legend in enumerate(side):
            if legend is None:
                continue
            tall = legend in ("+", "enter")
            wide = legend == "0"
            w = small * (2 if wide else 1)
            key(x + 0.12 + i * small + w / 2, cz + (pitch / 2 if tall else 0), w, depth * (2 if tall else 1), legend)
        z += depth
    # Speaker holes in a pattern of triangles.
    bm = bmesh.new()
    for i in range(150):
        for j in range(9):
            x = -16.4 + i * 0.22 + (j % 2) * 0.11
            tri = (x / 2.4) % 1
            if abs(tri - 0.5) * 2 * 9 > (j if int(x // 2.4) % 2 else 8 - j) + 1.6:
                continue
            m = Matrix.Translation((X0 + x, 0.4215, -21.65 + j * 0.2)) @ Matrix.Rotation(-math.pi / 2, 4, "X")
            bmesh.ops.create_circle(bm, cap_ends=True, segments=7, radius=0.055, matrix=m)
    put(from_bm(bm, smooth=False), "dark")
    # Stickers on the palm rest.
    plate(rrect(0, 0, 1.9, 2.5, 0.12), [], 0.012, "chip", (X0 + 14.6, 0.432, -2.6), UP, 0.003)
    plate(rrect(0, 0, 1.6, 0.62, 0.04), [], 0.004, "orange", (X0 + 14.6, 0.436, -3.2), UP, 0.001)
    text("RYZEN", 0.42, "ink", (X0 + 14.6, 0.437, -2.4), UP, "arialbd", depth=0.001)
    text("5", 0.6, "ink", (X0 + 14.6, 0.437, -1.85), UP, "arialbd", depth=0.001)
    # Lid. It turns on its own node.
    hinge = node("lid", (X0, 0.52, -22.55))
    LD = 22.6
    lid = lambda w, d, r: rrect(0, -LD / 2 - 0.02, w, d, r, 8)
    loft([(lid(W - 0.1, LD, 0.9), -0.03), (lid(W, LD + 0.1, 0.95), 0.1), (lid(W, LD + 0.1, 0.95), 0.3), (lid(W - 0.2, LD - 0.1, 0.9), 0.42), (lid(W - 0.6, LD - 0.5, 0.8), 0.47)], "alu")
    plate(rrect(0, LD / 2 + 0.02, W - 0.5, LD - 0.4, 0.7, 8), [rrect(0, 12.7, 34, 19.1, 0.05)], 0.07, "shell", (0, -0.095, 0), (math.pi / 2, 0, 0), 0.02, 2)
    box(34.2, 0.02, 19.3, "glass", (0, -0.035, 12.7), 0)
    cyl(0.09, 0.02, "glass", (0, -0.096, LD - 0.42), "y", 20)
    cyl(0.03, 0.02, "steel", (0.4, -0.096, LD - 0.42), "y", 12)
    badge(0.62, (0, -0.096, 1.75), (math.pi / 2, 0, 0))
    badge(1.55, (0, 0.47, LD / 2), (-math.pi / 2, math.pi, 0))
    cyl(0.32, 30.5, "alu", (0, -0.08, 0.1), "x", 28, edge=0.03)
    for s in (-1, 1):
        cyl(0.34, 1.6, "chip", (s * 13.4, -0.08, 0.1), "x", 28)


def cut(ob, boxes):
    """Removes faces of `ob` that fall inside any of the boxes, after splitting along them."""
    bm = bmesh.new()
    me = ob.data
    bm.from_mesh(me)
    m = placed(ob)
    inv = m.inverted()
    for x, y, z, w, h, d in boxes:
        for s in (-1, 1):
            co, no = inv @ Vector((x, y, z + s * d / 2)), inv.to_3x3() @ Vector((0, 0, 1))
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
        gone = [f for f in bm.faces if all(abs(a - b) < c / 2 + 1e-4 for a, b, c in zip(m @ f.calc_center_median(), (x, y, z), (w, h, d)))]
        bmesh.ops.delete(bm, geom=gone, context="FACES")
    bm.to_mesh(me)
    bm.free()
    soften(me)
