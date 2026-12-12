import { canyon } from "./canyon.js";
import { padLane, read, roadW } from "./engine.js";

// Landmarks use course distance, not race time, so participants see the same
// scenery even when a relay starts halfway along the coast.
const sections = [
  [
    [0, "Marina", "bay"],
    [288, "North span", "bridge"],
    [864, "Silicon Quay", "city"],
    [1312, "Cooling loop", "tunnel"],
    [1680, "Palm Keys", "bay"],
    [2192, "Foundry", "city"],
    [2656, "South span", "bridge"],
    [3168, "Harbour sprint", "bay"],
  ],
  [
    [0, "Monument valley", "mesa"],
    [800, "Rock cut", "tunnel"],
    [896, "Monument valley", "mesa"],
    [1200, "Solar fields", "farm"],
    [2680, "Red cliffs", "mesa"],
    [3120, "Sandstone pass", "tunnel"],
    [3232, "Red cliffs", "mesa"],
    [3600, "Wind farm", "farm"],
  ],
  [
    [0, "East terminal", "port"],
    [752, "Flash vault", "tunnel"],
    [1184, "Neon mile", "city"],
    [2032, "Container yard", "port"],
    [2816, "Memory bank", "tunnel"],
    [3280, "Downtown", "city"],
    [3984, "West terminal", "port"],
  ],
];

export function district(track, z) {
  const list = sections[track];
  for (let i = list.length - 1; i > 0; i--) if (z >= list[i][0]) return list[i];
  return list[0];
}

// Smooth the lighting transition at the mouth of each tunnel.
export function exposure(track, z) {
  const list = sections[track];
  for (let i = 1; i < list.length; i++) {
    if (list[i][2] !== "tunnel") continue;
    const d = Math.min(z - list[i][0], list[i + 1][0] - z);
    if (d > -8) return Math.min(1, (d + 8) / 16);
  }
  return 0;
}

// Flexible tiles sample the centre line in the vertex shader. Buildings,
// traffic signs and vehicles stay rigid in the local coordinate frame.
const curved = new Set([
  "water",
  "seawall",
  "sand",
  "apron",
  "asphalt",
  "rail",
  "bridge",
  "cooling",
  "bore",
  "server",
  "guide",
]);
const towers = ["sail", "spire", "helix", "atrium", "cascade"];
const ports = [
  [152, 1],
  [414, -1],
  [606, 1],
  [2140, -1],
  [2330, 1],
  [2630, -1],
  [4100, 1],
  [4380, -1],
];

