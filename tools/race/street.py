"""Instanced road furniture and waterfront props. Coordinates use game axes, in metres.

blender -b --factory-startup --python-exit-code 1 -P tools/race/street.py -- OUTPUT [--preview]
"""

import argparse
import sys
from itertools import pairwise
from math import cos, pi, sin, tau
from pathlib import Path
from random import Random

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from landmarks import PALETTE, Part, material

PALETTE.update(
    {
        "Accent": "3cecb8",
        "Neon": "abcefa",
        "Ink": "0d1722",
        "Steel": "53677a",
        "Billboard": "152b57",
        "Coconut": "a07839",
        "Bark": "775544",
        "BarkLight": "98745d",
        "BarkDark": "563f35",
        "Crown": "608039",
        "Fern": "38965d",
        "Palm": "287953",
        "PalmDark": "1b5b47",
        "Frond": "69ad49",
        "Lime": "90b740",
        "Slate": "2a425c",
        "Marine": "0e2841",
        "Nautical": "1851c9",
        "Cloud": "fafafa",
        "Teak": "b78053",
        "Timber": "855633",
        "GlassMarine": "173954",
        "EmitRed": "ff3862",
        "Maroon": "772434",
    }
)
signs = (-1, 1)
V = Vector


class Module(Part):
    """Game-space builder with independent materials for extruded faces and sides."""

    def vertices(self, pts):
        start = len(self.verts)
        self.verts.extend((self.side * x, -z, y) for x, y, z in pts)
        return start

    def face3(self, mat, points):
        i = self.vertices(points)
        self.face(mat, list(range(i, i + len(points))))

    def prism(self, mat, pts, offset, edge=None):
        """Planar outline with outward caps and side faces."""
        normal = sum((V(p).cross(V(q)) for p, q in zip(pts, pts[1:] + pts[:1])), V((0, 0, 0)))
        if normal.dot(V(offset)) > 0:
            pts = pts[::-1]
        n = len(pts)
        i = self.vertices(pts + [V(v) + V(offset) for v in pts])
        self.face(mat, list(range(i, i + n)))
        self.face(mat, list(reversed(range(i + n, i + 2 * n))))
        for j in range(n):
            a, b = i + j, i + (j + 1) % n
            self.face(edge or mat, (a, a + n, b + n, b))

    def extrude(self, mat, z, depth, profile, edge=None):
        self.prism(mat, [(x, y, z) for x, y in profile], (0, 0, depth), edge)

    def grid(self, mat, sections, ring=False, flip=False):
        i = self.vertices([pt for row in sections for pt in row])
        n = len(sections[0])
        for r in range(len(sections) - 1):
            for j in range(n - 1 + ring):
                a, b = i + r * n + j, i + r * n + (j + 1) % n
                face = (a, a + n, b + n, b)
                self.face(mat if isinstance(mat, str) else mat[r], face[::-1] if flip else face)

    def pipe(self, mat, profile, n=8, cap=False):
        """Cross sections are x, y, z, radius. Up is +Y."""
        rings = [
            [(x + r * cos(tau * i / n), y, z + r * sin(tau * i / n)) for i in range(n)]
            for x, y, z, r in profile
        ]
        self.grid(mat, rings, ring=True)
        if cap:
            self.face3(mat if isinstance(mat, str) else mat[0], rings[0])
            self.face3(mat if isinstance(mat, str) else mat[-1], rings[-1][::-1])

    def beam(self, mat, a, b, d, h=None):
        direction = (V(b) - V(a)).normalized()
        x = direction.cross(V((0, 1, 0) if abs(direction.y) < 0.95 else (0, 0, 1))).normalized()
        y = direction.cross(x)
        x *= d / 2
        y *= (h or d) / 2
        self.prism(mat, [V(a) - x - y, V(a) + x - y, V(a) + x + y, V(a) - x + y], V(b) - V(a))


