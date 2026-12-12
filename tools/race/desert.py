"""Red Canyon | Editable Blender scenery for the TSLA circuit.
blender -b --factory-startup --python-exit-code 1 -P tools/race/desert.py -- OUTDIR [--preview]
Profiles use road metres. All object vertices are authored in place, with identity transforms.
"""

import argparse
import random
import sys
from math import cos, sin, tau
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
        "Silt": "9B4934",
        "Iron": "B95036",
        "Oxide": "CA6240",
        "Rust": "AD513D",
        "Talus": "DE804A",
        "Sand": "FDA962",
        "Sun": "FFC782",
        "Apricot": "FF9453",
        "Shale": "703932",
        "Shadow": "874131",
        "Loam": "B76541",
        "Sage": "307458",
        "Jade": "4B925E",
        "Thorn": "C3B643",
        "Yucca": "7DA24B",
        "Aloe": "446745",
        "Pollen": "FFB932",
        "Blossom": "FF5238",
        "SolarBlue": "254977",
        "SolarInk": "263764",
        "PV": "426395",
        "Snow": "FFEFE0",
        "RotorWind": "FFF9EF",
        "RotorWindRed": "F72C26",
        "EmitAmber": "FFAD46",
    }
)


class Form(Steel):
    """A loft between ordered contours. Profiles have matching topology."""

    def loft(self, rings, colors):
        sides = len(rings[0])
        first = len(self.verts)
        for i, ring in enumerate(rings):
            assert len(ring) == sides
            start = len(self.verts)
            self.verts.extend((x, -z, y) for x, y, z in ring)
            if not i:
                continue
            for j in range(sides):
                a, b = start + j, start + (j + 1) % sides
                self.face(colors[i - 1], (a - sides, a, b, b - sides))
        self.face(colors[0], list(range(first, first + sides)))
        self.face(colors[-1], list(reversed(range(start, start + sides))))

    def shaft(self, rows, colors, sides=10):
        self.loft(
            [
                [(x + r * cos(i * tau / sides), y, z + r * sin(i * tau / sides)) for i in range(sides)]
                for x, y, z, r in rows
            ],
            colors,
        )


# Heights run up the pillar. Recesses at hard layers create overhangs and dark
# contact bands, while adjacent flutes erode at different rates.
STACK = [
    (-0.08, 1, "Loam"),
    (0.09, 0.94, "Talus"),
    (0.18, 0.77, "Apricot"),
    (0.205, 0.63, "Oxide"),
    (0.39, 0.54, "Shale"),
    (0.41, 0.6, "Sand"),
    (0.446, 0.59, "Talus"),
    (0.46, 0.50, "Iron"),
    (0.6, 0.49, "Rust"),
    (0.67, 0.38, "Oxide"),
    (0.76, 0.39, "Shale"),
    (0.78, 0.51, "Iron"),
    (0.81, 0.54, "Apricot"),
    (0.937, 0.60, "Sand"),
    (0.98, 0.57, "Sun"),
    (1, 0.41, None),
]
PLATEAU = [
    (-0.12, 1, "Loam"),
    (0.12, 0.94, "Talus"),
    (0.22, 0.86, "Iron"),
    (0.33, 0.81, "Oxide"),
    (0.38, 0.72, "Sand"),
    (0.42, 0.685, "Rust"),
    (0.55, 0.66, "Shadow"),
    (0.57, 0.70, "Talus"),
    (0.60, 0.68, "Apricot"),
    (0.63, 0.6, "Iron"),
    (0.89, 0.57, "Oxide"),
    (0.95, 0.58, "Sand"),
    (1, 0.54, None),
]
CHIP = [(-0.4, 0.98, "Shadow"), (0.35, 1, "Oxide"), (0.89, 0.67, "Sand"), (1, 0.53, None)]


def stone(name, seed, center, radius, height, depth, profile, steps=14):
    rng = random.Random(seed)
    x, y, z = center
    angles = [(i + rng.uniform(-0.2, 0.2)) * tau / steps for i in range(steps)]
    outline = [
        (cos(a), sin(a), rng.uniform(0.77, 1.05), 0.021 * cos(2 * a) + rng.uniform(-0.018, 0.018))
        for a in angles
    ]
    shift = rng.uniform(-0.2, 0.19)
    rings = []
    for t, scale, _ in profile:
        ring = []
        for dx, dz, flute, grain in outline:
            width = scale * (flute + rng.uniform(-0.024, 0.024))
            ring.append(
                (
                    x + radius * (dx * width + t * shift),
                    y + height * (t + grain + t * 0.03 * dx),
                    z + depth * (dz * width + t * 0.05),
                )
            )
        rings.append(ring)
    p = Form(name)
    p.loft(rings, [band[2] for band in profile[:-1]])
    p.build()


