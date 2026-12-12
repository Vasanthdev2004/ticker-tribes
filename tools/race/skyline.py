"""Modular waterfront district for Race the Weekend. Dimensions are in metres.

blender -b --factory-startup --python-exit-code 1 -P tools/race/skyline.py -- OUTDIR [--preview]
The in-game facade shader supplies windows. The Blender previews show the underlying curtain wall.
"""

import argparse
import sys
from math import cos, pi, sin, tau
from pathlib import Path

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import itertools

from landmarks import PALETTE, material
from port import Steel

PALETTE.update(
    {
        "FacadePearl": "7496AC",
        "FacadeBay": "42718A",
        "FacadeLagoon": "38939A",
        "FacadeTwilight": "4A5882",
        "FacadeCopper": "996761",
        "FacadeIce": "73ADC9",
        "FacadeOnyx": "263B58",
        "FacadeJade": "286468",
        "FacadeInk": "25324B",
        "NeonLagoon": "32FFF4",
        "NeonBlush": "FF65AD",
        "NeonLilac": "A993FF",
        "NeonChampagne": "FFBF5A",
        "NeonSea": "5B98FF",
        "Marble": "D7D9DA",
        "Porcelain": "FDF7F0",
        "Limestone": "EACEA6",
        "Bronze": "9D7656",
        "Tiles": "305F79",
        "Timber": "AE6B4F",
        "Canopy": "116753",
        "Leaves": "4A9660",
        "PoolWater": "53D0D5",
    }
)


def rectangle(x, z, w, d, cut=0):
    l, r, b, t = x - w / 2, x + w / 2, z - d / 2, z + d / 2
    if not cut:
        return [(l, b), (r, b), (r, t), (l, t)]
    return [
        (l + cut, b),
        (r - cut, b),
        (r, b + cut),
        (r, t - cut),
        (r - cut, t),
        (l + cut, t),
        (l, t - cut),
        (l, b + cut),
    ]


def oval(x, z, w, d, n=14, yaw=0, p=1):
    """Superellipse with configurable roundness. Local X is the major axis."""

    def bend(k):
        return abs(k) ** p * (1 if k >= 0 else -1)

    result = []
    for i in range(n):
        a, b = w * 0.5 * bend(cos(tau * i / n)), d * 0.5 * bend(sin(tau * i / n))
        result.append((x + a * cos(yaw) - b * sin(yaw), z + a * sin(yaw) + b * cos(yaw)))
    return result


class Tower(Steel):
    def loft(self, levels, cap="Marble"):
        """Build continuous skinned floors from CCW XZ plans, without internal caps."""
        n = len(levels[0][1])
        for j, (y, plan, wall) in enumerate(levels):
            assert len(plan) == n
            base = len(self.verts)
            self.verts.extend((x, -z, y) for x, z in plan)
            if j == 0:
                self.face("Graphite", list(range(base, base + n)))
                continue
            for i in range(n):
                a, b = base + i, base + (i + 1) % n
                self.face(wall if isinstance(wall, str) else wall[i], (a - n, a, b, b - n))
        self.face(cap, list(range(base + n - 1, base - 1, -1)))

    def floor(self, mat, bottom, top, plan, cap="Marble"):
        self.loft([(bottom, plan, None), (top, plan, mat)], cap)

    def garden(self, x, y, z, scale=1):
        self.box("Timber", x, y + 0.7 * scale, z, 0.18 * scale, 1.42 * scale, 0.18 * scale)
        self.loft(
            [
                (y + 0.94 * scale, oval(x, z, scale * 0.83, scale * 0.8, 5), None),
                (y + 1.71 * scale, oval(x, z, scale * 1.97, scale * 1.6, 5), "Canopy"),
                (y + 2.65 * scale, oval(x, z, scale * 0.76, scale * 0.67, 5), "Leaves"),
            ],
            "Leaves",
        )

    def beacon(self, x, y, z, height):
        self.box("Chrome", x, y + height / 2, z, 0.25, height, 0.25)
        self.box("EmitRuby", x, y + height, z, 0.39, 0.59, 0.39)