def lamp():
    mast = Module("Vega / tapered mast")
    mast.pipe(
        ["Carbon", "Graphite", "ChromeSteel", "Carbon", "Accent", "ChromeSteel", "Carbon", "ChromeSteel"],
        [
            (0, 0, 0, 0.296),
            (0, 0.17, 0, 0.293),
            (0, 0.28, 0, 0.202),
            (0, 0.86, 0, 0.175),
            (0, 1.06, 0, 0.167),
            (0, 1.16, 0, 0.162),
            (0, 1.27, 0, 0.138),
            (0.097, 5.91, 0, 0.107),
            (0.074, 6.4, 0, 0.102),
        ],
        8,
        True,
    )
    mast.plate("Graphite", -0.202, 0.404, 0, 0.875, 0.353, 0.648, 0.067, "Steel")
    mast.plate("Ink", -0.212, 0.018, 0, 0.858, 0.227, 0.443, 0.043)
    for i in range(3):
        mast.plate("Accent", -0.219, 0.008, 0, 0.733 + i * 0.123, 0.15, 0.042)
    # A rising carbon stabilizer and retroreflective stripe just above the barrier.
    mast.extrude(
        "Steel", -0.07, 0.14, [(0.044, 3.67), (0.285, 5.7), (0.288, 6.56), (0.016, 6.579), (-0.052, 5.73)]
    )
    mast.line("Neon", -0.074, 0.149, (0.142, 5.148), (0.223, 5.876), 0.038)
    for s in signs:
        mast.beam("Graphite", (-0.008, 0.966, 0.13 * s), (-0.184, 1.39, 0.279 * s), 0.054, 0.088)
        mast.beam("ChromeSteel", (-0.184, 1.39, 0.279 * s), (-0.102, 1.49, 0.279 * s), 0.057, 0.086)
        mast.beam("Carbon", (-0.177, 1.395, 0.279 * s), (-0.193, 0.989, 0.279 * s), 0.071)
    mast.build()

    head = Module("Vega / split OLEDs")
    head.extrude(
        "ChromeSteel",
        -0.128,
        0.256,
        [
            (0.193, 5.91),
            (0.286, 6.537),
            (-0.267, 7.143),
            (-1.163, 7.488),
            (-1.318, 7.239),
            (-0.489, 6.865),
            (-0.027, 5.994),
        ],
        "Carbon",
    )
    head.extrude(
        "Accent",
        -0.133,
        0.266,
        [(0.18, 6.581), (-0.255, 7.081), (-0.756, 7.271), (-0.292, 6.993), (0.068, 6.612)],
    )
    for s in signs:
        z = s * 0.229
        head.beam("Carbon", (-0.288, 6.994, 0), (-1.59, 7.527, z), 0.088, 0.099)
        # Two independent blades with blade fins and a luminous edge.
        head.extrude(
            "Carbon",
            z - 0.139,
            0.278,
            [(-0.57, 7.167), (-1.22, 7.549), (-2.634, 7.787), (-3.42, 7.784), (-3.282, 7.586), (-1.342, 7.309)],
            "Graphite",
        )
        head.extrude(
            "EmitWhite",
            z - 0.114,
            0.228,
            [(-1.219, 7.265), (-1.279, 7.343), (-3.315, 7.627), (-3.261, 7.527), (-1.395, 7.254)],
            "EmitWhite",
        )
        head.line("Accent", z - 0.144, 0.29, (-1.482, 7.432), (-3.292, 7.69), 0.037)
        head.line("Chrome", z - 0.142, 0.284, (-2.997, 7.679), (-3.147, 7.765), 0.041)
        for k in range(3):
            x = -0.962 - k * 0.091
            head.line("Steel", z - 0.143, 0.286, (x, 7.302 + 0.033 * k), (x - 0.026, 7.376 + 0.043 * k), 0.034)
    head.build()


