"""Night Port | Build two full-scale Blender assets for the SNDKc circuit.

blender -b --factory-startup --python-exit-code 1 -P tools/race/port.py -- OUTDIR [--preview]
Both props use metres and sit at height 0. The ship sails along +Z.
"""

import argparse
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from landmarks import PALETTE, Part, material

PALETTE.update(
    {
        "Vermilion": "FF582D",
        "Crane": "FF822F",
        "Safety": "FFBE3A",
        "Sea": "17344F",
        "Pool": "197DB3",
        "Freight": "4463C2",
        "Hull": "264268",
        "EmitCyan": "54F6FF",
        "EmitCab": "FFE5A5",
    }
)


class Steel(Part):
    def beam(self, mat, start, end, width, height=None):
        a, b = Vector(start), Vector(end)
        f = (b - a).normalized()
        right = Vector((0, 1, 0)) if abs(f.y) < 0.999 else Vector((0, 0, 1))
        r = right.cross(f).normalized() * (width / 2)
        u = f.cross(r).normalized() * ((height or width) / 2)
        base = len(self.verts)
        for mid in (a, b):
            for x, y, z in (mid - r - u, mid - r + u, mid + r + u, mid + r - u):
                self.verts.append((x, -z, y))
        self.face(mat, [base + i for i in (0, 1, 2, 3)])
        self.face(mat, [base + i for i in (7, 6, 5, 4)])
        for i in range(4):
            l, j = base + i, base + (i + 1) % 4
            self.face(mat, (l, l + 4, j + 4, j))

    def box(self, mat, x, y, z, width, height, depth):
        self.beam(mat, (x, y, z - depth / 2), (x, y, z + depth / 2), width, height)


def crane():
    # STS gantry. Two articulated portal frames flank a clear lane for the trucks.
    s = Steel("Quayside | gantry")
    for side in (-1, 1):
        for front in (-1, 1):
            x, z = side * 7, front * 5.6
            s.box("Graphite", x, 0.46, z, 2.1, 1.1, 3.46)
            s.box("Safety", x, 1.19, z, 2.25, 0.45, 3.5)
            s.box("EmitGold", x, 1.18, front * 7.38, 0.91, 0.27, 0.13)
            s.beam("Vermilion", (x, 1.32, z), (side * 4.8, 22.65, front * 3), 1.45, 1.81)
            s.beam("Crane", (x + 0.54, 1.42, z), (side * 5.34, 21.85, front * 3), 0.48, 1.94)
            s.beam("Crane", (x, 4.2, front * 5.25), (side * 5.95, 11.28, 0), 0.56)
            s.beam("Vermilion", (side * 6.35, 8.43, front * 4.74), (0, 16.57, front * 3.73), 0.54)
        s.box("Vermilion", x, 1.53, 0, 1.35, 0.68, 10.9)
        s.box("Crane", side * 5.95, 11.4, 0, 1.38, 0.88, 9)
        s.box("Ceramic", 0, 16.4, side * 3.79, 12, 1.02, 1.46)
        for i in range(3):
            x, y = 6.58 - i * 0.106, 5.31 + i * 1.03
            for direction in (-1, 1):
                s.beam(
                    "Ceramic",
                    (x * direction, y, side * (5.13 - i * 0.126)),
                    ((x - 0.06) * direction, y + 0.54, side * (5.05 - i * 0.126)),
                    1.57,
                    2.03,
                )
        s.box("EmitGold", 0, 16.54, side * 4.56, 10.5, 0.19, 0.12)
    s.build()

    s = Steel("Maintenance | stair tower")
    s.box("Carbon", -6.16, 11.48, 0, 2.65, 22, 2.75)
    for i in range(6):
        z = (-1) ** i * 1.91
        y = i * 3.55
        s.box("Ceramic", -6.36, y + 1.32, 0, 3.85, 0.33, 5.22)
        s.beam("Safety", (-7.65, y + 1.43, z), (-7.65, y + 4.8, -z), 1.12, 0.29)
        s.beam("Chrome", (-8.24, y + 2.28, z), (-8.24, y + 5.65, -z), 0.11)
        s.box("EmitCab", -7.52, y + 3, 0, 0.17, 1.3, 0.86)
    s.build()

    s = Steel("Hoist | rail and stays")
    s.box("Graphite", 6.95, 21.98, 0, 45.65, 0.62, 6.98)
    s.box("Carbon", 7.0, 21.58, 0, 44.9, 0.24, 4.3)
    for side in (-1, 1):
        z = side * 3.12
        s.box("Crane", 7.0, 22.61, z, 45.8, 0.78, 0.98)
        s.box("Vermilion", 7.0, 24.64, z, 45.8, 0.55, 0.7)
        for i in range(21):
            x = -15.46 + i * 2.15
            y = 22.95 if i % 2 else 24.56
            s.beam("Crane", (x, y, z), (x + 2.16, 47.51 - y, z), 0.31)
        s.beam("Ceramic", (-4.64, 23.39, z), (3.73, 42.72, z), 0.87)
        s.beam("Crane", (4.7, 23.37, z), (3.73, 42.88, z), 1.03)
        s.box("Vermilion", 3.73, 42.29, z, 2.46, 1.81, 1.74)
        for x, top in [(-15, 42.45), (-9.85, 41.53), (15.6, 40.2), (24.35, 42.26), (29.46, 42.63)]:
            s.beam("Chrome", (3.73, top, z), (x, 24.68, z), 0.17)
        s.beam("Vermilion", (0.77, 35.8, z), (4.0, 35.8, z), 0.68)
        s.beam("Crane", (-2.42, 28.4, z), (4.37, 28.4, z), 0.68)
        for x in (-15.35, 29.47):
            s.box("Ceramic", x, 23.59, z, 0.96, 2.79, 1.17)
            s.box("EmitRuby", x, 25.21, z, 0.48, 0.53, 0.49)
        s.box("EmitGold", 16.2, 24.78, side * 3.49, 24.3, 0.14, 0.11)
        for x in (-13.5, -2, 7.8, 15.6, 24.35, 28):
            s.box("EmitCab", x, 22.1, side * 3.61, 1.54, 0.25, 0.15)
        s.box("EmitRuby", 3.73, 43.6, z, 0.51, 0.92, 0.51)
    s.box("Ceramic", 3.73, 42.25, 0, 2.1, 1.1, 6.7)
    s.box("EmitCyan", 3.73, 41.66, 0, 2.12, 0.2, 5.43)
    s.build()

    s = Steel("Machinery | control cabin")
    s.box("Ceramic", -9.46, 26.64, 0, 7.34, 3.7, 6.3)
    s.box("Hull", -9.31, 27.52, 0, 7.74, 1.53, 6.55)
    s.box("Crane", -9.45, 28.68, 0, 8.2, 0.6, 7.2)
    for side in (-1, 1):
        for i in range(4):
            s.box("EmitCab", -11.77 + 1.66 * i, 27.51, side * 3.31, 1.22, 0.72, 0.09)
        s.box("Graphite", -11.35, 29.46, side * 1.47, 1.85, 0.98, 1.83)
        s.box("Safety", 20.95, 21.02, side * 2.21, 4.44, 1.04, 1.16)
        for x in (19.96, 22.06):
            s.beam("Chrome", (x, 20.71, side * 2.22), (x, 18.11, side * 2.94), 0.14)
    s.box("Graphite", 17.3, 20, -2.16, 2.78, 2.99, 2.75)
    s.box("EmitCyan", 17.3, 20.27, -2.16, 2.83, 1.25, 2.8)
    s.box("Ceramic", 17.3, 18.83, -2.16, 3.01, 0.72, 2.94)
    s.box("Safety", 21.02, 18.09, 0, 3.04, 0.44, 6.34)
    s.box("Freight", 21.02, 16.77, 0, 2.45, 2.28, 6.08)
    for z in (-2.91, 2.91):
        s.box("ChromeSteel", 21.02, 16.77, z, 2.51, 2.31, 0.19)
    s.build()


