"""The Proxmox host: a four-unit case with a desktop board and drives inside."""
from kit import *

UP = (-math.pi / 2, 0, 0)
REACH = 9
FACE, PH = 48.3, 17.68
DECK = -PH / 2 + 0.6


def hexes(x0, x1, y0, y1, r, wall):
    out, dx, dy, line, y = [], r * 1.732 + wall, r * 1.5 + wall * 0.87, 0, y0 + r
    while y <= y1 - r:
        x = x0 + r + (dx / 2 if line % 2 else 0)
        while x <= x1 - r:
            out.append([(x + math.cos(math.pi / 6 + i * math.pi / 3) * r, y + math.sin(math.pi / 6 + i * math.pi / 3) * r) for i in range(6)])
            x += dx
        y += dy
        line += 1
    return out


def fan(name, x, y, z, size=12):
    """A case fan: a square frame that stays, and blades that turn."""
    s = size
    plate(rrect(x, y, s, s, 0.6, 5), [disc(x, y, s / 2 - 0.35, 64), *[disc(x + a * (s / 2 - 0.75), y + b * (s / 2 - 0.75), 0.22, 14) for a in (-1, 1) for b in (-1, 1)]], 0.35, "fan", (0, 0, z + 1.2), edge=0.06, eseg=2)
    plate(rrect(x, y, s, s, 0.6, 5), [disc(x, y, s / 2 - 0.35, 64)], 0.35, "fan", (0, 0, z - 0.95), edge=0.06, eseg=2)
    plate(disc(x, y, s / 2 - 0.22, 64), [disc(x, y, s / 2 - 0.36, 64)], 2.0, "fan", (0, 0, z + 1.0), edge=0.02)
    for a in range(4):
        t = a * math.pi / 2 + 0.6
        tube([(x + math.cos(t) * 1.8, y + math.sin(t) * 1.8, z - 1.0), (x + math.cos(t + 0.25) * (s / 2 - 0.3), y + math.sin(t + 0.25) * (s / 2 - 0.3), z - 1.0)], 0.2, "fan", 8)
    home = bpy.data.objects["body"]
    node(name, (x, y, z))
    cyl(1.95, 1.6, "fan", (0, 0, 0.1), seg=48, edge=0.18)
    cyl(1.5, 0.03, "sticker", (0, 0, 0.91), seg=48, edge=0)
    blades(9, 1.85, s / 2 - 0.55, 2.0, "fan")
    use(home)


def heatsink(x, y, z, w, h, d, fins, along="x"):
    box(w, 0.35, d, "alu", (x, y + 0.18, z), 0.04)
    for i in range(fins):
        t = (i + 0.5) / fins - 0.5
        if along == "x":
            box(0.09, h, d, "alu", (x + t * w * 0.96, y + h / 2, z), 0.02, 1)
        else:
            box(w, h, 0.09, "alu", (x, y + h / 2, z + t * d * 0.96), 0.02, 1)