def chevron():
    chassis = Module("Direction / crash mount")
    chassis.pipe(
        ["Carbon", "Steel", "ChromeSteel", "Carbon", "Accent"],
        [
            (0, 0, 0.056, 0.241),
            (0, 0.208, 0.056, 0.234),
            (0, 0.298, 0.056, 0.119),
            (0, 1.02, 0.056, 0.109),
            (0, 1.229, 0.056, 0.105),
            (0, 1.992, 0.056, 0.094),
        ],
        8,
        True,
    )
    for s in signs:
        chassis.line("ChromeSteel", 0.022, 0.118, (0, 0.952), (s * 0.648, 1.632), 0.092)
        chassis.plate("Carbon", 0.02, 0.169, s * 0.438, 1.502, 0.228, 0.161, 0.026)
    chassis.plate("ChromeSteel", -0.095, 0.228, 0, 2.088, 1.93, 1.508, 0.176, "Graphite")
    chassis.plate("Carbon", -0.126, 0.047, 0, 2.088, 1.859, 1.445, 0.141)
    chassis.plate("Ink", -0.146, 0.033, 0, 2.088, 1.753, 1.337, 0.12)
    chassis.build()
    face = Module("Direction / illuminated blades")
    for i in range(2):
        x = 0.685 - 0.735 * i
        face.extrude(
            "EmitWhite" if i == 1 else "Accent",
            -0.198,
            0.061,
            [
                (x, 1.574),
                (x - 0.343, 1.574),
                (x - 0.777, 2.088),
                (x - 0.343, 2.602),
                (x, 2.602),
                (x - 0.417, 2.088),
            ],
            "Steel",
        )
    for s in signs:
        face.line("Accent", -0.149, 0.013, (-0.609, 2.088 + s * 0.691), (0.609, 2.088 + s * 0.691), 0.027)
        for t in signs:
            face.disk("Chrome", -0.154, 0.038, 0.823 * t, 2.088 + 0.579 * s, 0.029, 6)
    face.build()