def podium(accent, stone="Marble"):
    """Recessed storefronts behind a shaded pedestrian arcade."""
    t = Tower("Arcade")
    t.floor("Graphite", -1.5, 0.37, rectangle(0, 0, 19.75, 20.45, 1.27), stone)
    t.floor("FacadeOnyx", 0.35, 4.3, rectangle(0, 0, 15.95, 15.95, 1.11))
    t.floor(stone, 4.01, 4.74, rectangle(0, 0, 19.6, 19.6, 2.1))
    t.floor(accent, 4.66, 4.89, rectangle(0, 0, 19.7, 19.7, 2.14))
    for sign in (-1, 1):
        for k in (-6.86, 0, 6.86):
            t.box(stone, k, 2.18, sign * 9, 0.51, 3.89, 0.65)
            t.box(stone, sign * 9, 2.18, k, 0.65, 3.89, 0.51)
        for k in (-3.5, 3.5):
            t.box("NeonChampagne", k, 3.42, sign * 8.07, 5.74, 0.3, 0.25)
            t.box("NeonChampagne", sign * 8.07, 3.42, k, 0.25, 0.3, 5.74)
    t.build()


def spire():
    podium("NeonChampagne", "Limestone")
    t = Tower("Crown | stepped piers")
    # Bronze and silver mullions rise uninterrupted through successive setbacks.
    widths = [
        (4.82, 11.5, 18.35),
        (11.5, 45, 15.25),
        (45, 68, 12.85),
        (68, 79.1, 9.02),
        (79.1, 85.2, 6.27),
        (85.2, 89, 4.32),
    ]
    for i, (y, top, w) in enumerate(widths):
        r = min(2.24, w * 0.18)
        glazing = "FacadeTwilight" if i < 4 else "FacadeCopper"
        t.floor([glazing, "Bronze"] * 4, y, top, rectangle(0, 0, w, w, r))
        t.floor("Limestone", top - 0.88, top + 0.15, rectangle(0, 0, w + 0.55, w + 0.55, r))
        t.floor("NeonChampagne", top - 0.53, top - 0.26, rectangle(0, 0, w + 0.62, w + 0.62, r))
        for sign in (-1, 1):
            for j in (-1, 0, 1):
                b = w * 0.245 * j
                ink = "Chrome" if j else "Limestone"
                width = 0.38 if j else 0.83
                h = top - y + (1.43 if not j and i in (2, 3) else 0)
                t.box(ink, b, y + h / 2, sign * w / 2, width, h, 0.84)
                t.box(ink, sign * w / 2, y + h / 2, b, 0.84, h, width)
            if i < 5:
                t.box("NeonChampagne", 0, (y + top) / 2, sign * (w / 2 + 0.46), 0.19, top - y, 0.15)
                t.box("NeonChampagne", sign * (w / 2 + 0.46), (y + top) / 2, 0, 0.15, top - y, 0.19)
    for y, w in ((18.4, 15.25), (20.24, 15.25), (39.4, 15.25), (49.1, 12.85), (63.54, 12.85), (71.3, 9.02)):
        t.floor("Bronze", y, y + 0.47, rectangle(0, 0, w + 0.18, w + 0.18, min(2.26, w * 0.18)))
    t.loft([(89, rectangle(0, 0, 3.75, 3.75, 0.84), None), (93, rectangle(0, 0, 0.92, 0.92, 0.23), "Chrome")])
    t.beacon(0, 93, 0, 4.73)
    t.build()


def helix():
    podium("NeonLagoon")
    t = Tower("Tide | rotating floor plates")
    levels = []
    for i in range(22):
        u = i / 21
        a = -pi * 0.21 + u * pi * 0.93
        y = 4.86 + i * 3.51
        w = 17.18 + 0.8 * cos(tau * u)
        d = 10.87 + 0.72 * sin(tau * u)
        plan = oval(0, 0, w, d, 16, a, 0.66)
        levels.append((y, plan, ["FacadeLagoon", "FacadeBay", "FacadeBay", "FacadeIce"] * 4))
        if i % 3 == 0:
            t.floor("Porcelain", y, y + 0.51, oval(0, 0, w + 1.25, d + 1.25, 16, a, 0.66))
    t.loft(levels, "Graphite")
    # Two ribbons track opposite edges of the rotating floor plates.
    for j in (0, 8):
        for (y, a, _), (top, b, _) in itertools.pairwise(levels):
            x, z = a[j]
            u, v = b[j]
            t.beam("NeonLagoon", (x * 1.05, y - 0.09, z * 1.05), (u * 1.05, top + 0.09, v * 1.05), 0.69)
    y = levels[-1][0]
    t.floor("FacadeOnyx", y + 0.31, 83.2, oval(0, 0, 11, 8, 16, 0.72 * pi))
    t.floor("NeonLagoon", 83.12, 83.69, oval(0, 0, 12, 9, 16, 0.72 * pi))
    t.beacon(0, 83.68, 0, 1.3)
    t.build()