export function planCircuit(track, course, route) {
  const batches = new Map();
  const { roadEnd, curves, gates } = route;
  const waterline = (z) => -2.75 - read(route.heights, z);
  const arches = [48, 16 * course.step, 34 * course.step];
  // Match the outer edge at each tile boundary, including the flare at
  // the foot of the GPU sculpture and the approaches to the warehouses.
  function dockWidth(z) {
    const nearby = [district(track, z - 12)[2], district(track, z + 12)[2]];
    if (nearby.includes("city")) return 5.7;
    if (nearby.includes("port")) return 2.85;
    return arches.some((gate) => Math.abs(gate - z) <= 10) ? 1.46 : 1;
  }
  const night = track === 2;
  let seed = 3811 + track;
  const R = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  function put(id, x, y, z, w = 1, h = 1, l = 1, yaw = 0, code = 0) {
    if (!batches.has(id)) batches.set(id, { curved: curved.has(id), locations: [], length: 0 });
    batches.get(id).locations.push([x, y, z, yaw, w, h, l, code]);
  }
  for (const z of arches) put(course.stock.toLowerCase(), 0, 0, z);
  if (!track) for (const z of [400, 720, 2784, 3040]) put("bridge", 0, 0, z);
  if (night)
    for (const [z, s] of ports) {
      put("crane", s * 25, -0.18, z, s);
      put("ship", s * 46, waterline(z), z, s);
    }
  put("gantry", 0, 0, roadEnd, 1, 1, 1, 0, 5);
  put("line", 0, 0, roadEnd);
  put("line", 0, 0, 8);
  for (const g of gates) put("guide", g.x, 0, g.z - 36, 1, 1, 1, 0, g.green ? 1 : -1);
  for (let z = -96; z <= roadEnd + 384; z += 4) {
    const n = z / 4,
      kind = district(track, z)[2];
    const tunnel = kind === "tunnel";
    const nearGate = arches.some((t) => Math.abs(t - z) <= 22);
    if (z % 8 === 0) {
      put("asphalt", 0, 0, z);
      put("rail", 0, 0, z);
      put(track === 1 ? "sand" : "water", 0, 0, z);
      if (track !== 1) {
        // The outer edges stretch. Adjacent tiles share their height samples.
        put("apron", 0, 0, z, dockWidth(z), 1, 1, 0, dockWidth(z + 8));
        put("seawall", 0, 0, z);
      }
      if (tunnel) put(["cooling", "bore", "server"][track], 0, 0, z);
    }
    if (track === 1) canyon(z, R, (id, x, y, offset = 0, ...rest) => put(id, x, y, z + offset, ...rest));
    if (n % 48 === 26 && z < roadEnd - 65) put("charge", padLane(n) * roadW, 0, z);
    if (tunnel) continue;
    if (
      kind !== "bridge" &&
      n > 18 &&
      n % 83 === 0 &&
      z < roadEnd - 126 &&
      arches.every((t) => Math.abs(t - z) > 100)
    )
      put("gantry", 0, 0, z, 1, 1, 1, 0, [1, 7, 2, 6][(n / 83) % 4]);
    for (const s of [-1, 1]) {
      const k = n + (s === -1 ? 4 : 0);
      if (track !== 1) {
        // The harbour silhouette alternates mid-rise buildings with taller
        // architectural anchors. Vary the orientation without scaling doors.
        if (k % 9 === 0 && (s < 0 || z > 136 || night)) {
          const h = 0.44 + R() * 0.54,
            x = kind === "port" ? 101 : 81;
          put(towers[Math.floor(R() * towers.length)], s * (x + R() * 23), -2, z, 1, h, 1, R() * 0.65);
        }
        if (kind === "city" && !nearGate && k % 6 === 0) {
          put(
            towers[Math.floor(R() * towers.length)],
            s * (34 + R() * 5),
            -0.32,
            z,
            1,
            0.76 + R() * 0.44,
            1,
            0.22 * s,
          );
          put(R() > 0.55 ? "marina" : "quay", s * 21, -0.29, z, 0.78, 0.78, 0.82, s * 1.57);
        }
        if (kind === "bay" && k % 37 === 0 && z > 64) {
          const size = 0.71 + 0.6 * R();
          put("yacht", s * (26 + R() * 24), waterline(z), z, size, size, size, 1 + s);
        }
        if (kind === "port" && z > 84 && k % 3 === 0 && Math.floor(z / 98) % 2 === (s === 1 ? 0 : 1)) {
          const count = 1 + Math.floor(R() * 3);
          for (let i = 0; i < count; i++)
            put("container", s * 12.8, 2.58 * i - 0.15, z, 1, 1, 0.99, 0, Math.floor(R() * 4));
        }
      }
      if (nearGate || kind === "bridge") continue;
      if (k % 9 === 0) put("lamp", s * 8.15, -0.2, z, s);
      if (!track && k % 6 === 0) {
        const size = 0.76 + R() * 0.54;
        put("palm", s * 10.6, -0.21, z, size, size, size, R() * 6);
      }
      if (k % 16 === 0 && z > 45)
        put("board", s * 8.24, 0, z, s, 1, 1, s * 0.115, [6, 1, 2, 0][Math.abs(k / 16 + s) % 4]);
      if (n % 3 === 0 && curves[n] * s < -0.00165) put("chevron", s * 7.72, 0, z, s);
      if (k % 37 === 0 && z > 60 && kind !== "port") {
        for (let i = 0; i < 7; i++) {
          const j = Math.min(51, Math.max(1, Math.round(z / course.step) + i));
          const delta = course.a[j] - course.a[j - 1];
          if (delta)
            put(
              "bar",
              s * 13.1,
              5 + Math.sin(j * 0.87),
              z + i * 1.42,
              1,
              Math.min(4, 1 + 0.26 * Math.abs(delta)),
              1,
              0,
              Math.sign(delta),
            );
        }
      }
    }
  }
  if (track !== 1) {
    // Leave a channel between the floating scoreboard and the shoreline.
    for (const [i, z] of [18, 40, 63, 85, 109, 134].entries()) {
      const x = night ? 87 : 75;
      put(i % 2 ? "marina" : "quay", x, -2, z, 1, 0.86, 1, -1.57);
      put(towers[(i + 1) % 5], x + 20, -2, z, 1, 0.3 + 0.3 * Math.sin(i * 1.4) ** 2, 1, -0.22);
    }
    if (!night) put("yacht", 34, waterline(18), 18, 1.42, 1.42, 1.42, -0.46);
  }
  const scores = course.a,
    lo = Math.min(...scores),
    span = Math.max(...scores) - lo;
  if (track !== 1)
    for (let i = 1; i < scores.length; i++) {
      const delta = scores[i] - scores[i - 1];
      const y = 4 + (8 * ((scores[i] + scores[i - 1]) * 0.5 - lo)) / span;
      put(
        "bar",
        48,
        y,
        87 - i * 1.47,
        1.22,
        Math.max(0.39, (Math.abs(delta) * 8) / span),
        1.45,
        0,
        delta < 0 ? -1 : 1,
      );
    }
  for (const batch of batches.values()) batch.stream = new Float32Array(batch.locations.length * 8);
  return batches;
}

