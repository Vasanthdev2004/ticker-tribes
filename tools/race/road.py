"""Blender circuit kit. Each 8 m tile is deformed down the race spline by WebGL."""

import sys
from math import cos, sin, tau
from pathlib import Path

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
import itertools

from landmarks import PALETTE, Part

PALETTE.update(
    {
        "Deck": "141B28",
        "ContactShadow": "05070B",
        "Asphalt": "303341",
        "Shoulder": "111A26",
        "Stripe": "F3F1E3",
        "Rubber": "131A29",
        "Rail": "505E70",
        "Kerb": "111A2D",
        "KerbWhite": "F2F5FA",
        "Accent": "255BF7",
        "Signal": "FB3826",
        "Neon": "47C9FF",
        "Bollard": "FFB231",
        "Fence": "738196",
        "Board": "222734",
        "Sea": "0B5B71",
        "DesertFloor": "C37C54",
        "Stone": "152439",
        "Counter": "2EE9BA",
        "Server": "E42860",
        "ServerBlue": "13DEFF",
        "Copper": "BA6E3E",
        "Rock": "824B3D",
        "Ember": "FFA43E",
        "ContainerRust": "D74826",
        "ContainerBlue": "1A539A",
        "ContainerWhite": "BACCD6",
        "Gain": "16F9A6",
        "Loss": "FF2745",
        "Ink": "040B16",
        "Bulb": "FFEC9D",
    }
)


class Kit(Part):
    def __init__(self, name):
        super().__init__(name)
        self.uv = []

    def poly(self, mat, points, uv=None):
        n = len(self.verts)
        self.verts.extend((x, -z, y) for x, y, z in points)
        self.face(mat, list(range(n, n + len(points))))
        self.uv.extend(uv or [(x * 0.25, -z * 0.25) for x, y, z in points])

    def beam(self, mat, a, b, width, depth=None):
        f = Vector(b) - Vector(a)
        axis = Vector((0, 1, 0)) if abs(f.normalized().y) < 0.96 else Vector((0, 0, 1))
        u = axis.cross(f).normalized() * width / 2
        v = f.cross(u).normalized() * (depth or width) / 2
        ring = [u + v, -u + v, -u - v, u - v]
        self.poly(mat, [Vector(a) + k for k in reversed(ring)])
        self.poly(mat, [Vector(b) + k for k in ring])
        for i, j in zip(ring, ring[1:] + ring[:1]):
            self.poly(mat, [Vector(a) + i, Vector(a) + j, Vector(b) + j, Vector(b) + i])

    def sweep(self, mat, a, b, start=0, end=8):
        self.poly(mat, [(*a, start), (*a, end), (*b, end), (*b, start)], [(0, 0), (0, 1), (1, 1), (1, 0)])

    def profile(self, mat, path, z, length):
        self.poly(mat, [(*p, z) for p in path])
        self.poly(mat, [(*p, z + length) for p in path[::-1]])
        for a, b in zip(path, path[1:] + path[:1]):
            self.sweep(mat, a, b, z, z + length)

    def build(self):
        super().build()
        mesh = bpy.context.collection.objects[-1].data
        layer = mesh.uv_layers.new(name="Circuit")
        layer.data.foreach_set("uv", [f for uv in self.uv for f in uv])


