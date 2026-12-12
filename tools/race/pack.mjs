// Bake Blender GLBs into one indexed draw per asset. Never ship the authoring
// packages or decode a scene graph on the racing thread.
import { NodeIO } from "@gltf-transform/core";
import { join, weld } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const studio = process.argv[2];
if (!studio) throw new Error("Pass the directory containing the Blender GLBs.");
const kits = {
  road: [
    "asphalt",
    "rail",
    "board",
    "lamp",
    "gantry",
    "chevron",
    "line",
    "charge",
    "guide",
    "bar",
    "bull",
    "bear",
    "deck",
    "shadow",
  ],
  city: ["water", "apron", "seawall", "marina", "quay", "cascade", "atrium", "spire", "helix", "sail"],
  coast: ["nvda", "bridge", "cooling", "palm", "yacht"],
  port: ["sndk", "container", "server", "ship", "crane"],
  canyon: ["tsla", "bore", "sand", "mesa", "saguaro", "scree", "solar", "rockgate", "hoodoo", "wind"],
};
const assets = ["velocity", ...Object.values(kits).flat()];
const io = new NodeIO();
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);

// Names are semantic. Two materials with identical base colors can have
// completely different animations (e.g. a rim and a fixed chrome trim).
const styles = {
  Paint: 1,
  Glass: 2,
  Headlight: 3,
  Emit: 3,
  Plate: 6,
  Rim: 7,
  Brake: 8,
  Tire: 9,
  Boost: 15,
  Chrome: 16,
  Carbon: 17,
  RotorWind: 21,
  Rotor: 18,
  Livery: 19,
  Deck: 20,
  ContactShadow: 11,
  Facade: 4,
  Asphalt: 5,
  Gain: 10,
  Loss: 10,
  Sea: 13,
  Server: 22,
  Container: 23,
  Accent: 24,
  Neon: 25,
  Billboard: 26,
  Board: 26,
  KerbWhite: 27,
  Kerb: 28,
  Stripe: 29,
  Counter: 30,
  DesertFloor: 31,
  Stone: 32,
  Rail: 33,
};
const byte = (n) => Math.round(255 * Math.max(0, Math.min(n, 1)));
const srgb = (n) => byte(n <= 0.0031308 ? 12.92 * n : 1.055 * n ** (1 / 2.4) - 0.055);