def build():
    reset()
    # Front, with a real honeycomb.
    p = Panel(Matrix.Translation((0, 0, -0.02)))
    p.usb(16.4, -1.4, up=True), p.usb(16.4, 0.4, up=True)
    slots = [rrect(s * (FACE / 2 - 0.85), v * (PH / 2 - 1.4), 1.15, 0.66, 0.33, 6) for s in (-1, 1) for v in (-1, 1)]
    plate(rrect(0, 0, FACE, PH, 0.12), [*hexes(-20.6, 12.4, -7.3, 7.3, 0.62, 0.2), *p.holes, *slots, disc(16.4, 5.4, 1.0, 40)], 0.3, "metal", (0, 0, 0), edge=0.05, eseg=2)
    for s in (-1, 1):
        for v in (-1, 1):
            x, y = s * (FACE / 2 - 0.85), v * (PH / 2 - 1.4)
            cyl(0.62, 0.08, "chip", (x, y, 0.04), seg=32, edge=0.03)
            cyl(0.42, 0.24, "steel", (x, y, 0.17), seg=32, edge=0.09)
            for a in (0.3 + x, 0.3 + x + math.pi / 2):
                place(box(0.52, 0.1, 0.05, "dark", r=0), Matrix.Translation((x, y, 0.28)) @ Matrix.Rotation(a, 4, "Z"))
        hx = s * (FACE / 2 - 2.75)
        tube([(hx, -5.2, 0), (hx, -5.2, 1.6), (hx, -5.2, 2.7), (hx, -4.6, 2.9), (hx, -3.6, 2.9), (hx, 3.6, 2.9), (hx, 4.6, 2.9), (hx, 5.2, 2.7), (hx, 5.2, 1.6), (hx, 5.2, 0)], 0.46, "steel", 18, 6)
        for v in (-1, 1):
            cyl(0.75, 0.16, "steel", (hx, v * 5.2, 0.08), seg=36, edge=0.05)
    plate(disc(0, 0, 0.97, 48), [disc(0, 0, 0.8, 48)], 0.3, "steel", (16.4, 5.4, 0.12), edge=0.05, eseg=2)
    cyl(0.77, 0.3, "metal", (16.4, 5.4, -0.02), seg=48, edge=0.06)
    ring = plate(disc(0, 0, 0.36, 40), [disc(0, 0, 0.29, 40)], 0.02, "led", (16.4, 5.4, 0.142), edge=0.004)
    rename(ring, "led_power")
    for i, (n, tone) in enumerate((("led_disk", "led"), ("led_net", "led"), ("led_disk2", "ledamber"))):
        rename(cyl(0.13, 0.1, tone, (15.6 + i * 0.8, 3.4, 0.02), seg=20, edge=0.04), n)
    # Case.
    for s in (-1, 1):
        plate(rrect(0, 0, 40, PH - 0.7, 0.05), [rrect(-14 + i * 0.9, 1, 0.45, 7, 0.22, 3) for i in range(12)], 0.14, "metal", (s * 22, 0, -20.4), (0, s * math.pi / 2, 0), 0.03)
        box(0.9, 0.12, 39.6, "metal", (s * 21.5, PH / 2 - 0.42, -20.4), 0.03)
    box(43.9, 0.14, 40, "metal", (0, DECK - 0.35, -20.4), 0.02)
    face = Matrix.Translation((0, 0, -40.35)) @ Matrix.Rotation(math.pi, 4, "Y")
    b = Panel(face)
    # Back: board sockets, card slots, power supply.
    io = -14.5
    for y in (-4.6, -3.8):
        b.usb(io + 0.2, y), b.usb(io + 1.8, y)
    b.hdmi(io - 1.9, -4.5), b.dp(io - 1.9, -3.5)
    b.rj45(io + 3.7, -4.1, "back", "led", "ledamber")
    for i in range(3):
        b.jack(io + 5.3, -4.8 + i * 0.75)
    fan_holes = hexes(7.0, 19.2, -5.9, 1.3, 0.5, 0.18)
    outer = [*b.holes, *fan_holes, *[rrect(-3.6 + i * 2.03, -1.6, 1.5, 9.5, 0.1) for i in range(4)]]
    place(plate(rrect(0, 0, 43.9, PH - 0.7, 0.1), outer, 0.14, "metal", edge=0.03), face)
    for i in range(4):
        place(plate(rrect(-3.6 + i * 2.03, -1.6, 1.44, 9.4, 0.1), [rrect(-3.6 + i * 2.03, -5.4 + k * 0.62, 0.8, 0.3, 0.14, 2) for k in range(13)], 0.1, "steel", edge=0.03), face @ Matrix.Translation((0, 0, -0.02)))
        screw(3.6 - i * 2.03, 3.5, -40.37, (0, math.pi, 0), 0.24, "steel")
    fan("fan1", -13.4, 0, -2.2)
    fan("fan2", 1.4, 0, -2.2)
    board()
    drives()
    power()
    leads()