def asphalt():
    m = Kit("Tarmac • expansion joints, painted lane dividers and drainage")
    for t in range(0, 8, 4):
        m.sweep("Asphalt", (-7.35, 0), (7.35, 0), t, t + 4)
    for s in [-1, 1]:
        for a, b, h, mat in [
            (2.12, 2.24, 0.009, "Stripe"),
            (6.01, 6.055, 0.01, "Stripe"),
            (6.1, 6.25, 0.014, "Stripe"),
            (6.25, 6.33, 0.01, "Rubber"),
            (6.34, 7.32, 0.008, "Shoulder"),
        ]:
            m.sweep(mat, (a * s, h), (b * s, h), 0, 3.64 if a == 2.12 else 8)
        # Bevelled rumble blocks, separate gutter, outer drainage slots.
        for t in range(8):
            mat = "KerbWhite" if t % 4 < 2 else "Kerb"
            m.profile(
                mat,
                [(s * x, h) for x, h in [(6.31, 0.012), (6.48, 0.069), (6.79, 0.069), (6.9, 0.012)]],
                t,
                0.988,
            )
            m.sweep("Rail", (s * 6.95, 0.012), (s * 7.17, 0.012), t + 0.03, t + 0.915)
            for k in range(3):
                m.sweep(
                    "Rubber", (s * 6.98, 0.015), (s * 7.14, 0.015), t + 0.13 + k * 0.26, t + 0.245 + k * 0.26
                )
    m.build()


def rail():
    m = Kit("Pit wall • crash barrier, gaskets, aluminum runners and marker lights")
    for s in [-1, 1]:
        path = [
            (7.25, -0.28),
            (7.25, 0.16),
            (7.5, 0.51),
            (7.5, 0.97),
            (7.6, 1.04),
            (7.85, 1.04),
            (7.94, 0.97),
            (7.94, -0.28),
        ]
        for part, (a, b) in enumerate(itertools.pairwise(path)):
            m.sweep(
                ["CarbonDark", "Rail", "Carbon", "ChromeSteel", "Ceramic", "ChromeSteel", "Carbon"][part],
                (s * a[0], a[1]),
                (s * b[0], b[1]),
            )
        for h, thick, mat in [
            (0.58, 0.065, "CarbonDark"),
            (0.71, 0.035, "ChromeSteel"),
            (0.82, 0.075, "Accent"),
        ]:
            m.sweep(mat, (s * 7.486, h), (s * 7.486, h + thick), 0.04, 7.96)
        for z in [0, 4]:
            m.beam("ChromeSteel", (7.51 * s, 0.52, z + 0.07), (7.51 * s, 0.99, z + 0.07), 0.105, 0.095)
            m.beam("EmitWhite", (7.438 * s, 0.7, z + 0.07), (7.438 * s, 0.89, z + 0.07), 0.044, 0.09)
            m.beam("Carbon", (7.68 * s, 1.02, z + 1), (7.68 * s, 1.18, z + 1), 0.15, 0.16)
            m.beam("EmitGold", (7.68 * s, 1.18, z + 1), (7.68 * s, 1.25, z + 1), 0.14, 0.15)
    m.build()


def make_ground(name, mat, width, height):
    m = Kit(name)
    for s in [-1, 1]:
        for z in (0, 4):
            m.sweep(mat, (s * 7.28, height), (s * width, height), z, z + 4)
    m.build()


def apron():
    m = Kit("Quayside • cast concrete sections with luminous dock trim")
    # Nominal 12.5m half-width. Stretch the external shelf for the freight docks.
    for s in [-1, 1]:
        for z in (0, 4):
            m.sweep("Stone", (s * 7.15, -0.19), (s * 12.5, -0.19), z, z + 4)
            m.sweep("Carbon", (s * 12.5, -0.19), (s * 12.5, -18.0), z, z + 4)
            m.sweep("Neon", (s * 12.515, -0.6), (s * 12.515, -0.5), z, z + 4)
            m.sweep("Rail", (s * 12.32, -0.18), (s * 12.44, -0.18), z, z + 4)
    m.build()