def hoodoo():
    stone("Chimney | balanced capstone", 13, (0, 0, 0), 9.4, 31, 8.3, STACK, 17)
    stone("Chimney | eastern spur", 30, (5.3, 0, 4.1), 5.8, 19, 5.4, STACK, 9)
    stone("Chimney | scree apron", 25, (-4, 0, -5), 5.6, 5.6, 4.2, CHIP, 8)
    stone("Chimney | fallen block", 8, (4.2, 0, -6.1), 3, 2.7, 3.4, CHIP, 7)


def mesa():
    stone("Cathedral | bench", 1, (0, 0, 0), 25, 29, 23, PLATEAU, 20)
    stone("Cathedral | red bluff", 15, (-7.5, 0, 6.1), 14, 35, 16, PLATEAU, 11)
    stone("Cathedral | fluted pinnacle", 31, (13, 0, -6), 9, 23, 12, PLATEAU, 12)
    stone("Cathedral | fractured ledge", 6, (-12, 0, -14), 8.4, 14.8, 9.2, PLATEAU, 9)


def yucca(x, z, size):
    p = Form("Yucca | sword leaves")
    for i in range(13):
        a = i * 2.4
        h = 0.36 + i / 12
        length = 1.17 - i / 18

        def point(t, k, b, a=a, length=length):
            return (
                x + size * (cos(a) * length * t + sin(a) * k),
                size * b - 0.25,
                z + size * (sin(a) * length * t - cos(a) * k),
            )

        ring = [
            point(0, 0, 0),
            point(0.54, -0.11, h * 0.82),
            point(1, 0, h),
            point(0.54, 0.11, h * 0.82),
            point(0.5, 0, h * 0.91),
        ]
        j = len(p.verts)
        p.verts.extend((u, -w, v) for u, v, w in ring)
        for k in range(4):
            p.face(("Aloe", "Yucca", "Thorn", "Sage")[k], (j + k, j + (k + 1) % 4, j + 4))
    p.build()


def scree():
    for i, (x, z, size) in enumerate(
        [(0, 0, 1.4), (-0.8, 1, 0.78), (0.74, -1.9, 0.47), (-0.6, -1.32, 0.37), (0.31, 2.5, 0.57)]
    ):
        stone("Talus | broken stone", 88 + i, (x, 0, z), 0.84 * size, 0.82 * size, size, CHIP, 7)
    yucca(-0.7, -1.62, 1.1)
    yucca(0.79, 1.37, 0.89)


def saguaro():
    p = Form("Saguaro | central ribs")
    p.shaft(
        [
            (0, y, 0, r)
            for y, r in [(-0.66, 0.37), (0.4, 0.31), (2.6, 0.32), (4.34, 0.25), (4.56, 0.2), (4.62, 0.1)]
        ],
        ["Sage", "Sage", "Jade", "Jade", "Thorn"],
        12,
    )
    for i in range(7):
        a = i * tau / 7
        p.beam("Jade", (0.31 * cos(a), 0.1, 0.31 * sin(a)), (0.23 * cos(a), 4.3, 0.23 * sin(a)), 0.034)
    p.build()
    for s, y0, arm, reach in [(-1, 1.4, 1.07, 1.88), (1, 2.23, 0.84, 0.96)]:
        p = Form("Saguaro | curved arm")
        rings = []
        for u, v, tilt, r in [
            (0, 0, 1.57, 0.2),
            (0.54, 0, 1.47, 0.225),
            (0.83, 0.17, 0.76, 0.221),
            (1, 0.4, 0.22, 0.222),
            (1, reach, 0, 0.19),
            (1, reach + 0.13, 0, 0.135),
            (1, reach + 0.18, 0, 0.07),
        ]:
            rings.append(
                [
                    (s * u * arm + r * cos(t) * cos(tilt), y0 + v - s * r * cos(t) * sin(tilt), r * sin(t))
                    for t in (i * tau / 8 for i in range(8))
                ]
            )
        p.loft(rings, ["Aloe", "Sage", "Sage", "Jade", "Jade", "Thorn"])
        for i in range(3):
            a = tau * i / 3
            p.shaft(
                [
                    (s * arm + cos(a) * d, y0 + reach + y, sin(a) * d, r)
                    for d, y, r in [(0.05, 0.11, 0.043), (0.112, 0.24, 0.08), (0.12, 0.3, 0.045)]
                ],
                ["Blossom", "Pollen"],
                5,
            )
        p.build()
    yucca(0.67, -0.49, 1.13)
    yucca(-0.45, 0.75, 0.88)


