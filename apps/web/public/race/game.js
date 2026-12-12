import { explore } from "./scout.js";
import { bakeShade, planCircuit, updateBatches, exposure } from "./districts.js";
import { createDebrief } from "./debrief.js";
import { loadModel } from "./models.js";
import { meshVS, meshFS, skyFS } from "./shaders.js";
import { HZ, tracks, buildTrack, read, roadW, step, padLane, newCar, drive, mask, finishTime } from "./engine.js";
import { createGrid, stepGrid } from "./grid.js";
import { botPreference } from "./difficulty.js";
import { createOnline, time as boardTime } from "./online.js";
const $ = (id) => document.getElementById(id);
const game = $("game"),
  screenCanvas = $("screen"),
  ctx = screenCanvas.getContext("2d", { alpha: false });
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  mix = (a, b, f) => a + (b - a) * f;
const TAU = 2 * Math.PI,
  sin = Math.sin,
  cos = Math.cos;
function rng(n) {
  return () => (n = (n * 1664525 + 1013904223) >>> 0) / 4294967296;
}
function buffer(w, h) {
  const a = document.createElement("canvas");
  a.width = w;
  a.height = h;
  return a;
}
function grad(c, y, h, ...colors) {
  const g = c.createLinearGradient(0, y, 0, y + h);
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
  return g;
}
function poly(c, color, ...p) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.closePath();
  c.fill();
}
function oval(c, color, x, y, w, h = w) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, w, h, 0, 0, TAU);
  c.fill();
}
function line(c, color, width, ...p) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.stroke();
}
function glow(c, x, y, r, rgb, a) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, "rgba(" + rgb + "," + a + ")");
  g.addColorStop(1, "rgba(" + rgb + ",0)");
  oval(c, g, x, y, r);
}

const colors = [
  ["Vermilion", "#ff7044", "#fc3322", "#b71511", "#660e22"],
  ["Pearl", "#fcfff8", "#e9edeb", "#9daac0", "#424f61"],
  ["Volt", "#fcff8c", "#c6ee2d", "#6b9324", "#2c4c37"],
  ["Cobalt", "#7dbaff", "#276aff", "#133798", "#19265d"],
  ["Viola", "#ea99ff", "#a555dc", "#6334a1", "#331453"],
  ["Sunburst", "#fff086", "#ffb41f", "#dd650d", "#803618"],
];
let W,
  H,
  F,
  V,
  horizon,
  portrait,
  scale,
  trackNo = 0,
  paintNo = 3,
  course,
  stage = "home",
  trial = false,
  record = null;
let circuit, heights, curves, headings, centres, roadEnd;
function loadTrack() {
  course = tracks[trackNo];
  circuit = buildTrack(trackNo);
  ({ heights, curves, headings, centres, roadEnd, gates } = circuit);
}
function stamp(t) {
  const x = Math.floor(t * 100 + 0.0001);
  return (
    Math.floor(x / 6000) +
    ":" +
    String(Math.floor(x / 100) % 60).padStart(2, "0") +
    "." +
    String(x % 100).padStart(2, "0")
  );
}
// Some embedded browsers disable local storage. Keep records for this session in that case.
const sessionRecords = new Map();
function save(key, value) {
  sessionRecords.set(key, value);
  try {
    localStorage.setItem("ttMax.3." + key, JSON.stringify(value));
  } catch {}
}
function load(key) {
  if (sessionRecords.has(key)) return sessionRecords.get(key);
  try {
    return JSON.parse(localStorage.getItem("ttMax.3." + key));
  } catch {
    return null;
  }
}

let sky,
  skyline,
  objects = {},
  carTextures = new Map(),
  asphalt;
function art() {
  const night = trackNo === 2,
    desert = trackNo === 1,
    R = rng(341 + trackNo);
  sky = buffer(1600, 560);
  const b = sky.getContext("2d");
  const shades = night
    ? ["#030c29", "#132448", "#3b4081", "#c367a3", "#fd9c83"]
    : desert
      ? ["#176ca6", "#50acca", "#a7d9dd", "#f8e0af", "#ffb679"]
      : ["#075991", "#39a8bd", "#f6bb9e", "#ff9161", "#ffd985"];
  b.fillStyle = grad(b, 0, 560, ...shades);
  b.fillRect(0, 0, 1600, 560);
  if (night) for (let i = 0; i < 280; i++) oval(b, "#f3ecffc9", R() * 1600, R() * 420, R() * 1.5);
  const x = night ? 345 : 1190,
    y = night ? 270 : 363;
  glow(b, x, y, 470, night ? "137,171,255" : "255,187,74", 0.5);
  glow(b, x, y, 190, night ? "128,188,255" : "255,226,124", 0.88);
  oval(b, night ? "#f4fcff" : "#fff9c5", x, y, night ? 55 : 81);
  for (let i = 0; i < 95; i++) {
    let xx = R() * 1850 - 220,
      yy = R() * 365 + 104,
      l = R() ** 3 * 320 + 12,
      h = l * (R() * 0.05 + 0.018);
    if (yy < 270 && xx > 300 && xx < 1020) continue;
    let col = night ? "#c174cc36" : desert ? "#fffbdd80" : yy > 345 ? "#ffdc9288" : "#fff7df80";
    poly(
      b,
      col,
      xx,
      yy,
      xx + l * 0.34,
      yy - h * 0.3,
      xx + l * 0.52,
      yy - h,
      xx + l * 0.88,
      yy - 2,
      xx + l,
      yy,
      xx + l * 0.59,
      yy + h * 0.17,
    );
  }
  skyline = buffer(3400, 510);
  const c = skyline.getContext("2d");
  for (let l = 0; l < 3; l++) {
    let prev = 100;
    const m = night
      ? ["#653473", "#433570", "#202d53"]
      : desert
        ? ["#df8962", "#bc624b", "#92413b"]
        : ["#d7796e", "#9b5974", "#4e4968"];
    const light = night ? "#f4699933" : desert ? "#fc9e60" : "#ffd78942";
    for (let i = 0; i <= 170; i++) {
      let h = Math.max(5, 110 - l * 29 + cos(i * 0.26 + l * 2) * 33 + sin(i * 0.1 + 1) * 37 + R() * 27);
      let xx = i * 20;
      poly(c, m[l], xx - 1, 255 - prev, xx + 21, 255 - h, xx + 21, 316, xx - 1, 316);
      if (h > prev) poly(c, light, xx, 255 - prev, xx + 20, 255 - h, xx - 16, 290 - prev);
      prev = h;
    }
  }
  if (desert) {
    for (let i = 0; i < 20; i++) {
      let x = i * 177 + R() * 100,
        y = 52 + R() * 100,
        w = 28 + R() * 110;
      poly(
        c,
        "#ad503c",
        x - 35,
        275,
        x,
        y + 62,
        x + 12,
        y + 10,
        x + 18,
        y,
        x + w,
        y,
        x + w + 4,
        y + 81,
        x + w + 64,
        275,
      );
      poly(
        c,
        "#da7344",
        x + w - 25,
        y + 4,
        x + w,
        y,
        x + w + 5,
        y + 78,
        x + w + 46,
        243,
        x + w - 37,
        y + 114,
      );
      line(c, "#ef9762", 5, x + 16, y + 3, x + w, y + 3);
      for (let j = 1; j < 6; j++)
        line(c, "#762f3299", R() * 6, x + 8, y + j * 15, x + w * 0.8, y + 3 + j * 15);
    }
  } else {
    for (let l = 0; l < 2; l++)
      for (let i = 0; i < 175; i++) {
        let x = R() * 3400,
          h = (R() ** 3 * 191 + 22) * (0.56 + sin(x / 192) * 0.38) * (night ? 1.62 : 0.86),
          w = R() * 33 + 9,
          y = 260 - h;
        const front = night ? (l ? "#101936" : "#282856") : l ? "#403755" : "#6f5166";
        c.fillStyle = front;
        c.fillRect(x, y, w, h);
        if (h > 68) {
          c.fillRect(x + w * 0.19, y - 5, w * 0.62, 6);
          c.fillRect(x + w * 0.47, y - 20, 1.8, 20);
          if (night) oval(c, "#f6497b", x + w * 0.49, y - 20, 1.6);
        }
        c.fillStyle = night ? "#554984" : "#ffa769a6";
        c.fillRect(x + w * 0.78, y, w * 0.22, h);
        let col = night ? ["#ed629e", "#5ef5fc", "#fca578", "#bdb3ff"][i % 4] : "#ffd99a";
        if (night && h > 60 && i % 3 === 0) {
          c.fillStyle = col;
          c.fillRect(x + 2, y, 2, h * 0.75);
          c.fillRect(x, y, w, 1.6);
        }
        for (let u = 3; u < w - 4; u += 5)
          for (let v = y + 5; v < 252; v += 6)
            if (R() < (night ? 0.56 : 0.22)) {
              c.fillStyle = col;
              c.fillRect(x + u, v, 2.5, 2);
            }
      }
  }
  c.fillStyle = desert
    ? "#cb7955"
    : grad(
        c,
        256,
        199,
        night ? "#22224b" : "#f78a69",
        night ? "#0e354b" : "#3e9da4",
        night ? "#113750" : "#1d8f9a",
      );
  c.fillRect(0, 256, 3400, 255);
  for (let i = 0; i < 2300; i++) {
    c.fillStyle = i % 2 ? "#fff49d59" : "#35196944";
    c.fillRect(R() * 3400, 256 + R() * 210, 3 + R() * 34, 1 + R() * 1.6);
  }
  objects = {};
  function sprite(name, w, h, draw) {
    let a = buffer(w, h);
    draw(a.getContext("2d"));
    objects[name] = a;
  }
  sprite("palm", 420, 660, (c) => {
    const trunk = night ? "#0a132c" : "#172736",
      rim = night ? "#506492" : "#ac6552";
    poly(c, trunk, 134, 660, 132, 540, 150, 356, 194, 157, 211, 150, 177, 349, 175, 497, 198, 660);
    line(c, rim, 4, 196, 160, 151, 356, 134, 550);
    for (let i = 0; i < 45; i++) {
      let y = 185 + i * 10,
        x = 141 + ((y - 480) / 40) ** 2;
      line(c, "#090e2588", 3, x, y, x + 22, y - 8);
    }
    for (let i = 0; i < 14; i++) {
      let dir = i % 2 ? 1 : -1,
        l = (91 + R() * 115) * dir,
        up = (i < 5 ? 108 : 48) + R() * 38,
        fall = i < 5 ? R() * 70 - 38 : 35 + R() * 135;
      let col = i % 3 ? trunk : "#112a32";
      let last = [205, 165];
      for (let f = 0.02; f <= 1; f += 0.023) {
        let x = 205 + l * f,
          y = 165 + fall * f * f - up * sin(f * Math.PI),
          w = sin(f * Math.PI) * 29 + 3,
          drop = w * (1 + R() * 1.2);
        line(c, col, Math.max(1, 8 - 7 * f), ...last, x, y);
        poly(
          c,
          col,
          x - 3,
          y - 3,
          x + dir * (7 + w * 0.3),
          y + 2,
          x + dir * (drop * 0.35 + R() * 7),
          y + drop,
        );
        if (f < 0.65) line(c, col, 3.6, x, y, x + dir * w * 0.52, y - w * 0.4);
        last = [x, y];
      }
    }
  });
  sprite("rock", 400, 480, (c) => {
    poly(c, "#ab5336", 0, 480, 59, 235, 65, 66, 94, 35, 102, 15, 260, 0, 306, 69, 340, 308, 400, 480);
    poly(c, "#e88746", 0, 480, 59, 243, 66, 66, 95, 30, 159, 19, 120, 131, 104, 372);
    poly(c, "#813535", 132, 479, 187, 223, 199, 52, 221, 31, 232, 296, 351, 479);
    for (let i = 0; i < 19; i++) {
      let y = 38 + i * 23;
      line(c, i % 3 ? "#782d2c55" : "#ffca6f75", 3 + R() * 8, 88, y + 6, 256, y - 7);
    }
  });
  sprite("cactus", 200, 330, (c) => {
    c.lineCap = "round";
    line(c, "#254736", 31, 94, 325, 94, 31);
    line(c, "#264834", 22, 95, 216, 35, 187, 30, 99);
    line(c, "#2e5441", 22, 99, 157, 153, 139, 155, 70);
    line(c, "#749359", 4, 85, 318, 85, 34);
  });
  sprite("lamp", 240, 560, (c) => {
    line(c, "#142137", 11, 46, 560, 46, 58, 117, 12, 230, 12);
    line(c, "#5cb3d9", 3, 52, 560, 52, 59);
    line(c, "#eeeaff", 9, 132, 17, 226, 17);
    glow(c, 177, 28, 110, "103,198,255", 0.36);
  });
  sprite("board", 420, 267, (c) => {
    c.fillStyle = "#1a2031";
    c.fillRect(71, 143, 13, 124);
    c.fillRect(333, 143, 13, 124);
    c.fillStyle = night ? "#ee4f93" : "#e5f53c";
    c.fillRect(0, 0, 420, 153);
    c.fillStyle = "#131d2b";
    c.fillRect(6, 6, 408, 138);
    c.font = "italic 1000 65px Arial";
    c.textAlign = "center";
    c.fillStyle = "#f8fcff";
    c.fillText(course.stock, 210, 87);
    c.font = "bold 22px monospace";
    c.fillStyle = "#ecff68";
    c.fillText("T I C K E R   T R I B E S", 210, 124);
  });
  for (let sign of [-1, 1])
    sprite("turn" + sign, 230, 155, (c) => {
      c.fillStyle = "#152537";
      c.fillRect(106, 0, 15, 155);
      c.fillRect(0, 0, 230, 96);
      if (sign < 0) {
        c.translate(230, 0);
        c.scale(-1, 1);
      }
      for (let x = 6; x < 200; x += 72)
        poly(c, "#f5ff4b", x, 7, x + 35, 7, x + 67, 48, x + 35, 89, x, 89, x + 33, 48);
    });
  asphalt = buffer(210, 210);
  const t = asphalt.getContext("2d");
  for (let j = 0; j < 3200; j++) {
    t.fillStyle = j % 2 ? "#fff2" : "#0003";
    t.fillRect(R() * 210, R() * 210, R() * 2.2 + 1, 1);
  }
  carTextures.clear();
}

