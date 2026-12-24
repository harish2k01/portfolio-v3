"""Redmi Note 7, lying on its long side."""
from kit import *

SIZE = 1024


def build():
    reset()
    L, H = 15.92, 7.52
    plate(rrect(0, 0, L, H, 1.02, 14), [], 0.78, "frame", edge=0.3, eseg=8, centred=True)
    plate(rrect(0, 0, L - 0.16, H - 0.16, 0.95, 14), [], 0.1, "glass", (0, 0, 0.43), edge=0.045, eseg=4)
    plate(rrect(0, 0, L - 0.14, H - 0.14, 0.95, 14), [], 0.12, "blue", (0, 0, -0.44), (0, math.pi, 0), 0.055, 4)
    back = Matrix.Translation((0, 0, -0.44)) @ Matrix.Rotation(math.pi, 4, "Y")
    on = lambda ob: place(ob, back @ placed(ob))
    # Seen from behind, x is mirrored: the top of the phone is at +x here.
    on(plate(rrect(5.75, 2.5, 2.75, 1.15, 0.56, 14), [], 0.16, "glass", (0, 0, 0.15), edge=0.05, eseg=4))
    on(plate(rrect(5.75, 2.5, 2.85, 1.25, 0.6, 14), [rrect(5.75, 2.5, 2.7, 1.1, 0.54, 14)], 0.12, "chrome", (0, 0, 0.115), edge=0.03, eseg=3))
    for x in (6.45, 5.05):
        on(plate(disc(x, 2.5, 0.43, 48), [disc(x, 2.5, 0.35, 48)], 0.06, "chrome", (0, 0, 0.185), edge=0.02, eseg=2))
        on(plate(disc(x, 2.5, 0.35, 48), [disc(x, 2.5, 0.19, 40)], 0.03, "chip", (0, 0, 0.165), edge=0.01))
        on(cyl(0.2, 0.02, "glass", (x, 2.5, 0.15), seg=32, edge=0.005))
    on(cyl(0.24, 0.02, "white", (3.75, 2.5, 0.004), seg=32, edge=0.005))
    on(text("48MP DUAL CAMERA", 0.2, "ink", (3.3, 2.5, 0.002), (0, 0, 0), align="RIGHT", depth=0.001))
    on(plate(disc(3.9, 0, 0.64, 56), [disc(3.9, 0, 0.56, 56)], 0.03, "frame", (0, 0, 0.012), edge=0.01, eseg=2))
    on(plate(disc(3.9, 0, 0.56, 56), [], 0.03, "blue", (0, 0, -0.004), edge=0.02, eseg=2))
    on(text("Redmi", 0.72, "ink", (-5.9, 0, 0.002), (0, 0, -math.pi / 2), "arialbd", depth=0.001))
    # Edges: buttons, charging socket, speaker holes.
    box(1.0, 0.12, 0.22, "frame", (-1.2, H / 2 + 0.02, 0), 0.05, 3)
    box(2.0, 0.12, 0.22, "frame", (-3.4, H / 2 + 0.02, 0), 0.05, 3)
    end = Matrix.Translation((L / 2 - 0.005, 0, 0)) @ Matrix.Rotation(math.pi / 2, 4, "Y") @ Matrix.Rotation(math.pi / 2, 4, "Z")
    at = lambda ob: place(ob, end @ placed(ob))
    at(plate(rrect(0, 0, 0.94, 0.36, 0.18, 8), [rrect(0, 0, 0.84, 0.26, 0.13, 8)], 0.04, "steel", (0, 0, 0.012), edge=0.01))
    at(plate(rrect(0, 0, 0.84, 0.26, 0.13, 8), [], 0.02, "dark", (0, 0, 0.008), edge=0.002))
    at(box(0.6, 0.06, 0.02, "chip", (0, 0, 0.012), 0))
    for s in (-1, 1):
        for i in range(5):
            at(cyl(0.065, 0.02, "dark", (s * (1.05 + i * 0.24), 0, 0.004), seg=14, edge=0))
    # Earpiece and front camera.
    box(0.05, 1.2, 0.01, "dark", (-L / 2 + 0.17, 0, 0.432), 0)