def seawall():
    m = Kit("Harbour • stepped sea wall, capstones, piles and illuminated promenade")
    for side in (-1, 1):
        profile = [
            (59, -16),
            (59, -3.84),
            (60.4, -2.78),
            (60.4, -2.48),
            (61.1, -2.24),
            (61.1, -1.94),
            (61.4, -1.76),
            (62, -1.76),
            (62, -1.94),
            (145, -1.94),
        ]
        for mat, a, b in zip(
            ("Stone", "ChromeSteel", "Carbon", "Rail", "Accent", "Carbon", "Ceramic", "Rail", "Stone"),
            profile,
            profile[1:],
        ):
            m.sweep(mat, (side * a[0], a[1]), (side * b[0], b[1]))
        m.beam("Carbon", (side * 58.9, -11, 1), (side * 58.9, -3.92, 1), 0.88, 1.72)
        m.beam("ChromeSteel", (side * 58.9, -4, 1), (side * 58.9, -3.61, 1), 1.09, 1.97)
        m.beam("ChromeSteel", (side * 61.4, -1.74, 4), (side * 61.4, -0.57, 4), 0.2, 0.2)
        m.beam("EmitGold", (side * 61.4, -0.57, 4), (side * 61.4, -0.19, 4), 0.24, 0.24)
    m.build()


def board():
    m = Kit("Trackside • banked timing screen")
    for z in (0.4, 9.6):
        m.beam("ChromeSteel", (0.2, 0, z), (0.2, 2.3, z), 0.16, 0.21)
        m.beam("Carbon", (0.2, 0.45, z), (1.1, 0, z), 0.14, 0.18)
    m.beam("Carbon", (0.065, 2, 0), (0.065, 2, 10), 0.19, 1.5)
    m.beam("Accent", (-0.04, 2.695, 0), (-0.04, 2.695, 10), 0.065, 0.04)
    m.poly(
        "Board",
        [(-0.051, 2.62, 0), (-0.051, 2.62, 10), (-0.051, 1.38, 10), (-0.051, 1.38, 0)],
        [(1, 1), (0, 1), (0, 0), (1, 0)],
    )
    m.build()


def bridge():
    m = Kit("Strait • split pylons, suspension stays and riveted crossmembers")
    for s in [-1, 1]:
        m.beam("Carbon", (s * 10.9, -6, 0), (s * 10.9, 1, 0), 4.7, 5)
        m.beam("Ceramic", (s * 10.9, 0, 0), (s * 5.64, 38, 0), 1.7, 1.65)
        m.beam("ChromeSteel", (s * 12.2, 0, 0), (s * 6.53, 38, 0), 0.38, 1.65)
        m.beam("Accent", (s * 11.9, 0, -0.84), (s * 6.52, 38, -0.84), 0.15, 0.13)
        m.beam("Ceramic", (s * 9.4, 8.8, 0), (0, 14.2, 0), 1.2, 1.8)
        m.beam("EmitWhite", (s * 9.4, 8.68, -0.98), (0, 14.08, -0.98), 0.19, 0.21)
        m.beam("ChromeSteel", (s * 8.8, 15, 0), (0, 28, 0), 0.39, 0.64)
        m.beam("Ceramic", (s * 7.55, 25.3, 0), (0, 29, 0), 0.7, 1.2)
        m.beam("EmitRuby", (s * 5.65, 38, 0), (s * 5.65, 38.46, 0), 0.4, 0.52)
        for d in [-1, 1]:
            for i in range(1, 14):
                a = (s * (9.12 - i * 0.236), 12 + i * 1.85, d * 0.84)
                b = (s * 8.62, 0.1, d * (5 + i * 7.0))
                # Subdivide the stays so their anchors follow the banking.
                half = tuple((a[j] + b[j]) * 0.5 for j in range(3))
                m.beam("Chrome", a, half, 0.113)
                m.beam("Chrome", half, b, 0.115)
                m.beam("ChromeSteel", b, (b[0], 0.81, b[2]), 0.41, 0.38)
    m.build()


