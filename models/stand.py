"""The little stand the phone leans on."""
from kit import *

SIZE = 512


def build():
    reset()
    # The phone's centre is the origin and it leans back by 0.2.
    lean = Matrix.Rotation(-0.2, 4, "X")
    tilt = lambda ob: place(ob, lean @ placed(ob))
    tilt(plate(rrect(0, -0.6, 7.2, 5.2, 0.9, 10), [rrect(0, 0.1, 4.6, 1.5, 0.7, 10)], 0.18, "metal", (0, 0, -0.62), edge=0.06, eseg=3))
    for s in (-1, 1):
        tilt(box(1.7, 1.1, 0.18, "metal", (s * 2.6, -3.42, -0.71), 0.06, 3))
        tilt(box(1.7, 0.18, 1.5, "metal", (s * 2.6, -3.88, 0.02), 0.06, 3))
        tilt(box(1.7, 0.75, 0.18, "metal", (s * 2.6, -3.6, 0.72), 0.08, 3))
        tilt(box(1.6, 0.05, 1.1, "rubber", (s * 2.6, -3.78, 0), 0.02))
    foot = -3.77
    loft([(disc(0, 5.2, 3.7, 64), foot), (disc(0, 5.2, 3.75, 64), foot + 0.08), (disc(0, 5.2, 3.7, 64), foot + 0.3), (disc(0, 5.2, 3.5, 64), foot + 0.38)], "metal")
    tube([(0, foot + 0.2, -5.6), (0, foot + 1.6, -5.0), (0, -0.9, -2.2), (0, -0.7, -0.8)], 0.5, "metal", 16)
    for s in (-1, 1):
        cyl(0.62, 0.35, "chip", (s * 0.65, -0.8, -1.15), "x", 28, edge=0.05)
