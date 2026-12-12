"""Race the Weekend | Build the three circuit landmarks with Blender 5.2.

blender --background --factory-startup --python-exit-code 1 --python landmarks.py -- OUTDIR [--preview]
The preview camera mirrors X to match the racer's +Z-forward view.
"""

import argparse
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

PALETTE = {
    "Carbon": "202B3A",
    "CarbonDark": "0A111B",
    "Graphite": "3B4963",
    "Chrome": "B0C4D0",
    "ChromeSteel": "667692",
    "Ceramic": "E7F5FF",
    "EmitWhite": "F0FCFF",
    "EmitMint": "50FFC7",
    "Emerald": "008E73",
    "Seafoam": "82EFBC",
    "Brass": "DA9854",
    "RotorSteel": "7C9CAA",
    "RotorLight": "B6DED9",
    "RotorDark": "394B60",
    "Scarlet": "EB2031",
    "Oxblood": "80132E",
    "Coral": "FF5240",
    "EmitRuby": "FF293A",
    "EmitGold": "FFAC45",
    "EmitLemon": "FFED94",
    "Plum": "392256",
    "Indigo": "6441A4",
    "Iris": "A88CEA",
    "EmitViolet": "AD6CFF",
    "EmitPink": "FF5099",
}


def linear(c):
    c /= 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def material(name):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    rgb = bytes.fromhex(PALETTE[name])
    color = tuple(linear(x) for x in rgb) + (1,)
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = color
    shader = mat.node_tree.nodes.get("Principled BSDF").inputs
    shader["Base Color"].default_value = color
    shader["Roughness"].default_value = 0.33
    if name.startswith("Emit"):
        shader["Emission Color"].default_value = color
        shader["Emission Strength"].default_value = 1.7
    if name.startswith(("Chrome", "Rotor", "Brass")):
        shader["Metallic"].default_value = 0.68
    return mat


class Part:
    """Author individual Blender objects in road coordinates. Dimensions are in metres."""

    def __init__(self, name, side=1):
        self.name = name
        self.side = side
        self.verts = []
        self.faces = []
        self.materials = {}
        self.slots = []

    def face(self, mat, indices):
        self.faces.append(indices if self.side > 0 else indices[::-1])
        self.slots.append(self.materials.setdefault(mat, len(self.materials)))

    def extrude(self, mat, z, depth, profile, edge=None):
        # A clockwise path in the game's XY plane faces the approaching camera.
        # Keep a 17 m wide, 6.5 m high envelope clear for the road and side barriers.
        assert all(abs(x) >= 8.5 or y >= 6.5 for x, y in profile), self.name
        n = len(profile)
        if sum(p[0] * q[1] - p[1] * q[0] for p, q in zip(profile, profile[1:] + profile[:1])) > 0:
            profile = profile[::-1]
        base = len(self.verts)
        for plane in (z, z + depth):
            self.verts.extend((self.side * x, -plane, y) for x, y in profile)
        self.face(mat, list(range(base, base + n)))
        self.face(mat, list(reversed(range(base + n, base + 2 * n))))
        for i in range(n):
            a = base + i
            b = base + (i + 1) % n
            self.face(edge or mat, (a, a + n, b + n, b))

    def plate(self, mat, z, depth, x, y, width, height, cut=0, edge=None):
        a, b, c, d = x - width / 2, x + width / 2, y - height / 2, y + height / 2
        profile = [(a, c), (a, d), (b, d), (b, c)]
        if cut:
            assert 2 * cut < min(width, height)
            profile = [
                (a, c + cut),
                (a, d - cut),
                (a + cut, d),
                (b - cut, d),
                (b, d - cut),
                (b, c + cut),
                (b - cut, c),
                (a + cut, c),
            ]
        self.extrude(mat, z, depth, profile, edge)

    def line(self, mat, z, depth, start, end, width, edge=None):
        x, y = start
        u, v = end
        r = width / (2 * math.hypot(u - x, v - y))
        a, b = r * (v - y), r * (x - u)
        self.extrude(mat, z, depth, [(x + a, y + b), (u + a, v + b), (u - a, v - b), (x - a, y - b)], edge)

    def disk(self, mat, z, depth, cx, cy, radius, sides):
        self.extrude(mat, z, depth, [polar(cx, cy, radius, i / sides) for i in range(sides)])

    def arc(self, mat, z, depth, cx, cy, radius, width, start, end, steps):
        t = [start + (end - start) * i / steps for i in range(steps + 1)]
        self.extrude(
            mat,
            z,
            depth,
            [polar(cx, cy, radius, u) for u in t] + [polar(cx, cy, radius - width, u) for u in t[::-1]],
        )

    def build(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.verts, [], self.faces)
        assert not mesh.validate(), self.name
        for name in self.materials:
            mesh.materials.append(material(name))
        mesh.polygons.foreach_set("material_index", self.slots)
        mesh.update()
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)


