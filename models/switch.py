"""Eight-port desktop switch."""
from kit import *


def build():
    reset()
    p = Panel(Matrix.Translation((0, 0, 0.2)))
    for i in range(8):
        # Only the ports with a cable in them are lit; the site decides which.
        p.rj45((i - 3.5) * 1.66 + 0.9, -0.12, f"p{i}", w=1.6, h=1.36, shell="steel")
        text(str(i + 1), 0.2, "ink", ((i - 3.5) * 1.66 + 0.9, -1.0, 0.202))
    plate(rrect(0, 0, 15.8, 2.5, 0.14), p.holes, 0.14, "metal", (0, 0, 0.2), edge=0.05, eseg=2)
    lamp = cyl(0.075, 0.05, "led", (-7.1, 0.2, 0.21), seg=16, edge=0.02)
    rename(lamp, "led_power")
    text("Power", 0.2, "ink", (-7.1, -0.14, 0.202))
    box(15.4, 2.2, 8.4, "dark", (0, 0, -5.4), 0)
    # One folded shell: top and sides, with the join showing along the bottom edge.
    cover = [(-7.9, -1.25), (-7.9, 1.05), (-7.7, 1.25), (7.7, 1.25), (7.9, 1.05), (7.9, -1.25), (7.78, -1.25), (7.78, 1.0), (7.65, 1.13), (-7.65, 1.13), (-7.78, 1.0), (-7.78, -1.25)]
    plate(cover, [], 9.9, "metal", (0, 0, 0.05), edge=0.02)
    slab(15.5, 0.12, 9.7, 0.1, 0.03, "metal", (0, -1.17, -4.85))
    for s in (-1, 1):
        side = [rrect(-3 + i * 0.5, 0.1, 0.22, 1.3, 0.1, 2) for i in range(13)]
        plate(rrect(0, 0, 8.6, 2.0, 0.05), side, 0.03, "metal", (s * 7.915, 0, -4.85), (0, s * math.pi / 2, 0), 0.008)
        box(0.02, 1.7, 7.4, "dark", (s * 7.9, 0, -4.85), 0)
        for z in (-1.4, -8.4):
            cyl(0.5, 0.14, "rubber", (s * 6.9, -1.28, z), "y", 28, edge=0.04)
        screw(s * 7.92, 0.7, -0.9, (0, s * math.pi / 2, 0), 0.15)
    face = Matrix.Translation((0, 0, -9.85)) @ Matrix.Rotation(math.pi, 4, "Y")
    b = Panel(face)
    b.dc(5.9, -0.2)
    b.holes.append(rrect(-5.6, 0, 0.9, 0.3, 0.14))
    place(plate(rrect(0, 0, 15.7, 2.45, 0.12), b.holes, 0.12, "metal", edge=0.04), face)
    place(text("12V \u2393 1A", 0.22, "ink", (0, 0, 0), font="seguisym"), face @ Matrix.Translation((5.9, 0.62, 0.003)))
    place(cyl(0.05, 0.02, "dark", seg=12, edge=0), face @ Matrix.Translation((-3.6, 0, 0.002)))
