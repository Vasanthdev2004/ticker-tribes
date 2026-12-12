"""Build the Ticker Tribes V01, an original low-slung prototype for Race the Weekend.

blender -b --factory-startup --python-exit-code 1 -P tools/race/velocity.py -- OUTPUT [--studio]
Runs in Blender 5.2. All dimensions below are in metres, in the game's axes.
"""

import sys
from bisect import bisect_right
from math import cos, pi, sin, sqrt
from pathlib import Path

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1 :]
out = Path(args[0]).resolve()
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
V = Vector
TAU = pi * 2
sides = (-1, 1)
axles = (-1.42, 1.40)
hub = 0.349


def xyz(p):
    return p[0], -p[2], p[1]


def blend(a, b, t):
    return a + (b - a) * t


def linspace(a, b, n):
    return [blend(a, b, i / n) for i in range(n + 1)]


def spline(table, z):
    """Hermite interpolation at uneven panel stations without overshooting extrema."""
    if z <= table[0][0]:
        return table[0][1:]
    if z >= table[-1][0]:
        return table[-1][1:]
    i = next(i for i in range(len(table) - 1) if z <= table[i + 1][0])
    a, b = table[i : i + 2]
    span = b[0] - a[0]
    t = (z - a[0]) / span

    def slope(j, k):
        if j == 0 or j == len(table) - 1:
            return 0
        p, q, r = table[j - 1 : j + 2]
        l = (q[k] - p[k]) / (q[0] - p[0])
        h = (r[k] - q[k]) / (r[0] - q[0])
        return 0 if l * h <= 0 else 2 * l * h / (l + h)

    return [
        blend(a[k], b[k], t * t * (3 - 2 * t))
        + span * t * (1 - t) * ((1 - t) * slope(i, k) - t * slope(i + 1, k))
        for k in range(1, len(a))
    ]


def linear(hex_color):
    c = [int(hex_color[i : i + 2], 16) / 255 for i in range(0, 6, 2)]
    return [v / 12.92 if v < 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c]


materials = {}


def material(name, color, metal=0.0, rough=0.4, emission=0.0):
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    node = mat.node_tree.nodes.get("Principled BSDF")
    rgba = (*linear(color), 1.0)
    mat.diffuse_color = rgba
    node.inputs["Base Color"].default_value = rgba
    node.inputs["Metallic"].default_value = metal
    node.inputs["Roughness"].default_value = rough
    node.inputs["Emission Color"].default_value = rgba
    node.inputs["Emission Strength"].default_value = emission
    materials[name] = mat


material("Paint", "ffffff", 0.34, 0.2)
material("Glass", "101c33", 0.65, 0.13)
material("Carbon", "1c2330", 0.47, 0.33)
material("Graphite", "374353", 0.64, 0.31)
material("Intake", "080d16", 0.12, 0.56)
material("Chrome", "bfcbde", 0.87, 0.2)
material("Livery", "f5faff", 0.15, 0.25)
material("Gold", "ffad29", 0.5, 0.28)
material("Rim", "c3cdde", 0.86, 0.23)
material("RimTitanium", "50586a", 0.73, 0.26)
material("Tire", "191d26", 0.04, 0.57)
material("TireWall", "2c313b", 0.14, 0.5)
material("TireScript", "e6ebf3", 0.05, 0.46)
material("Caliper", "ff5a0f", 0.34, 0.25)
material("Brake", "ff0629", 0.18, 0.18, 2.0)
material("BrakeHot", "ff725d", 0.12, 0.18, 3.0)
material("Lens", "610720", 0.4, 0.18)
material("Headlight", "d3faff", 0.14, 0.2, 3.0)
material("Boost", "43cdff", 0.31, 0.18, 1.0)
material("Plate", "edf2fc", 0.0, 0.52)