// Render the coupe from a rear three-quarter view. Cache individual steering poses.
function coupe(id, angle, isBraking = false, show = false, flip = false) {
  const turn = show ? 0.53 : Math.round(angle * 14) / 14,
    key = [id, turn, +isBraking, +show, +flip].join(":");
  if (carTextures.has(key)) return carTextures.get(key);
  const d = show ? 3 : 1.65,
    a = buffer(474 * d, 184 * d),
    c = a.getContext("2d");
  c.scale(d, d);
  c.translate(160, 178);
  c.lineJoin = "round";
  const [, hi, red, mid, dark] = colors[id],
    black = "#0a1020",
    tyre = "#0a0d14",
    glass = "#122337";
  const tilt = show ? 0.117 : 0.194,
    cs = Math.cos(turn),
    sn = Math.sin(turn);
  function P(x, y, z = 0) {
    const k = 1 / (1 + (z * cs - x * sn) * 0.00115);
    return [(x * cs + z * sn) * k, -y * k - (z * cs - x * sn) * tilt * k - 11];
  }
  const face = (ink, ...pts) => poly(c, ink, ...pts.flatMap((p) => P(...p)));
  const edge = (ink, w, ...pts) => line(c, ink, w, ...pts.flatMap((p) => P(...p)));
  const quad = (ink, x1, y1, x2, y2, z = 0) =>
    face(ink, [x1, y1, z], [x2, y1, z], [x2, y2, z], [x1, y2, z]);
  function wheel(side, z) {
    const [x, y] = P(110 * side, 30, z),
      s = 1 / (1 + z * 0.0011);
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    const rad = 4 + Math.abs(sn) * 31;
    oval(c, tyre, 0, 0, rad, 31);
    oval(c, "#4b505b", 0, 0, rad * 0.77, 23);
    oval(c, black, 0, 0, rad * 0.7, 21);
    for (let i = 0; i < 7; i++) {
      const u = (i * TAU) / 7;
      line(
        c,
        "#999fa2",
        1.6,
        cos(u) * rad * 0.07,
        sin(u) * 4,
        cos(u + 0.13) * rad * 0.68,
        sin(u + 0.13) * 20,
      );
    }
    oval(c, "#e39862", 0, 0, rad * 0.17, 4);
    c.restore();
  }
  const roof = grad(c, -160, 93, "#fffbe6", hi, red, dark),
    flank = grad(c, -128, 120, hi, red, mid, dark);
  for (let s of [-1, 1]) {
    face(tyre, [s * 74, 31, 13], [s * 109, 31, 13], [s * 109, -6, 21], [s * 75, -6, 21]);
    face(tyre, [66 * s, 30, 24], [111 * s, 30, 24], [111 * s, 1, 49], [70 * s, 1, 49]);
    face(tyre, [67 * s, 30, 298], [111 * s, 30, 298], [111 * s, 1, 327], [69 * s, 1, 327]);
    face(
      flank,
      [114 * s, 18, 0],
      [113 * s, 75, 4],
      [108 * s, 83, 58],
      [102 * s, 75, 301],
      [99 * s, 68, 378],
      [102 * s, 20, 386],
    );
    edge(hi, 2, [113 * s, 69, 4], [109 * s, 75, 74], [101 * s, 64, 363]);
    face(black, [113 * s, 12, 5], [112 * s, 22, 20], [104 * s, 25, 370], [103 * s, 13, 377]);
    face(dark, [110 * s, 32, 120], [109 * s, 62, 96], [107 * s, 60, 218], [108 * s, 42, 194]);
    face(black, [111 * s, 36, 120], [111 * s, 60, 103], [108 * s, 57, 191], [109 * s, 39, 156]);
    for (let z of [64, 317]) if (s === 1 || turn === 0) wheel(s, z);
  }
  face(roof, [-109, 66, 300], [108, 66, 300], [106, 77, 175], [-106, 77, 175]);
  face("#243347", [-81, 117, 212], [81, 117, 212], [99, 73, 300], [-99, 73, 300]);
  for (let s of [-1, 1]) {
    face(red, [108 * s, 73, 55], [81 * s, 121, 134], [77 * s, 120, 215], [100 * s, 73, 306]);
    face(glass, [102 * s, 78, 102], [80 * s, 115, 147], [79 * s, 115, 208], [100 * s, 78, 285]);
    edge("#7096ac", 1.5, [102 * s, 80, 107], [83 * s, 113, 150], [79 * s, 113, 206]);
    edge(black, 4, [99 * s, 77, 172], [84 * s, 117, 174]);
    face(
      black,
      [99 * s, 77, 224],
      [127 * s, 82, 216],
      [130 * s, 89, 222],
      [120 * s, 91, 228],
      [100 * s, 81, 230],
    );
    edge(hi, 2, [108 * s, 87, 219], [128 * s, 89, 219]);
  }
  face(roof, [-81, 121, 137], [-75, 122, 209], [75, 122, 209], [81, 121, 137]);
  edge("#fff8cf", 2, [-74, 121, 202], [75, 121, 202]);
  face(
    red,
    [-112, 72, 0],
    [-106, 80, 64],
    [-81, 121, 137],
    [81, 121, 137],
    [106, 80, 64],
    [112, 72, 0],
  );
  face(
    grad(c, -144, 65, "#557182", glass, "#060e1c"),
    [-91, 80, 48],
    [-74, 116, 134],
    [74, 116, 134],
    [91, 80, 48],
  );
  face("#b3daf733", [-70, 114, 131], [-49, 114, 131], [-86, 86, 58], [-89, 86, 58]);
  for (let i = 0; i < 6; i++) {
    let z = 44 + i * 13,
      w = 90 - i * 2.45,
      y = 80 + i * 5.7;
    edge("#070e18", 4, [-w, y, z], [w, y, z]);
    edge("#637284", 0.9, [-w, y + 1.6, z], [w, y + 1.6, z]);
  }
  face(grad(c, -105, 33, hi, red, mid), [-114, 76, 0], [-105, 81, 52], [105, 81, 52], [114, 76, 0]);
  for (let s of [-1, 1]) {
    edge(hi, 2, [s * 106, 81, 51], [s * 79, 119, 137]);
    quad(black, 73 * s, 72, 80 * s, 93, 19);
    edge("#343b4c", 1.4, [s * 73, 82, 17], [s * 73, 95, 17]);
  }
  face(black, [-117, 92, 7], [117, 92, 7], [114, 96, 29], [-114, 96, 29]);
  edge(hi, 2.6, [-115, 96, 23], [115, 96, 23]);
  edge(dark, 2.6, [-117, 91, 6], [117, 91, 6]);
  face(
    grad(c, -91, 75, hi, red, mid, dark),
    [-114, 76],
    [-96, 80],
    [96, 80],
    [114, 76],
    [111, 30],
    [94, 17],
    [-94, 17],
    [-111, 30],
  );
  face("#100f1b", [-111, 70], [-88, 73], [88, 73], [111, 70], [105, 48], [-105, 48]);
  edge("#ffd3a4", 1.6, [-110, 73], [-91, 76], [91, 76], [110, 73]);
  for (let s of [-1, 1]) {
    for (let n = 0; n < 3; n++) {
      const x = 43 + 21 * n;
      quad(isBraking ? "#fffbd5" : "#ef2232", s * x, 54, s * (x + 18), 67, -1);
      quad(isBraking ? "#fff" : "#ff9581", s * x, 63, s * (x + 18), 65, -2);
      quad("#921722", s * x, 57, s * (x + 18), 58, -2);
    }
    const [x, y] = P(s * 71, 60);
    glow(c, x, y, isBraking ? 48 : 28, "255,29,23", isBraking ? 0.83 : 0.32);
    edge(hi, 1.6, [s * 106, 46], [s * 39, 46], [s * 32, 40]);
    quad("#430e21", s * 88, 32, s * 104, 37);
    quad("#ff6041", s * 89, 33, s * 103, 35);
  }
  for (let j = 0; j < 4; j++) edge("#3e4451", 1.5, [-37, 55 + j * 4], [37, 55 + j * 4]);
  face(
    "#111524",
    [-109, 25],
    [-77, 31],
    [-39, 29],
    [-32, 23],
    [32, 23],
    [39, 29],
    [77, 31],
    [109, 25],
    [104, 13],
    [-104, 13],
  );
  edge("#596277", 2, [-104, 14], [104, 14]);
  for (let s of [-1, 1]) {
    for (let x of [65, 82]) {
      const [xx, yy] = P(s * x, 21);
      oval(c, "#c0b3a6", xx, yy, 7.4, 6.5);
      oval(c, "#121a20", xx, yy + 0.5, 5.6, 5);
    }
    for (let x of [16, 30, 44]) edge("#010815", 4, [s * x, 11], [s * x, 22]);
  }
  quad(black, -27, 23, 27, 46, -2);
  quad("#ffedb0", -22, 26, 22, 43, -3);
  c.save();
  c.translate(...P(0, 30, -4));
  c.rotate(0.15 * sn);
  if (flip) c.scale(-1, 1);
  c.fillStyle = "#161321";
  c.textAlign = "center";
  c.font = "bold 12px monospace";
  c.fillText("TT-01", 0, 0);
  c.restore();
  if (carTextures.size > 72) carTextures.clear();
  carTextures.set(key, a);
  return a;
}
function car(id, x, y, width, yaw, braking, show = false, boost = false, roll = 0) {
  let img = coupe(id, Math.abs(yaw), braking, show, yaw < 0),
    k = width / 230;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(roll);
  ctx.scale(yaw < 0 ? -k : k, k);
  if (show) {
    poly(ctx, "#070812c9", -112, 0, 111, 0, 223, -25, 216, -42, 82, -46, -105, -19);
    line(ctx, "#09081799", 10, 69, -3, 204, -25);
  }
  oval(ctx, "#03081390", show ? 12 : 0, -14, show ? 132 : 133, show ? 18 : 19);
  oval(ctx, "#030817c5", show ? 20 : 0, -15, show ? 130 : 116, 13);
  if (boost)
    for (let i of [-1, 1]) {
      glow(ctx, i * 74, -13, 62, "72,204,255", 0.74);
      let tail = 42 + sin(now * 67) * 10;
      poly(ctx, "#4acaff", i * 61, -28, i * 87, -28, i * 85, tail - 18, i * 74, tail);
      poly(ctx, "#e1ffff", i * 65, -28, i * 80, -28, i * 76, tail * 0.48);
    }
  ctx.drawImage(img, -160, -178, 474, 184);
  ctx.restore();
}

const THEMES = [
  ["#41404d", "#464451", "#ab8760", "#b99166", "#f8eee2", "#d54834"],
  ["#574d4d", "#584f52", "#dc9859", "#e8ab60", "#fff5d8", "#733326"],
  ["#1a2134", "#1d2439", "#2a2a4b", "#343354", "#37d0f0", "#e35098"],
];
let now = 0,
  vehicle,
  rivals = [],
  replay = null,
  runningTime = 0,
  shake = 0;