def tunnel(name):
    rock = name == "bore"
    night = name == "server"
    path = (
        [(10.55, -0.3), (10.55, 3.1), (10.06, 7.8), (7.4, 10.3), (4.1, 11.65), (0, 12.25)]
        if rock
        else [(8.6, -0.3), (8.6, 1.15), (8.6, 5.7), (7.4, 6.9), (5.5, 8.26), (0, 8.26)]
    )
    for s in [-1, 1]:
        m = Kit(name + (" • right" if s > 0 else " • left"))
        light = "EmitGold" if rock else ("EmitPink" if s < 0 else "Neon") if night else "EmitMint"
        for i, (a, b) in enumerate(itertools.pairwise(path)):
            A = (a[0] * s, a[1])
            B = (b[0] * s, b[1])
            wall = "Rock" if rock else ("ServerBlue" if s > 0 else "Server") if i == 1 and night else "Carbon"
            if i == 1 and night:
                for t in range(8):
                    m.sweep(wall, A, B, t, t + 0.96)
                    m.sweep("ChromeSteel", A, B, t + 0.96, t + 1)
            else:
                m.sweep(wall, A, B)
            # Double extrusion and inset lighting in the load bearing bulkhead.
            for scale, mat, depth, w in [
                (0.985, "ChromeSteel", 0.69, 0.23),
                (0.966, "CarbonDark", 0.62, 0.15),
                (0.953, light, 0.54, 0.074),
            ]:
                m.beam(mat, (A[0] * scale, A[1] * scale, depth), (B[0] * scale, B[1] * scale, depth), w, 0.16)
        for x, y, w in [(5.31, 7.85, 0.17), (5.05, 7.85, 0.05), (1.42, 8.12, 0.08)]:
            m.sweep(light if x > 2 else "EmitWhite", (s * x, y), (s * (x + w), y))
        if not rock and not night:
            for j in range(8):
                m.beam("ChromeSteel", (s * 8.39, 1.2, j + 0.14), (s * 8.39, 5.55, j + 0.14), 0.32, 0.28)
                m.beam("Copper", (s * 8.18, 1.2, j + 0.14), (s * 8.18, 5.55, j + 0.14), 0.11, 0.16)
        x = 9.9 if rock else 8.22
        for y in (1.23, 1.32, 5.25):
            m.sweep(light, (x * s, y), (x * s, y + 0.055))
        m.build()


def container():
    m = Kit("Intermodal • pressed steel and door locks")
    for x in [-1.25, 1.25]:
        for j in range(24):
            z = j * 0.5
            m.sweep("ContainerBlue", (x, 0), (x, 2.54), z, z + 0.5)
            m.sweep("ContainerRust", (x * 1.02, 0.07), (x * 1.02, 2.47), z, z + 0.12)
        for y in (0.08, 2.48):
            m.beam("ChromeSteel", (x, y, 0), (x, y, 12), 0.115)
    for z in (0, 12):
        m.beam("ContainerBlue", (-1.24, 1.28, z), (1.24, 1.28, z), 0.09, 2.52)
        for x in (-1.18, -0.66, -0.07, 0.07, 0.66, 1.18):
            m.beam("ChromeSteel", (x, 0.1, z - 0.05), (x, 2.48, z - 0.05), 0.071)
    m.sweep("ContainerBlue", (-1.25, 2.52), (1.25, 2.52), 0, 12)
    m.build()


