"""Raspberry Pi 3 in the red and white official case."""
from kit import *

UP = (-math.pi / 2, 0, 0)
POSED = {"lid": Matrix.Translation((0, 2.6, 0))}
SIZE = 2048


def build():
    reset()
    W, D = 7.1, 9.6
    shape = lambda w, d, r=0.74: rrect(0, 0, w, d, r, 10)
    # Red tray: rounded underneath, walls with openings for the sockets.
    loft([(shape(W - 1.0, D - 1.0, 0.5), 0), (shape(W - 0.35, D - 0.35, 0.68), 0.1), (shape(W - 0.08, D - 0.08), 0.32), (shape(W, D), 0.45)], "red")
    wall = plate(shape(W, D), [shape(W - 0.36, D - 0.36, 0.6)], 2.2, "red", (0, 2.64, 0), UP, 0.02, 2)
    trim(wall, W, D)
    front = Panel(Matrix.Translation((0, 1.38, D / 2 - 0.01)))
    front.holes += [rrect(-1.82, 0, 1.64, 1.42, 0.05), rrect(0.1, 0.12, 1.46, 1.62, 0.05), rrect(1.98, 0.12, 1.46, 1.62, 0.05)]
    plate(rrect(0, 0, W - 1.5, 2.18, 0.001), front.holes, 0.18, "red", (0, 1.54, D / 2), edge=0.03, eseg=2)
    # White side panels.
    left = [rrect(-3.0, -0.52, 0.95, 0.42, 0.12), rrect(-0.6, -0.3, 1.75, 0.72, 0.16), disc(1.55, -0.34, 0.4, 28)]
    for s, holes in ((-1, left), (1, [])):
        plate(rrect(0, 0, D - 1.9, 2.2, 0.06), holes, 0.2, "white", (s * (W / 2 + 0.03), 1.54, 0), (0, s * math.pi / 2, 0), 0.05, 3)
    plate(rrect(0, 0, 1.6, 0.3, 0.05), [], 0.05, "dark", (0, 0.62, -D / 2 - 0.005), (0, math.pi, 0), 0.01)
    # The memory card, and beside it the power and activity lights.
    box(1.1, 0.1, 0.5, "chip", (0, 0.62, -D / 2 - 0.12), 0.03)
    for x, n, tone in ((-1.35, "led_card_pwr", "ledred"), (-1.85, "led_card_act", "led")):
        cyl(0.17, 0.05, "dark", (x, 0.66, -D / 2 - 0.005), "z", 24, edge=0.01)
        rename(cyl(0.115, 0.07, tone, (x, 0.66, -D / 2 - 0.02), "z", 24, edge=0.02), n)
    # Red upper frame, left when the white lid lifts.
    plate(shape(W - 0.06, D - 0.06, 0.72), [rrect(0, 0.55, W - 1.7, D - 3.3, 0.5, 8)], 0.16, "red", (0, 2.78, 0), UP, 0.05, 3)
    # The board.
    top = 0.86
    holes = [disc(sx * 2.45, y, 0.14, 16) for sx in (-1, 1) for y in (-1.65, 4.05)]
    plate(rrect(0, 0, 5.6, 8.5, 0.3, 5), holes, 0.14, "pcb", (0, top, 0.25), UP, 0.012)
    b = Panel(Matrix.Translation((0, 0, D / 2 + 0.03)))
    def can(x, w, h, d, mat="steel"):
        box(w, h, d, mat, (x, top + h / 2, D / 2 - 0.05 - d / 2), 0.04)
    # Sockets stand on the board and look out of the front wall.
    for x in (0.1, 1.98):
        plate(rrect(0, 0, 1.4, 1.56, 0.05), [rrect(0, 0.4, 1.24, 0.56, 0.02), rrect(0, -0.36, 1.24, 0.56, 0.02)], 0.6, "steel", (x, top + 0.8, D / 2 + 0.06), edge=0.02)
        box(1.4, 1.56, 1.1, "steel", (x, top + 0.8, D / 2 - 1.2), 0.03)
        for dy in (0.4, -0.36):
            box(1.05, 0.17, 0.62, "chip", (x, top + 0.8 + dy + 0.08, D / 2 - 0.3), 0.01, 1)
            box(1.3, 0.6, 0.02, "dark", (x, top + 0.8 + dy, D / 2 - 0.62), 0)
            for i in range(4):
                box(0.09, 0.012, 0.5, "gold", (x + (i - 1.5) * 0.24, top + 0.8 + dy - 0.012, D / 2 - 0.28), 0)
    b.rj45(-1.82, top + 0.68, "eth", "led", "ledamber", w=1.58, h=1.36, shell="steel")
    box(1.58, 1.36, 1.0, "steel", (-1.82, top + 0.68, D / 2 - 1.75), 0.03)
    chips = [(-0.35, -1.55, 1.4, 0.13, ["BROADCOM", "BCM2837", "2015"]), (0.35, 1.25, 0.9, 0.09, ["SMSC", "LAN9514"]), (-1.7, -3.1, 0.55, 0.09, []), (1.0, -3.3, 0.62, 0.09, [])]
    for x, z, w, h, words in chips:
        box(w, h, w, "chip", (x, top + h / 2, z), 0.02, 2)
        cyl(0.04, 0.003, "dark", (x - w * 0.38, top + h + 0.001, z + w * 0.38), "y", 12, edge=0)
        for i, t in enumerate(words):
            text(t, w * 0.15, "ink", (x, top + h + 0.001, z + (i - 0.8) * w * 0.2), UP, "arial", depth=0.0005)
    box(0.62, 0.11, 0.62, "steel", (1.4, top + 0.055, -3.0 + 0.7), 0.02)
    # Pins along one side.
    box(0.5, 0.25, 5.1, "chip", (2.42, top + 0.125, -1.25), 0.02, 1)
    for i in range(20):
        for dx in (-0.127, 0.127):
            box(0.064, 0.86, 0.064, "gold", (2.42 + dx, top + 0.43, -1.25 + (i - 9.5) * 0.254), 0.015, 1)
    # Ribbon connectors, picture and sound sockets, power in.
    for x, z, along in ((0.2, -3.62, "x"), (-0.7, 0.55, "x")):
        box(2.2, 0.5, 0.26, "chip", (x, top + 0.25, z), 0.02, 1)
        box(2.3, 0.14, 0.3, "ink", (x, top + 0.55, z), 0.02, 1)
    side = Panel(Matrix.Translation((-W / 2 + 0.35, top, 0)) @ Matrix.Rotation(-math.pi / 2, 4, "Y"))
    side.hdmi(-0.6, 0.38)
    box(1.1, 0.6, 1.5, "steel", (-2.35, top + 0.3, -0.6), 0.03)
    side.jack(1.55, 0.34, 0.17)
    box(1.2, 0.62, 0.7, "chip", (-2.3, top + 0.31, 1.55), 0.03)
    box(0.55, 0.28, 0.75, "steel", (-2.62, top + 0.14, -3.0), 0.05)
    for x, z in ((-1.55, -3.55), (-1.2, 2.1), (2.0, 2.2)):
        cyl(0.22, 0.5, "steel", (x, top + 0.25, z), "y", 28, edge=0.03)
        cyl(0.225, 0.08, "chip", (x, top + 0.05, z), "y", 28, edge=0)
    seed = 7
    for i in range(130):
        seed = seed * 48271 % 2147483647
        a = seed / 2147483647
        seed = seed * 48271 % 2147483647
        c = seed / 2147483647
        x, z = -2.55 + a * 4.6, -3.8 + c * 6.0
        if any(abs(x - q[0]) < q[2] / 2 + 0.12 and abs(z - q[1]) < q[2] / 2 + 0.12 for q in chips) or x < -1.75 and abs(z + 0.6) < 0.9:
            continue
        w, d = (0.17, 0.09) if i % 2 else (0.09, 0.17)
        tone = ["key", "chip", "gold", "chip"][i % 4]
        box(w, 0.06, d, "steel", (x, top + 0.03, z), 0)
        box(w * (0.6 if w > d else 1.02), 0.066, d * (1.02 if w > d else 0.6), tone, (x, top + 0.034, z), 0)
    text("Raspberry Pi 3 Model B V1.2", 0.2, "ink", (1.75, top + 0.001, -0.9), (-math.pi / 2, -math.pi / 2, 0), "arialbd", depth=0.0005)
    text("\u00a9 Raspberry Pi 2015", 0.15, "ink", (1.45, top + 0.001, -0.9), (-math.pi / 2, -math.pi / 2, 0), "arial", depth=0.0005)
    for i, (n, tone) in enumerate((("led_pwr", "ledred"), ("led_act", "led"))):
        rename(box(0.16, 0.08, 0.1, tone, (-2.55, top + 0.04, -3.75 + i * 0.25), 0.02), n)
    # White lid, gently domed.
    node("lid")
    rings = [(shape(W - 0.1, D - 0.1), 2.76), (shape(W + 0.16, D + 0.16, 0.8), 2.81), (shape(W + 0.2, D + 0.2, 0.82), 2.92)]
    for i in range(1, 10):
        t = i / 9
        inset = 0.12 + (t ** 2.6) * 5.6
        rings.append((shape(W + 0.2 - inset, D + 0.2 - inset, max(0.3, 0.82 - inset * 0.1)), 2.92 + 0.36 * math.sin(t * math.pi / 2) + 0.05 * t))
    loft(rings, "white")
    berry(0, 3.328, 0.9)