class Panel:
    """Keep named assemblies in the .blend and use a shared material library."""

    def __init__(self, name):
        self.name = name
        self.points = []
        self.faces = []
        self.shading = []
        self.uvs = []

    def add(self, pts, faces, mat, smooth=False, flip=False, uv=None):
        index = len(self.points)
        self.points.extend(xyz(p) for p in pts)
        for face in faces:
            if flip:
                face = face[::-1]
            self.faces.append([i + index for i in face])
            self.shading.append((mat, smooth))
            if uv is not None:
                self.uvs.extend(uv[i] for i in face)
            else:
                self.uvs.extend(
                    (cos(i * TAU / len(face)) * 0.5 + 0.5, sin(i * TAU / len(face)) * 0.5 + 0.5)
                    for i in range(len(face))
                )

    def sheet(self, rows, mat, flip=False, smooth=True, loop=False, ring=False):
        """Grid of cross-sections. First derivative follows rows, second follows columns."""
        a, b = len(rows), len(rows[0])

        def idx(i, j):
            return (i % a) * b + j % b

        faces = [
            (idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1))
            for i in range(a - 1 + loop)
            for j in range(b - 1 + ring)
        ]
        uv = [(j / (b - 1), 1 - i / (a - 1)) for i in range(a) for j in range(b)]
        self.add([p for row in rows for p in row], faces, mat, smooth, flip, uv)

    def quad(self, mat, a, b, c, d, flip=False):
        self.add([a, b, c, d], [(0, 1, 2, 3)], mat, flip=flip)

    def blade(self, path, extrusion, mat, flip=False):
        """Extrude a thin wing, brake caliper or spoke from its outline."""
        n = len(path)
        pts = list(path) + [V(p) + V(extrusion) for p in path]
        faces = [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
        faces.extend([list(reversed(range(n))), list(range(n, 2 * n))])
        self.add(pts, faces, mat, flip=flip)

    def bar(self, a, b, size, depth, mat, up=(0, 1, 0)):
        axis = (V(b) - V(a)).normalized()
        width = axis.cross(V(up)).normalized()
        height = width.cross(axis)
        x, y = width * size / 2, height * depth / 2
        self.blade([V(a) + x + y, V(a) + x - y, V(a) - x - y, V(a) - x + y], V(b) - V(a), mat)

    def pipe(self, path, r, mat, up=(0, 1, 0), n=6):
        rows = []
        for i, p in enumerate(path):
            axis = (V(path[min(i + 1, len(path) - 1)]) - V(path[max(0, i - 1)])).normalized()
            u = axis.cross(V(up)).normalized()
            v = u.cross(axis)
            rows.append([V(p) + r * (cos(j * TAU / n) * u + sin(j * TAU / n) * v) for j in range(n)])
        self.sheet(rows, mat, ring=True)

    def finish(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.points, [], self.faces)
        if mesh.validate():
            raise ValueError("Invalid surface in " + self.name)
        slots = {}
        for poly, (name, smooth) in zip(mesh.polygons, self.shading):
            if name not in slots:
                slots[name] = len(slots)
                mesh.materials.append(materials[name])
            poly.material_index = slots[name]
            poly.use_smooth = smooth
        mesh.uv_layers.new(name="Surface")
        mesh.uv_layers.active.data.foreach_set("uv", [f for uv in self.uvs for f in uv])
        mesh.update()
        obj = bpy.data.objects.new(self.name, mesh)
        scene.collection.objects.link(obj)
        return obj


# Outer station z, half-width, fender shoulder, centreline deck height.
profile = [
    (-2.32, 0.99, 0.691, 0.778),
    (-2.26, 1.051, 0.75, 0.805),
    (-2.05, 1.104, 0.821, 0.827),
    (-1.76, 1.132, 0.878, 0.833),
    (-1.42, 1.137, 0.902, 0.842),
    (-1.14, 1.12, 0.88, 0.839),
    (-0.85, 1.068, 0.799, 0.813),
    (-0.5, 1.006, 0.756, 0.808),
    (0.24, 0.979, 0.72, 0.786),
    (0.72, 1.026, 0.739, 0.708),
    (1.09, 1.093, 0.837, 0.637),
    (1.4, 1.111, 0.858, 0.585),
    (1.69, 1.097, 0.813, 0.54),
    (1.93, 1.065, 0.694, 0.492),
    (2.18, 0.996, 0.555, 0.428),
    (2.33, 0.874, 0.427, 0.39),
    (2.37, 0.753, 0.378, 0.369),
]


def arch(z):
    h = min(abs(z - x) for x in axles)
    return hub + sqrt(max(0, 0.392**2 - h**2)) if h <= 0.392 else 0.157


def deck(z, f):
    w, shoulder, centre = spline(profile, z)
    return w * f, blend(centre, shoulder, f**3) + 0.011 * cos(f * pi * 0.5) + 0.042 * sin(f * pi) ** 3


def shell(z, s):
    w, h, _ = spline(profile, z)
    edge = arch(z)
    top = max(h - 0.096, edge + 0.021)
    pts = [deck(z, f) for f in crown]
    pts.extend(
        [
            (0.951 * w, h + 0.002),
            (0.974 * w, h - 0.012),
            (0.99 * w, h - 0.036),
            (w, top),
            (w - 0.002, blend(top, edge, 0.33)),
            (w - 0.014, blend(top, edge, 0.75)),
            (w - 0.031, edge),
        ]
    )
    return [(s * x, y, z) for x, y in pts]


crown = (0, 0.135, 0.31, 0.46, 0.56, 0.64, 0.72, 0.78, 0.84, 0.887, 0.92)
stations = sorted(
    set(
        [z for z, *_ in profile]
        # The profile already has both ends. Recomputing an endpoint with
        # floating point lerp can produce a second ring at the same location.
        + linspace(-2.32, 2.37, 56)[1:-1]
        + [a + 0.392 * cos(i * pi / 24) for a in axles for i in range(25)]
        + [a + 0.395 * s for a in axles for s in sides]
    )
)


def skin(z, f):
    """Place graphic and lens edges on the actual loft, including its tip."""
    j = min(len(crown) - 1, bisect_right(crown, f))
    i = min(len(stations) - 1, bisect_right(stations, z))
    lo, hi = stations[i - 1 : i + 1]
    a, b = crown[j - 1 : j + 1]

    def height(q):
        return blend(deck(q, a)[1], deck(q, b)[1], (f - a) / (b - a))

    return deck(z, f)[0], blend(height(lo), height(hi), (z - lo) / (hi - lo))


body = Panel("01  /  Monocoque")
for s in sides:
    body.sheet([shell(z, s) for z in stations], "Paint", flip=s < 0)
    body.sheet([[shell(z, s)[-1], (s * 0.687, 0.125, z)] for z in stations], "Intake", flip=s < 0)
    # Inset wheel wells, with a painted return and inner black moulding.
    for axle in axles:
        profile_arc = (
            [(-0.392, 0.145)]
            + [(-0.392 * cos(i * pi / 28), hub + 0.392 * sin(i * pi / 28)) for i in range(29)]
            + [(0.392, 0.145)]
        )
        path = []
        for dz, y in profile_arc:
            w = spline(profile, axle + dz)[0]
            path.append((s * (w - 0.028), y, axle + dz))
        body.pipe(path, 0.013, "Paint", up=(1, 0, 0))
        body.sheet([[p, (s * 0.717, p[1], p[2])] for p in path], "Intake", flip=s > 0)
    # Chamfered ground-effect sill and open shoulder inlet.
    zs = [-1.021, -0.907, -0.57, 0.59, 0.887, 0.997]
    body.sheet(
        [
            [
                (s * x, y, z)
                for x, y in [
                    (w - 0.03, 0.24),
                    (w + 0.01, 0.162),
                    (w + 0.035, 0.148),
                    (w + 0.047, 0.106),
                    (w + 0.012, 0.092),
                    (0.68, 0.094),
                ]
            ]
            for z in zs
            for w in [spline(profile, z)[0]]
        ],
        "Carbon",
        flip=s < 0,
        smooth=False,
    )
    body.sheet(
        [[(s * (spline(profile, z)[0] + e), y, z) for e, y in [(0.034, 0.151), (0.037, 0.143)]] for z in zs],
        "Livery",
        flip=s < 0,
    )
body.bar((-0.88, 0.12, 0), (0.88, 0.12, 0), 4.62, 0.046, "Intake")
body.finish()


# Panoramic teardrop glasshouse and flying buttresses.
roof = [
    (-1.855, 0.458, 0.803),
    (-1.61, 0.583, 0.927),
    (-1.16, 0.704, 1.076),
    (-0.77, 0.754, 1.196),
    (-0.45, 0.781, 1.246),
    (-0.16, 0.792, 1.256),
    (0.16, 0.795, 1.234),
    (0.36, 0.79, 1.165),
    (0.75, 0.789, 0.954),
    (1.015, 0.799, 0.769),
    (1.204, 0.811, 0.59),
]


def canopy(z, s, t):
    width, y = spline(roof, z)
    baseline = deck(z, width / spline(profile, z)[0])[1] - 0.018
    return s * width * t, y - (max(0, y - baseline) + 0.034) * (0.18 * t**2 + 0.82 * t**8), z


def rail(z, s, t):
    x, y, z = canopy(z, s, t)
    return (x, y + 0.008, z)


glass = Panel("02  /  Visor and roof")
for s in sides:
    glass.sheet(
        [[canopy(z, s, t) for t in linspace(0, 1, 16)] for z in linspace(-1.855, 1.204, 42)],
        "Glass",
        flip=s < 0,
    )
    glass.sheet(
        [[rail(z, s, t) for t in linspace(0, 0.79, 9)] for z in linspace(-0.775, 0.195, 16)],
        "Paint",
        flip=s < 0,
    )
    # Forward pillar from roofline to nose. Broad rear haunch frames the side glass.
    for z0, z1, t0, t1, width in [(0.13, 1.115, 0.746, 0.93, 0.048), (-0.55, -1.53, 0.708, 0.98, 0.174)]:
        glass.sheet(
            [
                [rail(blend(z0, z1, f), s, blend(t0, t1, f) - width * t) for t in linspace(0, 1, 4)]
                for f in linspace(0, 1, 18)
            ],
            "Paint",
            flip=z1 > z0 if s > 0 else z1 < z0,
        )
    glass.pipe([rail(z, s, 0.788) for z in linspace(-0.61, 0.13, 14)], 0.014, "Carbon")
    glass.pipe([rail(z, s, 0.98) for z in linspace(-1.22, 0.996, 22)], 0.008, "Carbon", up=(1, 0, 0))
    # Side mirrors on carbon stalks.
    glass.bar((s * 0.76, 0.842, 0.471), (s * 1.039, 0.899, 0.511), 0.037, 0.035, "Carbon")
    glass.sheet(
        [
            [
                (s * x, y, z)
                for x, y in [
                    (u - w, h),
                    (u - 0.78 * w, h + 0.037),
                    (u + 0.7 * w, h + 0.049),
                    (u + w, h + 0.012),
                    (u + 0.78 * w, h - 0.026),
                    (u - w, h - 0.02),
                ]
            ]
            for z, u, w, h in [
                (0.405, 1.043, 0.083, 0.912),
                (0.437, 1.054, 0.102, 0.916),
                (0.519, 1.042, 0.089, 0.921),
                (0.593, 1.038, 0.005, 0.926),
            ]
        ],
        "Paint",
        flip=s < 0,
        ring=True,
    )
    glass.bar((s * 0.968, 0.919, 0.405), (s * 1.124, 0.924, 0.405), 0.015, 0.055, "Glass")
    # Roof flashes and a central air intake.
    glass.sheet(
        [
            [(x, y + 0.003, z) for t in (0.09, 0.152) for x, y, _ in [rail(z, s, t)]]
            for z in linspace(-0.775, 0.195, 12)
        ],
        "Livery",
        flip=s < 0,
    )
    ducts = [
        (-1.56, 0.086, 0.974),
        (-1.14, 0.105, 1.126),
        (-0.57, 0.133, 1.275),
        (-0.3, 0.137, 1.314),
        (-0.195, 0.13, 1.318),
    ]
    glass.sheet(
        [
            [(s * w * t, y - 0.018 * t * t, z) for t in (0, 0.54, 0.89, 1)]
            + [(s * w, canopy(z, s, 0.12)[1] - 0.025, z)]
            for z, w, y in ducts
        ],
        "Carbon",
        flip=s < 0,
    )
    # Louvred engine glass down the rear spine.
    for z in (-1.604, -1.478, -1.352, -1.226, -1.10, -0.974, -0.848):
        row = [rail(z, s, t) for t in (0.18, 0.34, 0.6, 0.708)]
        glass.sheet(
            [[(x, y + 0.014, z - 0.013), (x, y + 0.009, z + 0.022)] for x, y, _ in row],
            "Graphite",
            flip=s > 0,
            smooth=False,
        )
glass.bar((-0.126, 1.286, -0.193), (0.126, 1.286, -0.193), 0.021, 0.052, "Intake")
glass.finish()


# Bent racing stripes, interlocking TT marks and the squad number.
trim = Panel("03  /  Team graphics")


def insignia(panel, place, material="Livery"):
    """Two raised Ts matching public/tribes/favicon.svg on a 94 x 80 grid."""
    for pts in [
        [(5, 20), (47, 20), (42, 40), (31, 40), (23, 72), (13, 80), (1, 80), (11, 40), (0, 40)],
        [(52, 0), (94, 0), (89, 20), (78, 20), (65, 72), (55, 80), (43, 80), (58, 20), (47, 20)],
    ]:
        panel.add(
            [place((x - 47) / 94, (40 - y) / 94) for x, y in pts],
            [(0, 1, 2, 3, 7, 8), (7, 3, 4, 5, 6)],
            material,
        )


def side(s, z, y, lift=0.004):
    w, h, _ = spline(profile, z)
    f = (h - 0.096 - y) / (h - 0.096 - 0.157)
    offset = 0.002 * min(1, max(0, f / 0.33)) + 0.012 * max(0, (f - 0.33) / 0.42) + 0.022 * max(0, f - 0.75)
    return (s * (w - offset + lift), y, z)


for s in sides:
    for a, b in [(-2.264, -1.881), (1.127, 2.319)]:
        for f0, f1, mat in [(0.033, 0.134, "Livery"), (0.154, 0.17, "Carbon")]:
            trim.sheet(
                [
                    [(s * x, y + 0.005, z) for f in (f0, f1) for x, y in [skin(z, f)]]
                    for z in sorted(set(linspace(a, b, 20) + [q for q in stations if a < q < b]))
                ],
                mat,
                flip=s < 0,
            )
    # Draw-through bonnet outlets taper towards the nose.
    trim.sheet(
        [
            [(s * x, y + 0.006, z) for f in linspace(0.244 + shift, 0.57 - shift, 6) for x, y in [skin(z, f)]]
            for z, shift in [
                (1.294, 0.014),
                (1.363, 0.017),
                (1.524, 0.033),
                (1.669, 0.069),
                (1.821, 0.127),
                (1.858, 0.15),
            ]
        ],
        "Intake",
        flip=s < 0,
    )
    for z in (1.334, 1.406, 1.479, 1.552, 1.625):
        shift = 0.018 + (z - 1.33) * 0.145
        trim.sheet(
            [
                [(s * x, y + h, q) for q, h in [(z, 0.021), (z + 0.039, 0.012)] for x, y in [skin(q, f)]]
                for f in linspace(0.244 + shift, 0.57 - shift, 6)
            ],
            "Graphite",
            flip=s > 0,
        )
    # Brand the flat panel just behind the rear axle.
    insignia(trim, lambda u, v, s=s: side(s, -2.04 + 0.28 * s * u, 0.446 + 0.28 * v, 0.013))
    # Rear intake cutout surrounded by a rising side blade.
    outline = [
        (-0.958, 0.258, 0.584),
        (-0.89, 0.244, 0.596),
        (-0.778, 0.246, 0.594),
        (-0.62, 0.258, 0.544),
        (-0.508, 0.286, 0.481),
        (-0.377, 0.36, 0.392),
    ]
    trim.sheet(
        [[side(s, z, blend(lo, hi, j)) for j in (0, 0.45, 1)] for z, lo, hi in outline], "Intake", flip=s > 0
    )
    trim.pipe([side(s, z, hi, 0.017) for z, lo, hi in outline], 0.014, "Carbon", up=(1, 0, 0))
    for j in (0.28, 0.57, 0.86):
        trim.pipe([side(s, z, blend(lo, hi, j), 0.017) for z, lo, hi in outline[:-2]], 0.006, "Graphite")
    # Flying blocks and side number. Both doors read upright from outside.
    for z, w, mat in [(-0.57, 0.1, "Livery"), (-0.39, 0.042, "Livery"), (-0.29, 0.087, "Carbon")]:
        trim.sheet(
            [
                [side(s, z - 0.51 * (y - 0.225) + k, y, 0.021) for y in linspace(0.222, 0.659, 9)]
                for k in (0, w)
            ],
            mat,
            flip=s > 0,
        )
    trim.sheet(
        [
            [side(s, z + 0.10 * (y - 0.41), y, 0.012) for y in linspace(0.239, 0.608, 9)]
            for z in linspace(-0.134, 0.478, 12)
        ],
        "Carbon",
        flip=s > 0,
    )

    def badge(x, y, s=s):
        return side(s, 0.167 + (x - 0.5) * 0.47 * s + 0.045 * y, 0.286 + 0.269 * y, 0.021)

    for x0, x1, y0, y1 in [
        (0, 0.16, 0, 1),
        (0.4, 0.56, 0, 1),
        (0.16, 0.4, 0.806, 1),
        (0.16, 0.4, 0, 0.194),
        (0.775, 0.935, 0, 1),
        (0.643, 0.775, 0.785, 1),
        (0.643, 0.775, 0, 0.17),
        (0.935, 1.05, 0, 0.17),
    ]:
        trim.quad("Livery", badge(x0, y0), badge(x1, y0), badge(x1, y1), badge(x0, y1))
    # Thin candlestick motif behind the front wheel.
    for i, (base, height) in enumerate(
        [(0.354, 0.066), (0.377, 0.074), (0.42, 0.081), (0.477, 0.056), (0.516, 0.082)]
    ):
        z = 0.56 + i * 0.068
        for width, lo, hi in [(0.006, base - 0.022, base + height + 0.024), (0.022, base, base + height)]:
            lift = 0.014 if width > 0.01 else 0.01
            trim.quad(
                "Livery" if i != 1 else "Carbon",
                side(s, z - width, lo, lift),
                side(s, z + width, lo, lift),
                side(s, z + width, hi, lift),
                side(s, z - width, hi, lift),
                flip=s > 0,
            )
    # Fences over the front fenders and vents exiting over the rear shoulders.
    for z in (1.123, 1.194, 1.265, 1.336, -1.819, -1.747, -1.675, -1.603):
        trim.sheet(
            [
                [(s * x, y + 0.008, b) for b in (z, z + 0.047) for x, y in [skin(b, f)]]
                for f in linspace(0.732, 0.918, 5)
            ],
            "Carbon",
            flip=s > 0,
        )
        trim.pipe(
            [(s * x, y + 0.011, z) for f in linspace(0.733, 0.918, 5) for x, y in [skin(z, f)]],
            0.005,
            "Graphite",
        )
    # Double shoulder flicks following the crown of the wheel arch.
    for lo, hi in [(1.422, 1.901), (-2.267, -1.887)]:
        trim.sheet(
            [
                [(s * x, y + 0.008, z) for f in (0.817, 0.853) for x, y in [skin(z, f)]]
                for z in linspace(lo, hi, 15)
            ],
            "Livery",
            flip=s < 0,
        )
trim.finish()


tail = Panel("04  /  Light bridge and diffuser")


def section(panel, z, direction):
    for s in sides:
        row = shell(z, s)
        panel.sheet(
            [[(x, y, z), (x, 0.142, z)] for x, y, _ in row[:11]], "Carbon", flip=s * direction > 0, smooth=False
        )
        panel.sheet(
            [[(x, y, z), (x - 0.07 * s, 0.142, z)] for x, y, _ in row[10:]],
            "Carbon",
            flip=s * direction > 0,
            smooth=False,
        )


section(tail, -2.32, -1)
for s in sides:
    # Wrap the rear deck into a ducktail lip. Leave air around the light signature.
    tail.sheet(
        [
            [
                (s * x, y, z)
                for y, z in [
                    (h - 0.011, -2.264),
                    (h + 0.009, -2.294),
                    (h + 0.018, -2.333),
                    (h + 0.005, -2.366),
                    (h - 0.032, -2.37),
                    (h - 0.046, -2.33),
                ]
            ]
            for x in linspace(0, 0.997, 18)
            for h in [0.791 - 0.088 * x**4]
        ],
        "Paint",
        flip=s < 0,
    )
    tail.sheet(
        [
            [(s * x, y, z) for y, z in [(0.677, -2.321), (0.687, -2.347), (0.482, -2.35), (0.46, -2.326)]]
            for x in linspace(0, 0.961, 11)
        ],
        "Intake",
        flip=s < 0,
    )
    outline = [
        (s * x, y, -2.361)
        for x, y in [
            (0.137, 0.662),
            (0.424, 0.659),
            (0.693, 0.648),
            (0.878, 0.624),
            (0.923, 0.582),
            (0.914, 0.527),
            (0.874, 0.491),
            (0.638, 0.505),
            (0.402, 0.534),
        ]
    ]
    tail.blade(outline, (0, 0, 0.012), "Lens", flip=s > 0)
    signature = [
        (s * x, y, -2.379)
        for x, y in [
            (0.125, 0.644),
            (0.391, 0.645),
            (0.63, 0.635),
            (0.829, 0.618),
            (0.887, 0.6),
            (0.905, 0.574),
            (0.893, 0.55),
            (0.863, 0.536),
            (0.66, 0.537),
            (0.458, 0.558),
        ]
    ]
    tail.pipe(signature, 0.023, "Brake", up=(0, 0, 1), n=8)
    tail.pipe([(x, y, z - 0.019) for x, y, z in signature], 0.008, "BrakeHot", up=(0, 0, 1), n=6)
    # Staggered stop-lamp elements inside the red light guides.
    for k in range(11):
        x = 0.392 + k * 0.041
        y = 0.607 - 0.026 * (k / 10) ** 2
        tail.bar(
            (s * x, y + 0.012, -2.368),
            (s * (x + 0.018), y - 0.015, -2.368),
            0.008,
            0.015,
            "Brake",
            up=(1, 0, 0),
        )
    # Rear overspill vents, inner bumper chine and exhaust surround.
    for k in range(4):
        y = 0.371 + k * 0.032
        tail.bar((s * 0.346, y, -2.35), (s * (0.91 + 0.015 * k), y, -2.35), 0.03, 0.009, "Graphite")
    tail.sheet(
        [
            [
                (s * x, y, z)
                for y, z in [
                    (h, -2.324),
                    (h + 0.01, -2.356),
                    (h - 0.017, -2.379),
                    (h - 0.044, -2.381),
                    (h - 0.062, -2.337),
                ]
            ]
            for x, h in [
                (0.306, 0.33),
                (0.448, 0.337),
                (0.552, 0.383),
                (0.642, 0.402),
                (0.823, 0.402),
                (0.934, 0.413),
                (0.988, 0.471),
                (1.001, 0.654),
            ]
        ],
        "Paint",
        flip=s < 0,
    )
    tail.sheet(
        [
            [
                (s * x, y, z)
                for x, y in [
                    (0.936, 0.16),
                    (0.996, 0.162),
                    (1.041, 0.239),
                    (1.028, 0.381),
                    (0.973, 0.527),
                    (0.973, 0.651),
                    (0.942, 0.71),
                ]
            ]
            for z in (-2.346, -2.285, -2.202)
        ],
        "Paint",
        flip=s < 0,
    )
    tail.pipe(
        [(s * 0.956, 0.198, -2.352), (s * 0.985, 0.25, -2.357), (s * 0.969, 0.355, -2.351)], 0.009, "Brake"
    )

    # Exhaust tips use a layered titanium sleeve with a small boost-lit core.
    def tip(z, r, i, s=s):
        a = TAU * i / 24
        return s * 0.72 + cos(a) * r * 1.28, 0.284 + sin(a) * r * 0.85, z

    for z0, z1, r0, r1, mat in [
        (-2.321, -2.438, 0.115, 0.108, "Graphite"),
        (-2.438, -2.446, 0.108, 0.095, "Chrome"),
        (-2.446, -2.372, 0.095, 0.082, "Intake"),
        (-2.372, -2.369, 0.082, 0.055, "Boost"),
        (-2.369, -2.36, 0.055, 0.002, "Intake"),
    ]:
        tail.sheet([[tip(z, r, i) for i in range(24)] for z, r in [(z0, r0), (z1, r1)]], mat, ring=True)
    # Undertray with seven curved strakes. Keep one clear of each exhaust.
    tail.sheet(
        [
            [
                (s * x, y, z)
                for z, y in [
                    (-2.443, 0.127 + 0.048 * x * x),
                    (-2.413, 0.142 + 0.046 * x * x),
                    (-2.307, 0.168 + 0.049 * x * x),
                    (-2.185, 0.097),
                ]
            ]
            for x in linspace(0, 1.062, 12)
        ],
        "Carbon",
        flip=s > 0,
        smooth=False,
    )
    for x in (0.199, 0.395, 0.525, 0.895, 1.002):
        tail.blade(
            [
                (s * x, y, z)
                for y, z in [
                    (0.061, -2.444),
                    (0.114, -2.475),
                    (0.204, -2.387),
                    (0.268, -2.341),
                    (0.239, -2.222),
                    (0.07, -2.14),
                ]
            ],
            (s * 0.019, 0, 0),
            "Graphite",
            flip=s > 0,
        )
# Negative Z faces the driver's chase camera.
insignia(tail, lambda u, v: (0.184 * u, 0.609 + 0.184 * v, -2.384))
tail.bar((-0.336, 0.405, -2.361), (0.336, 0.405, -2.361), 0.055, 0.224, "Carbon")
tail.bar((-0.306, 0.405, -2.385), (0.306, 0.405, -2.385), 0.025, 0.193, "Graphite")
tail.add(
    [(-0.286, 0.488, -2.401), (0.286, 0.488, -2.401), (0.286, 0.322, -2.401), (-0.286, 0.322, -2.401)],
    [(0, 1, 2, 3)],
    "Plate",
    uv=[(0, 1), (1, 1), (1, 0), (0, 0)],
)
tail.bar((-0.139, 0.229, -2.366), (0.139, 0.229, -2.366), 0.047, 0.059, "Lens")
for x in linspace(-0.11, 0.11, 5):
    tail.bar((x - 0.014, 0.23, -2.391), (x + 0.014, 0.23, -2.391), 0.013, 0.036, "Brake")
tail.finish()


wing = Panel("05  /  Aerofoil")
for s in sides:
    # Curved inverted airfoil with a double support and an end plate on each side.
    for profile_pts in [
        [(0.749, -1.865), (0.813, -1.764), (1.145, -2.012), (1.138, -2.165), (1.025, -2.08)],
        [(0.804, -2.204), (0.823, -2.121), (1.062, -2.072), (1.128, -2.122), (1.139, -2.213)],
    ]:
        wing.blade([(s * 0.592, y, z) for y, z in profile_pts], (s * 0.052, 0, 0), "Carbon", flip=s < 0)
    wing.bar((s * 0.557, 0.851, -1.947), (s * 0.682, 0.851, -1.947), 0.427, 0.055, "Carbon")

    def foil(x):
        return 1.146 + 0.044 * x * x, -2.114 - 0.126 * x * x

    wing.sheet(
        [
            [
                (s * x, y + dy, z + dz)
                for dy, dz in [
                    (0.004, 0.171),
                    (0.021, 0.142),
                    (0.024, 0.051),
                    (0.028, -0.037),
                    (0.043, -0.133),
                    (0.043, -0.158),
                    (0.022, -0.159),
                    (-0.018, 0.007),
                    (-0.029, 0.1),
                    (-0.022, 0.154),
                ]
            ]
            for x in linspace(0, 1.134, 18)
            for y, z in [foil(x)]
        ],
        "Carbon",
        flip=s < 0,
        ring=True,
    )
    wing.sheet(
        [
            [
                (s * x, y + dy, z + dz)
                for dy, dz in [(0.046, -0.125), (0.046, -0.148), (0.04, -0.162), (0.019, -0.163)]
            ]
            for x in linspace(0, 1.135, 18)
            for y, z in [foil(x)]
        ],
        "Paint",
        flip=s < 0,
    )
    for k in range(3):
        wing.sheet(
            [
                [
                    (s * x, y + h + 0.006, z + d)
                    for h, d in [(0.013, 0.151), (0.027, 0.086), (0.032, -0.034), (0.041, -0.12)]
                ]
                for x in (0.886 + k * 0.068, 0.917 + k * 0.068)
                for y, z in [foil(x)]
            ],
            "Livery",
            flip=s < 0,
        )
    path = [
        (s * 1.119, y, z)
        for y, z in [
            (1.047, -2.458),
            (1.201, -2.47),
            (1.245, -2.426),
            (1.21, -2.079),
            (1.18, -2.047),
            (1.13, -2.073),
            (1.025, -2.364),
        ]
    ]
    wing.blade(path, (s * 0.017, 0, 0), "Carbon", flip=s < 0)
    wing.pipe([(x + s * 0.007, y, z) for x, y, z in path[:5]], 0.008, "Paint", up=(1, 0, 0))
    for j in range(3):
        z = -2.414 + j * 0.065
        wing.quad(
            "Livery",
            (s * 1.138, 1.09, z),
            (s * 1.138, 1.09, z + 0.03),
            (s * 1.138, 1.193, z + 0.073),
            (s * 1.138, 1.193, z + 0.044),
            flip=s > 0,
        )
wing.finish()


nose = Panel("06  /  Splitter and running lights")
section(nose, 2.37, 1)
for s in sides:
    # Splitter with curved leading edge and carbon canards.
    nose.sheet(
        [
            [(s * x, y, z - d) for d, y in [(0, 0.083), (0.002, 0.117), (0.018, 0.132), (0.411, 0.126)]]
            for x, z in [
                (0, 2.445),
                (0.411, 2.439),
                (0.731, 2.41),
                (0.886, 2.356),
                (1.043, 2.208),
                (1.101, 1.92),
            ]
        ],
        "Carbon",
        flip=s < 0,
        smooth=False,
    )
    nose.sheet(
        [
            [(s * x, y, z - d) for d, y in [(0.001, 0.113), (0.014, 0.131)]]
            for x, z in [
                (0, 2.449),
                (0.411, 2.443),
                (0.731, 2.414),
                (0.886, 2.36),
                (1.043, 2.212),
                (1.102, 1.92),
            ]
        ],
        "Paint",
        flip=s < 0,
    )
    # Sloping radiator housing and front intake.
    nose.sheet(
        [
            [(s * x, y, z) for y, z in [(0.131, 2.386), (0.146, 2.405), (0.315, 2.391), (0.361, 2.365)]]
            for x in (0, 0.31, 0.554, 0.733)
        ],
        "Intake",
        flip=s < 0,
        smooth=False,
    )
    for i in range(4):
        nose.bar(
            (s * 0.037, 0.157 + 0.039 * i, 2.4), (s * 0.579, 0.157 + 0.039 * i, 2.4), 0.014, 0.009, "Graphite"
        )
    nose.sheet(
        [
            [(s * x, h, z) for h in (0.129, y)]
            for x, y, z in [
                (0.534, 0.343, 2.409),
                (0.681, 0.362, 2.411),
                (0.821, 0.397, 2.347),
                (0.954, 0.492, 2.219),
                (1.007, 0.548, 2.103),
                (1.042, 0.579, 1.968),
            ]
        ],
        "Paint",
        flip=s < 0,
    )

    # Smoked, swept light pods with twin blades and a signalling edge.
    def lamp(z, f, raise_by=0.009, s=s):
        x, y = skin(z, f)
        return s * x, y + raise_by, z

    nose.sheet(
        [[lamp(z, f) for f in linspace(0.58 + 0.1 * (2.34 - z), 0.918, 8)] for z in linspace(1.932, 2.283, 15)],
        "Intake",
        flip=s < 0,
    )
    for z in (2.108, 2.203):
        nose.pipe(
            [lamp(z - (f - 0.66) * 0.27, f, 0.024) for f in linspace(0.637, 0.865, 10)],
            0.016,
            "Headlight",
            up=(0, 0, 1),
            n=8,
        )
    nose.pipe([lamp(z, 0.872, 0.022) for z in linspace(1.994, 2.107, 6)], 0.011, "Headlight")
    for y in (0.218, 0.293):
        nose.blade(
            [
                (s * x, y + h, z)
                for x, h, z in [
                    (0.949, 0, 2.24),
                    (1.071, 0.027, 2.16),
                    (1.109, 0.074, 1.933),
                    (1.044, 0.043, 2.021),
                ]
            ],
            (0, 0.012, 0),
            "Carbon",
            flip=s < 0,
        )
nose.finish()


# The two rotating material families share the vertex shader's axle origins.
# Brakes remain attached to the upright.
def build_wheel(s, axle):
    wheel = Panel("07  /  " + ("Front" if axle > 0 else "Rear") + (" L" if s < 0 else " R"))
    outside = 1.091 if axle > 0 else 1.112

    def polar(d, r, a):
        return (s * (outside + d), hub + r * cos(a), axle + r * sin(a))

    def revolve(profile, mat, n=48):
        wheel.sheet(
            [[polar(d, r, i * TAU / n) for i in range(n)] for d, r in profile], mat, flip=s > 0, ring=True
        )

    # Rounded shoulder, two circumferential channels and sidewall moulding.
    revolve(
        [
            (-0.315, 0.25),
            (-0.321, 0.31),
            (-0.31, 0.337),
            (-0.29, 0.346),
            (-0.254, 0.349),
            (-0.221, 0.349),
            (-0.217, 0.343),
            (-0.211, 0.343),
            (-0.206, 0.349),
            (-0.11, 0.349),
            (-0.106, 0.343),
            (-0.1, 0.343),
            (-0.095, 0.349),
            (-0.046, 0.349),
            (-0.028, 0.347),
            (-0.012, 0.34),
            (-0.002, 0.327),
            (0.002, 0.316),
            (0.002, 0.289),
            (-0.003, 0.277),
            (-0.017, 0.269),
        ],
        "Tire",
    )
    revolve([(0.001, 0.328), (0.004, 0.322), (0.004, 0.316)], "TireWall")
    revolve([(0.003, 0.309), (0.004, 0.304), (0.003, 0.296)], "TireWall")
    # Track registration marks placed in pairs across the sidewall.
    for phase in (0, pi):
        for k in range(4):
            a = phase + k * 0.088
            wheel.quad(
                "TireScript",
                polar(0.005, 0.289, a),
                polar(0.005, 0.315, a + 0.028),
                polar(0.005, 0.315, a + 0.079),
                polar(0.005, 0.289, a + 0.05),
                flip=s < 0,
            )
        for a in linspace(0.56, 0.965, 6):
            wheel.quad(
                "TireScript",
                polar(0.005, 0.301, a + phase),
                polar(0.005, 0.31, a + phase),
                polar(0.005, 0.31, a + phase + 0.076),
                polar(0.005, 0.301, a + phase + 0.076),
                flip=s < 0,
            )
    revolve(
        [(-0.29, 0.267), (-0.015, 0.274), (0.001, 0.27), (0.002, 0.259), (-0.009, 0.254), (-0.282, 0.254)],
        "RimTitanium",
    )
    revolve([(-0.009, 0.274), (0.003, 0.271), (0.004, 0.265), (-0.001, 0.26)], "Rim")
    revolve(
        [(-0.068, 0.054), (-0.061, 0.227), (-0.055, 0.23), (-0.052, 0.212), (-0.052, 0.076)], "Graphite", 36
    )
    revolve([(-0.054, 0.221), (-0.05, 0.216), (-0.05, 0.203)], "Chrome", 36)
    # Drilled rotor and bright fixed brake caliper.
    for k in range(20):
        a = k * TAU / 20
        for r in (0.17, 0.191):
            wheel.quad(
                "Intake",
                polar(-0.049, r - 0.004, a),
                polar(-0.049, r + 0.004, a - 0.02),
                polar(-0.049, r + 0.006, a + 0.027),
                polar(-0.049, r - 0.003, a + 0.045),
                flip=s < 0,
            )
    wheel.blade(
        [
            polar(-0.086, r, a + (pi if axle < 0 else 0))
            for r, a in [
                (0.161, 1.17),
                (0.212, 1.125),
                (0.237, 1.25),
                (0.246, 1.57),
                (0.238, 1.88),
                (0.211, 2.01),
                (0.169, 1.983),
                (0.159, 1.735),
            ]
        ],
        (s * 0.059, 0, 0),
        "Caliper",
        flip=s < 0,
    )
    # Seven concave split spokes, milled bright on the face.
    for k in range(7):
        a = k * TAU / 7
        for branch in sides:
            rim = [
                (d, r, a + b * branch)
                for d, r, b in [
                    (-0.022, 0.052, -0.25),
                    (-0.012, 0.113, -0.05),
                    (-0.003, 0.233, 0.131),
                    (-0.009, 0.263, 0.138),
                    (-0.01, 0.263, 0.249),
                    (-0.003, 0.211, 0.212),
                    (-0.014, 0.101, 0.152),
                    (-0.019, 0.054, 0.144),
                ]
            ]
            wheel.blade(
                [polar(d, r, b) for d, r, b in rim], (-s * 0.026, 0, 0), "RimTitanium", flip=s * branch > 0
            )
            wheel.sheet(
                [
                    [polar(d + 0.004, r, a + b * branch) for b in (lo, hi)]
                    for d, r, lo, hi in [
                        (-0.02, 0.055, -0.09, 0.136),
                        (-0.012, 0.11, 0.007, 0.116),
                        (-0.003, 0.217, 0.114, 0.199),
                        (-0.009, 0.264, 0.15, 0.212),
                    ]
                ],
                "Rim",
                flip=s * branch < 0,
            )
    revolve([(-0.044, 0.071), (-0.017, 0.072), (-0.007, 0.062), (-0.003, 0.042)], "RimTitanium", 28)
    revolve([(-0.005, 0.042), (0.004, 0.036), (0.004, 0.024), (-0.008, 0.003)], "Gold", 8)
    revolve([(-0.005, 0.024), (-0.001, 0.022), (-0.001, 0.001)], "Intake", 14)
    wheel.finish()


for direction in sides:
    for z in axles:
        build_wheel(direction, z)


def inspect():
    triangles = 0
    low, high = [10.0] * 3, [-10.0] * 3
    for obj in scene.objects:
        mesh = obj.data
        mesh.calc_loop_triangles()
        assert all(tri.area > 1e-11 for tri in mesh.loop_triangles), ("Zero-area face", obj.name)
        triangles += len(mesh.loop_triangles)
        for vert in mesh.vertices:
            p = vert.co.x, vert.co.z, -vert.co.y
            for i, v in enumerate(p):
                low[i], high[i] = min(v, low[i]), max(v, high[i])
        if obj.name.startswith("07"):
            coords = [(v.co.z - hub, -v.co.y) for v in mesh.vertices]
            axle = axles["Front" in obj.name]
            for angle in (0, pi / 9, pi / 2, pi):
                ground = min(hub + y * cos(angle) - (z - axle) * sin(angle) for y, z in coords)
                assert -0.001 < ground < 0.001, (obj.name, angle, ground)
    print("V01 triangles", triangles, "bounds", low, high)
    assert triangles < 55000
    assert low[1] > -0.001


inspect()
bpy.ops.export_scene.gltf(
    filepath=str(out / "velocity.glb"),
    export_format="GLB",
    export_yup=True,
    export_texcoords=True,
    export_normals=True,
    export_cameras=False,
    export_lights=False,
    export_animations=False,
    export_materials="EXPORT",
)

# White in the game export allows runtime paint selection. The editable studio
# file starts in the Ticker Tribes cobalt livery.
materials["Paint"].node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (
    *linear("165afc"),
    1.0,
)
bpy.ops.wm.save_as_mainfile(filepath=str(out / "velocity.blend"))


if "--studio" in args:
    # Camera in the game looks along +Z with +X to the right. Mirror the
    # studio preview to match that convention, leaving the export untouched.
    for obj in scene.objects:
        obj.scale.x = -1
    # Review the car in soft boxes from the showroom, chase and nose angles.
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 6
    scene.cycles.max_bounces = 3
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.world = bpy.data.worlds.new("Overcast")
    scene.world.color = (0.27, 0.31, 0.39)
    bpy.ops.mesh.primitive_plane_add(size=150, location=(0, 0, -0.005))
    bpy.context.object.data.materials.append(materials["Carbon"])
    for pos, w, h, power in [
        ((-4, 5, 0.6), 6, 1, 425),
        ((1, 6, 2), 6, 1, 510),
        ((2, 3, -4), 6, 2, 320),
        ((5, 1, 1), 4, 2, 480),
    ]:
        bpy.ops.object.light_add(type="AREA", location=xyz(pos))
        lamp = bpy.context.object
        lamp.rotation_euler = (-lamp.location).to_track_quat("-Z", "Y").to_euler()
        lamp.data.shape = "RECTANGLE"
        lamp.data.size = w
        lamp.data.size_y = h
        lamp.data.energy = power
    bpy.ops.object.camera_add()
    cam = scene.camera = bpy.context.object
    for label, pos, lens in [
        ("side", (4.43, 1.56, -5.16), 40),
        ("rear", (0, 2.55, -7.35), 45),
        ("nose", (-4.3, 2.31, 5.42), 40),
    ]:
        cam.location = xyz(pos)
        cam.rotation_euler = (
            (V((0.215, 0.29, 0.515) if label == "side" else (0, 0, 0.445)) - cam.location)
            .to_track_quat("-Z", "Y")
            .to_euler()
        )
        cam.data.lens = lens
        scene.render.filepath = str(out / ("velocity-" + label + ".png"))
        bpy.ops.render.render(write_still=True)