export function updateBatches(batches, z) {
  // Keep room for long suspension stays and ships whose centres are offscreen.
  for (const [id, batch] of batches) {
    const reach = id === "bridge" ? 105 : id === "ship" ? 42 : 24;
    batch.length = 0;
    for (const location of batch.locations) {
      if (location[2] < z - 54 - reach || location[2] > z + 390 + reach) continue;
      batch.stream.set(location, batch.length++ * 8);
    }
  }
}

// A small light map in road coordinates. Bake once on course selection instead
// of submitting a second geometry pass on every frame. 4 strips, 1/2 m per row.
export function bakeShade(batches, headings) {
  const strip = 32,
    height = 2048,
    data = new Uint8Array(5 * strip * height);
  const silhouettes = {
    nvda: [10, 8],
    tsla: [10, 7],
    sndk: [10, 10],
    gantry: [6.8, 1.8],
    bridge: [12, 1.95],
    lamp: [7.4, 0.68],
    palm: [8.1, 2.9],
    chevron: [1.9, 0.45],
    board: [2, 5],
    marina: [11, 15],
    quay: [16, 17],
    sail: [56, 19],
    atrium: [50, 20],
    cascade: [45, 18],
    helix: [73, 15],
    spire: [91, 14],
    hoodoo: [28, 13],
    mesa: [24, 29],
    container: [2.6, 7],
  };
  for (const [id, batch] of batches) {
    if (!silhouettes[id]) continue;
    const [rise, width] = silhouettes[id];
    for (const [x, , z, , sx, sy] of batch.locations) {
      const angle = (headings[Math.max(0, Math.floor(z / 4))] || 0) + 0.58;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      const top = rise * sy;
      const span = width * Math.abs(sx);
      for (let i = 0; i < strip; i++) {
        const lateral = (i + 0.5) * 0.5 - 8;
        const delta = (x - lateral) / (Math.abs(dx) < 0.02 ? 0.02 : dx);
        if (Math.abs(x) > 1 && (delta < 0 || delta > top * 2.5)) continue;
        const offset = Math.abs(x) < 1 ? top * 0.34 + lateral * 0.37 : delta * dz;
        const start = Math.max(0, Math.floor(2 * (z - offset - span / 2)));
        const end = Math.min(height * 5 - 1, Math.ceil(2 * (z - offset + span / 2)));
        for (let r = start; r <= end; r++) {
          const at = (r % height) * 5 * strip + Math.floor(r / height) * strip + i;
          data[at] = Math.max(data[at], width > 9 ? 76 : 108);
        }
      }
    }
  }
  return data;
}