def polar(x, y, r, turn):
    return x + r * math.cos(turn * math.tau), y + r * math.sin(turn * math.tau)


# Custom trackside stencil lettering, each outline drawn on a 10 x 12 grid.
GLYPHS = {
    "N": [[(0, 0), (0, 12), (3, 12), (7, 5), (7, 12), (10, 12), (10, 0), (7, 0), (3, 7), (3, 0)]],
    "V": [[(0, 12), (3, 12), (5, 4), (7, 12), (10, 12), (6.8, 0), (3.2, 0)]],
    "D": [
        [(0, 0), (0, 12), (3, 12), (3, 0)],
        [
            (3, 0),
            (3, 2.8),
            (6, 2.8),
            (7, 3.8),
            (7, 8.2),
            (6, 9.2),
            (3, 9.2),
            (3, 12),
            (7.4, 12),
            (10, 9.4),
            (10, 2.6),
            (7.4, 0),
        ],
    ],
    "A": [
        [(0, 0), (3.3, 12), (6.7, 12), (10, 0), (7, 0), (5, 8), (3, 0)],
        [(3.1, 2), (3.7, 4.4), (6.3, 4.4), (6.9, 2)],
    ],
    "T": [[(0, 12), (10, 12), (10, 9), (6.5, 9), (6.5, 0), (3.5, 0), (3.5, 9), (0, 9)]],
    "S": [
        [
            (0, 0),
            (0, 2.8),
            (6.8, 2.8),
            (6.8, 4.6),
            (2, 4.6),
            (0, 6.6),
            (0, 10),
            (2, 12),
            (10, 12),
            (10, 9.2),
            (3.2, 9.2),
            (3.2, 7.4),
            (8, 7.4),
            (10, 5.4),
            (10, 2),
            (8, 0),
        ]
    ],
    "L": [[(0, 12), (3.2, 12), (3.2, 2.8), (10, 2.8), (10, 0), (0, 0)]],
    "K": [
        [(0, 12), (3, 12), (3, 7), (6.4, 12), (10, 12), (5.9, 6.2), (10, 0), (6.2, 0), (3, 5), (3, 0), (0, 0)]
    ],
    "c": [
        [
            (1.7, 0),
            (0, 1.7),
            (0, 6),
            (1.7, 7.7),
            (6.4, 7.7),
            (6.4, 5.5),
            (2.6, 5.5),
            (2.6, 2.2),
            (6.4, 2.2),
            (6.4, 0),
        ]
    ],
}


def ticker(stock, accent, z, center, scale):
    p = Part(stock + " | illuminated type")
    for i, letter in enumerate(stock + "c"):
        for outline in GLYPHS[letter]:
            points = [(scale * (x + 11.6 * i - 27.0 + y * 0.14), center + scale * (y - 6)) for x, y in outline]
            p.extrude(accent if letter == "c" else "EmitWhite", z, 0.20, points, "ChromeSteel")
    p.build()