def board():
    bx, bz, top = 8.6, -28.3, DECK + 0.72
    S = 22.6
    for sx in (-1, 1):
        for sz in (-1, 0, 1):
            cyl(0.3, 0.6, "gold", (bx + sx * (S / 2 - 0.7), DECK + 0.2, bz + sz * (S / 2 - 0.9)), "y", 6)
            cyl(0.33, 0.16, "steel", (bx + sx * (S / 2 - 0.7), top + 0.08, bz + sz * (S / 2 - 0.9)), "y", 20, edge=0.05)
    plate(rrect(0, 0, S, S, 0.2), [], 0.16, "pcbblack", (bx, top, bz), UP, 0.02)
    # Printed decoration and traces.
    for i in range(26):
        place(box(0.12, 0.004, 5 + (i % 5) * 0.6, "inkdark", r=0), Matrix.Translation((bx - 9.6 + i * 0.36, top + 0.002, bz + 6.8)) @ Matrix.Rotation(0.6, 4, "Y"))
    text("B450M", 1.0, "ink", (bx - 7.6, top + 0.003, bz + 1.8), UP, "arialbd", depth=0.001)
    text("AM4", 0.6, "ink", (bx - 7.9, top + 0.003, bz + 2.9), UP, "arialbd", depth=0.001)
    # Cooler: a round finned block under a shrouded fan.
    cx, cz = bx - 1.6, bz - 4.2
    box(5.2, 0.5, 5.2, "steel", (cx, top + 0.3, cz), 0.1)
    for i in range(56):
        a = i / 56 * math.tau
        place(box(2.7, 3.2, 0.075, "alu", r=0.02, seg=1), Matrix.Translation((cx, top + 2.2, cz)) @ Matrix.Rotation(a, 4, "Y") @ Matrix.Translation((3.15, 0, 0)))
    cyl(1.9, 3.2, "alu", (cx, top + 2.2, cz), "y", 48)
    lift = top + 3.95
    plate(rrect(0, 0, 10.4, 10.4, 2.6, 10), [disc(0, 0, 4.75, 72)], 0.4, "fan", (cx, lift + 1.5, cz), UP, 0.1, 3)
    plate(disc(0, 0, 4.95, 72), [disc(0, 0, 4.77, 72)], 1.7, "fan", (cx, lift + 1.35, cz), UP, 0.04, 2)
    for sx in (-1, 1):
        for sz in (-1, 1):
            box(0.9, 4.2, 0.9, "fan", (cx + sx * 4.1, lift - 1.2, cz + sz * 4.1), 0.15)
            cyl(0.35, 0.2, "steel", (cx + sx * 4.1, lift + 1.56, cz + sz * 4.1), "y", 20, edge=0.05)
    home = bpy.data.objects["body"]
    spin = node("spin", (cx, lift + 0.55, cz))
    lie = Matrix.Rotation(-math.pi / 2, 4, "X")
    for o in (cyl(1.75, 1.3, "fan", (0, 0, 0.1), seg=48, edge=0.15), cyl(1.4, 0.02, "sticker", (0, 0, 0.76), seg=48, edge=0), text("AMD", 0.75, "shell", (0, 0, 0.772), font="arialbd", depth=0.001), blades(9, 1.65, 4.6, 1.7, "fan")):
        place(o, lie @ placed(o))
    use(home)
    # Memory: four slots, two filled.
    for i in range(4):
        x = bx + 5.6 + i * 0.95
        box(0.62, 0.7, 14.0, "chip", (x, top + 0.35, bz - 3.6), 0.05)
        for e in (-1, 1):
            box(0.5, 1.3, 0.35, "ink" if i % 2 else "chip", (x, top + 0.65, bz - 3.6 + e * 6.95), 0.08)
        if i % 2:
            box(0.13, 2.9, 13.3, "pcb", (x, top + 1.9, bz - 3.6), 0.01, 1)
            side = [(-6.7, 0), (6.7, 0), (6.7, 2.7), (5.2, 3.1), (1.6, 2.75), (-1.6, 2.75), (-5.2, 3.1), (-6.7, 2.7)]
            for e in (-1, 1):
                plate(side if e > 0 else [(-a, c) for a, c in side][::-1], [], 0.1, "metal", (x + e * 0.24, top + 0.75, bz - 3.6), (0, e * math.pi / 2, 0), 0.03, 2)
            text("DDR4", 0.8, "ink", (x + 0.252, top + 2.0, bz - 3.6), (0, math.pi / 2, 0), "arialbd", depth=0.001)
    # Power stage heatsinks, card slots, chipset, coin cell, sockets.
    heatsink(bx - 8.0, top, bz - 5.2, 2.4, 2.6, 8.6, 17, "z")
    heatsink(bx - 1.8, top, bz - 10.4, 8.4, 2.0, 1.4, 20, "x")
    for i, (d, w) in enumerate(((bz + 3.6, 9.0), (bz + 7.0, 2.6), (bz + 9.4, 9.0))):
        box(w, 1.05, 0.74, "steel" if i == 0 else "chip", (bx - 4.5 + (w - 9) / 2, top + 0.52, d), 0.05)
        box(w - 0.5, 0.05, 0.2, "dark", (bx - 4.5 + (w - 9) / 2, top + 1.035, d), 0)
    plate(rrect(0, 0, 4.4, 4.4, 0.3), [], 0.7, "alu", (bx + 6.2, top + 0.85, bz + 7.4), UP, 0.08, 2)
    for i in range(5):
        box(3.6, 0.03, 0.12, "shell", (bx + 6.2, top + 0.85, bz + 6.2 + i * 0.6), 0)
    cyl(1.0, 0.32, "steel", (bx + 1.4, top + 0.3, bz + 7.2), "y", 48, edge=0.05)
    text("3V", 0.6, "inkdark", (bx + 1.4, top + 0.465, bz + 7.2), UP, "arialbd", depth=0.001)
    box(8.0, 0.14, 2.2, "chip", (bx - 3.0, top + 0.35, bz + 5.35), 0.02)
    box(5.4, 0.02, 1.7, "sticker", (bx - 3.4, top + 0.43, bz + 5.35), 0)
    text("NVMe SSD", 0.75, "shell", (bx - 3.4, top + 0.442, bz + 5.35), UP, "arialbd", depth=0.001)
    box(0.95, 1.2, 5.4, "chip", (bx + 10.4, top + 0.6, bz - 1.2), 0.05)
    for i in range(4):
        box(1.3, 0.85, 1.6, "chip", (bx + 10.5, top + 0.45, bz + 4.4 + i * 1.75), 0.05)
    for i in range(18):
        a = i < 9
        x, z = (bx - 6.1, bz - 9.4 + i * 1.05) if a else (bx + 4.4 - (i - 9) * 0.95, bz + 1.4)
        cyl(0.33, 0.85, "steel", (x, top + 0.43, z), "y", 24, edge=0.05)
        cyl(0.335, 0.3, "chip", (x, top + 0.16, z), "y", 24, edge=0)
    for i in range(8):
        box(0.8, 0.45, 0.85, "key", (bx - 5.0, top + 0.22, bz - 8.6 + i * 1.0), 0.08)
    seed = 11
    for i in range(260):
        seed = seed * 48271 % 2147483647
        a = seed / 2147483647
        seed = seed * 48271 % 2147483647
        c = seed / 2147483647
        w, d = (0.22, 0.12) if i % 2 else (0.12, 0.22)
        box(w, 0.07, d, ["key", "chip", "steel", "gold"][i % 4], (bx - 10.6 + a * 21, top + 0.035, bz - 10.6 + c * 21), 0)
    # Rear sockets rise behind the back wall.
    box(3.4, 2.1, 1.6, "steel", (13.5, top + 1.2, -39.2), 0.05)
    box(1.7, 1.6, 1.6, "steel", (10.8, top + 0.95, -39.2), 0.05)