let viewZ, axis, eye, grade, camX, camH, menuScene, roadColor;
function resize() {
  W = game.clientWidth;
  H = game.clientHeight;
  portrait = W < H;
  scale = Math.min(devicePixelRatio || 1, 2, 1920 / W, 1440 / H);
  screenCanvas.width = Math.round(W * scale);
  screenCanvas.height = Math.round(H * scale);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (renderer) {
    screen3.width = Math.round(screenCanvas.width * resFactor);
    screen3.height = Math.round(screenCanvas.height * resFactor);
    fx.width = screenCanvas.width;
    fx.height = screenCanvas.height;
    fc.setTransform(scale, 0, 0, scale, 0, 0);
  }
  if (course) scene();
}
function horizonArt() {
  const sw = Math.max(W, H * 1.34),
    x = (W - sw) / 2;
  ctx.drawImage(sky, x, 0, sw, horizon + H * 0.09);
  const w = sw * 1.92,
    h = sw * 0.287;
  const offset = menuScene ? 0.16 : (((axis * 0.24 + 0.16) % 1) + 1) % 1;
  const start = Math.floor((offset * w) / w) * w - offset * w;
  ctx.drawImage(skyline, start, horizon - h / 2, w + 1, h);
  if (start + w < W) ctx.drawImage(skyline, start + w, horizon - h / 2, w + 1, h);
  if (horizon + h / 2 < H) {
    ctx.fillStyle = trackNo === 1 ? "#c17652" : trackNo === 2 ? "#112840" : "#1c8f98";
    ctx.fillRect(0, horizon + h / 2 - 1, W, H);
  }
}
function project(z) {
  const d = Math.max(0.2, z - viewZ);
  let x = read(centres, z) - camX - axis * d;
  x = clamp(x, -d * 1.38 - 14, d * 1.38 + 14);
  const y = read(heights, z) - eye - grade * d;
  return { x: W * 0.5 + (F * x) / d, y: horizon - (V * y) / d, w: (F * roadW) / d, d, z };
}
function prop(name, p, side, offset, h, flip = false) {
  const a = objects[name],
    hh = (h * F) / p.d,
    ww = (hh * a.width) / a.height;
  let x = p.x + p.w * side * offset;
  if (x + ww * 0.5 < 0 || x - ww * 0.5 > W || p.y - hh > H) return;
  if (flip) {
    ctx.save();
    ctx.translate(x, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(a, -ww / 2, p.y - hh, ww, hh);
    ctx.restore();
  } else ctx.drawImage(a, x - ww / 2, p.y - hh, ww, hh);
}
function strip(a, b, l, r, ink) {
  poly(
    ctx,
    ink,
    a.x + a.w * l,
    a.y + 0.85,
    b.x + b.w * l,
    b.y - 0.5,
    b.x + b.w * r,
    b.y - 0.5,
    a.x + a.w * r,
    a.y + 0.85,
  );
}
function gantry(p) {
  let w = p.w * 1.17,
    h = p.w * 0.9,
    x = p.x,
    y = p.y - h;
  ctx.fillStyle = "#161b2d";
  ctx.fillRect(x - w, y, w * 2, w * 0.23);
  for (let s of [-1, 1]) ctx.fillRect(x + w * s - w * 0.025, y, w * 0.05, h);
  ctx.font = "italic 1000 " + w * 0.18 + "px Arial";
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.fillText("FINISH", x, y + w * 0.176);
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = (i + j) % 2 ? "#fff" : "#161a22";
      for (let s of [-1, 1])
        ctx.fillRect(x + s * w * (0.39 + i * 0.06), y + w * j * 0.057, s * w * 0.06, w * 0.057);
    }
}

function road(a, b, i) {
  if (a.y <= b.y || b.y >= H || a.y <= 0) return;
  const col = roadColor,
    alt = (i >> 1) & 1;
  const verge = trackNo === 0 ? 1.82 : 6;
  poly(
    ctx,
    col[alt ? 2 : 3],
    a.x - a.w * verge,
    a.y + 1,
    b.x - b.w * verge,
    b.y,
    W * 4,
    b.y,
    W * 4,
    a.y + 1,
  );
  strip(a, b, -1.14, 1.14, col[alt ? 0 : 1]);
  if (i % 2 === 0) {
    for (let s of [-1, 1])
      strip(a, b, s * 0.335 - 0.007, s * 0.335 + 0.007, trackNo === 2 ? "#7682a4" : "#f7ede2");
  }
  for (let s of [-1, 1]) {
    strip(a, b, 0.977 * s, 1 * s, col[4]);
    strip(a, b, s * 1, s * 1.099, col[i & 1 ? 5 : 4]);
    strip(a, b, s * 0.77, s * 0.93, "#1209151c");
  }
  if (!menuScene && Math.abs(a.z - roadEnd) < 0.5) {
    for (let j = -10; j < 10; j++) strip(a, b, j * 0.1, j * 0.1 + 0.1, j & 1 ? "#101522" : "white");
  }
  if (!menuScene && i % 48 === 26 && a.z < roadEnd - 65) {
    const lane = padLane(i);
    for (let m = -1; m <= 1; m += 2) {
      const x = (a.x + b.x) / 2 + ((a.w + b.w) / 2) * lane;
      poly(
        ctx,
        "#77ffd6",
        a.x + a.w * (lane + m * 0.185),
        a.y,
        x,
        (a.y + b.y * 2) / 3,
        x,
        b.y,
        b.x + b.w * (lane + m * 0.185),
        (a.y + b.y) / 2,
      );
    }
  }
}
function barrier(a, b, i, s) {
  const l = s * 1.21;
  const x = a.x + a.w * l,
    u = b.x + b.w * l;
  if (Math.min(x, u) > W + 20 || Math.max(x, u) < -20) return;
  const y = a.y,
    v = b.y,
    h = a.w * 0.111,
    k = b.w * 0.111;
  poly(ctx, trackNo === 2 ? "#111526" : "#424152", x, y - h, u, v - k, u, v, x, y);
  poly(
    ctx,
    trackNo === 2 ? "#77def7" : i % 4 < 2 ? "#ded6c3" : "#a4aabc",
    x,
    y - h,
    u,
    v - k,
    u,
    v - k * 0.72,
    x,
    y - h * 0.72,
  );
  if (!(i % 2)) {
    ctx.fillStyle = "#242333";
    ctx.fillRect(x - h * 0.1, y - h * 1.24, h * 0.2, h * 1.22);
    ctx.fillStyle = "#ffb370";
    ctx.fillRect(x - h * 0.1, y - h * 1.28, h * 0.2, h * 0.36);
  }
}
function details(a, b, i) {
  if (a.y > H + a.w * 2 || a.d > 369) return;
  for (let s of [-1, 1]) {
    barrier(a, b, i, s);
    const n = i + (s === -1 ? 3 : 0);
    if (trackNo === 0 && n % 7 === 0)
      prop("palm", a, s, s < 0 ? 1.55 : 1.58 + (n % 4) * 0.23, 8 + (n % 6), s === 1);
    if (trackNo === 1) {
      if (n % 11 === 0) prop("rock", a, s, 2.5, 10 + (n % 9), s === 1);
      if (n % 5 === 0) prop("cactus", a, s, 1.43, 2 + (n % 3), s === 1);
    }
    if (trackNo === 2 && i % 8 === 0) prop("lamp", a, s, 1.49, 8.5, s === 1);
    if (n % 29 === 19 && !(trackNo === 0 && s === -1)) prop("board", a, s, 1.8, 3.5);
    if (!menuScene && i % 3 === 0 && curves[i] * s < -0.00182) prop("turn" + -s, a, s, 1.28, 1.92);
  }
  if (!menuScene && Math.abs(a.z - roadEnd) < 0.5) gantry(a);
}
function classicScene() {
  menuScene = ["home", "help", "ghosts", "setup"].includes(stage);
  const z = menuScene ? 0 : vehicle.z,
    x = menuScene ? 0 : vehicle.x;
  roadColor = THEMES[trackNo];
  let back = menuScene ? 8 : portrait ? 6.55 : 7.1;
  viewZ = z - back;
  axis = read(headings, Math.max(0, z + 3));
  F =
    Math.min(W * (portrait ? 0.84 : 0.82), H * 1.03) *
    (1 - (vehicle?.boosting && !menuScene ? 0.048 : 0));
  V = H * 1.04;
  horizon = H * (menuScene ? 0.462 : portrait ? 0.411 : 0.395);
  camH = menuScene ? 2.48 : portrait ? 1.96 : 2.88;
  grade = menuScene ? 0 : (read(heights, z + 19) - read(heights, z - 5)) / 24;
  camX = read(centres, z) - axis * back + x * 0.74;
  eye = read(heights, z) + camH - grade * back;
  ctx.save();
  if (!menuScene && shake > 0.01) ctx.translate(0, sin(now * 105) * shake * H * 0.008);
  horizonArt();
  let end = Math.floor((viewZ + 425) / step),
    first = Math.floor((viewZ + 0.33) / step);
  const cars = menuScene
    ? []
    : [...rivals, ...(replay ? [replay] : [])]
        .filter((r) => r.z > viewZ + 4.3 && r.z < viewZ + 415)
        .sort((a, b) => b.z - a.z);
  let b = project((end + 1) * step),
    j = 0;
  for (let i = end; i >= first; i--) {
    const a = project(i * step);
    road(a, b, i);
    details(a, b, i);
    while (j < cars.length && cars[j].z >= i * step) {
      let r = cars[j++],
        p = project(r.z);
      if (r.ghost) ctx.globalAlpha = 0.36;
      car(
        r.paint,
        p.x + (F * r.x) / p.d,
        p.y,
        (2.19 * F) / p.d,
        clamp((read(headings, r.z) - axis) * 0.65, -0.26, 0.26),
        r.brake,
      );
      ctx.globalAlpha = 1;
    }
    b = a;
  }
  ctx.save();
  ctx.globalAlpha = 0.19;
  ctx.fillStyle = ctx.createPattern(asphalt, "repeat");
  const offset = Math.floor(z * 16) % 210;
  ctx.translate(0, offset);
  ctx.fillRect(0, horizon - offset, W, H - horizon);
  ctx.restore();
  if (menuScene) {
    const stacked = W / H < 1.12 && H > 510;
    car(
      paintNo,
      W * (stacked ? 0.61 : 0.74),
      H * (stacked ? 0.56 : 0.62),
      stacked ? Math.min(W * 0.52, H * 0.41) : Math.min(W * 0.375, H * 0.45),
      -0.53,
      false,
      true,
    );
  } else {
    const p = project(z);
    let xx = p.x + (F * x) / back;
    if (vehicle.boosting) {
      for (let i = 0; i < 15; i++) {
        let t = (now * 2 + i * 0.164) % 1,
          sign = i % 2 ? 1 : -1,
          y = (i % 5) * 0.11;
        line(
          ctx,
          "#acfcff91",
          1.1,
          W * (0.5 + sign * (0.35 + 0.16 * t)),
          H * (0.32 + y + 0.1 * t),
          W * (0.5 + sign * (0.38 + 0.16 * t)),
          H * (0.34 + y + 0.12 * t),
        );
      }
    }
    const yaw = vehicle.vx * 0.024;
    car(
      paintNo,
      xx,
      p.y,
      (2.38 * F) / back,
      yaw,
      vehicle.brake,
      false,
      vehicle.boosting,
      vehicle.steer * 0.033,
    );
    if (vehicle.slip > 0.3)
      for (let i = 0; i < 10; i++) {
        let t = (i * 0.1 + now * 2) % 1;
        oval(
          ctx,
          "rgba(225,224,213," + (1 - t) * 0.16 + ")",
          xx + (F / back) * ((i % 2 ? 1 : -1) * 0.88 - vehicle.vx * t * 0.24),
          p.y + H * 0.088 * t,
          ((0.16 + t * 0.38) * F) / back,
        );
      }
  }
  ctx.restore();
}

const rightIcon = '<path d="m9 4 8 8-8 8"/>',
  leftIcon = '<path d="m15 4-8 8 8 8"/>';
const icon = (data) =>
  '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.45" fill="none" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">' +
  data +
  "</svg>";
$("prev").innerHTML = $("left").innerHTML = icon(leftIcon);
$("next").innerHTML = $("right").innerHTML = icon(rightIcon);
$("pause").innerHTML = icon('<path stroke-width="4" d="M8 5v14m8-14v14"/>');
$("help").innerHTML = icon('<path d="M7 8a5 4.5 0 1 1 8.5 3.5C13 13 12 13 12 15m0 4h.01"/>');
function soundIcon() {
  $("sound").innerHTML = icon(
    '<path d="M3 9v6h4l5 4V5L7 9Z"/>' +
      (soundOn ? '<path d="M16 8q4 4 0 8m3-11q6 7 0 14"/>' : '<path d="m16 9 6 6m0-6-6 6"/>'),
  );
  $("sound").title = soundOn ? "Mute sound" : "Turn sound on";
  $("sound").setAttribute("aria-label", $("sound").title);
}
function lettering() {
  const glyphs = {
    A: "M0 60 10 0H40L50 60H33L32 49H18L17 60ZM20 36H30L27 13H23Z",
    R: "M0 60V0H40L48 8V30L40 37 49 60H31L23 40H17V60ZM17 14V27H31V14Z",
    C: "M46 0V15H17V45H46V60H8L0 52V8L8 0Z",
    E: "M0 0H44V14H17V23H40V36H17V46H44V60H0Z",
    T: "M0 0H47V15H32V60H15V15H0Z",
    H: "M0 0H17V22H30V0H47V60H30V37H17V60H0Z",
    W: "M0 0H17L19 43H22L27 0H44L49 43H51L54 0H70L63 60H40L35 31 31 60H7Z",
    K: "M0 0H17V23H21L31 0H49L34 29 50 60H31L21 37H17V60H0Z",
    N: "M0 60V0H19L33 31V0H49V60H31L16 29V60Z",
    D: "M0 0H38L48 10V50L38 60H0ZM17 14V46H31V14Z",
  };
  function letters(word, fill) {
    let x = 0,
      s = "";
    for (let ch of word) {
      if (ch === " ") {
        x += 22;
        continue;
      }
      s += '<path fill-rule="evenodd" transform="translate(' + x + ' 0)" d="' + glyphs[ch] + '"/>';
      x += ({ W: 70, E: 44, T: 47, H: 47, D: 48, R: 49, C: 46 }[ch] || 50) + 3;
    }
    return '<g fill="' + fill + '">' + s + "</g>";
  }
  // The game's original lettering, drawn without the old double outline.
  $("wordmark").innerHTML =
    '<g transform="translate(28 1) skewX(-13) scale(1 .96)">' +
    letters("RACE THE", "#fff") +
    '</g><g transform="translate(21 66) skewX(-13)">' +
    letters("WEEKEND", "var(--cerulean)") + "</g>";
}