def pickup(up):
    m = Kit("Bull • charge" if up else "Bear • drain")
    ink = "Gain" if up else "Loss"
    path = [
        (-0.5, -0.48),
        (-0.5, 0.48),
        (-0.36, 0.63),
        (0.36, 0.63),
        (0.5, 0.48),
        (0.5, -0.48),
        (0.36, -0.63),
        (-0.36, -0.63),
    ]
    m.profile("Ink", path, -0.22, 0.44)
    m.profile(ink, [(x * 0.91, y * 0.92) for x, y in path], -0.242, 0.023)
    m.beam("Ink", (-0.29, 0, -0.26), (0.29, 0, -0.26), 0.031, 0.135)
    if up:
        m.beam("Ink", (0, -0.29, -0.265), (0, 0.29, -0.265), 0.13, 0.034)
    for s in [-1, 1]:
        m.beam(ink, (0, s * 0.57, 0), (0, s * 1.08, 0), 0.141)
        m.beam("EmitWhite", (s * 0.5, -0.415, -0.221), (s * 0.5, 0.415, -0.221), 0.028)
        m.beam(ink, (s * 0.5, -0.42, -0.196), (s * 0.5, 0.42, -0.196), 0.088)
        for d in [-1, 1]:
            m.beam(ink, (s * 0.68, d * 0.32, 0), (s * 0.68, d * 0.67, 0), 0.05)
            m.beam(ink, (s * 0.68, d * 0.67, 0), (s * 0.49, d * 0.83, 0), 0.05)
    m.build()


def marker(name):
    m = Kit(name)
    if name == "deck":
        for j in range(120):
            a, b = tau * j / 120, tau * (j + 1) / 120

            def p(r, h, t):
                return (r * cos(t), h, r * sin(t))

            m.poly("Deck", [(0, 0, 0), p(6, 0, b), p(6, 0, a)])
            if j % 10:
                m.poly(
                    "ChromeSteel", [p(3.66, 0.013, a), p(3.68, 0.013, a), p(3.68, 0.013, b), p(3.66, 0.013, b)]
                )
    elif name == "shadow":
        m.sweep("ContactShadow", (-1.6, 0.016), (1.6, 0.016), -3.1, 3.1)
    elif name == "line":
        for j in range(24):
            for k in range(3):
                x = (j - 12) * 0.52
                m.sweep(
                    "Stripe" if (j + k) % 2 else "Ink", (x, 0.023), (x + 0.52, 0.023), k * 0.48, (k + 1) * 0.48
                )
    elif name == "charge":
        for j in range(3):
            z = 1.2 * j
            for s in [-1, 1]:
                m.poly(
                    "Gain",
                    [
                        (s * 1.48, 0.033, z),
                        (0, 0.033, z + 0.65),
                        (0, 0.033, z + 1.12),
                        (s * 1.48, 0.033, z + 0.47),
                    ],
                )
    elif name == "guide":
        for s in [-1, 1]:
            for j in range(9):
                m.sweep("Counter", (1.57 * s, 0.024), ((1.53 - j * 0.015) * s, 0.024), j * 4, j * 4 + 3.92)
    else:
        m.beam("Counter", (0, -0.5, 0), (0, 0.5, 0), 0.62, 0.55)
        m.beam("Counter", (0, -0.94, 0), (0, 0.94, 0), 0.104)
    m.build()


if __name__ == "__main__":
    out = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
    out.mkdir(parents=True, exist_ok=True)
    for name in (
        "asphalt",
        "rail",
        "water",
        "sand",
        "apron",
        "seawall",
        "board",
        "bridge",
        "cooling",
        "server",
        "bore",
        "container",
        "bull",
        "bear",
        "line",
        "charge",
        "guide",
        "bar",
        "deck",
        "shadow",
    ):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        if name == "water":
            make_ground("Sea", "Sea", 210, -1.45)
        elif name == "sand":
            make_ground("Rock dust", "DesertFloor", 210, -0.18)
        elif name in ("cooling", "server", "bore"):
            tunnel(name)
        elif name in ("bull", "bear"):
            pickup(name == "bull")
        elif name in ("line", "charge", "guide", "bar", "deck", "shadow"):
            marker(name)
        else:
            globals()[name]()
        tris = sum(len(o.data.loop_triangles) for o in bpy.context.scene.objects)
        assert 0 < tris < 2500, (name, tris)
        print(name, tris, flush=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(out / (name + ".blend")))
        bpy.ops.export_scene.gltf(
            filepath=str(out / (name + ".glb")),
            export_format="GLB",
            export_yup=True,
            export_texcoords=True,
            export_normals=True,
        )