def turbine(side):
    x, y = 10.8, 11.2
    p = Part("Cooling shroud", side)
    p.plate("Carbon", -3.25, 6.5, x, y, 8.25, 8.25, 1.68, "Graphite")
    p.disk("ChromeSteel", -3.37, 0.18, x, y, 3.94, 32)
    p.disk("CarbonDark", -3.42, 0.16, x, y, 3.79, 48)
    for i in range(8):
        p.arc("EmitMint", -3.48, 0.065, x, y, 3.68, 0.13, i / 8 + 0.005, (i + 1) / 8 - 0.005, 6)
    for i in range(12):
        p.disk("Chrome", -3.32, 0.12, *polar(x, y, 3.96, (i + 0.5) / 12), 0.065, 6)
    p.disk("Carbon", -3.84, 0.43, x, y, 0.98, 24)
    p.disk("Emerald", -3.91, 0.18, x, y, 0.83, 24)
    p.disk("EmitMint", -3.95, 0.09, x, y, 0.65, 24)
    p.disk("CarbonDark", -4.0, 0.10, x, y, 0.52, 16)
    p.plate("EmitMint", -4.04, 0.08, x, y, 0.52, 0.52, 0.09)
    p.build()

    blades = Part("Swept rotor", side)
    for i in range(11):

        def pt(radius, shift, i=i):
            return polar(x, y, radius, i / 11 + shift)

        blades.extrude(
            "RotorSteel",
            -3.66,
            0.2,
            [
                pt(0.84, 0),
                pt(1.63, 0.01),
                pt(2.38, 0.027),
                pt(3.42, 0.062),
                pt(3.27, 0.09),
                pt(2.51, 0.086),
                pt(1.8, 0.068),
                pt(0.84, 0.054),
            ],
            "RotorDark",
        )
        blades.extrude(
            "RotorLight",
            -3.70,
            0.06,
            [
                pt(1.63, 0.01),
                pt(2.38, 0.027),
                pt(3.42, 0.062),
                pt(3.37, 0.071),
                pt(2.38, 0.036),
            ],
        )
    blades.build()


def nvda():
    # The contact edge and the traces are part of the card, silhouetted over the road.
    p = Part("Compute module")
    p.plate("Emerald", -2.6, 4.5, 0, 10.54, 17.2, 6.72, 0.54, "Carbon")
    p.plate("Carbon", -3.14, 5.34, 0, 11.0, 15.2, 5.8, 0.83, "Graphite")
    p.plate("ChromeSteel", -3.32, 0.24, 0, 11.0, 13.3, 5.28, 0.9)
    p.plate("CarbonDark", -3.46, 0.19, 0, 11.0, 12.96, 4.96, 0.78)
    p.plate("EmitMint", -3.56, 0.12, 0, 13.11, 8.5, 0.12)
    p.plate("EmitMint", -3.56, 0.12, 0, 8.93, 8.5, 0.12)
    for i in range(-16, 17):
        if i not in (-11, 10):
            p.plate("Brass", -2.77, 0.25, i * 0.395, 7.61, 0.29, 0.72)
    for i in range(-13, 14):
        h = 1.38 - 0.075 * abs(i)
        p.plate("ChromeSteel", -1.91, 4.4, i * 0.46, 13.9 + h / 2, 0.23, h, edge="Carbon")
    for z in (-2.03, 0.0, 1.66):
        p.plate("EmitMint", z, 0.16, 0, 7.15, 13.2, 0.1)
    p.build()
    ticker("NVDA", "EmitMint", -3.63, 11.02, 0.201)
    for side in (-1, 1):
        turbine(side)
        p = Part("Thermal stack", side)
        p.plate("CarbonDark", -2.85, 6.1, 11.95, 4.15, 5.65, 12.3, 0.63)
        p.plate("Graphite", -3.13, 6.5, 12.1, 0.0, 6.37, 4.0, 0.65, "Carbon")
        p.plate("ChromeSteel", -3.22, 6.7, 11.98, 1.66, 6.05, 0.34)
        for i in range(9):
            p.plate("Graphite", -3.15, 6.45, 12.3, 2.36 + 0.49 * i, 4.4, 0.26, edge="ChromeSteel")
            # Extend the grille light round the track-facing side of each pier.
            p.plate("EmitMint" if i in (1, 7) else "Graphite", -2.41, 5.1, 9.1, 2.41 + 0.49 * i, 0.21, 0.19)
        for x in (9.58, 14.65):
            p.plate("Emerald", -3.44, 6.9, x, 4.35, 0.85, 6.1, 0.26)
            p.plate("EmitMint", -3.52, 0.12, x, 4.23, 0.22, 5.28)
        for i in range(3):
            x, h = 15.44 + i * 0.77, 13.5 - i * 1.28
            p.plate("Carbon", -2.45 + i * 0.37, 5.3, x, (h + 1) / 2, 0.72, h - 1.0, 0.23, "Graphite")
            p.plate("Seafoam", -2.53 + i * 0.37, 0.13, x, h - 2.16, 0.16, 3.44)
            p.plate("EmitMint", -2.55 + i * 0.37, 0.13, x, h - 0.83, 0.18, 0.32)
        p.plate("Carbon", -1.1, 3.5, 10.2, 15.75, 4.5, 1.8, 0.35)
        for i in range(5):
            p.plate("Chrome", -1.3, 4.05, 8.7 + i * 0.7, 16.36, 0.27, 1.34)
        p.build()