function prepareGarage() {
  $("circuits").innerHTML = tracks.map((track, i) =>
    `<button class="circuit" data-track="${i}" aria-label="${track.name}, ${track.stock}c">
      <img src="/race/${track.stock.toLowerCase()}.webp" alt="" width="540" height="270" draggable="false">
      <span class="mono">${track.stock}c</span><strong>${track.name}</strong>
      <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10"/><path d="m5 10 3 3 7-7"/></svg>
    </button>`
  ).join("");
  $("circuits").onclick = (e) => {
    const btn = e.target.closest("[data-track]");
    if (btn && Number(btn.dataset.track) !== trackNo) setTrack(Number(btn.dataset.track));
  };
  $("garage").innerHTML = colors.slice(0, 4).map(([name, , color], i) =>
    `<button class="paint" data-paint="${i}" aria-label="${name}" title="${name}" style="--p:${color}"></button>`
  ).join("");
}
function menuText() {
  $("ghostBtn").hidden = !trial;
  $("location").textContent = course.name;
  $("ticker").textContent = $("asset").textContent = course.stock + "c";
  $("trackCount").textContent = "0" + (trackNo + 1) + " / 0" + tracks.length;
  $("spark").innerHTML = '<polyline points="' + stockPath() + '" stroke="currentColor" stroke-linejoin="round" fill="none" stroke-width="3"/>';
  $("stat").textContent = (roadEnd / 1000).toFixed(2) + " km";
  $("tier").textContent = course.type;
  $("recordLabel").textContent = challenger ? "Rival" : "Best time";
  const best = challenger || record;
  $("bestTime").textContent = best ? stamp(best.time) : "–:––.––";
  $("gridMode").setAttribute("aria-pressed", !trial);
  $("trialMode").setAttribute("aria-pressed", trial);
  $("paintLabel").textContent = colors[paintNo][0];
  for (const btn of $("garage").children) btn.setAttribute("aria-pressed", +btn.dataset.paint === paintNo);
  for (const btn of $("circuits").children) btn.setAttribute("aria-pressed", +btn.dataset.track === trackNo);
}
let soundOn = load("audio") !== false;

const controls = { left: false, right: false, brake: false, nitro: false };
const clearInputs = () => {
  for (let k in controls) {
    controls[k] = false;
    $(k).classList.remove("active");
  }
};
let challenger = null,
  countdown,
  ghostLog = [],

  messageUntil = 0,
  gridKey = "",
  pausedFrom,
  frameId = 0,
  last = 0,
  acc = 0,
  drawnPlace = "",
  endTimer = 0;
let audio, master, engine, engine2, engineGain, filter;
function initAudio() {
  if (!soundOn) return;
  try {
    if (!audio) {
      audio = new AudioContext();
      master = audio.createGain();
      master.gain.value = 0.3;
      master.connect(audio.destination);
      filter = audio.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 280;
      engineGain = audio.createGain();
      engineGain.gain.value = 0;
      filter.connect(engineGain).connect(master);
      engine = audio.createOscillator();
      engine.type = "sawtooth";
      engine.connect(filter);
      engine.start();
      engine2 = audio.createOscillator();
      engine2.type = "triangle";
      engine2.connect(filter);
      engine2.start();
    }
    if (audio.state === "suspended") audio.resume().catch(() => {});
    master.gain.setTargetAtTime(0.3, audio.currentTime, 0.04);
  } catch {
    soundOn = false;
    soundIcon();
  }
}
function tone(hz, end, duration, level = 0.18, type = "sine", after = 0) {
  if (!audio || !soundOn) return;
  const start = audio.currentTime + after,
    a = audio.createOscillator(),
    v = audio.createGain();
  a.type = type;
  a.frequency.setValueAtTime(hz, start);
  a.frequency.exponentialRampToValueAtTime(end, start + duration);
  v.gain.setValueAtTime(0.0001, start);
  v.gain.exponentialRampToValueAtTime(level, start + 0.012);
  v.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  a.connect(v).connect(master);
  a.start(start);
  a.stop(start + duration + 0.03);
}
function motor() {
  if (!audio || !soundOn) return;
  const t = audio.currentTime,
    running = stage === "racing" || stage === "count";
  engineGain.gain.setTargetAtTime(running ? (vehicle.boosting ? 0.16 : 0.094) : 0, t, 0.065);
  if (!running) return;
  let f =
    44 +
    vehicle.speed * 2.25 +
    Math.min(12, vehicle.speed % 11) * 3.3 +
    (vehicle.boosting ? 30 : 0) +
    sin(now * 29) * 0.7;
  engine.frequency.setTargetAtTime(f, t, 0.045);
  engine2.frequency.setTargetAtTime(f * 0.506, t, 0.055);
  filter.frequency.setTargetAtTime(vehicle.brake ? 145 : f * 2.1, t, 0.065);
}
function tell(msg, duration = 0.85) {
  $("notice").textContent = msg;
  messageUntil = runningTime + duration;
}
const difficulty = botPreference(load, save);
const lap = createDebrief();
let grid, entry;
function atStart() {
  entry = null;
  grid = online.active || trial ? null : createGrid(paintNo, difficulty.level);
  vehicle = grid?.player ?? newCar();
  lap.reset(course, gates);
  rivals = online.active ? online.rivals : grid?.rivals ?? [];
  runningTime = 0;
  shake = 0;
  replay = null;

  messageUntil = 0;
  endTimer = 0;
  ghostLog = [];
  resetMarket();
  clearInputs();
}
function physics(dt) {
  const v = vehicle;
  const bits = mask(controls);
  if (grid) {
    entry.input(bits);
    stepGrid(grid, circuit, bits, feedback);
  } else {
    if (online.active) online.input(bits);
    drive(vehicle, circuit, bits, false, feedback);
  }
  lap.sample(v, runningTime + dt);
  followCar(v, dt);
  shake = Math.max(0, shake - 2.1 * dt);
  runningTime += dt;
  if (trial && !online.active) {
    if (ghostLog.length <= runningTime * 10 && ghostLog.length < 7200)
      ghostLog.push([Math.round(v.z * 10), Math.round(v.x * 100)]);
    const rival = challenger || record;
    if (rival && runningTime < rival.time) {
      const u = runningTime * 10,
        i = Math.floor(u);
      const a = rival.path[i],
        b = rival.path[i + 1] || a;
      if (a && b)
        replay = {
          z: mix(a[0], b[0], u - i) / 10,
          x: mix(a[1], b[1], u - i) / 100,
          paint: paintNo === 1 ? 3 : 1,
          ghost: true,
        };
    } else replay = null;
  }
}
function place() {
  return 1 + rivals.filter((r) => !r.out && r.z > vehicle.z).length;
}
function showHud() {
  paintMarket();
  const p = place(),
    v = vehicle;
  const pct = clamp((v.z / roadEnd) * 100, 0, 100);
  const lead = replay ? Math.round(v.z - replay.z) : 0;
  const current = online.active
    ? rivals.length ? p + "<small> / " + (rivals.length + 1) + "</small>" : Math.floor(pct) + "<small>%</small>"
    : trial && replay
      ? (lead > 0 ? "+" : "") + lead + "<small> m</small>"
      : trial
        ? Math.floor(pct) + "<small>%</small>"
        : p + "<small> / 6</small>";
  if (current !== drawnPlace) {
    if (trial && !online.active) $("tag").textContent = replay ? "vs ghost" : "Course";
    $("place").innerHTML = current;
    drawnPlace = current;
  }
  $("time").textContent = stamp(runningTime);
  $("speed").textContent = Math.round(v.speed * 3.6);
  $("gear").textContent = "G" + Math.min(6, Math.floor(v.speed / 10.8) + 1) + "  /  KM/H";
  $("revMeter").style.setProperty("--speed", Math.min(1, v.speed / 90));
  $("fuel").style.width = v.energy + "%";
  $("boostLabel").textContent = v.boosting
    ? "Boosting"
    : v.drafting
      ? "Drafting"
      : "Boost " + Math.floor(v.energy);
  const el = $("progress").children;
  el[0].style.width = pct + "%";
  rivals.forEach((r, i) => (el[i + 1].style.left = clamp((r.z / roadEnd) * 100, 0, 100) + "%"));
  el[el.length - 1].style.left = pct + "%";
  if (stage === "racing") {
    $("callout").textContent = runningTime < 0.55 ? "GO" : "";
    if (runningTime >= messageUntil) {
      const ahead = read(curves, v.z + 68);
      $("notice").textContent =
        v.z > roadEnd - 180
          ? "Finish straight"
          : Math.abs(ahead) > 0.00232 && v.speed > 45
            ? ahead > 0
              ? "Right  ››"
              : "‹‹  Left"
            : v.drafting
              ? "Slipstream"
              : "";
    }
  }
}