def wind():
    p = Form("Wind | tapered monopile")
    p.shaft(
        [
            (0, y, 0, r)
            for y, r in [
                (-2, 2.1),
                (0.56, 2.1),
                (0.84, 1.54),
                (1.8, 1.44),
                (2.3, 1.33),
                (28, 0.83),
                (28.36, 0.83),
                (33.7, 0.76),
            ]
        ],
        ["Graphite", "ChromeSteel", "Snow", "Scarlet", "Snow", "Scarlet", "Snow"],
        10,
    )
    p.build()
    p = Form("Wind | nacelle and spinner")
    # Looking into the hub, these profiles progress along local +Z.
    p.loft(
        [
            [(r * cos(i * tau / 12), 34 - r * sin(i * tau / 12), z) for i in range(12)]
            for z, r in [
                (-3.91, 0.16),
                (-3.53, 0.93),
                (-2.37, 1.21),
                (-1.96, 1.06),
                (-1.6, 1.18),
                (1.88, 1.13),
                (2.6, 0.85),
            ]
        ],
        ["Scarlet", "Snow", "Graphite", "ChromeSteel", "Snow", "Scarlet"],
    )
    p.build()
    for i in range(3):
        a = tau * i / 3 + 0.17
        p = Form("Wind | twisted blade")
        rings = []
        for r, w, bias, twist in [
            (0.58, 0.37, 0, 0.68),
            (2.1, 0.59, 0.13, 0.53),
            (5.6, 1.1, 0.45, 0.21),
            (13.7, 0.6, 0.25, 0.07),
            (16.2, 0.39, 0.18, 0.03),
            (17.6, 0.2, 0, 0),
            (18, 0.058, -0.23, 0),
        ]:
            rings.append(
                [
                    (
                        r * cos(a) - sin(a) * (bias + w * x),
                        34 + r * sin(a) + cos(a) * (bias + w * x),
                        -2.77 + w * (d + twist * x),
                    )
                    for x, d in [(-1, 0), (-0.55, 0.22), (0.54, 0.16), (1, 0), (0, -0.19)]
                ]
            )
        p.loft(rings, ["RotorWind"] * 4 + ["RotorWindRed"] * 2)
        p.build()


def solar():
    def pt(u, v, offset=0):
        return (u, 2.85 + u * 0.525 + offset, v)

    p = Form("Solar | cantilever rack")
    for z in (-3.85, 3.85):
        p.shaft(
            [(0, y, z, r) for y, r in [(-1.26, 0.55), (0.21, 0.55), (0.45, 0.29), (2.74, 0.15)]],
            ["Graphite", "Scarlet", "ChromeSteel"],
            7,
        )
        for side in (-1, 1):
            p.beam("Chrome", (0, 0.92, z), pt(side * 1.79, z, -0.13), 0.14)
        p.beam("Carbon", pt(-2.65, z, -0.14), pt(2.65, z, -0.14), 0.19)
    for x in (-2.65, 0, 2.65):
        p.beam("Scarlet" if x < 0 else "Chrome", pt(x, -5.6), pt(x, 5.6), 0.105, 0.18)
    p.beam("EmitRuby", pt(-2.72, -5.55), pt(-2.72, 5.55), 0.06, 0.06)
    p.beam("Carbon", pt(-2.59, 0, -0.055), pt(2.59, 0, -0.055), 11.12, 0.09)
    p.build()
    p = Form("Solar | chamfered photovoltaic glass")
    for i in range(4):
        for j in range(8):
            u, v = (i - 1.5) * 1.30, (j - 3.5) * 1.38
            corners = [
                (-0.638, -0.58),
                (-0.56, -0.675),
                (0.56, -0.675),
                (0.638, -0.58),
                (0.638, 0.58),
                (0.56, 0.675),
                (-0.56, 0.675),
                (-0.638, 0.58),
            ]
            k = len(p.verts)
            for x, z in corners:
                a, b, c = pt(u + x, v + z, 0.034)
                p.verts.append((a, -c, b))
            p.face(("PV", "SolarBlue", "SolarInk")[(i - j) % 3], list(reversed(range(k, k + 8))))
    for i in range(-3, 4):
        p.beam("Chrome", pt(-2.63, i * 1.38, 0.055), pt(2.63, i * 1.38, 0.055), 0.049)
    p.build()