def tsla():
    # The induction bridge is held by a pair of forked, backward-raked pylons.
    p = Part("Induction bridge")
    p.extrude(
        "Scarlet",
        -2.03,
        5.25,
        [
            (-10, 7.1),
            (-10, 12.4),
            (-5.2, 10.85),
            (5.2, 10.85),
            (10, 12.4),
            (10, 7.1),
            (6, 7.64),
            (4.7, 6.96),
            (-4.7, 6.96),
            (-6, 7.64),
        ],
        "Oxblood",
    )
    p.extrude(
        "CarbonDark",
        -2.45,
        0.53,
        [(-8.16, 11.74), (-5.58, 10.66), (5.58, 10.66), (8.16, 11.74), (5.44, 7.64), (-5.44, 7.64)],
        "Oxblood",
    )
    p.plate("EmitWhite", -2.49, 0.19, 0, 7.35, 9.7, 0.14)
    # Insulated cell bus across the crown. Leave a dark rim around its light strip.
    p.plate("Carbon", -1.78, 4.28, 0, 11.06, 10.72, 1.05, 0.36, "Oxblood")
    for i in range(-7, 8):
        p.plate("Coral", -1.84, 4.39, i * 0.62, 11.16, 0.48, 0.68, edge="Scarlet")
        p.plate("EmitRuby", -1.93, 0.17, i * 0.62, 11.16, 0.35, 0.32)
    for z in (-1.41, 0.46, 2.3):
        p.plate("EmitRuby", z, 0.24, 0, 6.93, 9.1, 0.12)
    p.build()
    ticker("TSLA", "EmitRuby", -2.64, 9.13, 0.18)

    for side in (-1, 1):
        p = Part("Supercharger fin", side)
        p.extrude(
            "Oxblood",
            -1.78,
            5.6,
            [(9.02, -0.7), (9.02, 7.5), (14.14, 18.8), (16.5, 21.3), (14.7, 11.6), (12.7, 6.65), (13.55, -0.7)],
            "Carbon",
        )
        p.extrude(
            "Ceramic",
            -2.52,
            5.7,
            [(8.8, -0.8), (8.8, 7.3), (10.7, 12.73), (16.5, 21.3), (12.45, 9.43), (10.48, 6.1), (10.48, -0.8)],
            "ChromeSteel",
        )
        p.extrude(
            "Scarlet",
            -2.73,
            2.8,
            [
                (9.36, -0.62),
                (9.36, 6.96),
                (11.18, 12.3),
                (16.5, 21.3),
                (13.6, 10.2),
                (10.92, 5.9),
                (10.92, -0.62),
            ],
            "Oxblood",
        )
        p.extrude("Coral", -2.77, 0.16, [(11.18, 12.3), (16.5, 21.3), (12.2, 11.9), (9.36, 6.96)])
        p.line("EmitWhite", -2.85, 0.14, (10.31, 7.2), (14.56, 17.1), 0.18)
        p.line("EmitRuby", -2.86, 0.14, (10.67, 7.2), (14.58, 16.32), 0.13)
        # Stacked graphite louvres bridge the gap between the two blades.
        for j in range(6):
            y = 6.72 + 0.61 * j
            p.line("Carbon", -1.88, 4.1, (11.4 + 0.38 * j, y), (14.62 + 0.37 * j, y + 0.26), 0.41)
            p.line("ChromeSteel", -1.94, 0.18, (11.68 + 0.38 * j, y + 0.16), (14.5 + 0.37 * j, y + 0.38), 0.09)
        p.line("CarbonDark", -3.42, 4.7, (11.5, 1.42), (18.55, 13.47), 1.62)
        p.line("Scarlet", -3.6, 5.0, (11.08, 1.08), (18.13, 13.13), 1.06, "Oxblood")
        p.line("EmitWhite", -3.67, 0.12, (13.48, 5.4), (17.53, 12.32), 0.21)
        p.line("Chrome", -3.5, 4.76, (18.28, 12.9), (18.82, 13.82), 1.73)
        p.extrude(
            "Carbon",
            -3.31,
            6.7,
            [(8.6, -1.0), (8.6, 1.33), (10.4, 3.95), (12.3, 3.95), (15.4, 0.42), (15.4, -1.0)],
            "CarbonDark",
        )
        p.plate("Scarlet", -3.87, 7.5, 12.06, 0, 7, 1.8, 0.38, "Oxblood")
        # A row of insulated copper turns, wrapping the outer strut.
        for i in range(7):
            x, y = 12.02 + i * 0.27, 2.51 + i * 0.46
            p.line("Brass", -3.82, 5.55, (x - 1.24, y + 0.72), (x + 1.24, y - 0.72), 0.28, "Oxblood")
            p.line("EmitGold", -3.88, 0.11, (x - 1.14, y + 0.66), (x + 1.14, y - 0.66), 0.1)
        p.line("EmitRuby", -3.93, 0.14, (9.18, 0.48), (14.94, 0.48), 0.18)
        for j in range(3):
            a = 15.98 + 0.28 * j
            y = 9.36 + 0.47 * j
            p.line("Chrome", -3.73, 5.57, (a - 0.87, y + 0.51), (a + 0.68, y - 0.4), 0.22, "Carbon")
        # Offset frames make the arch read as a stack of magnetic rails in motion.
        for i in range(3):
            z = -3.16 + 2.49 * i
            p.extrude(
                "Ceramic",
                z,
                0.73,
                [(5, 10.7), (9.7, 16.75), (10.86, 17.34), (9.88, 13.23), (7.2, 10.45)],
                "ChromeSteel",
            )
            p.line("EmitRuby", z - 0.12, 0.2, (6.9, 12.3), (9.94, 16.33), 0.22)
            p.line("Carbon", z, 0.6, (10.1, 14.9), (13.1, 14.9), 0.42)
        p.extrude(
            "Oxblood",
            -3.37,
            1.51,
            [(8.25, 12.07), (6.3, 9.64), (6.3, 7.57), (7.93, 7.57), (10.17, 10.08), (10.17, 12.07)],
            "Carbon",
        )
        p.extrude(
            "EmitLemon",
            -3.57,
            0.25,
            [
                (8.42, 11.68),
                (7.19, 9.29),
                (8.04, 9.29),
                (7.46, 7.99),
                (9.71, 10.04),
                (8.67, 10.04),
                (9.5, 11.68),
            ],
            "Scarlet",
        )
        p.build()