def drives():
    for i in range(4):
        x = -18.4 + i * 3.9
        y = DECK + 5.4
        box(2.55, 10.0, 14.6, "metal", (x, y, -12.8), 0.12, 2)
        for s in (-1, 1):
            plate(rrect(0, 0, 14.2, 9.6, 0.5, 5), [], 0.08, "steel", (x + s * 1.33, y, -12.8), (0, s * math.pi / 2, 0), 0.03, 2)
        box(2.1, 0.02, 7.6, "sticker", (x, y + 5.01, -10.6), 0)
        text("NAS HARD DRIVE", 0.23, "shell", (x, y + 5.022, -8.1), UP, "arialbd", depth=0.001)
        for k in range(18):
            box(0.03 + (k * 7 % 4) * 0.022, 0.004, 1.0, "shell", (x - 0.8 + k * 0.094, y + 5.021, -12.6), 0)
        for v in (-1, 1):
            for d in (-5.4, 5.4):
                cyl(0.18, 0.05, "steel", (x + 1.38, y + v * 4.2, -12.8 + d), "x", 16)
    for i in range(5):
        plate(rrect(0, 0, 16.2, 9.0, 0.3), [rrect(-5.2, 0, 3.6, 5.6, 0.4, 5), rrect(0, 0, 4.6, 5.6, 0.4, 5), rrect(5.2, 0, 3.6, 5.6, 0.4, 5)], 0.12, "metal", (-20.35 + i * 3.9, DECK + 4.4, -12.8), (0, math.pi / 2, 0), 0.03)