def ship():
    # The overhanging bow, exposed waterline, hull and deck share four rib profiles.
    s = Steel("Hull | forecastle")
    ribs = [(-36.5, 5.15), (-33, 7.24), (-17, 7.49), (18, 7.49), (28, 6.87), (34, 4.22), (37, 0.63)]
    perimeter = ribs + [(z, -x) for z, x in ribs[::-1]]
    count = len(perimeter)
    for layer, (y, scale, inset, ink) in enumerate(
        [
            (-2.21, 0.76, 0.90, None),
            (0.86, 0.91, 0.96, "Scarlet"),
            (4.1, 0.99, 0.99, "Hull"),
            (4.49, 1, 1, "Ceramic"),
            (4.85, 1, 1, "Sea"),
        ]
    ):
        start = count * layer
        for z, x in perimeter:
            lift = max(0, z - 26) * 0.09 if layer >= 2 else 0
            s.verts.append((x * scale, -z * inset, y + lift))
        if layer:
            for i in range(count):
                a, b = start + i, start + (i + 1) % count
                s.face(ink, (a - count, a, b, b - count))
    for i in range(len(ribs) - 1):
        end = start + count - 1 - i
        s.face("Graphite", (start + i, end, end - 1, start + i + 1))
    s.face("Carbon", list(range(count)))
    s.box("Sea", 0, 5.04, 0, 13.73, 0.56, 53.97)
    for side in (-1, 1):
        for z in range(-30, 31, 6):
            # Small deck lights follow the flare of the bow.
            x = {-30: 6.95, -24: 7.11, 24: 6.84, 30: 5.73}.get(z, 7.24)
            s.box("EmitGold", side * x, 4.92 if z < 27 else 5.29, z, 0.28, 0.31, 0.66)
        for i in range(4):
            z = 21.4 + i * 1.19
            x = 6.65 - i * 0.068
            s.beam("Ceramic", (x * side, 1.06, z - 1), ((x + 0.52) * side, 3.84, z), 0.23, 0.46)
        s.box("Chrome", side * 1.79, 5.86, 31.9, 1.78, 0.92, 1.36)
    s.box("Ceramic", 0, 8.18, 34.85, 0.25, 5.78, 0.25)
    s.box("EmitWhite", 0, 11.17, 34.85, 0.49, 0.32, 0.45)
    s.build()

    s = Steel("Bridge | wheelhouse")
    s.box("Ceramic", 0, 9.0, -23.31, 8.72, 8.04, 6.23)
    s.box("Sea", 0, 12.87, -23.31, 14.85, 0.52, 6.88)
    s.box("Ceramic", 0, 13.57, -23.31, 13.95, 1.03, 6.68)
    s.box("Sea", 0, 14.59, -23.31, 14.24, 1.27, 6.94)
    s.box("Ceramic", 0, 15.41, -23.31, 14.98, 0.47, 7.32)
    for side in (-1, 1):
        for i in range(7):
            s.box("EmitCab", (i - 3) * 1.93, 14.57, -23.31 + side * 3.51, 1.58, 0.74, 0.14)
        for i in range(3):
            s.box("EmitCyan", side * 7.16, 14.57, -25.41 + 2.08 * i, 0.12, 0.68, 1.41)
            s.box("Sea", side * 4.41, 7.18 + i * 2.04, -23.31, 0.18, 0.74, 5.62)
            s.box("EmitCab", side * 4.52, 7.18 + i * 2.04, -23.31, 0.08, 0.4, 2.05)
        s.beam("ChromeSteel", (side * 3.92, 8.65, -23.3), (side * 7, 12.87, -23.3), 0.62)
        s.box("Vermilion", side * 2.62, 10.42, -30.31, 2.76, 11.48, 3.21)
        s.box("Ceramic", side * 2.62, 13.92, -30.31, 2.8, 0.74, 3.25)
        s.box("Carbon", side * 2.62, 15.71, -30.31, 2.91, 1.45, 3.36)
        s.box("EmitRuby" if side < 0 else "EmitMint", side * 7.28, 15.86, -23.35, 0.36, 0.36, 0.55)
    s.box("Ceramic", 0, 18.04, -23, 0.49, 5.88, 0.49)
    s.box("Chrome", 0, 17.66, -23, 7.6, 0.31, 0.33)
    s.box("EmitWhite", 0, 20.99, -23, 0.42, 0.44, 0.48)
    s.box("Chrome", 0, 19.51, -23, 4.61, 0.23, 1.13)
    s.build()

    # ISO stacks, keeping sight lines clear over the bow from the bridge.
    colors = ("Crane", "Emerald", "Freight", "Scarlet", "Pool", "Ceramic", "Indigo", "Vermilion")
    tiers = (
        (2, 3, 3, 2, 2),
        (3, 3, 3, 2, 3),
        (2, 2, 3, 3, 3),
        (3, 3, 3, 3, 2),
        (2, 2, 2, 2, 2),
        (3, 2, 3, 3, 3),
        (2, 2, 3, 2, 2),
    )
    for i, stack in enumerate(tiers):
        s = Steel(f"Cargo | Bay {i + 1:02d}")
        z = -16.27 + i * 6.42
        for j, height in enumerate(stack):
            x = (j - 2) * 2.63
            for k in range(height):
                y = 6.48 + 2.32 * k
                mat = colors[(i * 5 + j * 3 + k * 7 + i * j * k) % len(colors)]
                s.box(mat, x, y, z, 2.51, 2.26, 6.13)
                if j in (0, 4):
                    side = -1 if j == 0 else 1
                    # Corner castings, identification strip and dark transverse seams.
                    s.box("Carbon", x + side * 1.26, y - 1.1, z, 0.07, 0.09, 6.13)
                    s.box(
                        "Sea" if mat == "Ceramic" else "Ceramic",
                        x + side * 1.26,
                        y + 0.38,
                        z - 1.86,
                        0.07,
                        0.33,
                        1.28,
                    )
                    for corner in (-1, 1):
                        s.box("ChromeSteel", x + side * 1.26, y + 0.92, z + corner * 2.86, 0.11, 0.31, 0.32)
        s.build()


def preview(path):
    scene = bpy.context.scene
    for obj in scene.objects:
        obj.scale.x = -1
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 4
    scene.cycles.max_bounces = 2
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 960
    scene.render.resolution_y = 640
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    scene.world = bpy.data.worlds.new("Preview")
    scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.09, 0.08, 0.23, 1)
    bpy.ops.object.light_add(type="SUN", rotation=(0.66, 0.48, 0.26))
    bpy.context.object.data.energy = 3.13
    bpy.ops.mesh.primitive_plane_add(size=600)
    bpy.context.object.data.materials.append(material("Sea"))
    is_ship = path.stem == "ship"
    bpy.ops.object.camera_add(location=(83, 46, 34) if is_ship else (36, 81, 32))
    cam = bpy.context.object
    target = (0, 0, 7) if is_ship else (-6, 0, 20.83)
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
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
    for prop in (crane, ship):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        prop()
        triangles = sum(len(obj.data.loop_triangles) for obj in bpy.context.scene.objects)
        print(f"| {prop.__name__} | {triangles} triangles |", flush=True)
        assert 0 < triangles < 4000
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