let stopTour;
function bindScreen(name) {
  stopTour?.();
  stopTour = undefined;
  stage = name;
  $("scout").hidden = name !== "scout";
  $("home").hidden = name !== "home";
  $("hud").hidden = !["count", "racing", "finish"].includes(name);
  $("overlay").hidden = !["help", "paused", "results", "ghosts", "online", "setup"].includes(name);
  if (!$("overlay").hidden) {
    $("sheet").scrollTop = 0;
    $("sheet").setAttribute("aria-label", {
      setup: "Grid race setup", help: "How to play", paused: "Race paused", results: "Race results", ghosts: "Rival ghosts", online: "Multiplayer",
    }[name]);
  }
  motor();
}
function retrieveRecord() {
  gridKey = course.stock + (trial ? "-solo" : "-grid");
  const rec = load(gridKey);
  record = trial
    ? validGhost(rec, course)
      ? rec
      : null
    : Number.isFinite(rec?.time) && rec.time > 0
      ? rec
      : null;
}
function setTrack(index) {
  challenger = null;
  trackNo = (index + tracks.length) % tracks.length;
  loadTrack();
  if (renderer) {
    try {
      courseMesh();
    } catch (e) {
      useClassic(e.message);
    }
  } else art();
  retrieveRecord();
  menuText();
  atStart();
  resize();
  if (!params.has("relay")) save("settings", [trackNo, paintNo, trial]);
}
function backHome() {
  cancelAnimationFrame(frameId);
  clearInputs();
  atStart();
  bindScreen("home");
  menuText();
  scene();
  $("start").focus({ preventScroll: true });
}
function howTo() {
  bindScreen("help");
  $("sheet").innerHTML =
    '<div class="micro highlight">Driver briefing  /  ' +
    course.stock +
    "</div><h2>Take the inside line</h2>" +
    '<div class="row"><b>Steer</b><span>← → &nbsp; or &nbsp; A / D</span></div><div class="row"><b>Brake</b><span>↓ &nbsp; or &nbsp; S</span></div><div class="row"><b>Hold boost</b><span>Space &nbsp; or &nbsp; W</span></div><div class="row"><b>Pause</b><span>Esc &nbsp; or &nbsp; P</span></div>' +
    "<p>Acceleration is automatic. Steer into the bends and brake before a sharp turn. Follow a rival closely to draft. Pass cars and cross mint arrows to recharge boost.</p>" +
    "<p>Green candles add 32 boost. Hitting a red one costs 22 and resets your chain. Collect three greens for a 3.4-second Maxxing surge.</p>" +
    "<p>The <a href=\"https://indexer-production-96a5f2b0.up.railway.app/wars/1796418000/timeline\" target=\"_blank\" rel=\"noopener\">52 hourly army scores</a> from Dec 4–6, 2026 shape each course. Candles mark three-hour score changes, independent of your driving. Switch cameras with C in 3D mode. Time trials save your best ghost.</p>" +
    '<div class="actions"><button class="primary" id="close">Got it</button></div>';
  $("close").onclick = backHome;
  $("close").focus({ preventScroll: true });
}
function prepareRace() {
  if (trial) return startRace();
  bindScreen("setup");
  $("sheet").innerHTML = `
    <div class="micro highlight">${course.name} / ${course.stock}c</div>
    <h2 id="setupHeading">Grid race</h2>
    <label class="micro" for="gridDriver">Public driver name</label>
    <input id="gridDriver" maxlength="14" autocomplete="off" autocapitalize="off" spellcheck="false"
      aria-describedby="gridHelp gridError" enterkeyhint="go">
    <p id="gridHelp">Your best time posts automatically to this difficulty’s leaderboard.</p>
    <p id="gridError" class="net-status" role="alert"></p>
    <fieldset class="bot-settings">
      <legend class="micro">Bot difficulty</legend>
      <div class="bot-options"></div>
      <p class="bot-hint" aria-live="polite"></p>
    </fieldset>
    <div class="actions">
      <button id="confirmRace" class="primary">Start race ${$("start").querySelector("svg").outerHTML}</button>
      <button id="setupBack" class="secondary">Garage</button>
    </div>`;
  difficulty.mount($("sheet").querySelector(".bot-settings"));
  const input = $("gridDriver");
  input.value = online.name();
  input.oninput = () => {
    input.removeAttribute("aria-invalid");
    $("gridError").textContent = "";
  };
  $("setupBack").onclick = backHome;
  $("confirmRace").onclick = () => {
    const name = input.value.trim();
    if (!/^[a-z0-9][a-z0-9_-]{1,13}$/i.test(name)) {
      $("gridError").textContent = "Use 2–14 characters. Start with a letter or number. Dashes and underscores are OK.";
      input.setAttribute("aria-invalid", "true");
      input.focus();
      return;
    }
    save("driver", name);
    startRace();
  };
  $("sheet").querySelector("input:checked").focus({ preventScroll: true });
  scene();
}
function startRace() {
  cancelAnimationFrame(frameId);
  initAudio();
  atStart();
  if (grid) entry = online.record(load("driver"));
  $("tag").textContent = online.active
    ? rivals[0]?.cpu ? "vs CPU" : rivals.length ? "Live" : "Ranked"
    : trial ? "Course" : "Position";
  $("progress").innerHTML = "<span></span>" + "<b></b>".repeat(rivals.length + 1);
  $("notice").textContent =
    !online.active && trial && (challenger || record) ? "Beat " + stamp((challenger || record).time) : "";
  $("callout").textContent = "3";
  drawnPlace = "";
  countdown = 3;
  game.focus({ preventScroll: true });
  bindScreen("count");
  tone(412, 410, 0.22, 0.22, "triangle");
  last = performance.now();
  acc = 0;
  showHud();
  scene();
  frameId = requestAnimationFrame(frame);
}
let pauseRelay;
function pauseGame(event) {
  if (pauseRelay) return pauseRelay();
  if (stage !== "racing" && stage !== "count") return;
  if (online.active) {
    clearInputs();
    if (document.hidden || event?.type === "blur") return;
    online.confirmExit();
    return;
  }
  pausedFrom = stage;
  cancelAnimationFrame(frameId);
  clearInputs();
  bindScreen("paused");
  $("sheet").innerHTML =
    '<div class="micro highlight">' +
    course.name +
    " / " +
    stamp(runningTime) +
    "</div><h2>Race paused</h2>" +
    '<div class="row"><b>Steer</b><span>← → &nbsp; or &nbsp; A / D</span></div><div class="row"><b>Brake</b><span>↓ &nbsp; or &nbsp; S</span></div><div class="row"><b>Boost</b><span>Space &nbsp; or &nbsp; W</span></div>' +
    '<div class="row"><span>Sound</span><button id="muteRace" class="micro highlight">' +
    (soundOn ? "On" : "Off") +
    "</button></div>" +
    '<div class="actions"><button class="primary" id="resume">Resume</button><button class="secondary" id="retry">Restart</button><button class="secondary" id="homeBtn">Garage</button></div>';
  $("resume").onclick = resumeGame;
  $("retry").onclick = startRace;
  $("homeBtn").onclick = backHome;
  $("muteRace").onclick = () => {
    toggleAudio();
    $("muteRace").textContent = soundOn ? "On" : "Off";
  };
  $("resume").focus({ preventScroll: true });
}
function resumeGame() {
  if (stage !== "paused") return;
  bindScreen(pausedFrom);
  initAudio();
  last = performance.now();
  game.focus({ preventScroll: true });
  frameId = requestAnimationFrame(frame);
}
let raceResult;
function crossLine() {
  runningTime = finishTime(Math.round(runningTime * HZ), vehicle, roadEnd);
  const best = !record || runningTime < record.time;
  raceResult = { best, previous: record?.time, rank: place(), time: runningTime };
  entry?.finish();
  if (online.active) online.finish();
  else if (best && (!trial || runningTime < 720)) {
    record = { time: runningTime, path: trial ? ghostLog : [] };
    save(gridKey, record);
  }
  if (!online.active && !record) record = { time: runningTime, path: [] };
  clearInputs();
  vehicle.boosting = false;
  bindScreen("finish");
  showHud();
  $("callout").textContent = "FINISH";
  $("notice").textContent = "";
  [392, 523, 659, 784].forEach((f, i) => tone(f, f, 0.45, 0.21, "triangle", i * 0.11));
}
async function showGridRank(run, retry = false) {
  const status = $("gridRank");
  const again = $("retryRank");
  const board = $("gridBoard");
  again.hidden = true;
  board.disabled = true;
  status.textContent = "Verifying finish…";
  const { result, message, retry: canRetry } = await (retry ? run.retry() : run.finish());
  if (run !== entry || !status.isConnected) return;
  board.disabled = false;
  if (result) {
    status.textContent = "Global #" + result.place;
    $("rankDetail").textContent = result.ms > result.bestMs
      ? "Best " + boardTime(result.bestMs) + " · Rank unchanged by this run"
      : "Verified best · " + boardTime(result.bestMs);
  } else {
    status.textContent = message;
    if (canRetry) {
      again.hidden = false;
      again.onclick = () => showGridRank(run, true);
    }
  }
}
function results() {
  if (online.active) {
    online.results();
    return lap.mount($("sheet"));
  }
  bindScreen("results");
  const { best, rank, time, previous } = raceResult;
  const title = trial
    ? best
      ? "Personal best"
      : "Time trial"
    : rank === 1
      ? "Victory"
      : rank + (["", "st", "nd", "rd"][rank] || "th") + " place";
  const change = previous
    ? Math.abs(time - previous).toFixed(2) + " s " + (best ? "faster" : "behind")
    : "First finish";
  $("sheet").innerHTML =
    '<div class="micro highlight">' +
    course.stock +
    " / " +
    course.name +
    " / " +
    (trial ? "Time trial" : "Grid race / " + difficulty.level) +
    "</div><h2>" +
    title +
    "</h2>" +
    '<div class="row"><span>Finish time</span><b class="mono">' +
    (trial ? stamp(time) : boardTime(Math.round(1000 * time))) +
    "</b></div>" +
    '<div class="row"><span>' + (trial ? "Personal best" : "Device best (all levels)") + '</span><b class="mono highlight">' +
    (trial ? stamp(record.time) : boardTime(Math.round(1000 * record.time))) +
    "</b></div>" +
    (trial ? '<div class="row"><span>' + (previous ? "Previous best" : "Session") + "</span><b>" + change + "</b></div>"
      : `<div class="grid-standing">
          <div role="status"><strong class="highlight" id="gridRank"></strong><span id="rankDetail"></span></div>
          <button id="retryRank" class="highlight" hidden>Retry</button>
        </div>`) +
    "<p>" +
    (trial
      ? challenger
        ? (time < challenger.time ? "You beat the visiting ghost by " : "Visiting ghost ahead by ") +
          Math.abs(challenger.time - time).toFixed(2) +
          " s."
        : best
          ? "Your next run will race this ghost."
          : "Try saving boost for the exit of each bend."
      : rank === 1
        ? "Take on the next course or go for a faster time."
        : "Draft behind a rival, then use boost as you pull out to pass.") +
    "</p>" +
    '<div class="actions"><button class="primary" id="retry">Rematch</button>' +
    (trial ? "" : '<button class="secondary" id="gridBoard">Leaderboard</button>') +
    (trial && validGhost(record, course)
      ? '<button class="secondary" id="saveGhost">Save best</button>'
      : '<button class="secondary" id="nextTrack">Next track</button>') +
    '<button class="secondary" id="homeBtn">Garage</button></div>' +
    `<p><a href="/army/${course.stock}">Explore ${course.stock} Army</a> &nbsp; · &nbsp; <a href="/war">War Room</a></p>`;
  if (entry) {
    $("gridBoard").onclick = () => online.board(course.stock, difficulty.level);
    showGridRank(entry);
  }
  $("retry").onclick = prepareRace;
  $("homeBtn").onclick = backHome;
  if ($("saveGhost")) $("saveGhost").onclick = downloadGhost;
  if ($("nextTrack"))
    $("nextTrack").onclick = () => {
      backHome();
      setTrack(trackNo + 1);
    };
  lap.mount($("sheet"));
  $("retry").focus({ preventScroll: true });
}
function frame(t) {
  const wallTime = Math.max(0, (t - last) / 1000);
  const dt = Math.min(wallTime, 0.12);
  last = t;
  if (stage === "racing") slowFrames = clamp(slowFrames + (dt > 0.033 ? 1 : -0.45), 0, 55);
  now = t / 1000;
  if (online.active && (stage === "count" || stage === "racing")) {
    // Use the room clock even on low-FPS devices. Online races can't be paused.
    const elapsed = online.elapsed();
    if (elapsed < 0) {
      const n = Math.ceil(-elapsed);
      $("callout").textContent = n > 3 ? "READY" : n;
      if (n < countdown && n <= 3) tone(412, 410, 0.22, 0.22, "triangle");
      countdown = n;
    } else {
      if (stage === "count") {
        stage = "racing";
        tone(854, 870, 0.42, 0.27, "triangle");
      }
      const target = Math.min(Math.floor(elapsed * HZ), HZ * 300);
      while (online.ticks < target) {
        physics(1 / HZ);
        if (vehicle.z >= roadEnd) {
          crossLine();
          break;
        }
      }
      online.interpolate(dt, vehicle.z);
    }
  } else if (stage === "count") {
    let n = Math.ceil(countdown);
    countdown -= wallTime;
    if (countdown <= 0) {
      stage = "racing";
      tone(854, 870, 0.42, 0.27, "triangle");
    } else if (Math.ceil(countdown) !== n) {
      $("callout").textContent = Math.ceil(countdown);
      tone(412, 410, 0.22, 0.22, "triangle");
    }
  } else if (stage === "racing") {
    acc += dt;
    while (acc >= 1 / 120) {
      physics(1 / 120);
      acc -= 1 / 120;
      if (vehicle.z >= roadEnd) {
        crossLine();
        break;
      }
    }
  } else if (stage === "finish") {
    endTimer += dt;
    vehicle.z += vehicle.speed * dt;
    for (let r of rivals) r.z += r.speed * dt;
    if (endTimer >= 1.05) {
      results();
      return;
    }
  } else return;
  if (stage !== "finish") showHud();
  scene();
  motor();
  frameId = requestAnimationFrame(frame);
}
function toggleAudio() {
  soundOn = !soundOn;
  save("audio", soundOn);
  soundIcon();
  if (soundOn) {
    initAudio();
    tone(620, 760, 0.16);
  } else if (master) master.gain.setTargetAtTime(0, audio.currentTime, 0.017);
}
function switchMode() {
  trial = !trial;
  challenger = null;
  retrieveRecord();
  menuText();
  save("settings", [trackNo, paintNo, trial]);
}
$("explore").onclick = () => {
  bindScreen("scout");
  rivals = [];
  stopTour = explore({
    trackNo, course, circuit, centerLine, start: prepareRace,
    garage() { backHome(); $("explore").focus({ preventScroll: true }); },
    render(z) {
      vehicle.z = z;
      vehicle.runningGate = gates.filter(g => g.z < z).length;
      now = performance.now() * .001;
      scene();
    },
  });
};
$("help").onclick = howTo;
$("sound").onclick = toggleAudio;
$("prev").onclick = () => setTrack(trackNo - 1);
$("next").onclick = () => setTrack(trackNo + 1);
$("gridMode").onclick = () => { if (trial) switchMode(); };
$("trialMode").onclick = () => { if (!trial) switchMode(); };
$("start").onclick = prepareRace;
$("pause").onclick = pauseGame;
$("garage").onclick = (e) => {
  const p = e.target.dataset.paint;
  if (p === undefined) return;
  paintNo = Number(p);
  save("settings", [trackNo, paintNo, trial]);
  menuText();
  scene();
};
const keyMap = {
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  ArrowDown: "brake",
  KeyS: "brake",
  KeyW: "nitro",
  ArrowUp: "nitro",
  Space: "nitro",
};
function press(k, held) {
  controls[k] = held;
  $(k).classList.toggle("active", held);
}
for (let k of Object.keys(controls)) {
  const btn = $(k);
  btn.onpointerdown = (e) => {
    e.preventDefault();
    btn.setPointerCapture(e.pointerId);
    press(k, true);
  };
  btn.onpointerup = btn.onpointercancel = btn.onlostpointercapture = () => press(k, false);
  btn.oncontextmenu = (e) => e.preventDefault();
}
window.addEventListener("keydown", (e) => {
  if (e.altKey || e.metaKey || e.ctrlKey) return;
  const code = e.code;
  if (e.target.tagName === "INPUT" && code !== "Escape") {
    if (stage === "setup" && code === "Enter" && !e.repeat) {
      e.preventDefault();
      $("confirmRace").click();
    }
    return;
  }
  if (code === "Escape" || code === "KeyP") {
    if (e.repeat) return;
    if (stage === "online") online.exit();
    else if (stage === "scout") $("scoutBack").click();
    else if (["help", "ghosts", "results", "setup"].includes(stage)) backHome();
    else if (stage === "paused") resumeGame();
    else pauseGame();
    return;
  }
  if (stage === "home" && !e.repeat) {
    if (code === "ArrowRight" || code === "ArrowLeft") {
      e.preventDefault();
      setTrack(trackNo + (code === "ArrowLeft" ? -1 : 1));
    } else if (code === "Enter" && !e.target.closest("button, a")) {
      e.preventDefault();
      prepareRace();
    }
    return;
  }
  let k = keyMap[code];
  if (k && (stage === "count" || stage === "racing")) {
    e.preventDefault();
    press(k, true);
  }
});
window.addEventListener("keyup", (e) => {
  let k = keyMap[e.code];
  if (k) press(k, false);
});
window.addEventListener("blur", pauseGame);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pauseGame();
});
window.addEventListener("resize", resize);
// Ghost files contain only a course ID, time and ten position samples per second.
// A file is a friendly challenge, never proof of play or a source of personal records.
function validGhost(data, route) {
  if (!data || !route || !Number.isFinite(data.time) || !Array.isArray(data.path)) return false;
  const length = route.step * 51;
  if (data.time < length / 92 || data.time >= 720 || Math.abs(data.path.length - data.time * 10) > 1.15)
    return false;
  let previous = 0;
  for (let p of data.path) {
    if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isSafeInteger)) return false;
    if (p[0] < previous || p[0] - previous > 94 || Math.abs(p[1]) > 655) return false;
    previous = p[0];
  }
  return Math.abs(previous - length * 10) < 97;
}
function ghostFile() {
  if (!validGhost(record, course)) return;
  return JSON.stringify({
    format: "tt-w02-3d",
    stock: course.stock,
    time: record.time,
    path: record.path,
  });
}
function downloadGhost() {
  const data = ghostFile();
  if (!data) return;
  const link = document.createElement("a"),
    url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  link.href = url;
  link.download = "TT-" + course.stock + "-" + Math.floor(record.time * 100) + ".json";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function readGhost(data) {
  const i = tracks.findIndex((t) => t.stock === data?.stock);
  if (i < 0 || data.format !== "tt-w02-3d" || !validGhost(data, tracks[i])) return false;
  trial = true;
  setTrack(i);
  challenger = { time: data.time, path: data.path };
  backHome();
  return true;
}
function ghosts() {
  bindScreen("ghosts");
  $("sheet").innerHTML =
    '<div class="micro highlight">Time trial / ' +
    course.name +
    "</div><h2>Rival ghosts</h2>" +
    '<div class="row"><span>Personal best</span><b class="mono">' +
    (record ? stamp(record.time) : "No time yet") +
    "</b></div>" +
    (challenger
      ? '<div class="row"><span>Visiting rival</span><button id="clearRival" class="highlight">Remove ' +
        stamp(challenger.time) +
        " ×</button></div>"
      : "") +
    "<p>Save your best run as a file and send it to a friend. Open their file to chase their ghost on the same course. Your personal best stays separate.</p>" +
    '<p id="fileStatus" role="status">Practice only. Files contain the track, time and positions.</p>' +
    '<div class="actions"><button class="primary" id="importGhost">Open file</button>' +
    (validGhost(record, course) ? '<button class="secondary" id="saveGhost">Save best</button>' : "") +
    '<button class="secondary" id="cancelGhost">Back</button></div>';
  $("cancelGhost").onclick = backHome;
  $("importGhost").focus({ preventScroll: true });
  $("importGhost").onclick = () => $("rivalFile").click();
  if ($("saveGhost")) $("saveGhost").onclick = downloadGhost;
  if ($("clearRival"))
    $("clearRival").onclick = () => {
      challenger = null;
      backHome();
    };
}
$("ghostBtn").onclick = ghosts;
$("rivalFile").onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  try {
    if (f.size <= 160000) {
      const data = JSON.parse(await f.text());
      if (stage !== "ghosts" || readGhost(data)) return;
    }
  } catch {}
  if ($("fileStatus"))
    $("fileStatus").textContent =
      "This file doesn’t match a Weekend War 02 ghost. Choose a saved race file.";
};