def sndk():
    # Solid state storage rises behind a deep, repeating tunnel of read/write rails.
    for i in range(5):
        z = -5.42 + i * 2.58
        p = Part(f"Data rail {i + 1:02d}")
        p.extrude(
            "Indigo" if i % 2 == 0 else "Plum",
            z,
            1.06,
            [
                (-12, -0.8),
                (-12, 7.0),
                (-6.6, 12.4),
                (6.6, 12.4),
                (12, 7.0),
                (12, -0.8),
                (8.99, -0.8),
                (8.99, 6.76),
                (6.66, 9.09),
                (-6.66, 9.09),
                (-8.99, 6.76),
                (-8.99, -0.8),
            ],
            "Carbon",
        )
        for inset, width, mat in ((0.6, 0.42, "CarbonDark"), (0.15, 0.15, "EmitViolet")):
            x, y = 8.99 + inset, 9.09 + inset
            p.plate(mat, z - 0.17, 1.12, 0, y, 13.42, width)
            for sign in (-1, 1):
                p.line(mat, z - 0.16, 1.12, (sign * 6.66, y), (sign * x, 6.76), width)
                p.line(mat, z - 0.16, 1.12, (sign * x, 6.76), (sign * x, -0.72), width)
        p.plate("EmitGold" if i % 2 == 0 else "EmitPink", z + 0.15, 0.52, 0, 9.02, 10.72, 0.27)
        p.build()
    p = Part("Cartridge")
    p.extrude(
        "Plum",
        -5.56,
        10.83,
        [
            (-8.52, 12.48),
            (-8.52, 15.23),
            (6.33, 15.23),
            (8.52, 13.04),
            (8.52, 11.0),
            (7.1, 9.58),
            (-7.1, 9.58),
            (-8.52, 11.0),
        ],
        "Carbon",
    )
    p.plate("EmitGold", -5.72, 0.25, 0, 11.75, 14.96, 4.22, 1)
    p.plate("CarbonDark", -5.85, 0.29, 0, 11.75, 14.64, 3.94, 0.92)
    for i in range(16):
        x = -7.51 + i * 0.86
        p.plate("Brass", -5.67, 0.23, x, 14.55, 0.62, 1.0, 0.1)
        p.plate("EmitLemon", -5.72, 0.1, x, 14.79, 0.41, 0.21)
    p.build()
    ticker("SNDK", "EmitGold", -6.02, 11.76, 0.212)

    for side in (-1, 1):
        p = Part("NAND tower", side)
        for i, (x, h, z) in enumerate([(9.45, 19.2, -1.26), (12.7, 23.83, -3.13), (16.04, 16.0, -1.16)]):
            bottom = 10.2 if i == 0 else -1.24
            p.plate("Carbon", z, 7.8, x, (h + bottom) / 2, 3.28, h - bottom, 0.55, "Plum")
            p.plate("Indigo", z - 0.25, 8.28, x, h - 0.68, 3.45, 1.11, 0.25)
            p.plate("EmitViolet", z - 0.34, 8.45, x, h - 0.51, 3.51, 0.23)
            for j in range(9):
                y = h - 2.42 - 1.55 * j
                if y < bottom + 0.65:
                    break
                p.plate("Graphite", z - 0.18, 8.22, x, y, 2.82, 1.04, edge="CarbonDark")
                p.plate(
                    "EmitPink" if (j + i) % 4 == 1 else "EmitViolet", z - 0.26, 0.21, x - 0.82, y, 0.63, 0.34
                )
                if (j + i) % 3:
                    p.plate("Iris", z - 0.26, 0.21, x + 0.55, y, 1.03, 0.24)
            p.line("EmitGold", z - 0.28, 0.16, (x + 1.52, bottom + 1.24), (x + 1.52, h - 1.68), 0.11)
        p.plate("Plum", -5.98, 11.66, 12.24, 5.82, 4.04, 13.87, 1.02, "Carbon")
        p.plate("CarbonDark", -6.14, 0.28, 12.24, 6.36, 3.35, 11.82, 0.74)
        for j in range(13):
            y = j * 0.8 + 1.51
            p.plate("EmitGold" if j % 4 == 1 else "Indigo", -6.24, 0.19, 12.32, y, 1.92, 0.29)
        for j in range(3):
            p.plate("EmitViolet", -6.24, 0.18, 10.9 + j * 0.21, 6.4, 0.09, 9.2)
        for j in range(5):
            x = 6.93 + j * 0.51
            p.line("EmitGold", -5.83, 0.64, (x, 9.63 - j * 0.51), (x + 0.87, 10.5 - j * 0.51), 0.24)
        for j in range(4):
            p.plate("Carbon", -2.68 + j * 1.98, 0.64, 7.7, 15.69, 2.41, 1.19, 0.23)
            p.plate("EmitPink", -2.87 + j * 1.98, 0.39, 7.7, 15.7, 1.64, 0.23)
        p.build()