def berry(x, y, z):
    """The maker's raspberry, raised a hair above the lid."""
    for a, b, r in ((0, 0, 0.21), (-0.3, 0.13, 0.17), (0.3, 0.13, 0.17), (-0.16, -0.3, 0.17), (0.16, -0.3, 0.17), (0, 0.33, 0.16), (-0.33, -0.17, 0.12), (0.33, -0.17, 0.12), (0, -0.52, 0.11)):
        plate(disc(x + a, -z + b, r, 20), [], 0.03, "white", (0, y + 0.006, 0), UP, 0.012, 2)
    for s in (-1, 1):
        leaf = [(x + s * (0.05 + 0.4 * t), -z + 0.52 + 0.2 * math.sin(t * math.pi) + 0.12 * t) for t in [i / 8 for i in range(9)]] + [(x + s * (0.05 + 0.4 * t), -z + 0.52 - 0.02 * math.sin(t * math.pi) + 0.12 * t) for t in [i / 8 for i in range(7, 0, -1)]]
        plate(leaf if s > 0 else leaf[::-1], [], 0.03, "white", (0, y + 0.006, 0), UP, 0.008)


def trim(wall, W, D):
    """Opens the wall where the front and the white panels go."""
    me = wall.data
    bm = bmesh.new()
    bm.from_mesh(me)
    m = placed(wall)
    inv = m.inverted()
    for x, z in ((W / 2 - 0.75, 0), (-W / 2 + 0.75, 0), (0, D / 2 - 0.95), (0, -D / 2 + 0.95)):
        n = Vector((1, 0, 0)) if x else Vector((0, 0, 1))
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=inv @ Vector((x, 1, z)), plane_no=inv.to_3x3() @ n)
    gone = []
    for f in bm.faces:
        c = m @ f.calc_center_median()
        if c.z > D / 2 - 0.3 and abs(c.x) < W / 2 - 0.75 or abs(c.x) > W / 2 - 0.3 and abs(c.z) < D / 2 - 0.95:
            gone.append(f)
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bm.to_mesh(me)
    bm.free()
    soften(me)