// Stock circuits. Local +Z points down the track. Mesh buffers stay on the GPU between frames.
const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  vmul = (a, n) => [a[0] * n, a[1] * n, a[2] * n];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a) => vmul(a, 1 / (Math.hypot(...a) || 1));
const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1],
  O = [0, 0, 0];
const hexCache = new Map();
function rgb(h) {
  if (Array.isArray(h)) return h;
  if (hexCache.has(h)) return hexCache.get(h);
  const a = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  hexCache.set(h, a);
  return a;
}
const transform = (m, a) => [
  m[0] * a[0] + m[3] * a[1] + m[6] * a[2],
  m[1] * a[0] + m[4] * a[1] + m[7] * a[2],
  m[2] * a[0] + m[5] * a[1] + m[8] * a[2],
];
function basis(yaw, pitch = 0, roll = 0) {
  let f = [sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)],
    x = [cos(yaw), 0, -sin(yaw)],
    y = cross(f, x);
  const r = vadd(vmul(x, cos(roll)), vmul(y, sin(roll)));
  return [...r, ...cross(f, r), ...f];
}
function frenet(z) {
  return basis(read(headings, z), Math.atan((read(heights, z + 2) - read(heights, z - 2)) * 0.25));
}
let pathZ = [];
function centerLine(z) {
  if (z < 0) return [0, 0, z];
  return [read(centres, z), read(heights, z), read(pathZ, z)];
}
function gridColor() {
  return ["#76ffbb", "#ffba46", "#62cfff"][trackNo];
}
let gl,
  program,
  skyProgram,
  trackAtlas,
  skyVa,
  screen3,
  renderer = false,
  buildError;
function compile(vs, fs) {
  const pr = gl.createProgram();
  for (const [kind, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(pr, s);
    gl.deleteShader(s);
  }
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(pr));
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS); i++) {
    let n = gl.getActiveUniform(pr, i).name;
    u[n] = gl.getUniformLocation(pr, n);
  }
  return { pr, u };
}
function makeAtlas() {
  const canvas = buffer(1024, 1024),
    c = canvas.getContext("2d");
  for (let i = 0; i < 8; i++) {
    c.save();
    c.translate(0, i * 128);
    const green = "#5affbd";
    c.fillStyle = [
      "#121c31",
      "#123aea",
      "#0b0e1a",
      "#f3f8e0",
      "#101722",
      "#0f1724",
      "#101828",
      "#081427",
    ][i];
    c.fillRect(0, 0, 1024, 128);
    c.fillStyle = i === 3 ? "#132533" : "#f9fcff";
    c.textAlign = "center";
    c.textBaseline = "middle";
    const label = [
      "STOCKS MAXXING",
      "BASE    /    8453",
      "TICKER TRIBES",
      course.stock + "c",
      "01",
      "FINISH",
      course.stock + "c",
      "WEEKEND WAR    02",
    ][i];
    c.font = "italic 1000 " + [92, 94, 88, 133, 124, 104, 107, 82][i] + "px Arial";
    if (i === 3 || i === 4) {
      c.fillText(label, 512, 66, i === 4 ? 153 : 414);
    } else c.fillText(label, i === 6 ? 250 : 512, 68, i === 6 ? 441 : 870);
    if (i === 6) {
      let a = course.a,
        lo = Math.min(...a),
        hi = Math.max(...a);
      for (let j = 1; j < a.length; j++) {
        let y = (v) => 103 - (78 * (v - lo)) / (hi - lo);
        line(
          c,
          a[j] >= a[j - 1] ? green : "#ff5875",
          8,
          492 + (j - 1) * 9.5,
          y(a[j - 1]),
          492 + j * 9.5,
          y(a[j]),
        );
      }
    } else if (i !== 3 && i !== 4) {
      for (let s of [-1, 1])
        for (let j = 0; j < 3; j++) {
          c.fillStyle = i === 0 ? green : "#fdfefe";
          c.fillRect((s < 0 ? 14 : 950) + j * 20, 29 - j * 9, 11, 64 + j * 14);
        }
    }
    c.restore();
  }
  if (!trackAtlas) trackAtlas = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, trackAtlas);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  const ext = gl.getExtension("EXT_texture_filter_anisotropic");
  if (ext)
    gl.texParameterf(
      gl.TEXTURE_2D,
      ext.TEXTURE_MAX_ANISOTROPY_EXT,
      Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)),
    );
}
const models = new Map(),
  requests = new Set();
let batches,
  shadeTexture,
  routeTexture,
  lastChunk,
  ready3 = false;
const courseKits = ["coast", "canyon", "port"];
function needsModel(id) {
  return id === "road" || id === "velocity" || id === courseKits[trackNo] || (id === "city" && trackNo !== 1);
}
function refreshReady() {
  ready3 =
    models.has("velocity") &&
    models.has("asphalt") &&
    models.has(course.stock.toLowerCase()) &&
    (trackNo === 1 || models.has("water"));
  if (ready3) {
    screen3.hidden = false;
    $("world").style.background = "";
  } else {
    screen3.hidden = true;
    $("world").style.background = "center / cover url(/race/" + course.stock.toLowerCase() + ".webp)";
  }
}

// Loading is per course. Never stream, parse or rebuild geometry on a physics tick.
function requestModel(id, kit = true) {
  if (requests.has(id)) return;
  requests.add(id);
  loadModel(gl, "/race/" + id + ".bin", kit)
    .then((data) => {
      if (!renderer) return;
      if (kit) for (const [name, draw] of data) models.set(name, draw);
      else models.set(id, data);
      if (!ready3) {
        refreshReady();
        if (ready3) scene();
      }
    })
    .catch((err) => {
      requests.delete(id);
      if (renderer && needsModel(id)) useClassic(err.message);
      else console.warn("Scenery unavailable", err.message);
    });
}

function courseMesh() {
  requestModel("road");
  requestModel("velocity", false);
  requestModel(courseKits[trackNo]);
  refreshReady();
  if (trackNo !== 1) requestModel("city");
  if (!params.has("relay")) requestModel("velocity-lod", false);
  makeAtlas();
  let wayX = 0,
    wayZ = 0;
  pathZ = [];
  const route = new Float32Array(headings.length * 4);
  for (let i = 0; i < headings.length; i++) {
    centres[i] = wayX;
    pathZ.push(wayZ);
    route.set([wayX, heights[i], wayZ, headings[i]], i * 4);
    const a = headings[i] + curves[i] * step * 0.5;
    wayX += sin(a) * step;
    wayZ += cos(a) * step;
  }
  // One centre, elevation and heading every four metres. The shader samples
  // this same line for both sides of each tile seam.
  if (!routeTexture) routeTexture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, routeTexture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, headings.length, 1, 0, gl.RGBA, gl.FLOAT, route);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.activeTexture(gl.TEXTURE0);
  batches = planCircuit(trackNo, course, circuit);
  if (!shadeTexture) shadeTexture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, shadeTexture);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.R8,
    160,
    2048,
    0,
    gl.RED,
    gl.UNSIGNED_BYTE,
    bakeShade(batches, headings),
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.activeTexture(gl.TEXTURE0);
  lastChunk = null;
}

function drawCircuit(z, u) {
  const chunk = Math.floor(z / 32);
  const update = chunk !== lastChunk;
  if (update) updateBatches(batches, chunk * 32);
  lastChunk = chunk;
  gl.uniform1i(u.route, 1);
  gl.uniform1i(u.roadShade, 2);
  gl.uniform3fv(u.accent, rgb(gridColor()));
  for (const [id, batch] of batches) {
    if (batch.length) models.get(id)?.batch(u, batch, update);
  }
  gl.uniform1i(u.arrangement, 0);
  gl.uniform1f(u.packedScale, 0);
}

let yawOffset = 0,
  eye3,
  look3,
  lens3,
  follow = 0,
  fly = 0,
  slowFrames = 0,
  cameraMode = 0,
  resFactor = 1;
let ui3 = { lastTime: 0, rotation: 0, drag: null },
  gates = [],
  runFX = [];