def gantry():
    for s in signs:
        p = Module("Timing / track right" if s > 0 else "Timing / track left", s)
        x = 7.72
        p.plate("Graphite", -0.519, 1.038, x, 0.307, 0.974, 0.614, 0.064)
        p.plate("Carbon", -0.461, 0.922, x, 1.317, 0.791, 1.921, 0.119, "Steel")
        p.plate("ChromeSteel", -0.481, 0.962, x, 2.148, 0.814, 0.189, 0.037)
        p.plate("Accent", -0.487, 0.975, x, 1.977, 0.832, 0.091)
        p.plate("CarbonDark", -0.484, 0.039, x, 1.207, 0.583, 1.219, 0.074)
        for i in range(3):
            y = 0.793 + i * 0.287
            p.line("Accent", -0.496, 0.033, (x - 0.207, y), (x + 0.207, y + 0.173), 0.104)
        # Four vertical chords. The web connects front to back and side to side.
        for a in signs:
            for b in signs:
                p.beam(
                    "ChromeSteel", (x + a * 0.288, 2.203, b * 0.336), (x + a * 0.288, 7.937, b * 0.336), 0.114
                )
            for i in range(5):
                z = 0.338 * (-1) ** i
                y = 2.221 + i * 0.733
                p.beam("Steel", (x + 0.286 * a, y, z), (x + 0.286 * a, y + 0.733, -z), 0.076)
            p.beam("Graphite", (x + a * 0.287, 2.243, -0.41), (x + a * 0.287, 5.837, -0.41), 0.122, 0.096)
            p.beam("Accent", (x + a * 0.287, 2.243, -0.478), (x + a * 0.287, 5.837, -0.478), 0.052, 0.025)
        for i in range(5):
            dx = 0.286 * (-1) ** i
            y = 2.221 + i * 0.733
            p.beam("ChromeSteel", (x + dx, y, -0.332), (x - dx, y + 0.733, -0.332), 0.069)
        # Outer spines, start lights, safety plate and an inspection strip.
        p.plate("Carbon", -0.617, 1.234, x, 6.978, 1.431, 2.531, 0.211, "Graphite")
        p.plate("Steel", -0.646, 0.058, x, 6.939, 1.208, 2.273, 0.164)
        p.plate("Ink", -0.674, 0.041, x, 6.939, 1.085, 2.129, 0.128)
        for i in range(3):
            y = 6.305 + i * 0.631
            p.disk("Graphite", -0.741, 0.106, x, y, 0.295, 10)
            p.disk("Maroon", -0.749, 0.022, x, y, 0.236, 10)
            p.disk("Accent" if i == 0 else "EmitRuby", -0.76, 0.022, x, y, 0.175, 10)
        p.beam("ChromeSteel", (x + 0.684, 5.87, 0.4), (x + 0.684, 8.472, 0.4), 0.061)
        p.plate("EmitRuby", 0.316, 0.164, x + 0.684, 8.48, 0.14, 0.179, 0.036)
        p.build()

    arch = Module("Timing / Warren lattice")
    for z in (-0.387, 0.387):
        for y in (5.834, 8.037):
            arch.beam("ChromeSteel", (-7.76, y, z), (7.76, y, z), 0.183, 0.199)
        arch.beam("ChromeSteel", (-7.76, 8.834, z), (7.76, 8.834, z), 0.125)
        for i in range(16):
            x = -7.7325 + i * 0.967
            a, b = (8.064, 8.832) if i % 2 else (8.832, 8.064)
            arch.beam("Steel", (x, a, z), (x + 0.967, b, z), 0.097)
    for i in range(9):
        x = -7.7325 + i * 1.934
        arch.beam("Graphite", (x, 8.833, -0.429), (x, 8.833, 0.429), 0.088)
    arch.beam("Neon", (-7.761, 8.688, -0.409), (7.761, 8.688, -0.409), 0.049, 0.08)
    arch.build()

    screen = Module("Timing / display housing")
    screen.plate("Carbon", -0.532, 0.859, 0, 6.95, 14.446, 2.20, 0.125, "Graphite")
    screen.plate("Ink", -0.553, 0.064, 0, 6.95, 13.88, 1.885, 0.033)
    for s in signs:
        screen.plate("Accent", -0.559, 0.058, 0, 6.95 + s * 0.994, 13.906, 0.045)
        screen.plate("Chrome", -0.558, 0.061, s * 6.974, 6.95, 0.058, 1.907)
        screen.plate("EmitWhite", -0.269, 0.537, s * 3.765, 5.749, 5.977, 0.068)
    for i in range(7):
        x = -6.71 + i * 1.977
        screen.line("Steel", 0.332, 0.092, (x, 5.981), (x + 1.553, 7.916), 0.088)
    screen.build()

    # UV top-left in glTF is (0,0), matching the WebGL atlas orientation.
    board = Module("Timing / 8-to-1 ticker")
    board.face3("Billboard", [(-6.8, 7.8, -0.57), (6.8, 7.8, -0.57), (6.8, 6.1, -0.57), (-6.8, 6.1, -0.57)])
    board.build()
    mesh = bpy.data.objects[board.name].data
    uv = mesh.uv_layers.new(name="Face")
    uv.data.foreach_set("uv", [0, 1, 1, 1, 1, 0, 0, 0])