def rockgate():
    # Concentric cuts frame the common road tube. The keystone is a folded
    # battery motif, with the three charge bars shared by both entrances.
    cut = [(10.55, -0.42), (10.55, 3.1), (10.06, 7.8), (7.4, 10.3), (4.1, 11.65), (0, 12.25)]
    rim = [(29, -1), (31, 4.5), (28, 11.4), (24, 19), (17, 23), (0, 25)]
    for s in (-1, 1):
        p = Form("Pass | carved sandstone opening", s)
        for i, (a, b) in enumerate(itertools.pairwise(cut)):

            def lip(scale, u):
                return (u[0] * scale, u[1] * scale)

            p.extrude(
                ("Iron", "Talus", "Oxide", "Apricot", "Sand")[i],
                -1,
                6,
                [lip(1.19, a), lip(1.19, b), rim[i + 1], rim[i]],
                "Iron",
            )
            for size, top, d, mat in [
                (0.988, 1.03, -1.71, "ChromeSteel"),
                (1.03, 1.12, -2.1, "Carbon"),
                (1.05, 1.075, -2.13, "EmitAmber"),
                (1.12, 1.21, -1.8, "Scarlet"),
            ]:
                p.extrude(mat, d, 3.32, [lip(size, a), lip(size, b), lip(top, b), lip(top, a)], "Graphite")
            if i < 4:
                p.line("ChromeSteel", -2.22, 0.42, lip(1.02, b), lip(1.2, b), 0.21)
        p.build()
        stone("Pass | abutment", 4 + s, (s * 23, 0, 1), 10.5, 23 + s * 4.5, 9.7, PLATEAU, 11)
        stone("Pass | weathered pillar", 12 + s, (s * 18, 0, -3), 6.2, 14 - s * 2.2, 6, STACK, 9)
        stone("Pass | weathered crown", 19 + s, (s * 9, 21, 1), 9.7, 6 + 2 * s, 6.1, PLATEAU, 9)
    p = Form("Pass | keystone")
    p.plate("Carbon", -2.67, 2.2, 0, 15.74, 5.83, 2.96, 0.58, "ChromeSteel")
    for x in (-1.36, 0, 1.36):
        p.extrude(
            "EmitRuby",
            -2.79,
            0.17,
            [(x - 0.85, 14.82), (x - 0.14, 16.66), (x + 0.86, 16.66), (x + 0.13, 14.82)],
        )
    p.build()


def preview(path):
    scene = bpy.context.scene
    points = [Vector(corner) for obj in scene.objects for corner in obj.bound_box]
    low = Vector(min(p[i] for p in points) for i in range(3))
    high = Vector(max(p[i] for p in points) for i in range(3))
    mid = (low + high) / 2
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 4
    scene.cycles.max_bounces = 2
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 780, 540
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    scene.world = bpy.data.worlds.new("Clear sky")
    scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.26, 0.55, 0.84, 1)
    bpy.ops.object.light_add(type="SUN", rotation=(-0.81, 0.54, -0.04))
    bpy.context.object.data.energy = 3.92
    bpy.ops.mesh.primitive_plane_add(size=500, location=(0, 0, -0.19))
    bpy.context.object.data.materials.append(material("Sand"))
    bpy.ops.object.camera_add(location=mid + Vector((-0.37, 1, 0.23)).normalized() * (high - low).length * 1.58)
    cam = bpy.context.object
    cam.rotation_euler = (mid - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = 40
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
    for prop in (hoodoo, mesa, saguaro, scree, wind, solar, rockgate):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        prop()
        scene = bpy.context.scene
        triangles = sum(len(obj.data.loop_triangles) for obj in scene.objects)
        print(f"| {prop.__name__} | {triangles} triangles |", flush=True)
        assert 0 < triangles < 5000
        assert all(obj.matrix_world.is_identity for obj in scene.objects)
        path = out / prop.__name__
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