function graphicsInit() {
  screen3 = document.createElement("canvas");
  screen3.id = "paddock";
  screenCanvas.before(screen3);
  try {
    gl = screen3.getContext("webgl2", {
      antialias: true,
      alpha: false,
      depth: true,
      stencil: false,
      powerPreference: "high-performance",
    });
    if (!gl) throw Error("WebGL 2 unavailable");
    skyProgram = compile(
      `#version 300 es
  precision highp float;
  out vec2 xy;
  void main(){xy=vec2(gl_VertexID==2?3.:-1.,gl_VertexID==1?3.:-1.);gl_Position=vec4(xy,1.,1.);}`,
      skyFS,
    );
    program = compile(meshVS, meshFS);
    skyVa = gl.createVertexArray();
    renderer = true;
    screenCanvas.hidden = true;
    screen3.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      useClassic("Graphics context lost");
      pauseGame();
    });
  } catch (e) {
    useClassic(e.message);
  }
}
function useClassic(why) {
  renderer = false;
  $("world").style.background = "";
  $("rotate").hidden = $("camera").hidden = $("explore").hidden = true;
  $("selectLabel").hidden = false;
  screenCanvas.hidden = false;
  screen3.hidden = true;
  buildError = why;
  console.warn("Using canvas mode", why);
  if (course) {
    loadTrack();
    art();
    if (vehicle) {
      if (stage === "scout") backHome();
      else classicScene();
    }
  }
}
function worldFocus(z, x, rise) {
  const r = frenet(z);
  return vadd(centerLine(z), transform(r, [x, rise, 0]));
}
function setupView(t) {
  const ar = W / H;
  let d = 0,
    theta = 0,
    pitch = 0,
    roll = 0,
    hShift = 0,
    vShift = 0,
    q;
  let yaw;
  if (menuScene) {
    yaw = 0.695 + yawOffset + 0.023 * sin(t * 0.53);
    const stacked = ar < 1.12 && H > 510;
    d = stacked ? 7.45 : 6.77;
    eye3 = [-sin(yaw) * d, 1.53 + 0.06 * cos(t * 0.48), -cos(yaw) * d];
    theta = yaw;
    pitch = -0.119;
    // Compose the car beside the title on wide displays and above the controls on phones.
    hShift = stacked ? -0.075 : 0.26;
    vShift = stacked ? 0.106 : H <= 510 ? 0.32 : 0.244;
    if (stacked && stage === "setup") vShift = H < 730 ? 0.55 : 0.39;
    q = stacked ? Math.min(ar * 2.24, 1.92) : Math.min(2.82, ar * 1.5);
  } else if (stage === "scout") {
    // Keep the finish banner in view when the scrubber reaches the line.
    const z = Math.min(vehicle.z, roadEnd - 32);
    const near = exposure(trackNo, z);
    const height = 4.5 - 1.6 * near;
    eye3 = worldFocus(z, 1.6 * sin(z * 0.013), height);
    theta = read(headings, z + 13) - 0.04 * sin(z * 0.013);
    pitch = Math.atan2(read(heights, z + 24) - read(heights, z), 24) - 0.16 + near * 0.065;
    q = portrait ? Math.max(0.86, ar * 1.96) : 1.48;
    vShift = 0.05;
  } else {
    const v = vehicle,
      z = v.z;
    const aero = fly;
    d = cameraMode === 0 ? 7.35 : cameraMode === 1 ? 9.65 : 2.14;
    let height = cameraMode === 0 ? 2.55 : cameraMode === 1 ? 4.05 : 1.24;
    const slope = Math.atan((read(heights, z + 11) - read(heights, z - 6)) / 17);
    const angle = read(headings, z);
    const b = basis(angle, slope);
    // A phone has less road on either side. Keep the chase camera close to
    // the car's centreline when it drifts or reaches an outside barrier.
    const narrow = portrait && cameraMode !== 2;
    const side = narrow ? v.x * 0.96 - follow * 0.05 : v.x * 0.82 - follow * 0.19;
    eye3 = vadd(centerLine(z), transform(b, [side, height + shake * 0.06 * sin(t * 110), -d]));
    const lookAhead = clamp(read(curves, z + 12) * 10, -0.064, 0.064) + follow * 0.009;
    theta = angle + lookAhead * (narrow ? 0.45 : 1);
    pitch = slope - (cameraMode === 2 ? 0.055 : 0.115);
    roll = clamp(-follow * 0.0039, -0.034, 0.034);
    hShift = 0;
    vShift = cameraMode === 2 ? 0.052 : portrait ? 0.095 : 0.067;
    const lens = narrow ? Math.min(1.52, ar * 3.02) : portrait ? 1.52 : 1.942;
    q = lens * (1 - 0.115 * aero) * (cameraMode === 2 ? 1.06 : 1);
  }
  const b = basis(theta, pitch, roll);
  look3 = [b[0], b[3], b[6], b[1], b[4], b[7], b[2], b[5], b[8]];
  lens3 = [q / ar, q, hShift, vShift];
}
function ndc(p) {
  const [x, y, z] = transform(look3, sub(p, eye3));
  return z < 0.25
    ? null
    : [((x * lens3[0]) / z + lens3[2] + 1) * 0.5 * W, (1 - (y * lens3[1]) / z - lens3[3]) * 0.5 * H, z];
}
function viewUniforms(program) {
  gl.useProgram(program.pr);
  let u = program.u;
  gl.uniformMatrix3fv(u.view, false, look3);
  gl.uniform4fv(u.lens, lens3);
  if (u.eye) gl.uniform3fv(u.eye, eye3);
  gl.uniform3fv(u.upSky, rgb(["#16539b", "#0878bb", "#050b2e"][trackNo]));
  gl.uniform3fv(u.mist, rgb(["#ffb085", "#f9cc99", "#805dad"][trackNo]));
  gl.uniform3fv(u.sun, unit([1.12, trackNo === 1 ? 0.39 : 0.174, 0.646]));
  gl.uniform1f(u.night, trackNo === 2 ? 1 : 0);
  gl.uniform1i(u.mapId, trackNo);
  gl.uniform1f(u.clockT, clock3);
}
let clock3 = 0;
function frame3(t) {
  clock3 = t;
  setupView(t);
  if (stage === "racing" && slowFrames > 48 && resFactor > 0.58) {
    slowFrames = 0;
    resFactor *= 0.81;
    screen3.width = Math.floor(W * scale * resFactor);
    screen3.height = Math.floor(H * scale * resFactor);
  }
  gl.viewport(0, 0, screen3.width, screen3.height);
  gl.depthMask(true);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);
  viewUniforms(skyProgram);
  gl.bindVertexArray(skyVa);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  viewUniforms(program);
  const u = program.u;
  gl.uniform1f(u.ghost, 0);
  gl.uniform1f(u.garage, +menuScene);
  gl.uniform1f(u.cover, menuScene ? 0 : exposure(trackNo, vehicle.z));
  gl.uniform3fv(u.driver, [vehicle.x, vehicle.z, +vehicle.brake]);
  gl.uniform1f(u.gas, 0);
  gl.uniform1f(u.brake, 0);
  gl.uniform1f(u.spin, 0);
  const z = menuScene ? 0 : vehicle.z;
  drawCircuit(z, u);
  if (menuScene) {
    // Draw an opaque base first so no painted lane can bleed into the reflection.
    gl.clear(gl.DEPTH_BUFFER_BIT);
    models.get("deck")?.(u, ID, O);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(u.steer, 0);
    gl.uniform3fv(u.paint, rgb(colors[paintNo][2]));
    const mirror = [1, 0, 0, 0, -1, 0, 0, 0, 1];
    const gt = models.get("velocity");
    gt?.(u, mirror, O);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    models.get("deck")?.(u, ID, O);
    gl.disable(gl.BLEND);
  }
  const list = menuScene ? [] : rivals.filter((a) => a.z - z > -4 && a.z - z < 260);
  if (!menuScene && replay && replay.z > z - 4 && replay.z - z < 245) list.push(replay);
  if (stage !== "scout" && (menuScene || cameraMode !== 2))
    list.push(menuScene ? { z: 0, x: 0, paint: paintNo } : vehicle);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  for (let a of list) if (!a.ghost) models.get("shadow")?.(u, frenet(a.z), worldFocus(a.z, a.x, 0.032));
  gl.depthMask(true);
  gl.disable(gl.BLEND);
  if (!menuScene)
    for (const point of gates) {
      const dz = point.z - z;
      if (dz < 1 || dz > 226) continue;
      const p = worldFocus(point.z, point.x, 1.35 + 0.135 * sin(t * 3.4 + point.z));
      const mat = basis(read(headings, point.z) + 0.25 * sin(t * 2.6 + point.z));
      models.get(point.green ? "bull" : "bear")?.(u, mat, p);
    }
  list.sort((a, b) => Number(!!a.ghost) - Number(!!b.ghost));
  for (const a of list) {
    const player = a === vehicle;
    const driving = player || a.cpu;
    const mat = basis(
      read(headings, a.z) + (driving ? Math.atan2(a.vx, Math.max(38, a.speed)) * 0.91 : 0),
      Math.atan((read(heights, a.z + 2) - read(heights, a.z - 2)) / 4) + (driving && a.brake ? -0.016 : 0),
      driving ? -a.steer * 0.025 : 0,
    );
    const origin = worldFocus(a.z, a.x, 0.011);
    gl.uniform3fv(u.paint, rgb(colors[player ? paintNo : a.paint][2]));
    gl.uniform1f(u.spin, a.z / 0.349);
    gl.uniform1f(u.brake, a.brake ? 1 : 0);
    gl.uniform1f(u.gas, driving && a.boosting ? 1 : 0);
    gl.uniform1f(u.ghost, a.ghost ? 1 : 0);
    if (a.ghost) gl.enable(gl.BLEND);
    const detail = menuScene || player || (a.z - z < 13 && resFactor > 0.85);
    const gt = models.get(detail ? "velocity" : "velocity-lod") || models.get("velocity");
    gl.uniform1f(u.steer, driving ? a.steer * 0.29 : 0);
    gt?.(u, mat, origin);
    if (a.ghost) gl.disable(gl.BLEND);
    if (player || menuScene) playerPose = { mat, origin };
  }
  fxPass(t);
}
let playerPose;
function scene() {
  menuScene = ["home", "help", "ghosts", "setup"].includes(stage);
  if (!renderer) {
    classicScene();
    classicLights();
    return;
  }
  if (!ready3) return;
  try {
    frame3(menuScene ? performance.now() * 0.001 : now);
  } catch (e) {
    useClassic(e.message);
  }
}

let hour = -1;
function followCar(v, dt) {
  follow = mix(follow, v.vx, 1 - Math.exp(-dt * 6));
  fly = mix(fly, v.boosting ? (v.maxx ? 1.42 : 1) : 0, 1 - Math.exp(-dt * 6.5));
}
function resetMarket() {
  hour = -1;
  fly = 0;
  follow = 0;
  runFX = [];
}
function feedback(event) {
  lap.effect(event);
  switch (event) {
    case "contact":
      shake = 0.64;
      tone(102, 29, 0.17, 0.2, "triangle");
      tell("Contact", 0.45);
      break;
    case "pass":
    case "close-pass":
      tone(501, 853, 0.18, 0.15);
      tell(event === "close-pass" ? "Close pass  +28" : "Pass  +12");
      break;
    case "boost": tone(130, 750, 0.38, 0.13, "triangle"); break;
    case "bump":
      shake = 0.78;
      tone(110, 33, 0.24, 0.24, "sawtooth");
      tell("Barrier  /  speed lost", 0.68);
      break;
    case "charge":
      tone(660, 1000, 0.19);
      tell("Charge +24", 0.66);
      break;
    case "green":
      runFX.push({ time: runningTime, green: true });
      tone(680, 1030, 0.24, 0.25);
      tone(920, 1270, 0.23, 0.16, "sine", 0.08);
      tell("Rally  +32 boost");
      break;
    case "surge":
      tell("MAXXING", 1.3);
      tone(240, 1160, 0.72, 0.17, "triangle");
      break;
    case "red":
      runFX.push({ time: runningTime, green: false });
      shake = 0.32;
      tone(353, 90, 0.29, 0.18, "triangle");
      tell("Pullback  −22 boost");
      break;
  }
}
function paintMarket() {
  const a = course.a,
    i = clamp(Math.floor(vehicle.z / course.step), 0, 51);
  const q = Math.max(0, vehicle.z / course.step);
  if (i !== hour) {
    hour = i;
    $("points").textContent = (a[i] > 0 ? "+" : "") + a[i] + " PTS";
    $("points").style.color = a[i] < (a[i - 1] ?? a[i]) ? "#ff8e92" : "#58ffc0";
    $("barTime").textContent =
      ["FRI", "SAT", "SUN", "MON"][Math.floor((i + 21) / 24)] +
      " " +
      String((21 + i) % 24).padStart(2, "0") +
      ":00 UTC";
    const path = stockPath();
    $("minichart").innerHTML =
      '<polyline points="' +
      path +
      '" stroke="#fff5" fill="none" stroke-width="2"/><polyline id="chartInk" points="' +
      path +
      '" stroke="#5fffc8" fill="none" stroke-width="2.5"/>';
  }
  $("chartInk").style.clipPath = "inset(0 " + Math.max(0, 100 - (q * 100) / 51) + "% 0 0)";
  $("chain").textContent = vehicle.maxx > 0 ? "MAXXING  " + vehicle.maxx.toFixed(1) + "s" : "RALLY  " + vehicle.combo + " / 3";
  $("rally").classList.toggle("on", vehicle.maxx > 0);
  $("candles").dataset.count = vehicle.maxx > 0 ? 3 : vehicle.combo;
}
function stockPath() {
  const a = course.a,
    lo = Math.min(...a),
    hi = Math.max(...a);
  return a.map((p, i) => i * 3 + "," + (32 - (29 * (p - lo)) / (hi - lo)).toFixed(2)).join(" ");
}

function flash(g, x, y, r, rgba, strength) {
  let q = g.createRadialGradient(x, y, 0, x, y, r);
  q.addColorStop(0, "rgba(" + rgba + "," + strength + ")");
  q.addColorStop(0.3, "rgba(" + rgba + "," + strength * 0.38 + ")");
  q.addColorStop(1, "rgba(" + rgba + ",0)");
  g.fillStyle = q;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}