def palm():
    rng = Random(8453)
    tree = Module("Pacific / swept trunk")
    # A slight leeward bend and flared collar. Ring intervals shorten near the top.
    bark = []
    for t, r in [
        (0, 0.39),
        (0.04, 0.27),
        (0.15, 0.212),
        (0.33, 0.17),
        (0.56, 0.148),
        (0.73, 0.13),
        (0.865, 0.111),
        (0.936, 0.13),
        (0.949, 0.193),
        (0.955, 0.137),
        (0.962, 0.199),
        (0.97, 0.155),
        (0.978, 0.199),
        (0.987, 0.161),
        (1, 0.192),
    ]:
        bark.append((0.68 * sin(t * pi * 0.7), 7 * t, 0.37 * t * t, r))
    tree.pipe(
        [
            "BarkDark",
            "Bark",
            "BarkLight",
            "Bark",
            "BarkLight",
            "Bark",
            "BarkLight",
            "Bark",
            "BarkDark",
            "Bark",
            "BarkDark",
            "Bark",
            "BarkDark",
            "Crown",
        ],
        bark,
        6,
        True,
    )
    # Last year's leaf scars.
    for i in range(2):
        t = 0.863 + i * 0.037
        x, z = 0.68 * sin(t * pi * 0.7), 0.37 * t * t
        tree.pipe("BarkDark", [(x, 7 * t, z, 0.142), (x, 7 * t + 0.031, z, 0.149)], 6)
    for i in range(4):
        x = 0.55 + 0.244 * cos(i * pi * 0.5)
        z = 0.37 + 0.244 * sin(i * pi * 0.5)
        y = 6.828 - 0.07 * (i % 2)
        for j in range(4):
            a = j * pi * 0.5 + i * 0.7
            b = a + pi * 0.5
            p = (x + 0.158 * cos(a), y, z + 0.158 * sin(a))
            q = (x + 0.158 * cos(b), y, z + 0.158 * sin(b))
            tree.face3("Coconut", [(x, y + 0.176, z), q, p])
            tree.face3("Bark", [(x, y - 0.193, z), p, q])
    tree.build()

    fronds = Module("Pacific / feather fronds")
    origin = V((bark[-1][0], 7, bark[-1][2]))
    # Layers have separate vaults and distinct wind-swept silhouettes.
    for tier, (count, length, rise, fall, swell, width, n) in enumerate(
        [
            (8, 2.454, 1.83, 3.856, 0.17, 0.44, 9),
            (7, 3.158, 3.363, 3.834, 0.677, 0.494, 9),
            (4, 2.442, 4.087, 2.383, 0.465, 0.419, 7),
            (2, 0.986, 3.59, 1.679, 0.106, 0.257, 5),
        ]
    ):
        for k in range(count):
            a = k * tau / count + 0.559 * tier + rng.uniform(-0.184, 0.184)
            radial = V((cos(a), 0, sin(a)))
            lateral = V((-sin(a), 0, cos(a)))
            extent = length * rng.uniform(0.905, 1.143)
            tilt = rng.uniform(-0.45, 0.51)
            bend = rng.uniform(-0.34, 0.284)
            droop = fall * rng.uniform(0.951, 1.03)

            def spine(t, radial=radial, extent=extent, lateral=lateral, bend=bend, rise=rise, droop=droop):
                return (
                    origin
                    + radial * (extent * t)
                    + lateral * (bend * t * t)
                    + V((-0.301 * t * t, rise * t - droop * t * t, 0.057 * t))
                )

            # Sweep leaflets off both sides of the rachis. Splits to the midrib
            # keep the feathered silhouette readable against the horizon.
            for side in signs:

                def blade(t, side=side, width=width, lateral=lateral, tilt=tilt, spine=spine, swell=swell):
                    span = width * (sin(pi * t) ** 0.67) * rng.uniform(0.826, 1.165)
                    return (
                        spine(t + 0.33 * (1 - t) * sin(pi * t) ** 0.54)
                        + lateral * (span * side)
                        + V((0, span * (tilt * side - 0.57 - swell * 0.17), 0))
                    )

                for j in range(n):
                    u = j / n
                    v = (j + 1) / n
                    if j == 0:
                        pts = [spine(u), spine(v), blade(v)]
                    elif j == n - 1:
                        pts = [spine(u), spine(v), blade(u)]
                    else:
                        pts = [spine(u), spine(v), blade(v - 0.016), blade(u + 0.009)]
                    palette = [("PalmDark", "Palm"), ("Palm", "Fern"), ("Fern", "Frond"), ("Frond", "Lime")][
                        tier
                    ]
                    fronds.face3(rng.choice(palette), pts[::-1] if side > 0 else pts)
            if tier < 2:
                fronds.grid(
                    "Crown",
                    [
                        [spine(t) - lateral * r, spine(t) + lateral * r]
                        for t, r in [(0, 0.047), (0.317, 0.028), (0.675, 0.009)]
                    ],
                    flip=True,
                )
    fronds.build()