def sail():
    podium("NeonSea")
    t = Tower("Regatta | split sails")
    # A raked central keel supports the twin glass sails. Their sections are lenticular.
    t.loft(
        [
            (4.87, rectangle(-0.3, 0, 4.81, 7.6, 0.68), None),
            (64, rectangle(1.75, 0, 2.61, 5.12, 0.53), "Chrome"),
            (73.16, rectangle(2.21, 0, 0.84, 1.6, 0.29), "Porcelain"),
        ]
    )
    for side, height in [(-1, 70), (1, 55)]:
        levels = []
        for i in range(12):
            u = i / 11
            y = 4.88 + (height - 4.88) * u
            width = 6.9 * (1 - u**2.86) + 0.91
            x = u * 1.98 + side * (0.72 + width / 2)
            z = -0.46 + side * 1.51 * sin(pi * u)
            depth = 15.8 * (1 - u**3.5) + 0.72
            plan = oval(x, z, width, depth, 12)
            glazing = "FacadeIce" if side < 0 else "FacadeBay"
            levels.append((y, plan, glazing))
            if i in (3, 6, 8, 10):
                t.floor("Ceramic", y, y + 0.37, oval(x, z, width + 0.72, depth + 0.65, 12))
        t.loft(levels)
        for (y, a, _), (top, b, _) in itertools.pairwise(levels):
            for j, ink, width in (
                ((0 if side > 0 else 6), "Porcelain", 0.85),
                (3, "NeonSea", 0.48),
                (9, "NeonSea", 0.48),
            ):
                x, z = a[j]
                u, v = b[j]
                t.beam(ink, (x, y - 0.06, z), (u, top + 0.06, v), width)
        for y in (16, 36, 47):
            t.box("FacadeInk", 0.5 + side * 1.1, y, 0, 3.63, 2.35, 4.44)
        x = 1.98 + side * 1.16
        t.beam("Chrome", (x, height, -0.5), (2.1, 71, 0), 0.24)
    t.beacon(2.21, 73.16, 0, 1.12)
    t.build()


def cascade():
    podium("NeonBlush", "Porcelain")
    t = Tower("Garden terraces")
    t.floor("FacadeJade", 45.78, 46.95, rectangle(-3.82, 3.56, 5.89, 6.82, 0.83))
    # Four garden setbacks open the south and east street elevations.
    for i in range(4):
        y = 4.88 + 10.24 * i
        x, z = -1.21 * i, 0.91 * i
        w, d = 16.31 - 2.42 * i, 16.49 - 1.82 * i
        t.floor("FacadeBay", y, y + 10.24, rectangle(x, z, w, d, 1.33))
        for j in range(3):
            bottom = y + 3.41 * (j + 1) - 0.46
            t.floor("Porcelain", bottom, bottom + 0.49, rectangle(x, z, w + 1.84, d + 2.06, 1.9))
            t.box("NeonBlush", x, bottom + 0.25, z - d / 2 - 1.06, w - 2.37, 0.13, 0.14)
        t.box("Canopy", x - w / 2 + 4.94, y + 10.52, z - d / 2 + 0.3, 8.08, 0.54, 0.91)
        t.box("Timber", x - w / 2 + 4.94, y + 10.36, z - d / 2 - 0.23, 8.16, 0.39, 0.21)
        for j in range(3):
            t.garden(x - w / 2 + 1.96 + j * 2.98, y + 10.26, z - d / 2 + 0.3, 0.95)
        t.garden(x + w / 2 - 0.52, y + 10.26, z + d / 2 - 1.68, 1.23)
        for j in range(4):
            t.box("Bronze", x - w / 2 + 1.93 + j * 1.02, y + 4.95, z + d / 2 + 0.44, 0.26, 10.13, 0.85)
        for side in (-1, 1):
            t.box("Timber", x + side * w / 2, y + 5.12, z + 1.73, 1.57, 10.24, 2.18)
            t.box("NeonChampagne", x + side * (w / 2 + 0.84), y + 5.12, z + 1.73, 0.19, 10.24, 0.22)
    t.floor("Limestone", 46.92, 47.49, rectangle(-3.82, 3.56, 6.03, 7.32, 0.9))
    t.build()