def power():
    x, y, z = -13.2, DECK + 4.3, -32.6
    box(15, 8.6, 14, "shell", (x, y, z), 0.12, 2)
    top = y + 4.3
    plate(rrect(0, 0, 13.4, 13.0, 0.4), [disc(0, 0, 5.9, 64)], 0.06, "shell", (x, top + 0.05, z), UP, 0.02)
    cyl(5.88, 0.02, "dark", (x, top + 0.005, z), "y", 64, edge=0)
    for i in range(1, 8):
        r = i * 0.82
        tube([(x + math.cos(a / 24 * math.tau) * r, top + 0.16, z + math.sin(a / 24 * math.tau) * r) for a in range(24)], 0.075, "steel", 8, 3, True)
    for a in range(4):
        t = a * math.pi / 4
        tube([(x - math.cos(t) * 6.0, top + 0.1, z - math.sin(t) * 6.0), (x + math.cos(t) * 6.0, top + 0.1, z + math.sin(t) * 6.0)], 0.075, "steel", 8)
    cyl(1.15, 0.05, "chip", (x, top + 0.24, z), "y", 40, edge=0.02)
    box(9.5, 5.4, 0.02, "sticker", (x, y, z + 7.01), 0)
    text("650W", 2.0, "shell", (x, y + 1.0, z + 7.022), font="arialbd", depth=0.001)
    text("80 PLUS BRONZE", 0.6, "shell", (x, y - 0.8, z + 7.022), font="arialbd", depth=0.001)
    # Sleeved bundle to the board and flat leads to the drives.
    bx, bz = 8.6, -28.3
    for i in range(12):
        r, c = i % 6, i // 6
        dy = c * 0.42
        tube([(-5.7, DECK + 3.2 + r * 0.3, z + 3 - c * 0.45), (-3.5, DECK + 4.6 + dy, z + 5.5 + r * 0.2), (0, DECK + 5.0 + dy, -21.5 + r * 0.36), (6, DECK + 4.4 + dy, -18.6 + r * 0.36), (14, DECK + 5.2 + dy, -17.6 + r * 0.36), (19.6 - c * 0.42, DECK + 5.2, -21.0 + r * 0.5), (19.2 - c * 0.42, DECK + 3.4, -26.5 - r * 0.7), (19.2 - c * 0.42, DECK + 1.8, -27.2 - r * 0.8)], 0.19, "sleeve", 8, 8)
    box(0.95, 1.5, 5.5, "shell", (bx + 10.4, DECK + 2.3, bz - 1.2), 0.08)
    for i in range(4):
        x = -18.4 + i * 3.9
        box(1.0, 0.7, 1.4, "chip", (x + 0.3, DECK + 2.6, -20.5), 0.08)
        tube([(x + 0.3, DECK + 2.6, -21.2), (x + 0.6, DECK + 2.6, -22.6), (x + 5 - i, DECK + 1.4 + i * 0.25, -23.6 + i * 0.3), (0, DECK + 2.2 + i * 0.3, -20 + i * 0.4), (12, DECK + 2.4 + i * 0.3, -16.4), (20.3, DECK + 2.0 + i * 0.1, -20.4), (20.2, DECK + 1.25, -23.8 + i * 1.75)], 0.24, "wirered" if i % 2 else "sleeve", 8, 8)
    # Power for the drives: one flat lead that hops from plug to plug.
    for k, tone in enumerate(("wireyellow", "sleeve", "wirered", "sleeve")):
        h = DECK + 6.9 + k * 0.4
        near = -6.4
        tube([(-5.7, h - 0.5, -28.4 + k * 0.1), (-3.6, h - 0.4, -28.2), (-2.9, h, -25.4), (-3.6, h, -23.2), (near + 0.6, h, -22.8), (near, h, -21.0)], 0.17, tone, 8, 8)
        for i in range(3):
            a, b = near - i * 3.9, near - (i + 1) * 3.9
            tube([(a, h, -21.0), (a - 0.1, h, -22.5), (a - 0.9, h - 0.25, -23.5), (b + 0.9, h - 0.25, -23.5), (b + 0.1, h, -22.5), (b, h, -21.0)], 0.17, tone, 8, 8)
    for i in range(4):
        box(0.95, 2.1, 1.5, "chip", (-6.4 - i * 3.9, DECK + 7.5, -20.7), 0.08)
    box(0.5, 2.2, 1.6, "chip", (-5.6, DECK + 7.0, -28.3), 0.08)