function fxPass(t) {
  fc.clearRect(0, 0, W, H);
  fc.save();
  fc.globalCompositeOperation = "lighter";
  const flare = (p, col, r, intensity, wide = 1) => {
    const v = ndc(p);
    if (!v || v[2] < 0.28) return;
    let [x, y, d] = v,
      k = (r * lens3[1] * H) / (d * 2);
    if (x < -k || x > W + k || k < 1) return;
    fc.save();
    fc.translate(x, y);
    fc.scale(wide, 1);
    flash(fc, 0, 0, k, col, intensity);
    fc.restore();
  };
  if (stage !== "scout" && playerPose && (menuScene || cameraMode !== 2)) {
    const { origin, mat } = playerPose;
    const at = (x, y, z) => vadd(origin, transform(mat, [x, y, z]));
    for (let s of [-1, 1]) {
      if (menuScene && eye3[2] > -1.75) {
        if (eye3[2] > 1.75) flare(at(s * .76, .51, 2.16), "150,210,255", .22, .55, 1.6);
        continue;
      }
      flare(at(s * 0.64, 0.59, -2.39), "255,25,4", 0.255, vehicle.brake ? 0.97 : 0.56, 1.8);
      flare(at(s * 0.705, 0.61, -2.39), "255,60,12", 0.059, 0.77, 5);
      if (!menuScene && vehicle.boosting) {
        const plumes = vehicle.maxx > 0 ? "60,255,105" : "24,153,255";
        flare(at(s * 0.716, 0.24, -2.6), plumes, 0.45, 0.86);
        for (const e of [0.72]) {
          const a = ndc(at(s * e, 0.28, -2.48)),
            b = ndc(at(s * e, 0.22, -3.18 - 0.37 * seedPulse(t, s * e)));
          if (!a || !b) continue;
          let w = (H * lens3[1] * 0.061) / a[2];
          let g = fc.createLinearGradient(a[0], a[1], b[0], b[1]);
          g.addColorStop(0, "#ffffff");
          g.addColorStop(0.38, "rgba(" + plumes + ",.88)");
          g.addColorStop(1, "rgba(" + plumes + ",.02)");
          poly(fc, g, a[0] - w, a[1], a[0] + w, a[1], b[0] + w * 0.47, b[1], b[0] - w * 0.47, b[1]);
        }
      }
    }
  }
  if (!menuScene) {
    for (let i = vehicle.runningGate; i < gates.length && gates[i].z < vehicle.z + 145; i++) {
      const a = gates[i],
        c = a.green ? "33,255,127" : "255,25,40";
      const dz = a.z - vehicle.z;
      if (dz < 3) continue;
      flare(worldFocus(a.z, a.x, 1.2), c, 1.7, 0.43);
      flare(worldFocus(a.z, a.x, 0.06), c, 0.33, 0.72, 4.8);
    }
    if (fly > 0.035) {
      const r = rng(24);
      for (let i = 0; i < 38; i++) {
        let angle = r() * TAU,
          g = (r() + t * (0.75 + r())) % 1,
          d = 0.37 + 0.34 * g * r(),
          x = W * cos(angle),
          y = H * sin(angle);
        line(
          fc,
          "rgba(" + (vehicle.maxx ? "103,254,157" : "140,215,255") + "," + 0.38 * fly * g + ")",
          1 + r() * 1.6,
          W * 0.5 + x * d,
          H * 0.405 + y * d,
          W * 0.5 + x * (d + 0.085 * fly),
          H * 0.405 + y * (d + 0.085 * fly),
        );
      }
    }
  }
  fc.restore();
  if (stage === "racing" && runningTime > .6) guideCandle(gates[vehicle.runningGate]);
  raceEffects(fc);
}

// Show the game effect separately from the historical score chart.
function guideCandle(gate) {
  if (!gate) return;
  const ahead = gate.z - vehicle.z;
  if (ahead < 14 || ahead > 157) return;
  const projected = ndc(worldFocus(gate.z, gate.x, 2.45));
  if (!projected) return;
  const [x,y] = projected;
  if (x < 0 || x > W || y < 0 || y > H * .8) return;
  const size = clamp(Math.min(W / 72, H / 51), 11, 19);
  const tint = gate.green ? "#72ffcb" : "#ff9d9e";
  const label = gate.green ? (vehicle.combo === 2 ? "TAKE  SURGE" : "TAKE  +32 BOOST") : "AVOID  −22 BOOST";
  fc.save();
  fc.font = "500 " + size + "px 'DM Mono', monospace";
  fc.textAlign = "center";
  fc.textBaseline = "middle";
  const w = fc.measureText(label).width * .5 + 10;
  const h = size * 1.95;
  const px = clamp(x,w+6,W-w-6), py = y - h - 17;
  fc.globalAlpha = Math.min(1,(ahead-14)/9,(157-ahead)/18);
  fc.fillStyle = "#050915ee";
  fc.fillRect(px-w,py,w*2,h);
  fc.fillStyle = tint;
  fc.fillRect(px-w,py+h,w*2,2);
  fc.fillText(label,px,py+h*.5);
  poly(fc,tint,x-4,y-10,x+4,y-10,x,y-5);
  fc.restore();
}
function seedPulse(t, f) {
  return 0.55 + 0.45 * sin(t * 48 + f * 237);
}
function raceEffects(c) {
  if (menuScene) return;
  runFX = runFX.filter((a) => runningTime - a.time < 0.61);
  for (const event of runFX) {
    const f = (runningTime - event.time) / 0.61,
      R = rng(657),
      col = event.green ? "52,255,162" : "255,39,72";
    c.save();
    c.globalCompositeOperation = "lighter";
    for (let i = 0; i < 38; i++) {
      let a = TAU * R(),
        d = 0.09 + f * (0.19 + R() * 0.34),
        x = W * (0.5 + cos(a) * d),
        y = H * (0.57 + sin(a) * d);
      line(c, "rgba(" + col + "," + (1 - f) + ")", 1 + R() * 3, x, y, x + cos(a) * 9, y + sin(a) * 11);
    }
    c.restore();
  }
  if (vehicle.maxx > 0 || runFX.length) {
    let a = runFX[runFX.length - 1],
      col = vehicle.maxx || a.green ? "39,251,183" : "255,20,62";
    let g = c.createRadialGradient(W / 2, H / 2, H * 0.26, W / 2, H / 2, Math.hypot(W, H) * 0.5);
    g.addColorStop(0, "rgba(" + col + ",0)");
    g.addColorStop(
      1,
      "rgba(" + col + "," + (vehicle.maxx ? 0.48 : 0.35 * (1 - (runningTime - a.time) / 0.61)) + ")",
    );
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  }
}

function swapCam() {
  if (!renderer) return;
  cameraMode = (cameraMode + 1) % 3;
  tell(["Chase", "Wide", "Bumper"][cameraMode], 0.8);
  save("camera", cameraMode);
}
function introDraw() {
  const val = load("camera");
  if ([0, 1, 2].includes(val)) cameraMode = val;
  $("rotate").hidden = $("camera").hidden = $("explore").hidden = !renderer;
  $("selectLabel").hidden = renderer;
  $("camera").innerHTML = icon('<path d="M2 7h5l2-3h6l2 3h5v13H2z"/><circle cx="12" cy="13" r="4"/>');
  $("camera").onclick = swapCam;
  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyC" && !e.repeat && !e.metaKey && !e.ctrlKey && stage === "racing") swapCam();
  });
  const h = $("home");
  h.addEventListener("pointerdown", (e) => {
    if (!renderer || !e.target.closest("#showroom") || e.target.closest("button, a") || !e.isPrimary) return;
    h.setPointerCapture(e.pointerId);
    ui3.drag = { id: e.pointerId, x: e.clientX, a: yawOffset };
  });
  h.onpointermove = (e) => {
    if (!ui3.drag || ui3.drag.id !== e.pointerId) return;
    yawOffset = clamp(ui3.drag.a + ((e.clientX - ui3.drag.x) * 3.65) / W, -2.12, 1.91);
    scene();
  };
  h.onlostpointercapture = () => (ui3.drag = null);
  if (!renderer || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const ends = performance.now() + 4200;
  function animate(t) {
    if (t > ends) return;
    if (!document.hidden && stage === "home" && renderer && !ui3.drag && t - ui3.lastTime > 83) {
      ui3.lastTime = t;
      scene();
    }
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);
}
function classicLights() {
  fc.clearRect(0, 0, W, H);
  if (menuScene) return;
  for (let i = vehicle.runningGate; i < gates.length && gates[i].z < vehicle.z + 175; i++) {
    const a = gates[i],
      p = project(a.z),
      x = p.x + (a.x * F) / p.d,
      h = F / p.d;
    if (p.d < 6) continue;
    const y = p.y - h * 1.38,
      c = a.green ? "#3bffb0" : "#ff4669";
    line(fc, c, h * 0.12, x, y - h, x, y + h);
    fc.fillStyle = c;
    fc.fillRect(x - h * 0.44, y - h * 0.64, h * 0.88, h * 1.28);
    line(fc, "#122034", h * 0.12, x - h * 0.29, y, x + h * 0.29, y);
    if (a.green) line(fc, "#122034", h * 0.12, x, y - h * 0.29, x, y + h * 0.29);
  }
  raceEffects(fc);
}

let localPaint;
const online = createOnline({
  course: () => course.stock,
  road: () => circuit,
  paint: () => paintNo,
  save, load, initAudio, colors, difficulty,
  panel() {
    cancelAnimationFrame(frameId);
    clearInputs();
    bindScreen("online");
  },
  grid(stock) {
    trial = false;
    setTrack(tracks.findIndex((t) => t.stock === stock));
    prepareRace();
  },
  start(stock, paint) {
    localPaint = paintNo;
    if (stock !== course.stock) setTrack(tracks.findIndex((t) => t.stock === stock));
    paintNo = paint;
    startRace();
  },
  garage() {
    if (localPaint !== undefined) paintNo = localPaint;
    localPaint = undefined;
    backHome();
  },
});

const fx = $("effects"),
  fc = fx.getContext("2d");
graphicsInit();
const prefs = load("settings");
if (
  Array.isArray(prefs) &&
  Number.isInteger(prefs[0]) &&
  tracks[prefs[0]] &&
  Number.isInteger(prefs[1]) &&
  colors[prefs[1]]
) {
  trackNo = prefs[0];
  paintNo = prefs[1];
  trial = prefs[2] === true;
}
// Retain the first valid referral when someone opens a shared race link.
const params = new URLSearchParams(location.search);
const referral = params.get("ref");
try {
  if (/^0x[\da-f]{40}$/i.test(referral) && !localStorage.getItem("tickertribes:ref")) {
    localStorage.setItem("tickertribes:ref", referral);
  }
} catch {
  // Storage may be disabled inside a web view.
}

// Army links take priority over a previous visit. Only accept one of the compiled courses.
const requestedArmy = params.get("army")?.toUpperCase();
const requestedTrack = tracks.findIndex((t) => t.stock === requestedArmy);
if (requestedTrack !== -1) trackNo = requestedTrack;
if (params.has("relay")) {
  trackNo = 0;
  trial = true;
  paintNo = 3;
}

const expand = $("fullscreen");
if (document.fullscreenEnabled) {
  const syncFullscreen = () => {
    const active = !!document.fullscreenElement;
    expand.title = active ? "Exit fullscreen" : "Enter fullscreen";
    expand.setAttribute("aria-label", expand.title);
    expand.innerHTML = icon(active
      ? '<path d="M9 3v6H3m12-6v6h6M9 21v-6H3m12 6v-6h6"/>'
      : '<path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/>');
  };
  syncFullscreen();
  expand.hidden = false;
  document.addEventListener("fullscreenchange", syncFullscreen);
  expand.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      // A host app can disallow fullscreen even when the browser supports it.
      expand.hidden = true;
    }
  };
}
lettering();
prepareGarage();
soundIcon();
setTrack(trackNo);
introDraw();
if (!params.has("relay")) online.init();
else {
  bindScreen("relay");
  $("progress").innerHTML = "<span></span><b></b>";
  $("sheet").classList.add("relay-panel", "net-panel");
  game.classList.add("relay-mode");
  record = null;
  scene();
  import("./relay.js").then(({ openRelay }) => openRelay(params, {
    controls, feedback, tell,
    onPause(fn) { pauseRelay = fn; },
    ready() {
      clearInputs();
      resetMarket();
      initAudio();
      messageUntil = 0;
      drawnPlace = "";
      game.focus({ preventScroll: true });
    },
    beep(n) { tone(n ? 412 : 854, n ? 410 : 870, 0.22, 0.22, "triangle"); },
    panel() {
      clearInputs();
      bindScreen("relay");
      $("overlay").hidden = false;
    },
    render(car, seconds, screen, count, hint) {
      now = performance.now() / 1000;
      if (seconds < runningTime || (screen === "relay" || screen === "count") && stage !== screen) {
        shake = 0;
        resetMarket();
      } else {
        const dt = seconds - runningTime;
        followCar(car, dt);
        shake = Math.max(0, shake - 2.1 * dt);
      }
      if (stage === "racing") slowFrames = clamp(slowFrames + (now - last / 1000 > .033 ? 1 : -.45), 0, 55);
      last = now * 1000;
      vehicle = car;
      runningTime = seconds;
      if (stage !== screen) bindScreen(screen);
      showHud();
      $("callout").textContent = count;
      if (runningTime >= messageUntil || screen !== "racing") $("notice").textContent = hint;
      $("tag").textContent = "Relay";
      if (hour === 42) $("points").textContent = "−20 → +20 PTS";
      scene();
      motor();
    },
  })).catch(() => {
    $("overlay").hidden = false;
    $("sheet").innerHTML = '<h2>Relay unavailable</h2><a href="/race">Return to the garage</a>';
  });
}