def atrium():
    podium("NeonLilac")
    t = Tower("Sky court | bridge and sky gardens")
    for sign, h in [(-1, 60), (1, 50)]:
        x, z = sign * 5.54, -sign * 1.55
        w, d = 6.48, 13.52
        t.floor("FacadeTwilight", 4.83, h, rectangle(x, z, w, d, 0.93))
        for side in (-1, 1):
            t.box("Porcelain", x + side * 2.78, (h + 6.86) / 2, z, 0.75, h - 2.84, d + 0.53)
            t.box("NeonLilac", x + side * 2.78, (h + 6.86) / 2, z - d / 2 - 0.31, 0.45, h - 2.84, 0.16)
        for j in range(4):
            y = 10.4 + 9.55 * j
            t.beam(
                "Chrome",
                (x + sign * 3.38, y, z + (-1) ** j * 5.94),
                (x + sign * 3.38, y + 9.55, z - (-1) ** j * 5.94),
                0.47,
            )
        t.floor("NeonLilac", h - 0.13, h + 0.31, rectangle(x, z, w + 0.36, d + 0.82, 0.55))
        for j in range(2):
            t.garden(x, h + 0.31, z - 4.3 + 2.74 * j, 1.0)
        for j in range(4):
            y = 10.4 + 9.55 * j
            t.floor("ChromeSteel", y, y + 0.64, rectangle(x, z, w + 0.1, d + 0.12, 0.91))
            t.box("NeonLilac", x, y + 0.73, z + d / 2 + 0.12, 4.5, 0.15, 0.32)
            for inset in (-1, 1):
                t.box("Graphite", x + inset * 1.23, y + 4.65, z - d / 2 - 0.05, 0.22, 8.38, 0.33)
        for side in (-1, 1):
            t.box("Porcelain", x, h + 1.74, z + side * 6.41, w, 0.51, 1.26)
        for j in range(5):
            t.box("Carbon", x, h + 0.59, z + 0.24 + j * 0.94, 3.23, 0.63, 0.57)
    for j, y in enumerate((13.24, 33.34, 48.15)):
        z = (-1) ** j * 3.01
        t.floor("FacadeOnyx", y, y + 4.55, rectangle(0, z, 12.11, 6.74, 0.81))
        for floor in (y, y + 4.55):
            t.floor("Porcelain", floor - 0.35, floor + 0.21, rectangle(0, z, 12.98, 7.39, 0.74))
        t.box("NeonBlush", 0, y + 1.05, z + (-1) ** j * 3.46, 10.21, 0.29, 0.27)
        for k in (-1, 1):
            t.garden(k, y + 4.78, z, 0.79)
    t.build()


def arcade(t, x, z, width, depth, wall, accent):
    """Recessed corner glazing, paired entry doors, canopy and wayfinding strips."""
    t.floor("FacadeInk", 0.18, 3.53, rectangle(x, z, width, depth, 0.61))
    t.floor(wall, 3.53, 4.22, rectangle(x, z, width + 0.66, depth + 0.66, 0.78))
    for sign in (-1, 1):
        t.box(accent, x, 3.07, z + sign * (depth / 2 + 0.44), width - 0.52, 0.26, 1.21)
        t.box(accent, x + sign * (width / 2 + 0.44), 3.07, z, 1.21, 0.26, depth - 0.52)
        for m in (-1, 1):
            t.box(wall, x + sign * (width / 2 - 0.35), 1.85, z + m * (depth / 2 - 0.32), 0.88, 3.47, 0.84)
        t.box("Bronze", x + sign * 0.92, 1.59, z - depth / 2, 0.14, 2.95, 0.28)
    t.box("NeonChampagne", x, 2.75, z - depth / 2 - 0.08, 1.86, 0.21, 0.33)


