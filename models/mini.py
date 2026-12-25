"""HP desk mini PC, measured from the real ones."""
from kit import *


def build():
    reset()
    k = 67.6  # pixels per centimetre in the reference photo
    X, Y = lambda p: (p - 745) / k, lambda p: 1.5 - (p - 295) / k
    # Front bezel with a real grille.
    p = Panel(Matrix.Translation((0, 0, 0.33)))
    slots, x = [], 200
    while x < 1212:
        low = 490 if x < 384 else 374
        slots.append(rrect(X(x), (Y(319) + Y(low)) / 2, 0.165, Y(319) - Y(low), 0.05, 2))
        x += 19.3
    p.jack(X(645), Y(432))
    p.jack(X(735), Y(432))
    p.usbc(X(833), Y(435))
    p.usb(X(955), Y(435))
    p.usb(X(1085), Y(435))
    button = rrect(X(1283), Y(402), 0.92, 2.36, 0.1)
    plate(rrect(0, -0.15, 17.6, 3.36, 0.3, 6), [*slots, *p.holes, button], 0.5, "shell", (0, 0, 0.35), edge=0.07, eseg=3)
    plate(rrect(X(1283), Y(402), 0.86, 2.3, 0.09), [], 0.3, "shell", (0, 0, 0.31), edge=0.05, eseg=3)
    plate(rrect(X(805), Y(436), 12.35, 1.62, 0.22), [rrect(X(805), Y(436), 12.29, 1.56, 0.19)], 0.02, "dark", (0, 0, 0.355), edge=0.004)
    badge(0.6, (X(435), Y(430), 0.4))
    home = bpy.data.objects["body"]
    for name, words in (("elite", "EliteDesk"), ("pro", "ProDesk")):
        node(name)
        text(words, 0.36, "ink", (X(497), Y(431), 0.352), font="arialbd", align="LEFT")
    use(home)
    for px, s in ((645, "\U0001f3a7"), (735, "\U0001f3a4"), (833, "SS"), (955, "SS\u26a1"), (1085, "SS")):
        text(s, 0.24, "ink", (X(px), Y(396), 0.352), font="seguisym")
    ringed = [disc(0, 0, 0.13, 24), disc(0, 0, 0.105, 24)]
    plate(ringed[0], [ringed[1]], 0.01, "ink", (X(1283), Y(442), 0.316), edge=0.002)
    box(0.025, 0.12, 0.01, "ink", (X(1283), Y(436), 0.316), 0)
    lamp = cyl(0.045, 0.03, "led", (X(1185), Y(431), 0.35), seg=12, edge=0.01)
    rename(lamp, "led_work")
    lamp2 = box(0.5, 0.07, 0.03, "led", (X(1283), Y(480), 0.315), 0.02)
    rename(lamp2, "led_power")
    # Case: folded steel lid over a plastic tray.
    box(17.2, 2.9, 15.4, "dark", (0, -0.2, -8.5), 0)
    lid = []
    for r in range(4):
        for i in range(34):
            lid.append(rrect(-5.6 + i * 0.335, 3.2 + r * 1.32, 0.17, 1.05, 0.08, 2))
    plate(rrect(0, 0, 17.5, 16.9, 0.25, 4), lid, 0.12, "metal", (0, 1.53, -8.55), (-math.pi / 2, 0, 0), 0.05, 2)
    for s in (-1, 1):
        side = [rrect(-6.4 + i * 0.4, 0.1, 0.2, 1.5, 0.09, 2) for i in range(12)]
        plate(rrect(0, 0, 16.9, 3.1, 0.12), side, 0.12, "metal", (s * 8.76, -0.12, -8.55), (0, s * math.pi / 2, 0), 0.04, 2)
        cyl(0.55, 0.05, "rubber", (s * 7.2, -1.82, -2.2), "y", 32)
        cyl(0.55, 0.05, "rubber", (s * 7.2, -1.82, -14.8), "y", 32)
    plate(rrect(0, 0, 17.3, 16.8, 0.2), [rrect(-5 + i * 0.6, 0, 0.3, 5, 0.14, 2) for i in range(18)], 0.12, "metal", (0, -1.68, -8.55), (math.pi / 2, 0, 0), 0.03)
    # Back, seen when it is turned round.
    face = Matrix.Translation((0, 0, -17.05)) @ Matrix.Rotation(math.pi, 4, "Y")
    b = Panel(face)
    b.dp(-6.9, -0.72), b.vga(-4.3, -0.72), b.dp(-1.6, -0.72)
    for ux in (0.75, 2.4):
        b.usb(ux, -0.95), b.usb(ux, -0.28)
    b.rj45(4.35, -0.62, "back", "led", "led")
    b.dc(6.6, -0.6)
    grill = [rrect(-7.2 + i * 0.4, 0.85, 0.24, 0.75, 0.08, 2) for i in range(15)]
    sheet = plate(rrect(0, -0.12, 17.5, 3.2, 0.15), [*b.holes, *grill], 0.12, "metal", edge=0.03)
    place(sheet, face)
    for sx, sy in ((-8.2, 0.9), (8.2, 0.9), (-0.6, 0.95), (7.9, -1.3)):
        screw(sx, sy, -17.08, (0, math.pi, 0))
    cyl(0.42, 0.5, "chip", (-3.1, 0.75, -17.3), seg=28, edge=0.06)