def yacht():
    # Deck line stations are z, half beam, sheer and underwater chine.
    waterline = [
        (-5.515, 1.523, 1.172, -0.672),
        (-5.072, 1.746, 1.191, -0.746),
        (-3.906, 1.831, 1.253, -0.842),
        (-2.332, 1.846, 1.312, -0.965),
        (-0.321, 1.844, 1.374, -1.112),
        (1.536, 1.769, 1.43, -1.073),
        (2.727, 1.598, 1.483, -0.971),
        (3.994, 1.272, 1.54, -0.869),
        (4.973, 0.86, 1.642, -0.672),
        (5.774, 0.336, 1.788, -0.406),
        (6.024, 0.027, 1.88, -0.181),
    ]
    hull = Module("Pacific 40 / hard chine hull")
    for s in signs:
        for mat, section in [
            ("Marine", [(0, -0.011), (0.606, 0.08), (0.819, 0.235), (0.889, 0.356)]),
            ("Nautical", [(0.889, 0.356), (0.904, 0.389)]),
            ("Cloud", [(0.904, 0.389), (0.963, 0.624)]),
            ("Slate", [(0.963, 0.624), (0.96, 0.649)]),
            ("GlassMarine", [(0.96, 0.649), (0.971, 0.755)]),
            ("Cloud", [(0.971, 0.755), (0.997, 0.919)]),
            ("ChromeSteel", [(0.997, 0.919), (1, 0.958)]),
            ("Cloud", [(1, 0.958), (0.976, 1)]),
            ("Ceramic", [(0.976, 1), (0.833, 0.997)]),
            ("Teak", [(0.833, 0.997), (0, 0.995)]),
        ]:
            hull.grid(
                mat,
                [[(s * x * w, d + (h - d) * t, z) for x, t in section] for z, w, h, d in waterline],
                flip=s > 0,
            )
        # White pillars in the continuous hull window.
        for i in (2, 3, 5, 6, 7):
            z, w, h, d = waterline[i]
            hull.face3(
                "Ceramic",
                [
                    (s * w * x, d + (h - d) * r, z + o)
                    for x, r, o in [
                        (0.976, 0.61, -0.151),
                        (0.976, 0.61, -0.053),
                        (0.982, 0.773, 0.157),
                        (0.982, 0.773, 0.063),
                    ]
                ],
            )
        # Bow railing, forward cleat and accent strip on the teak deck.
        rails = []
        for z, w, h, _ in waterline[3:]:
            x = s * w * 0.904
            hull.beam("ChromeSteel", (x, h - 0.03, z), (x, h + 0.373, z), 0.034)
            rails.append((x, h + 0.352, z))
        for u, v in pairwise(rails):
            hull.beam("Chrome", u, v, 0.042)
        hull.grid(
            "Timber", [[(s * w * f, h - 0.005, z) for f in (0.552, 0.574)] for z, w, h, _ in waterline[4:]]
        )
    hull.extrude(
        "Cloud",
        -5.533,
        0.125,
        [
            (-1.498, 1.152),
            (1.498, 1.152),
            (1.415, 0.271),
            (0.854, -0.472),
            (0, -0.65),
            (-0.854, -0.472),
            (-1.415, 0.271),
        ],
    )
    hull.plate("Cloud", 5.996, 0.033, 0, 0.921, 0.058, 1.917)
    hull.beam("ChromeSteel", (-0.35, 2.126, 5.77), (0.35, 2.126, 5.77), 0.043)
    hull.plate("Marine", -5.557, 0.092, 0, 0.788, 2.51, 0.39, 0.091)
    hull.plate("Chrome", -5.568, 0.034, 0, 0.733, 1.41, 0.051)
    hull.prism(
        "Teak",
        [
            (x, 0.417, z)
            for x, z in [
                (-1.597, -5.453),
                (-1.47, -6.168),
                (-1.322, -6.256),
                (1.322, -6.256),
                (1.47, -6.168),
                (1.597, -5.453),
            ]
        ],
        (0, -0.124, 0),
        "Cloud",
    )
    hull.build()

    cabin = Module("Pacific 40 / swept glasshouse")
    # Overlapping cabin skirts, dark split windscreen and floating roof.
    for s in signs:
        cabin.grid(
            "Cloud",
            [
                [
                    (s * w * u, b + (h - b) * r, z)
                    for u, r in [(1, 0), (1, 0.347), (0.939, 0.832), (0.842, 1), (0, 1)]
                ]
                for z, w, b, h in [
                    (-3.63, 1.481, 1.165, 1.758),
                    (-2.181, 1.453, 1.213, 1.851),
                    (0.617, 1.454, 1.31, 1.936),
                    (2.444, 1.26, 1.399, 1.887),
                    (3.15, 1.021, 1.436, 1.825),
                    (3.848, 0.692, 1.495, 1.69),
                ]
            ],
            flip=s > 0,
        )
        cabin.grid(
            "GlassMarine",
            [
                [
                    (s * w * x, b + (h - b) * y, z)
                    for x, y in [(1, 0), (0.975, 0.222), (0.871, 0.896), (0.818, 0.973), (0.633, 1), (0, 1)]
                ]
                for z, w, b, h in [
                    (-2.864, 1.348, 1.601, 2.377),
                    (-2.398, 1.373, 1.701, 2.658),
                    (-1.73, 1.356, 1.732, 2.918),
                    (-0.585, 1.34, 1.737, 2.971),
                    (0.373, 1.297, 1.779, 2.886),
                    (0.958, 1.236, 1.791, 2.721),
                    (1.79, 1.146, 1.85, 2.32),
                    (2.339, 0.977, 1.821, 1.903),
                ]
            ],
            flip=s > 0,
        )
        cabin.grid(
            "Cloud",
            [
                [(s * w * u, h + v, z) for u, v in [(1, 0), (0.981, 0.081), (0.86, 0.133), (0, 0.154)]]
                for z, w, h in [
                    (-2.753, 1.139, 2.784),
                    (-2.394, 1.22, 2.841),
                    (-1.763, 1.226, 2.887),
                    (-0.639, 1.231, 2.892),
                    (0.537, 1.174, 2.776),
                    (0.969, 1.018, 2.637),
                ]
            ],
            flip=s > 0,
        )
        cabin.beam("Nautical", (s * 1.342, 1.715, -2.634), (s * 1.114, 2.899, -1.825), 0.217, 0.183)
        cabin.beam("Ceramic", (s * 1.358, 1.736, -2.237), (s * 1.116, 2.918, -1.566), 0.116, 0.087)
        cabin.beam("Chrome", (s * 1.296, 1.782, 0.527), (s * 1.096, 2.833, -0.216), 0.052)
        cabin.beam("Neon", (s * 1.421, 1.513, -2.713), (s * 1.398, 1.644, 1.193), 0.041)
        cabin.plate("Teak", -5.119, 1.599, s * 0.739, 1.373, 1.346, 0.213, 0.085, "Cloud")
        cabin.plate("Ceramic", -5.079, 1.485, s * 0.738, 1.506, 1.284, 0.104, 0.031)
        cabin.plate("Ceramic", -3.936, 0.355, s * 0.739, 1.636, 1.28, 0.256, 0.066)
        cabin.plate("Nautical", -3.907, 0.226, s * 0.739, 1.793, 0.732, 0.113, 0.044)
        cabin.beam("ChromeSteel", (s * 0.897, 2.973, -1.453), (s * 0.592, 3.443, -1.674), 0.073)
        # Coloured running lights and two teak stern steps.
        cabin.plate("EmitMint" if s > 0 else "EmitRed", -1.673, 0.173, s * 1.262, 2.914, 0.112, 0.077, 0.02)
        for j in range(2):
            cabin.plate(
                "Teak", -5.928 + 0.201 * j, 0.437, s * 1.102, 0.655 + 0.251 * j, 0.599, 0.102, 0.031, "Ceramic"
            )
    cabin.plate("GlassMarine", -2.874, 0.156, 0, 1.996, 2.514, 0.777, 0.175)
    cabin.plate("Cloud", -2.821, 0.31, 0, 2.808, 2.33, 0.176, 0.068)
    cabin.plate("Nautical", -2.831, 0.045, 0, 2.796, 1.753, 0.071)
    cabin.plate("ChromeSteel", -1.74, 0.158, 0, 3.44, 1.582, 0.098, 0.03)
    cabin.pipe(
        ["Graphite", "Cloud", "Ceramic", "Cloud"],
        [
            (0, 3.469, -1.691, 0.264),
            (0, 3.546, -1.691, 0.315),
            (0, 3.737, -1.691, 0.302),
            (0, 3.836, -1.691, 0.207),
            (0, 3.902, -1.691, 0.042),
        ],
        12,
        True,
    )
    cabin.beam("ChromeSteel", (0, 3.04, -1.182), (0, 4.522, -1.388), 0.067)
    cabin.plate("EmitWhite", -1.428, 0.093, 0, 4.503, 0.088, 0.111, 0.028)
    cabin.beam("Chrome", (0, 1.149, -5.401), (0, 2.504, -5.867), 0.04)
    cabin.face3("Nautical", [(0, 2.487, -5.865), (0, 2.011, -5.713), (0.16, 2.233, -6.632)])
    cabin.build()