def marina():
    t = Tower("Waterside arcade | curved corner store")
    t.floor("Graphite", -1.4, 0.29, rectangle(0, 0, 19.8, 20.6, 0.8), "Limestone")
    arcade(t, -4.29, -4.89, 8.92, 8.26, "Porcelain", "NeonLagoon")
    t.floor("FacadeLagoon", 4.19, 11.41, oval(-4.27, -4.74, 8.6, 8.79, 16, p=0.62))
    for y in (4.28, 7.69, 11.33):
        t.floor("Porcelain", y, y + 0.56, oval(-4.27, -4.74, 10.49, 10.38, 16, p=0.62))
    t.floor("Brass", 11.88, 12.12, oval(-4.27, -4.74, 7.64, 7.94, 12), "PoolWater")
    t.garden(-1.89, 11.92, -1.85, 1.21)
    for i in range(5):
        a = pi * 1.32 + i * 0.19
        t.box("NeonLagoon", -4.27 + 4.68 * cos(a), 7.91, -4.74 + 4.69 * sin(a), 0.18, 7.34, 0.24)
    t.build()

    t = Tower("Waterside arcade | boutique row")
    for i, (x, w, h, wall, accent) in enumerate(
        [
            (-5.24, 6.63, 10.46, "Tiles", "NeonSea"),
            (2.41, 5.42, 15.49, "Limestone", "NeonBlush"),
            (7.28, 3.26, 9.48, "Vermilion", "NeonChampagne"),
        ]
    ):
        arcade(t, x, 5.39, w, 7.72, wall, accent)
        t.floor("FacadePearl", 4.16, h, rectangle(x, 5.39, w, 7.72, 0.35))
        for sign in (-1, 1):
            t.box(wall, x + sign * (w / 2 - 0.15), (h + 4) / 2, 5.39, 0.48, h - 4, 8.19)
        for j in range(1, int((h - 4.41) / 2.92) + 1):
            t.floor("Porcelain", 3.78 + j * 2.92, 4.08 + j * 2.92, rectangle(x, 5.39, w + 0.66, 8.42, 0.4))
        if i == 2:
            for j in range(4):
                t.box("FacadeInk", x + w / 2 + 0.13, 6.59, 3.14 + j * 1.57, 0.21, 2.89, 1.12)
                t.box("NeonChampagne", x + w / 2 + 0.26, 7.86, 3.14 + j * 1.57, 0.13, 0.22, 1.08)
        t.floor(wall, h - 0.54, h + 0.31, rectangle(x, 5.39, w + 0.62, 8.13, 0.45))
        t.floor(accent, h + 0.31, h + 0.61, rectangle(x, 5.39, w + 0.41, 8.01, 0.45))
    arcade(t, 5.23, -4.88, 6.92, 8.18, "Timber", "NeonChampagne")
    for i in range(5):
        t.box("Limestone", 2.53 + i * 1.37, 6.48, -4.83, 0.34, 0.42, 8.2)
    for side in (-1, 1):
        t.box("Bronze", 5.23, 6.23, -4.83 + side * 3.75, 6.28, 0.26, 0.23)
        for j in (-1, 1):
            t.box("Timber", 5.23 + j * 2.83, 5.22, -4.83 + side * 3.75, 0.21, 2.21, 0.24)
        t.garden(5.23, 4.21, -4.83 + side * 2.55, 0.84)
    t.build()