def preview(path):
    # This preview-only setup is not part of the editable source or the glTF.
    scene = bpy.context.scene
    for obj in scene.objects:
        obj.scale.x = -1
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 5
    scene.cycles.max_bounces = 2
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1000
    scene.render.resolution_y = 600
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    world = scene.world = bpy.data.worlds.new("Preview")
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.37, 0.42, 0.54, 1)
    bpy.ops.object.light_add(type="SUN", rotation=(0.78, 0.61, 0.08))
    bpy.context.object.data.energy = 3.65
    bpy.ops.mesh.primitive_plane_add(size=200)
    bpy.context.object.data.materials.append(material("Carbon"))
    bpy.ops.object.camera_add(location=(7, 52, 4.2))
    cam = bpy.context.object
    cam.rotation_euler = (Vector((0, 0, 11.3)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = 39
    scene.camera = cam
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--preview", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = args.output.resolve()
    out.mkdir(parents=True, exist_ok=True)

    for circuit in (nvda, tsla, sndk):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        circuit()
        triangles = sum(len(obj.data.loop_triangles) for obj in bpy.context.scene.objects)
        print(f"| {circuit.__name__} | {triangles} triangles |", flush=True)
        assert 0 < triangles < 12000
        path = out / circuit.__name__
        bpy.ops.wm.save_as_mainfile(filepath=str(path.with_suffix(".blend")))
        bpy.ops.export_scene.gltf(
            filepath=str(path.with_suffix(".glb")),
            export_format="GLB",
            export_yup=True,
            export_texcoords=False,
            export_normals=True,
        )
        if args.preview:
            preview(path.with_suffix(".png"))


if __name__ == "__main__":
    main()