def inspect(name):
    count = 0
    pts = []
    for obj in bpy.context.scene.objects:
        m = obj.data
        m.calc_loop_triangles()
        assert all(t.area > 1e-10 for t in m.loop_triangles), obj.name
        count += len(m.loop_triangles)
        pts.extend((p.co.x, p.co.z, -p.co.y) for p in m.vertices)
    bounds = [(round(min(a), 3), round(max(a), 3)) for a in zip(*pts)]
    print(name, count, "triangles", bounds, flush=True)
    assert count <= (3000 if name in ("gantry", "yacht") else 900)
    if name == "gantry":
        assert all(abs(x) >= 7.2 or y >= 5.7 for x, y, z in pts)


def preview(name, path):
    scene = bpy.context.scene
    for obj in scene.objects:
        obj.scale.x = -1
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 3
    scene.cycles.max_bounces = 2
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 830
    scene.render.resolution_y = 620
    scene.render.resolution_percentage = 100
    scene.world = bpy.data.worlds.new("Studio")
    scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.318, 0.407, 0.565, 1)
    for leaf in ("Palm", "PalmDark", "Fern", "Frond", "Lime", "Bark", "BarkLight", "BarkDark"):
        if leaf in bpy.data.materials:
            material(leaf).node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.785
    scene.view_settings.view_transform = "Standard"
    bpy.ops.object.light_add(type="SUN", rotation=(-0.786, 0.27, -0.721))
    bpy.context.object.data.energy = 4.19
    bpy.ops.mesh.primitive_plane_add(size=200)
    bpy.context.object.data.materials.append(material("Slate" if name == "yacht" else "Graphite"))
    params = {
        "lamp": ((5.3, 13.811, 2.882), (1.389, 0, 4.059)),
        "chevron": ((1.546, 5.681, 2.388), (0, 0, 1.494)),
        "gantry": ((9, 26, 3.988), (0, 0, 4.193)),
        "palm": ((6, 16, 5.698), (0, 0, 4.478)),
        "yacht": ((12.97, 11.61, 6.728), (0, 0.301, 1.613)),
    }
    pos, target = params[name]
    bpy.ops.object.camera_add(location=pos)
    cam = scene.camera = bpy.context.object
    cam.rotation_euler = (V(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = 42
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("out", type=Path)
    parser.add_argument("--preview", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = args.out.resolve()
    out.mkdir(exist_ok=True, parents=True)
    for build in (lamp, chevron, gantry, palm, yacht):
        name = build.__name__
        bpy.ops.wm.read_factory_settings(use_empty=True)
        build()
        inspect(name)
        bpy.ops.wm.save_as_mainfile(filepath=str(out / f"{name}.blend"))
        bpy.ops.export_scene.gltf(
            filepath=str(out / f"{name}.glb"),
            export_format="GLB",
            export_yup=True,
            export_normals=True,
            export_texcoords=name == "gantry",
        )
        if args.preview:
            preview(name, out / f"{name}.png")


if __name__ == "__main__":
    main()