def quay():
    t = Tower("Quay | breeze-block hotel")
    t.floor("Graphite", -1.4, 0.25, rectangle(0, 0, 19.86, 20.51, 0.73), "Limestone")
    arcade(t, -3.65, 2.94, 9.92, 11.48, "Porcelain", "NeonLilac")
    arcade(t, 5.54, 2.88, 6.31, 11.41, "Bronze", "NeonChampagne")
    t.floor("FacadeBay", 4.22, 19.78, oval(-3.65, 2.94, 9.82, 11.25, 16, p=0.57))
    t.floor("FacadeCopper", 4.22, 13.86, rectangle(5.54, 2.88, 6.31, 11.41, 0.55))
    for j in range(6):
        y = 4.16 + j * 3.12
        t.floor("Porcelain", y, y + 0.54, oval(-3.65, 2.94, 12.41, 14.31, 16, p=0.57))
        if j <= 3:
            t.floor("Limestone", y + 0.09, y + 0.68, rectangle(5.54, 2.88, 8.63, 14.26, 0.94))
            t.box("NeonChampagne", 9.89, y + 0.42, 2.88, 0.11, 0.14, 12.24)
    for x in (-6.26, -4.95, -3.64):
        t.box("Timber", x, 12.97, -3.89, 0.35, 16.65, 0.86)
        t.box("NeonLilac", x, 12.97, -4.34, 0.22, 15.97, 0.11)
    t.floor("FacadeOnyx", 20.3, 21.96, oval(-3.65, 5.46, 7.8, 6.22, 12))
    t.floor("NeonBlush", 21.87, 22.27, oval(-3.65, 5.46, 8.42, 6.88, 12))
    for k in range(4):
        t.garden(7.45, 14.2, -1.52 + 3.37 * k, 1.1)
        t.box("Porcelain", -8.68, 11.81, -0.38 + 2.22 * k, 0.38, 15.14, 0.31)
        t.box("Timber", 8.94, 9.2, -1.48 + 2.83 * k, 0.74, 9.49, 0.31)
    t.build()

    t = Tower("Quay | pool deck")
    t.floor("Marble", 0.25, 0.78, rectangle(0, -7.11, 18.96, 5.15, 0.81))
    t.floor("PoolWater", 0.78, 0.85, rectangle(-2, -7.11, 11.21, 3.78, 0.7), "PoolWater")
    for i in range(3):
        x = 4.74 + 1.5 * i
        t.box("Ceramic", x, 1.13, -7.05, 1.02, 0.49, 2.65)
        t.beam("Seafoam", (x, 1.34, -6.87), (x, 1.9, -5.7), 1.05, 0.18)
    t.garden(-8.38, 0.78, -6.95, 1.16)
    t.garden(8.67, 0.78, -9.16, 0.92)
    t.build()


def preview(path, height):
    # The engine shades these glass bands using its own reflection and window grid.
    scene = bpy.context.scene
    for obj in scene.objects:
        obj.scale.x = -1
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 3
    scene.cycles.max_bounces = 2
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 528
    scene.render.resolution_y = 728
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    scene.world = bpy.data.worlds.new("Preview")
    scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.52, 0.63, 0.82, 1)
    bpy.ops.object.light_add(type="SUN", rotation=(0.69, 0.44, 0.31))
    bpy.context.object.data.energy = 3.2
    bpy.ops.mesh.primitive_plane_add(size=600)
    bpy.context.object.data.materials.append(material("Sea"))
    bpy.ops.object.camera_add(location=(-67, 105, 60 + height / 3))
    cam = bpy.context.object
    cam.rotation_euler = (Vector((0, 0, height * 0.5)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = max(41, height * 1.08 + 9)
    scene.camera = cam
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--preview", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = args.output.resolve()
    out.mkdir(parents=True, exist_ok=True)
    for building in (spire, helix, sail, cascade, atrium, marina, quay):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        building()
        scene = bpy.context.scene
        triangles = sum(len(obj.data.loop_triangles) for obj in scene.objects)
        w, d, h = [max(abs(v.co[i]) for obj in scene.objects for v in obj.data.vertices) for i in range(3)]
        print(
            f"| {building.__name__} | {triangles} triangles | {2 * w:.2f} x {2 * d:.2f} x {h:.2f} m |",
            flush=True,
        )
        assert 0 < triangles <= 2500 and w <= 10 and d <= 10.5 and h <= 100
        path = out / building.__name__
        bpy.ops.wm.save_as_mainfile(filepath=str(path.with_suffix(".blend")))
        bpy.ops.export_scene.gltf(
            filepath=str(path.with_suffix(".glb")),
            export_format="GLB",
            export_yup=True,
            export_texcoords=False,
            export_normals=True,
        )
        if args.preview:
            preview(path.with_suffix(".png"), h)