def leads():
    """What joins the front panel and the case fans to the board."""
    floor, top, edge = DECK - 0.28, DECK + 0.8, -17.75
    # Behind the panel: the switch, and a small board that holds the sockets.
    cyl(0.92, 1.5, "chip", (16.4, 5.4, -1.0), seg=32, edge=0.06)
    box(3.0, 4.2, 0.16, "pcbblack", (16.4, -0.5, -2.05), 0.02)
    box(1.9, 0.9, 0.7, "chip", (16.4, -1.4, -2.4), 0.06)
    for i in range(3):
        cyl(0.24, 0.6, "chip", (15.6 + i * 0.8, 3.4, -0.45), seg=20, edge=0.04)
    # USB: one thick lead with a blue plug.
    box(2.2, 0.75, 0.75, "usb", (15.4, top + 0.38, edge), 0.06)
    box(1.9, 0.6, 0.9, "chip", (15.4, top + 0.42, edge + 0.7), 0.08)
    tube([(16.4, -1.4, -2.6), (16.4, -1.5, -4.4), (17.4, -4.0, -5.0), (18.4, floor + 0.8, -5.6), (18.6, floor + 0.36, -8.4), (17.4, floor + 0.36, -11.8), (15.6, floor + 0.4, -13.8), (15.4, top + 0.42, -15.2), (15.4, top + 0.42, edge + 0.9)], 0.34, "sleeve", 12, 10)
    # Switch and lights: thin coloured pairs, gathered on the way down.
    box(2.5, 0.5, 0.62, "chip", (11.7, top + 0.25, edge), 0.04)
    ends = [(16.1, 5.4, -1.7), (16.7, 5.4, -1.7), *[(15.6 + i * 0.8 + e * 0.1, 3.4, -0.7) for i in range(3) for e in (-1, 1)]]
    for k, (tone, (x, y, z)) in enumerate(zip(("wirered", "ink", "wireyellow", "ink", "usb", "ink", "orange", "ink"), ends)):
        a = k * math.tau / 8
        c, d = math.cos(a) * 0.24, math.sin(a) * 0.24
        tube([(x, y, z), (x, y, -2.8 - (k % 3) * 0.2), (14.2 + c, 2.6 + d, -3.4), (13.9 + c, -2.5, -3.5 + d), (13.6 + c, floor + 1.2, -4.0 + d), (13.0 + c, floor + 0.36 + d, -6.6), (12.2 + d, floor + 0.36 + c, -10.0), (11.7 + c, floor + 0.36 + d, -13.6), (10.7 + k * 0.285, top + 0.5, -15.6), (10.7 + k * 0.285, top + 0.25, edge + 0.3)], 0.095, tone, 6, 8)
    cyl(0.4, 0.22, "chip", (13.9, -2.5, -3.5), "y", 20, edge=0.03)
    cyl(0.4, 0.22, "chip", (12.25, floor + 0.36, -10.0), "z", 20, edge=0.03)
    # Fans.
    for x, way in ((-7.9, [(-6.0, -4.1), (0, -4.2), (0.6, -8.5), (-1.7, -12.5)]), (6.9, [(8.6, -4.6), (9.4, -8.5), (9.3, -12.5)])):
        plug = way[-1][0]
        box(0.8, 0.6, 0.6, "chip", (plug, top + 0.3, edge), 0.04)
        for k in range(3):
            o = (k - 1) * 0.2
            tube([(x, -5.2 + o, -3.1), (x + 0.4, -6.4 + o, -4.1 + o), *[(a + (o if a > 0.5 or b < -8 else 0), floor + 0.15, b + (o if b > -8 else 0)) for a, b in way], (plug + o, top + 0.5, -15.8), (plug + o, top + 0.32, edge + 0.2)], 0.1, "sleeve", 6, 8)
