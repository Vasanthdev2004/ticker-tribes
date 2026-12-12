import { HZ, tracks, buildTrack, read, roadW, step, padLane, newCar, drive, mask, finishTime } from "./engine.js";
import { createOnline } from "./online.js";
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
  menuScene = stage === "home" || stage === "help" || stage === "ghosts";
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
function atStart() {
  vehicle = newCar();
  const paints = colors.map((_, i) => i).filter((i) => i !== paintNo);
  rivals = online.active ? online.rivals : trial
    ? []
    : Array.from({ length: 5 }, (_, i) => ({
        x: [-3.65, 3.65, -2, 2.45, -0.7][i],
        z: [12, 15, 25, 29, 40][i],
        speed: 0,
        paint: paints[i],
        seed: i,
        passed: false,
        brake: false,
      }));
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
  const v = vehicle,
    oldZ = v.z;
  const bits = mask(controls);
  if (online.active) online.input(bits);
  const drafting = !online.active && rivals.some((r) =>
    r.z - v.z > 4.5 && r.z - v.z < 31 && Math.abs(r.x - v.x) < 1.9);
  drive(vehicle, circuit, bits, drafting, feedback);
  followCar(v, dt);
  if (!online.active) for (let r of rivals) {
    const prev = r.z,
      ahead = read(curves, r.z + 37),
      i = r.seed;
    let lane = clamp(
      [-3.62, 3.65, -2, 2.45, -0.7][i] + sin(r.z / 124 + i * 4) * 1.2 + ahead * 415,
      -5,
      5,
    );
    let target = course.pace + (i - 2) * 1.34 + sin(r.z / 141 + i * 2) * 1.7 - Math.abs(ahead) * 1590;
    for (let o of rivals)
      if (o !== r && o.z - r.z > 0 && o.z - r.z < 14 && Math.abs(o.x - r.x) < 2.55) {
        lane = clamp(lane + (r.x >= o.x ? 2.8 : -2.8), -5, 5);
        target = Math.min(target, o.speed - 2);
      }
    if (Math.abs(r.z - v.z) < 5 && Math.abs(r.x - v.x) < 2.46)
      lane = clamp(lane + (r.x > v.x ? 2.8 : -2.8), -5, 5);
    r.x += clamp(lane - r.x, -1.8, 1.8) * dt;
    r.brake = r.speed > target + 1.2;
    r.speed += clamp(target - r.speed, -8, 9.4 + i * 0.36) * dt;
    r.z += r.speed * dt;
    const side = Math.abs(r.x - v.x),
      dz = r.z - v.z;
    if (Math.abs(dz) < 4.15 && side < 1.96 && v.bump <= 0) {
      const dir = Math.sign(v.x - r.x) || 1;
      if (dz >= 1.45 && v.speed > r.speed) {
        v.speed = Math.max(6, r.speed * 0.81);
        v.lock = 0.52;
        v.vx = dir * 5.3;
      } else {
        v.vx += dir * 3.5;
        v.speed *= 0.95;
      }
      r.x = clamp(r.x - dir * 0.68, -5.55, 5.55);
      shake = 0.64;
      v.bump = 0.54;
      tone(102, 29, 0.17, 0.2, "triangle");
      tell("Contact", 0.45);
    }
    if (prev >= oldZ && r.z < v.z && !r.passed) {
      r.passed = true;
      const clean = side < 3.12 && v.bump <= 0;
      v.energy = Math.min(100, v.energy + (clean ? 28 : 12));
      tone(501, 853, 0.18, 0.15);
      tell(clean ? "Close pass  +28" : "Pass  +12");
    }
  }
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

function bindScreen(name) {
  stage = name;
  $("home").hidden = name !== "home";
  $("hud").hidden = !["count", "racing", "finish"].includes(name);
  $("overlay").hidden = !["help", "paused", "results", "ghosts", "online"].includes(name);
  if (!$("overlay").hidden) {
    $("sheet").scrollTop = 0;
    $("sheet").setAttribute("aria-label", {
      help: "How to play", paused: "Race paused", results: "Race results", ghosts: "Rival ghosts", online: "Multiplayer",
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
function startRace() {
  cancelAnimationFrame(frameId);
  initAudio();
  atStart();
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
function results() {
  if (online.active) return online.results();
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
    (trial ? "Time trial" : "Grid race") +
    "</div><h2>" +
    title +
    "</h2>" +
    '<div class="row"><span>Green candles / Maxxing</span><b class="mono highlight">' +
    vehicle.caught +
    " collected · " +
    vehicle.maxxes +
    " surges</b></div>" +
    '<div class="row"><span>Finish time</span><b class="mono">' +
    stamp(time) +
    "</b></div>" +
    '<div class="row"><span>Personal best</span><b class="mono highlight">' +
    stamp(record.time) +
    "</b></div>" +
    '<div class="row"><span>' +
    (previous ? "Previous best" : "Session") +
    "</span><b>" +
    change +
    "</b></div>" +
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
    (trial && validGhost(record, course)
      ? '<button class="secondary" id="saveGhost">Save best</button>'
      : '<button class="secondary" id="nextTrack">Next track</button>') +
    '<button class="secondary" id="homeBtn">Garage</button></div>' +
    `<p><a href="/army/${course.stock}">Explore ${course.stock} Army</a> &nbsp; · &nbsp; <a href="/war">War Room</a></p>`;
  $("retry").onclick = startRace;
  $("homeBtn").onclick = backHome;
  if ($("saveGhost")) $("saveGhost").onclick = downloadGhost;
  if ($("nextTrack"))
    $("nextTrack").onclick = () => {
      backHome();
      setTrack(trackNo + 1);
    };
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
$("help").onclick = howTo;
$("sound").onclick = toggleAudio;
$("prev").onclick = () => setTrack(trackNo - 1);
$("next").onclick = () => setTrack(trackNo + 1);
$("gridMode").onclick = () => { if (trial) switchMode(); };
$("trialMode").onclick = () => { if (!trial) switchMode(); };
$("start").onclick = startRace;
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
  if (e.target.tagName === "INPUT" && code !== "Escape") return;
  if (code === "Escape" || code === "KeyP") {
    if (e.repeat) return;
    if (stage === "online") online.exit();
    else if (stage === "help" || stage === "ghosts" || stage === "results") backHome();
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
      startRace();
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
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  unit = (a) => vmul(a, 1 / (Math.hypot(...a) || 1));
const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1],
  O = [0, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1],
  X = [1, 0, 0];
const hexCache = new Map();
function rgb(h) {
  if (Array.isArray(h)) return h;
  if (hexCache.has(h)) return hexCache.get(h);
  const a = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  hexCache.set(h, a);
  return a;
}
const norm3 = (a, b, d) => unit(cross(sub(b, a), sub(d, a)));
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
function trackAt(z, x = 0, y = 0) {
  const a = read(headings, z),
    p = centerLine(z);
  return [p[0] + x * cos(a), p[1] + y, p[2] - x * sin(a)];
}
function gridColor() {
  return ["#76ffbb", "#ffba46", "#62cfff"][trackNo];
}
let gl,
  program,
  skyProgram,
  trackAtlas,
  skyVa,
  body3,
  lowCar,
  shadow3,
  candles3,
  roadBlocks = [],
  screen3,
  renderer = false,
  buildError;
let scratch = new Float32Array(370000);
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
class Mesh {
  constructor() {
    this.n = 0;
    this.count = 0;
  }
  vert(p, n, c, tag, u = 0, v = 0) {
    let i = this.n;
    if (i + 12 > scratch.length) {
      let more = new Float32Array(scratch.length * 2);
      more.set(scratch);
      scratch = more;
    }
    scratch[i++] = p[0];
    scratch[i++] = p[1];
    scratch[i++] = p[2];
    scratch[i++] = n[0];
    scratch[i++] = n[1];
    scratch[i++] = n[2];
    scratch[i++] = c[0];
    scratch[i++] = c[1];
    scratch[i++] = c[2];
    scratch[i++] = tag;
    scratch[i++] = u;
    scratch[i++] = v;
    this.n = i;
  }
  tri(a, b, d, h, t = 0) {
    let n = norm3(a, b, d),
      color = rgb(h);
    this.vert(a, n, color, t);
    this.vert(b, n, color, t);
    this.vert(d, n, color, t);
  }
  quad(a, b, c, d, h, t = 0, uv) {
    let n = norm3(a, b, d),
      k = rgb(h);
    const [u, v, s, q] = uv || [0, 0, 1, 1];
    this.vert(a, n, k, t, u, v);
    this.vert(b, n, k, t, s, v);
    this.vert(c, n, k, t, s, q);
    this.vert(a, n, k, t, u, v);
    this.vert(c, n, k, t, s, q);
    this.vert(d, n, k, t, u, q);
  }
  cube(mid, r, u, f, color, t = 0) {
    let a = vadd(mid, f),
      b = sub(mid, f);
    let p = [
      sub(sub(a, r), u),
      sub(vadd(a, r), u),
      vadd(vadd(a, r), u),
      vadd(sub(a, r), u),
      sub(sub(b, r), u),
      sub(vadd(b, r), u),
      vadd(vadd(b, r), u),
      vadd(sub(b, r), u),
    ];
    this.quad(p[0], p[1], p[2], p[3], color, t);
    this.quad(p[7], p[6], p[5], p[4], color, t);
    for (let i = 0; i < 4; i++) {
      let j = (i + 1) & 3;
      this.quad(p[i], p[j], p[j + 4], p[i + 4], color, t);
    }
  }
  box(x, y, z, w, h, l, color, t = 0) {
    this.cube([x, y, z], [w / 2, 0, 0], [0, h / 2, 0], [0, 0, l / 2], color, t);
  }
  beam(a, b, w, h, c, t = 0) {
    const f = vmul(sub(b, a), 0.5),
      mid = vmul(vadd(b, a), 0.5);
    const r = unit(cross(Math.abs(unit(f)[1]) > 0.98 ? Z : Y, f));
    this.cube(mid, vmul(r, w * 0.5), vmul(unit(cross(f, r)), h * 0.5), f, c, t);
  }
  upload() {
    this.count = this.n / 12;
    this.buf = gl.createBuffer();
    this.va = gl.createVertexArray();
    gl.bindVertexArray(this.va);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, scratch.subarray(0, this.n), gl.STATIC_DRAW);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 48, i * 12);
    }
    return this;
  }
  destroy() {
    gl.deleteVertexArray(this.va);
    gl.deleteBuffer(this.buf);
  }
  draw(m = ID, p = O) {
    let u = program.u;
    gl.uniformMatrix3fv(u.model, false, m);
    gl.uniform3fv(u.offset, p);
    gl.bindVertexArray(this.va);
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
  }
}

const meshVS =
    "#version 300 es\nprecision highp float;\nlayout(location=0) in vec3 pt;\nlayout(location=1) in vec3 normal;\nlayout(location=2) in vec3 albedo;\nlayout(location=3) in vec3 style;\nuniform mat3 view,model;\nuniform vec3 eye,offset;\nuniform vec4 lens;\nuniform float spin;\nout vec3 world, n, col;\nout vec2 uv;\nflat out int tag;\nout vec3 local;\nvoid main(){\n  vec3 p=pt;vec3 m=normal;\n  tag=int(style.x+0.5); uv=style.yz; local=pt;\n  if(tag==7||tag==9){\n    float z=p.z<0.?-1.42:1.40;\n    mat2 rot=mat2(cos(spin),sin(spin),-sin(spin),cos(spin));\n    p.yz=rot*(p.yz-vec2(.349,z))+vec2(.349,z);m.yz=rot*m.yz;\n  }\n  world=model*p+offset;\n  n=model*m;col=albedo;\n  vec3 d=view*(world-eye);\n  gl_Position=vec4(d.x*lens.x+d.z*lens.z,d.y*lens.y+d.z*lens.w,d.z*1.00064-.3201,d.z);\n}",
  meshFS =
    "#version 300 es\nprecision highp float;\nin vec3 world,n,col,local;\nin vec2 uv;\nflat in int tag;\nuniform sampler2D sheet;\nuniform vec3 eye,paint,sun,mist,upSky;\nuniform float night,clockT,gas,brake,ghost;\nuniform int mapId;\nout vec4 color;\nfloat hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}\nfloat spec(float v,float p){return pow(max(v,0.),p);}\nvoid main(){\n  vec3 N=normalize(n),V=normalize(eye-world);\n  if(dot(N,V)<0.)N=-N;\n  vec3 R=reflect(-V,N);\n  float D=length(world-eye),nd=clamp(dot(N,V),0.,1.);\n  float fres=pow(1.-nd,3.);\n  float occl=.56+.26*max(N.y,0.)+.22*max(dot(N,sun),0.)+.08*N.x;\n  vec3 light=mix(vec3(1.,.967,.95),vec3(.77,.82,1.),night);\n  vec3 c=col*occl*light;\n  float a=1.;\n  if(tag==1||tag==2||tag==7){\n    vec3 env=mix(mist,upSky,smoothstep(-.02,.65,R.y));\n    float band=1.-smoothstep(.0,.12,abs(R.y-.07));\n    vec3 base=tag==1?paint*col:col;\n    float sheen=spec(dot(R,sun),42.);\n    vec3 refl=mix(vec3(.065,.078,.12),env,smoothstep(-.14,.1,R.y));\n    refl+=vec3(1.,.86,.58)*sheen*(1.-night*.6);\n    refl+=vec3(.7,.93,1.)*band*.45;\n    float rim=spec(dot(R,normalize(vec3(-.65,.35,-.5))),55.);\n    if(tag==2){\n      c=mix(vec3(.019,.047,.09),refl,.24+.72*fres)+rim*.42;\n      c*=.82+.18*smoothstep(.55,1.21,local.y);\n    }else{\n      c=base*(.67+.29*max(N.y,0.)+.39*max(dot(N,sun),0.)+.045*N.x);\n      c+=refl*(.07+.42*fres+.17*band)+vec3(.85,.97,1.)*rim*.85;\n      c+=vec3(1.,.83,.57)*spec(dot(R,sun),150.)*1.5;\n      c+=vec3(.13,.19,.28)*pow(abs(dot(R,normalize(vec3(.3,1.,.45)))),6.);\n      c*=.76+.24*smoothstep(.1,.63,local.y);\n      if(tag==1){\n       c+=vec3(.2,.25,.35)*smoothstep(.63,.92,local.y)*(.25+.75*fres);\n       c+=vec3(.21,.24,.31)*spec(dot(R,normalize(vec3(-.61,.34,.68))),26.);\n      }\n    }\n    if(tag==7)c+=refl*.33;\n  }else if(tag==3)c=col;\n  else if(tag==4){\n    float u=abs(N.x)>.5?world.z:world.x;\n    vec2 grid=vec2(u*.64,world.y*.55);\n    vec2 f=fract(grid);\n    float r=hash(floor(grid));\n    float mask=step(.19,f.x)*step(.17,f.y)*step(f.y,.81);\n    vec3 window=mix(vec3(1.,.6,.23),vec3(.35,.85,1.),step(.45,hash(vec2(floor(world.x/15.),25.))));\n    c=mix(col*occl,mix(mist,upSky,clamp(world.y*.013,0.,1.)),.09+.14*fres);\n    c+=mask*(step(.66-night*.19,r)*(.21+.54*night)*window+.045);\n  }else if(tag==5){\n    float road=abs(uv.x);\n    float speckle=hash(floor(uv*43.))-.5;\n    float rubber=(1.-smoothstep(.22,.42,abs(mod(road+2.2,4.4)-1.26)));\n    c=col*(.95-rubber*.11)+speckle*.04*(1.-smoothstep(2.,80.,D));\n    float sky=spec(dot(R,sun),20.);\n    c+=mist*(.12*fres+.16*sky);\n    c+=vec3(.95,.69,.33)*.08*sky;\n    c+=vec3(.02,.44,.42)*(.18+.23*night)*exp(-abs(road-6.6)*1.7);\n    c+=.015*sin(uv.y*1.4+speckle*2.);\n  }else if(tag==6){\n    vec4 v=texture(sheet,uv,-.6);\n    if(v.a<.4)discard;\n    c=v.rgb;\n  }else if(tag==8)c=col*(1.+brake*.9);\n  else if(tag==9)c=col*occl;\n  else if(tag==10)c=col*(1.+.16*sin(clockT*4.+world.y*2.));\n  else if(tag==11){\n    float window=1.-smoothstep(.72,1.,max(abs(local.x)*.68,abs(local.z)*.345));\n    c=vec3(.003,.006,.015);a=.84*window;\n  }else if(tag==12){\n    float r=length(uv);\n    a=pow(max(0.,1.-r),2.)*.95;\n    c=col;\n  }else if(tag==13){\n    float t=sin(world.z*.5+world.x+clockT*.42)+.3*sin(world.z*3.-world.x*2.5-clockT);\n    c=mix(col,mist,.36*fres)+vec3(.6,.3,.09)*spec(dot(sun,R),19.)*(.58+.36*t);\n    c+=t*.013;\n  }else if(tag==14){\n    c=col*(.89+.11*cos(uv.y*120.));\n  }else if(tag==15){\n    c=col*(.12+gas*1.55);\n  }\n  float fog=1.-exp(-.0041*max(0.,D-9.));\n  fog=mix(fog,1.,smoothstep(218.,383.,D));\n  if(tag==12||tag==11)a*=1.-fog;\n  else c=mix(c,mist,fog);\n  if(ghost>.5){if(mod(gl_FragCoord.x+gl_FragCoord.y,3.)<1.)discard;c=mix(c,vec3(.36,.96,1.),.52);a=.58;}\n  color=vec4(c,a);\n}",
  skyFS =
    "#version 300 es\nprecision highp float;\nin vec2 xy;\nout vec4 color;\nuniform mat3 view;\nuniform vec4 lens;\nuniform vec3 sun,mist,upSky;\nuniform float night,clockT;\nuniform int mapId;\nfloat hash(vec2 p){return fract(sin(dot(p,vec2(77.1,331.7)))*31771.435);}\nfloat noise(vec2 q){\n vec2 p=floor(q),f=fract(q);f=f*f*(3.-2.*f);\n return mix(mix(hash(p),hash(p+vec2(1,0)),f.x),mix(hash(p+vec2(0,1)),hash(p+vec2(1,1)),f.x),f.y);\n}\nvoid main(){\n vec3 r=normalize(transpose(view)*vec3((xy-lens.zw)/lens.xy,1.));\n float u=atan(r.x,r.z),h=r.y;\n vec3 horizon=mix(mist,vec3(1.,.61,.35),.58*(1.-night)*float(mapId!=1));\n vec3 c=mix(horizon,upSky,smoothstep(.04,.48,h));\n c+=vec3(.05,.01,.04)*exp(-abs(h-.23)*16.);\n float rad=distance(r,sun);\n vec3 sunlight=mix(vec3(1.,.54,.18),vec3(.4,.72,1.),night);\n c+=sunlight*(.42*exp(-rad*5.)+.27*exp(-rad*14.));\n vec2 p=vec2(u*3.+clockT*.003,h*36.);\n float wisps=noise(p)+.48*noise(p*2.8)+.16*noise(p*6.2);\n c+=mix(vec3(1.,.82,.65),vec3(.53,.42,.96),night)*.26*smoothstep(1.,1.46,wisps);\n float s=mix(.078,.043,night);\n c=mix(c,mix(vec3(1.,.99,.75),vec3(.88,.98,1.),night),1.-smoothstep(s-.002,s,rad));\n if(night>.1)c+=vec3(.65)*step(.9985,hash(floor(vec2(u,h)*430.)))*smoothstep(.1,.5,h);\n for(int i=0;i<3;i++){\n   float k=float(i);\n   float m=.02+.11*noise(vec2(u*3.,k*23.))+.031*noise(vec2(u*21.,k*5.))-.024*k;\n   if(h<m)c=mix(mist,upSky,.32+k*.16)*(.88-.09*k);\n }\n c+=.014*(hash(gl_FragCoord.xy)-.5);\n color=vec4(c,1.);\n}";
function rectUV(i, flip = false) {
  let l = i === 4 ? 0.41 : i === 3 ? 0.26 : 0.003;
  return [flip ? 1 - l : l, (i * 128 + 2) / 1024, flip ? l : 1 - l, (i * 128 + 126) / 1024];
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
      c.fillText(label, 512, 66, i === 4 ? 153 : 456);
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
function palm3(m, p, h, R) {
  const trunk = "#332434",
    x = p[0],
    y = p[1],
    z = p[2],
    bend = R() * 1.2 - 0.6;
  let t = vadd(p, [bend, h, 0]);
  m.beam(p, vadd(p, [0, h * 0.48, 0]), 0.31, 0.31, trunk);
  m.beam(vadd(p, [0, h * 0.47, 0]), t, 0.23, 0.235, trunk);
  for (let i = 0; i < 12; i++) {
    let angle = i * 2.4,
      rad = h * (0.23 + R() * 0.19),
      raise = (i % 3) * 0.66 + 0.74;
    const side = [cos(angle), 0, -sin(angle)],
      walk = [sin(angle), 0, cos(angle)];
    const at = (f) => vadd(t, vadd(vmul(walk, f * rad), [0, raise * sin(f * 2.48) - f * f * 1.86, 0]));
    let leaf = i % 2 ? "#103334" : "#1a4642";
    for (let j = 0; j < 5; j++) {
      let k = j * 0.2,
        a = at(k),
        b = at(k + 0.235),
        w = Math.sin((k + 0.1) * Math.PI) * rad * 0.14;
      for (let s of [-1, 1])
        m.tri(a, b, vadd(at(k + 0.227), vadd(vmul(side, w * s), [0, -0.17 - R() * 0.129, 0])), leaf);
    }
  }
}
function tower(m, p, w, h, d, r) {
  const [x, y, z] = p;
  const col = trackNo === 2 ? ["#161b36", "#15223c", "#252244"] : ["#43506a", "#544766", "#34425d"];
  const t = col[Math.floor(r() * 3)];
  m.box(x, y + h / 2, z, w, h, d, t, 4);
  if (h > 37) {
    m.box(x, y + h + 0.82, z, w * 0.67, 1.64, d * 0.8, t);
    m.box(x, y + h + 3, z, 0.15, 6, 0.15, "#39425d");
    m.box(x, y + h + 6, z, 0.32, 0.31, 0.32, "#ff445a", 3);
  }
  let c = trackNo === 2 ? ["#11eff6", "#f72e83", "#7593ff"] : ["#ffbd6b", "#fac775", "#4ffaf7"];
  if (r() < 0.6)
    m.box(x - w * 0.443, y + h * 0.54, z - d * 0.502, 0.17, h * 0.92, 0.2, c[Math.floor(r() * 3)], 3);
}
function mesa(m, p, w, h, R) {
  const t = R() * 4,
    x = p[0],
    y = p[1],
    z = p[2];
  for (let i = 0; i < 7; i++) {
    let a = t + (TAU * i) / 7,
      b = t + (TAU * (i + 1)) / 7;
    const q = (an, d, v) => [x + cos(an) * d * w, y + v * h, z + sin(an) * d * w];
    const c = ["#ee9060", "#db6d40", "#fc9560", "#9f453c", "#e97848"][i % 5];
    m.quad(q(a, 1, 0), q(b, 1, 0), q(b, 0.65, 0.47), q(a, 0.65, 0.47), c);
    m.quad(q(a, 0.65, 0.47), q(b, 0.65, 0.47), q(b, 0.48, 0.93), q(a, 0.48, 0.93), c);
    m.quad(q(a, 0.48, 0.93), q(b, 0.48, 0.93), q(b, 0.45, 1), q(a, 0.45, 1), "#efad71");
    m.tri(q(a, 0.45, 1), q(b, 0.45, 1), [x, y + h, z], "#d67145");
  }
}
function gateway(m, z, i) {
  const at = (x, y, d = 0) => trackAt(z + d, x, y);
  for (let s of [-1, 1]) {
    m.beam(at(s * 7.18, 0.1), at(s * 7.18, 7.22), 0.41, 0.54, "#182534");
    m.beam(at(s * 7, 1, -0.32), at(s * 7, 5.75, -0.32), 0.065, 0.065, gridColor(), 3);
    m.beam(at(s * 7, 4.62), at(s * 5.43, 6.32), 0.2, 0.2, "#1e2c3e");
  }
  m.beam(at(-7.65, 6.62), at(7.65, 6.62), 0.62, 2.05, "#101525");
  m.quad(
    at(-7.5, 7.57, -0.357),
    at(7.5, 7.57, -0.357),
    at(7.5, 5.69, -0.357),
    at(-7.5, 5.69, -0.357),
    "#ffffff",
    6,
    rectUV(i),
  );
  m.beam(at(-7.46, 5.66, -0.369), at(7.46, 5.66, -0.369), 0.06, 0.052, gridColor(), 3);
}

// GT body sections run back to front. The wheel openings follow the tyre arc.
function grandTourer(detail) {
  const m = new Mesh(),
    black = "#0d1320",
    carbon = "#252836",
    edge = "#586070",
    light = "#effff4",
    hi = "#ffffff",
    dim = "#c9babc",
    ruby = "#ff2538";
  const face = (c, t, ...p) => m.quad(...p, c, t),
    beam = (a, b, r, c, t = 0) => m.beam(a, b, r, r, c, t);
  const axle = [-1.42, 1.4];
  const row = [
    [-2.32, 1.025, 0.79, 0.88],
    [-2.15, 1.105, 0.83, 0.914],
    [-1.88, 1.15, 0.84, 0.947],
    [-1.73, 1.17, 0.86, 0.964],
    [-1.57, 1.18, 0.871, 0.97],
    [-1.42, 1.18, 0.88, 0.967],
    [-1.27, 1.17, 0.89, 0.954],
    [-1.11, 1.14, 0.88, 0.94],
    [-0.96, 1.1, 0.865, 0.933],
    [-0.61, 1.022, 0.824, 0.94],
    [0.72, 0.998, 0.79, 0.92],
    [0.94, 1.071, 0.806, 0.88],
    [1.1, 1.115, 0.83, 0.85],
    [1.25, 1.126, 0.856, 0.83],
    [1.4, 1.128, 0.868, 0.817],
    [1.55, 1.12, 0.86, 0.79],
    [1.72, 1.11, 0.83, 0.75],
    [1.86, 1.09, 0.79, 0.695],
    [2.12, 1.05, 0.65, 0.56],
    [2.34, 0.9, 0.48, 0.53],
  ];
  function section([z, w, y, deck], s) {
    const h = Math.min(...axle.map((v) => Math.abs(v - z)));
    let arch = h < 0.454 ? 0.348 + Math.sqrt(Math.max(0, 0.415 * 0.415 - h * h)) : 0.18;
    return [
      [s * 0.61, 0.15, z],
      [s * (w - 0.054), arch, z],
      [s * w, Math.max(arch + 0.022, y - 0.135), z],
      [s * (w - 0.032), y, z],
      [s * (w - 0.176), y + 0.045, z],
      [s * 0.67, deck, z],
      [0, deck + 0.025, z],
    ];
  }
  for (const s of [-1, 1]) {
    for (let i = 1; i < row.length; i++) {
      let a = section(row[i - 1], s),
        b = section(row[i], s);
      for (let j = 0; j < 6; j++)
        face([black, dim, hi, hi, "#e1e0eb", hi][j], j ? 1 : 0, a[j], b[j], b[j + 1], a[j + 1]);
      if (i === 1 || i === row.length - 1) {
        const h = i === 1 ? a : b;
        for (let j = 1; j < 6; j++)
          face(dim, 1, h[j], h[j + 1], [h[j + 1][0], 0.16, h[j][2]], [h[j][0], 0.16, h[j][2]]);
      }
    }
    face(
      black,
      2,
      [s * 0.966, 0.915, -1.03],
      [s * 0.72, 1.347, -0.5],
      [s * 0.696, 1.342, 0.39],
      [s * 0.887, 0.917, 1.05],
    );
    beam([s * 0.966, 0.909, -1.03], [s * 0.72, 1.347, -0.5], 0.073, hi, 1);
    beam([s * 0.705, 1.345, 0.39], [s * 0.906, 0.915, 1.068], 0.051, hi, 1);
    beam([s * 0.71, 1.352, -0.51], [s * 0.699, 1.346, 0.412], 0.043, hi, 1);
    beam([s * 0.928, 0.92, -0.46], [s * 0.72, 1.342, -0.35], 0.044, black);
    face(
      "#1b2232",
      2,
      [s * 0.965, 0.916, -1.05],
      [s * 0.716, 1.35, -0.53],
      [s * 0.668, 0.945, -1.6],
      [s * 0.94, 0.926, -1.45],
    );
    face(
      hi,
      1,
      [s * 0.729, 1.362, -0.49],
      [s * 0.97, 0.92, -1.083],
      [s * 0.957, 0.901, -1.58],
      [s * 0.68, 1.36, -0.6],
    );
    face(
      black,
      0,
      [s * 1.02, 0.287, -0.615],
      [s * 1.069, 0.768, -0.845],
      [s * 1.037, 0.709, -0.17],
      [s * 1.024, 0.54, 0.1],
    );
    face(
      "#222637",
      0,
      [s * 1.048, 0.267, -0.628],
      [s * 1.038, 0.565, -0.11],
      [s * 1.007, 0.39, 0.64],
      [s * 1.012, 0.265, 0.8],
    );
    m.box(s * 1.016, 0.16, 0.005, 0.152, 0.108, 1.91, black);
    m.box(s * 1.082, 0.204, -0.02, 0.032, 0.035, 1.8, hi, 1);
    beam([s * 0.947, 0.951, 0.72], [s * 1.166, 1.012, 0.6], 0.038, black);
    m.box(s * 1.168, 1.04, 0.589, 0.225, 0.076, 0.143, hi, 1);
    m.box(s * 1.174, 1.032, 0.512, 0.17, 0.05, 0.012, black, 2);
    // Side number, racing stripe and front running lights.
    const u = s * 1.037;
    m.quad(
      [u, 0.798, 0.59],
      [u, 0.798, 0.16],
      [u, 0.479, 0.16],
      [u, 0.479, 0.59],
      hi,
      6,
      rectUV(4, s > 0),
    );
    for (let j = 0; j < 3; j++) {
      let z = -0.66 + j * 0.125;
      face(
        j === 2 ? "#ceffdf" : "#111b2a",
        3,
        [s * 1.054, 0.785, z + 0.19],
        [s * 1.057, 0.785, z + 0.11],
        [s * 1.076, 0.29, z - 0.077],
        [s * 1.076, 0.29, z],
      );
    }
    face(
      black,
      0,
      [s * 0.586, 0.74, 1.97],
      [s * 1.03, 0.736, 1.94],
      [s * 0.98, 0.602, 2.19],
      [s * 0.48, 0.615, 2.19],
    );
    beam([s * 0.55, 0.645, 2.16], [s * 0.99, 0.696, 2.06], 0.037, light, 3);
    for (let z of axle) {
      const seg = detail ? 32 : 12;
      const p = (i, r, x) => [x * s, 0.349 + sin((i * TAU) / seg) * r, z + cos((i * TAU) / seg) * r];
      const rings = [
        [0.36, 0.783, "#101321"],
        [0.364, 1.055, "#151622"],
        [0.335, 1.098, "#20212c"],
        [0.283, 1.101, "#151723"],
        [0.267, 1.102, "#afbdc8"],
        [0.247, 1.104, "#596273"],
        [0.236, 1.067, "#171a26"],
        [0.185, 1.039, "#3e4854"],
        [0.02, 1.039, "#464b50"],
      ];
      for (let i = 0; i < seg; i++) {
        for (let j = 0; j < rings.length - 1; j++) {
          const [r, x, c] = rings[j],
            [q, y] = rings[j + 1];
          face(c, j === 3 || j === 4 ? 7 : 9, p(i, r, x), p(i + 1, r, x), p(i + 1, q, y), p(i, q, y));
        }
        if (detail && i % 2 === 0)
          face(
            "#a0a8af",
            7,
            p(i, 0.054, 1.116),
            p(i + 0.82, 0.048, 1.116),
            p(i + 1.46, 0.252, 1.106),
            p(i + 0.87, 0.252, 1.106),
          );
        m.tri(p(i, 0.062, 1.119), p(i + 1, 0.062, 1.119), p(i, 0, 1.124), "#c8d0d4", 7);
      }
      if (detail) m.box(s * 1.052, 0.357, z + 0.15, 0.035, 0.239, 0.096, "#ff5023", 3);
    }
  }

  face(
    "#dde1e7",
    1,
    [-0.716, 1.365, -0.58],
    [0.716, 1.365, -0.58],
    [0.704, 1.352, 0.416],
    [-0.704, 1.352, 0.416],
  );
  face(
    "#202a3a",
    2,
    [-0.7, 1.354, 0.42],
    [0.7, 1.354, 0.42],
    [0.89, 0.907, 1.095],
    [-0.89, 0.907, 1.095],
  );
  face(
    "#151d25",
    2,
    [-0.715, 1.351, -0.588],
    [0.715, 1.351, -0.588],
    [0.745, 0.982, -1.62],
    [-0.745, 0.982, -1.62],
  );
  for (let i = 0; i < 7; i++) {
    const y = 1.31 - i * 0.053,
      z = -0.76 - i * 0.143;
    m.box(0, y, z, 1.46, 0.033, 0.116, black);
    m.box(0, y + 0.014, z - 0.062, 1.398, 0.012, 0.008, edge);
  }
  // Rear wing, rear fascia, light blades, centre spine and split diffuser.
  for (let s of [-1, 1]) {
    m.beam([s * 0.713, 0.868, -1.915], [s * 0.704, 1.201, -2.104], 0.064, 0.104, carbon);
    face(
      black,
      0,
      [s * 1.21, 1.095, -2.29],
      [s * 1.21, 1.258, -2.305],
      [s * 1.21, 1.236, -1.91],
      [s * 1.21, 1.122, -1.947],
    );
    beam([s * 1.21, 1.253, -2.306], [s * 1.21, 1.24, -1.936], 0.018, hi, 1);
  }
  m.box(0, 1.181, -2.117, 2.403, 0.053, 0.313, black);
  m.box(0, 1.207, -2.251, 2.39, 0.036, 0.04, hi, 1);
  m.box(0, 0.61, -2.326, 2.024, 0.315, 0.029, "#141723");
  m.box(0, 0.835, -2.328, 1.92, 0.02, 0.018, hi, 1);
  m.box(0, 0.737, -2.354, 1.95, 0.023, 0.011, ruby, 8);
  m.box(0, 0.566, -2.337, 0.645, 0.174, 0.04, "#030611");
  for (let i = 0; i < 5; i++) m.box(0, 0.496 + i * 0.032, -2.364, 0.607, 0.01, 0.017, edge);
  for (let s of [-1, 1]) {
    const lamp = (v, w, h, c, t) => m.box(s * v, h, -2.36, w, 0.07, 0.028, c, t);
    lamp(0.679, 0.621, 0.662, ruby, 8);
    lamp(0.68, 0.599, 0.664, "#ff9076", 8);
    for (let j = 0; j < 4; j++)
      m.box(s * (0.458 + 0.14 * j), 0.559, -2.358, 0.102, 0.051, 0.014, "#f51430", 8);
    m.box(s * 0.82, 0.366, -2.337, 0.28, 0.025, 0.033, ruby, 3);
    m.box(s * 0.985, 0.295, -2.33, 0.086, 0.23, 0.095, carbon);
    m.box(s * 0.74, 0.222, -2.367, 0.52, 0.136, 0.117, black);
    for (let v of [0.624, 0.838]) {
      m.box(s * v, 0.236, -2.427, 0.17, 0.088, 0.086, "#777d89", 0);
      m.box(s * v, 0.24, -2.478, 0.135, 0.055, 0.018, "#080d17");
      m.box(s * v, 0.236, -2.49, 0.11, 0.04, 0.017, "#5bddff", 15);
    }
  }
  m.box(0, 0.229, -2.36, 2.077, 0.118, 0.126, black);
  for (let i = -3; i <= 3; i++) m.box(i * 0.14, 0.166, -2.393, 0.026, 0.138, 0.179, carbon);
  m.box(0, 0.378, -2.347, 0.577, 0.209, 0.036, black);
  m.quad(
    [-0.266, 0.459, -2.37],
    [0.266, 0.459, -2.37],
    [0.266, 0.3, -2.37],
    [-0.266, 0.3, -2.37],
    light,
    6,
    rectUV(3),
  );
  return m.upload();
}

function courseMesh() {
  for (let m of roadBlocks) m.destroy();
  roadBlocks = [];
  makeAtlas();
  let wayX = 0,
    wayZ = 0;
  pathZ = [];
  for (let i = 0; i < headings.length; i++) {
    centres[i] = wayX;
    pathZ.push(wayZ);
    const a = headings[i] + curves[i] * step * 0.5;
    wayX += sin(a) * step;
    wayZ += cos(a) * step;
  }
  streamBlocks(0);
}
function streamBlocks(z) {
  const first = Math.floor((z - 34) / 128) * 32;
  const next = first + 128;
  for (let b of roadBlocks) if (b.z < first * 4 || b.z > next * 4) b.destroy();
  roadBlocks = roadBlocks.filter((b) => b.z >= first * 4 && b.z <= next * 4);
  for (let start = first; start <= next; start += 32) {
    if (roadBlocks.some((m) => m.z === start * 4)) continue;
    const R = rng(978 + trackNo + start * 317),
      edge = gridColor(),
      night = trackNo === 2,
      desert = trackNo === 1;
    const clay = desert ? "#d58550" : night ? "#15182b" : "#b58769";
    let m = new Mesh();
    m.z = start * 4;
    for (let n = start; n < start + 32; n++) {
      const z = n * step,
        P = (x, y = 0, d = 0) => trackAt(z + d, x, y);
      const strip = (a, b, y, h, tag = 0) =>
        m.quad(P(a, y), P(b, y), P(b, y, 4), P(a, y, 4), h, tag, [a, z, b, z + 4]);
      strip(-7.32, 7.32, 0, night ? "#22273c" : desert ? "#514649" : "#363b49", 5);
      for (let s of [-1, 1]) {
        const side = (x, y, d = 0) => P(x * s, y, d);
        if (n % 2 === 0) strip(s * 2.14, s * 2.23, 0.009, night ? "#99bdd4" : "#e2dcd2", 3);
        strip(s * 6.22, s * 6.38, 0.014, "#dddcdc", 3);
        strip(s * 6.38, s * 7.31, 0.008, n % 2 === 0 ? "#142036" : edge, 14);
        if (!trackNo) {
          strip(s * 7.29, s * 12.4, -0.12, "#36394a");
          strip(s * 12.3, s * 230, -1.45, "#136579", 13);
          m.quad(
            side(12.32, -0.12),
            side(12.32, -1.6),
            side(12.32, -1.6, 4),
            side(12.32, -0.12, 4),
            "#343044",
          );
        } else strip(s * 7.29, s * 220, -0.2, clay);
        const fence = (x, a, b, c, t) =>
          m.quad(side(x, a), side(x, b), side(x, b, 4), side(x, a, 4), c, t);
        fence(7.22, -0.16, 0.7, "#253349", 0);
        fence(7.21, 0.48, 0.54, n % 4 === 0 ? "#fe6951" : edge, 3);
        fence(7.21, 0.65, 0.76, "#bec5cd", 0);
        strip(7.2 * s, 7.46 * s, 0.76, "#b0bdc9");
        const k = n + (s === -1 ? 4 : 0);
        if (k % 3 === 0) {
          m.beam(side(7.34, 0.67), side(7.34, 1.18), 0.1, 0.08, "#292737");
          m.beam(side(7.34, 1.18), side(7.34, 1.26), 0.13, 0.095, "#ff6642", 3);
        }
        if (k % 8 === 0) {
          let post = side(7.92, 7.4);
          m.beam(side(7.92, 0), post, 0.14, 0.14, "#1b2533");
          m.beam(post, side(5.9, 8), 0.14, 0.13, "#1b2533");
          m.beam(side(5.9, 8), side(4.8, 8), 0.27, 0.12, "#eefbff", 3);
        }
        if (k % 16 === 0 && n > 8) {
          let ix = Math.abs(Math.floor(k / 16) + s) % 4;
          const panelId = [6, 1, 2, 0][ix];
          const a = side(7.49, 2.62, 0),
            b = side(8.96, 2.62, 11.2);
          m.quad(
            a,
            b,
            vadd(b, [0, -1.68, 0]),
            vadd(a, [0, -1.68, 0]),
            "#ffffff",
            6,
            rectUV(panelId, s > 0),
          );
          m.beam(a, b, 0.064, 0.075, edge, 3);
        }
        if (n % 3 === 0 && curves[n] * s < -0.00165) {
          const point = side(7.34, 1.94);
          m.box(...point, 1.31, 1.17, 0.15, "#151725");
          for (let f of [-1, 1])
            m.beam(
              side(7.01, 1.94, -0.15),
              side(7.57, 1.94 + f * 0.42, -0.15),
              0.17,
              0.19,
              "#ffeb62",
              3,
            );
        }
        if (trackNo === 0 && k % 6 === 0) palm3(m, side(9.6 + R() * 2.4, -0.22), 6 + R() * 6, R);
        if (desert) {
          if (k % 5 === 0) mesa(m, side(23 + R() * 22, -5), 10 + R() * 7, 7 + R() * 21, R);
          if (k % 7 === 0) {
            let h = 2 + R() * 3;
            m.beam(side(10, 0), side(10, h), 0.45, 0.44, "#16634d");
            m.beam(side(10, h * 0.51), side(10.84, h * 0.6), 0.32, 0.3, "#265549");
            m.beam(side(10.84, h * 0.6), side(10.84, h * 0.86), 0.3, 0.3, "#265549");
          }
        }
        if (k % 6 === 0 && !desert && (z > 94 || s < 0)) {
          let x = night ? 24 : 55;
          if (night || s > 0)
            tower(
              m,
              side(x + R() * 33, -5),
              9 + R() * 12,
              (night ? 23 : 9) + R() * (night ? 76 : 31),
              11 + R() * 10,
              R,
            );
        }
        if (k % 11 === 0 && n > 0) {
          // Actual army-score bars form a lit candlestick sculpture beside the road.
          for (let i = 0; i < 8; i++) {
            let j = clamp(Math.round(z / course.step) + i, 1, 51),
              gain = course.a[j] - course.a[j - 1];
            let y = 4 + Math.min(5, Math.abs(gain) * 0.27) + sin(j * 0.89) * 1.35;
            let tint = gain >= 0 ? "#27f3b2" : "#ff365d",
              h = 1.1 + Math.min(5, Math.abs(gain) * 0.35);
            let a = side(12, y - h * 0.5, i * 1.47),
              b = side(12, y + h * 0.5, i * 1.47);
            m.beam(a, b, 0.58, 0.64, tint, 10);
            m.beam(vadd(a, [0, -0.92, 0]), vadd(b, [0, 1.02, 0]), 0.092, 0.09, tint, 3);
          }
        }
      }
      if (n === 12) gateway(m, z, 0);
      else if (n > 18 && n % 83 === 0 && z < roadEnd - 126)
        gateway(m, z, [1, 7, 2, 6][Math.floor(n / 83) % 4]);
      if (z === roadEnd) gateway(m, z, 5);
      if (z === roadEnd || z === 8) {
        for (let i = 0; i < 24; i++)
          for (let j = 0; j < 3; j++) {
            let a = (i - 12) * 0.52,
              b = a + 0.52;
            m.quad(
              P(a, 0.021, j * 0.48),
              P(b, 0.021, j * 0.48),
              P(b, 0.021, (j + 1) * 0.48),
              P(a, 0.021, (j + 1) * 0.48),
              (i + j) % 2 ? "#fafcf7" : "#0c131f",
              3,
            );
          }
      }
      if (n % 48 === 26 && z < roadEnd - 65) {
        let x = padLane(n) * roadW;
        for (let j = 0; j < 3; j++)
          for (let s of [-1, 1]) {
            let o = j * 1.2;
            m.quad(
              P(x + s * 1.49, 0.032, o),
              P(x, 0.032, 0.65 + o),
              P(x, 0.032, 1.12 + o),
              P(x + s * 1.49, 0.032, 0.47 + o),
              "#62ffbb",
              3,
            );
          }
      }
    }
    if (start === 0 && !desert) {
      // A distant pier plots the whole weekend as a physical candlestick chart.
      for (let i = 1; i < course.a.length; i++) {
        const a = course.a,
          lo = Math.min(...a),
          hi = Math.max(...a),
          x = 48;
        let y = 4 + ((a[i] - lo) / (hi - lo)) * 8,
          prev = 4 + ((a[i - 1] - lo) / (hi - lo)) * 8;
        const color = y >= prev ? "#2cffba" : "#ff3355",
          z = 87 - i * 1.47;
        m.box(x, (y + prev) / 2, z, 0.77, Math.max(0.44, Math.abs(y - prev)), 0.93, color, 10);
        m.box(x, (y + prev) / 2, z, 0.18, 1.84 + Math.abs(y - prev), 0.15, color, 10);
      }
    }
    roadBlocks.push(m.upload());
  }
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
  runFX = [],
  lights = [];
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
    body3 = grandTourer(true);
    lowCar = grandTourer(false);
    shadow3 = new Mesh();
    shadow3.quad(
      [-1.58, 0.02, -3.1],
      [1.58, 0.02, -3.1],
      [1.58, 0.02, 3.1],
      [-1.58, 0.02, 3.1],
      "#000000",
      11,
    );
    shadow3.upload();
    candles3 = [false, true].map((green) => {
      let m = new Mesh(),
        t = green ? "#32ffae" : "#ff3458",
        h = green ? "#ceffbd" : "#fff4d8";
      m.box(0, 0, 0, 0.89, 1.23, 0.46, t, 10);
      m.box(0, 0, 0, 0.128, 2.21, 0.13, t, 3);
      m.box(0, 0, -0.243, 0.55, 0.139, 0.025, "#071934", 3);
      if (green) m.box(0, 0, -0.243, 0.139, 0.55, 0.027, "#071934", 3);
      for (let s of [-1, 1]) {
        m.beam([s * 0.465, -0.61, -0.241], [s * 0.465, 0.61, -0.241], 0.03, 0.03, h, 3);
      }
      return m.upload();
    });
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
  $("rotate").hidden = $("camera").hidden = true;
  screenCanvas.hidden = false;
  screen3.hidden = true;
  buildError = why;
  console.warn("Using canvas mode", why);
  if (course) {
    loadTrack();
    art();
    if (vehicle) classicScene();
  }
}
function worldFocus(z, x, rise) {
  const r = frenet(z);
  return vadd(centerLine(z), transform(r, [x, rise, 0]));
}
function setupView(t) {
  const ar = W / H;
  let x = 0,
    y = 0,
    d = 0,
    theta = 0,
    pitch = 0,
    roll = 0,
    hShift = 0,
    vShift = 0,
    q;
  let yaw, back;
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
    q = stacked ? Math.min(ar * 2.24, 1.92) : Math.min(2.82, ar * 1.5);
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
    eye3 = vadd(
      centerLine(z),
      transform(b, [side, height + shake * 0.06 * sin(t * 110), -d]),
    );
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
  gl.uniform1f(u.gas, 0);
  gl.uniform1f(u.brake, 0);
  gl.uniform1f(u.spin, 0);
  const z = menuScene ? 0 : vehicle.z;
  streamBlocks(z);
  for (let b of roadBlocks) if (b.z < z + 390 && b.z + 128 > z - 30) b.draw();
  const list = menuScene ? [] : rivals.filter((a) => a.z - z > -4 && a.z - z < 260);
  if (!menuScene && replay && replay.z > z - 4 && replay.z - z < 245) list.push(replay);
  if (menuScene || cameraMode !== 2) list.push(menuScene ? { z: 0, x: 0, paint: paintNo } : vehicle);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  for (let a of list) if (!a.ghost) shadow3.draw(frenet(a.z), worldFocus(a.z, a.x, 0.032));
  gl.depthMask(true);
  gl.disable(gl.BLEND);
  if (!menuScene)
    for (const point of gates) {
      const dz = point.z - z;
      if (dz < 1 || dz > 226) continue;
      const p = worldFocus(point.z, point.x, 1.35 + 0.135 * sin(t * 3.4 + point.z));
      const mat = basis(read(headings, point.z) + 0.25 * sin(t * 2.6 + point.z));
      candles3[+point.green].draw(mat, p);
    }
  list.sort((a, b) => Number(!!a.ghost) - Number(!!b.ghost));
  for (const a of list) {
    let player = a === vehicle;
    const mat = basis(
      read(headings, a.z) + (player ? Math.atan2(a.vx, Math.max(38, a.speed)) * 0.91 : 0),
      Math.atan((read(heights, a.z + 2) - read(heights, a.z - 2)) / 4) +
        (player && a.brake ? -0.016 : 0),
      player ? -a.steer * 0.025 : 0,
    );
    const origin = worldFocus(a.z, a.x, 0.011);
    gl.uniform3fv(u.paint, rgb(colors[player ? paintNo : a.paint][2]));
    gl.uniform1f(u.spin, a.z / 0.353);
    gl.uniform1f(u.brake, a.brake ? 1 : 0);
    gl.uniform1f(u.gas, (player || a.cpu) && a.boosting ? 1 : 0);
    gl.uniform1f(u.ghost, a.ghost ? 1 : 0);
    if (a.ghost) gl.enable(gl.BLEND);
    (a.z - z < 32 ? body3 : lowCar).draw(mat, origin);
    if (a.ghost) gl.disable(gl.BLEND);
    if (player || menuScene) playerPose = { mat, origin };
  }
  fxPass(t);
}
let playerPose;
function scene() {
  menuScene = ["home", "help", "ghosts"].includes(stage);
  if (!renderer) {
    classicScene();
    classicLights();
    return;
  }
  try {
    frame3(menuScene ? performance.now() * 0.001 : now);
  } catch (e) {
    useClassic(e.message);
  }
}

let activeClock = 0, hour = -1;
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
  switch (event) {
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
  if (playerPose && (menuScene || cameraMode !== 2)) {
    const { origin, mat } = playerPose;
    const at = (x, y, z) => vadd(origin, transform(mat, [x, y, z]));
    for (let s of [-1, 1]) {
      flare(at(s * 0.64, 0.65, -2.39), "255,25,4", 0.255, vehicle.brake ? 0.97 : 0.56, 1.8);
      flare(at(s * 0.705, 0.71, -2.39), "255,60,12", 0.059, 0.77, 5);
      if (!menuScene && vehicle.boosting) {
        const plumes = vehicle.maxx > 0 ? "60,255,105" : "24,153,255";
        flare(at(s * 0.716, 0.24, -2.6), plumes, 0.45, 0.86);
        for (const e of [0.624, 0.838]) {
          const a = ndc(at(s * e, 0.23, -2.48)),
            b = ndc(at(s * e, 0.22, -3.18 - 0.37 * seedPulse(t, s * e)));
          if (!a || !b) continue;
          let w = (H * lens3[1] * 0.043) / a[2];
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
  raceEffects(fc);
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
  $("rotate").hidden = $("camera").hidden = !renderer;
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
  save, load, initAudio, colors,
  panel() {
    cancelAnimationFrame(frameId);
    clearInputs();
    bindScreen("online");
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