async function pack(name) {
  if (!assets.includes(name)) throw new Error("Unknown race asset " + name);
  const glb = await readFile(resolve(studio, name + ".glb"));
  const doc = await io.readBinary(glb);
  // Joining collapses transforms for primitives with compatible layouts.
  // Singletons may retain their node transform. Apply those below too.
  await doc.transform(join(), weld());
  const scale =
    name === "velocity"
      ? 8192
      : ["water", "sand", "seawall"].includes(name)
        ? 128
        : ["guide", "ship", "crane", "wind", "rockgate", "hoodoo", "mesa", "saguaro"].includes(name)
          ? 512
          : name === "bridge" || kits.city.includes(name)
            ? 256
            : 1024;
  const vertices = [],
    indices = [],
    lookup = new Map(),
    tags = new Set();
  const root = doc.getRoot();
  root.listScenes()[0].traverse((node) => {
    if (!node.getMesh()) return;
    const m = node.getWorldMatrix();
    // Inverse transpose for normals. Blender may export non-uniform scales.
    const a = [m[0], m[1], m[2]],
      b = [m[4], m[5], m[6]],
      c = [m[8], m[9], m[10]];
    const cross = ([x, y, z], [u, v, w]) => [y * w - z * v, z * u - x * w, x * v - y * u];
    const nx = cross(b, c),
      ny = cross(c, a),
      nz = cross(a, b);
    const sign = Math.sign(nx.reduce((sum, v, i) => sum + v * a[i], 0));
    for (const p of node.getMesh().listPrimitives()) {
      const material = p.getMaterial();
      const label = material?.getName() || "";
      const tag = styles[Object.keys(styles).find((k) => label.startsWith(k))] ?? 0;
      tags.add(tag);
      const color = (material?.getBaseColorFactor() || [1, 1, 1]).slice(0, 3).map(srgb);
      const pos = p.getAttribute("POSITION"),
        normals = p.getAttribute("NORMAL");
      const uv = p.getAttribute("TEXCOORD_0");
      if (!normals || ([6, 26].includes(tag) && !uv) || p.getMode() !== 4 || !sign)
        throw Error("Bad primitive " + label);
      const ids = [];
      for (let i = 0; i < pos.getCount(); i++) {
        const point = pos.getElement(i, []),
          normal = normals.getElement(i, []);
        const n = nx.map((v, j) => v * normal[0] + ny[j] * normal[1] + nz[j] * normal[2]);
        const len = Math.hypot(...n);
        if (!len) throw Error("Missing normal on " + label);
        const vertex = Buffer.alloc(16);
        for (let j = 0; j < 3; j++) {
          const world = a[j] * point[0] + b[j] * point[1] + c[j] * point[2] + m[12 + j];
          if (!Number.isFinite(world)) throw Error("Invalid coordinate " + label);
          vertex.writeInt16LE(Math.round(world * scale), 2 * j);
          vertex.writeInt8(Math.round((n[j] * sign * 127) / len), 6 + j);
          vertex[9 + j] = color[j];
        }
        vertex[12] = tag;
        if ([6, 22, 26].includes(tag)) {
          const [u, v] = uv.getElement(i, []);
          vertex[13] = byte(u);
          vertex[14] = byte(v);
        }
        const key = vertex.toString("latin1");
        if (!lookup.has(key)) {
          lookup.set(key, vertices.length);
          vertices.push(vertex);
        }
        ids.push(lookup.get(key));
      }
      for (const i of p.getIndices().getArray()) indices.push(ids[i]);
    }
  });
  if (name === "velocity" && [1, 2, 6, 7, 8, 9, 15].some((t) => !tags.has(t)))
    throw Error("Missing car material");
  const faces = new Uint32Array(indices);
  if (name === "velocity") {
    // Render the same silhouette in a busy field. Re-use the original normals,
    // materials and wheel pivots without changing physics or collision bounds.
    const positions = Float32Array.from(
      vertices.flatMap((v) => [0, 2, 4].map((i) => v.readInt16LE(i) / scale)),
    );
    const [lod] = MeshoptSimplifier.simplify(faces, positions, 3, 24000, 0.008, ["Permissive", "Prune"]);
    await save("velocity-lod", vertices, lod, scale);
  }
  return save(name, vertices, faces, scale, glb.length);
}

async function save(name, vertices, faces, scale, bytes = 0) {
  const [remap, count] = MeshoptEncoder.reorderMesh(faces, true, false);
  const width = count > 65535 ? 4 : 2;
  const out = Buffer.alloc(16 + count * 16 + faces.length * width);
  out.write("TTM1");
  out.writeUInt32LE(count, 4);
  out.writeUInt32LE(faces.length, 8);
  out.writeUInt32LE(scale, 12);
  for (let i = 0; i < vertices.length; i++) if (remap[i] < count) vertices[i].copy(out, 16 + 16 * remap[i]);
  for (let i = 0; i < faces.length; i++) out.writeUIntLE(faces[i], 16 + 16 * count + i * width, width);
  if (name.startsWith("velocity")) await writeAsset(name, out);
  console.log(name, count, "vertices", faces.length / 3, "triangles", bytes, "->", out.length, "bytes");
  return out;
}

function writeAsset(name, out) {
  return writeFile(new URL("../../apps/web/public/race/" + name + ".bin", import.meta.url), out);
}
for (const kit of process.argv.length > 3 ? process.argv.slice(3) : ["velocity", ...Object.keys(kits)]) {
  if (kit === "velocity") {
    await pack(kit);
    continue;
  }
  const parts = [];
  for (const name of kits[kit]) {
    const data = await pack(name);
    const header = Buffer.alloc(20);
    header.write(name);
    header.writeUInt32LE(data.length, 16);
    parts.push(header, data);
  }
  await writeAsset(kit, Buffer.concat(parts));
}
