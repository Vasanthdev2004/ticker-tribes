// One fixed-step simulation runs in the browser and on the race server.
// Course source: https://indexer-production-96a5f2b0.up.railway.app/wars/1796418000/timeline
export const HZ = 120;
const dt = 1 / HZ;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, f) => a + (b - a) * f;
const sin = Math.sin;
export const roadW = 6.6, step = 4;
export const tracks = [
  {
    name: "Palm Coast",
    stock: "NVDA",
    type: "Club",
    step: 72,
    power: 0.84,
    pace: 48,
    a: [
      0, -6, -26, -33, -32, -39, -32, -25, -27, -27, -26, -25, -23, -27, -35, -32, -39, -40, -32, -43,
      -43, -31, -36, -37, -32, -29, -29, -33, -30, -29, -27, -26, -28, -28, -29, -27, -27, -26, -23,
      -22, -17, -20, 20, 14, 15, 16, 21, 27, 19, 13, 11, 10,
    ],
  },
  {
    name: "Red Canyon",
    stock: "TSLA",
    type: "Sport",
    step: 80,
    power: 1.08,
    pace: 51.4,
    a: [
      0, 2, 0, -9, -12, -14, -9, -4, -4, -3, -3, -3, -1, -5, -8, -7, -12, -12, -8, -12, -13, -3, -4, -7,
      -6, -4, -5, -6, -5, -3, -5, -3, -4, -2, -3, -4, -3, -3, -2, -2, 0, 0, 9, 9, 10, 8, 10, 11, 12, 10,
      8, 10,
    ],
  },
  {
    name: "Night Port",
    stock: "SNDK",
    type: "Pro",
    step: 90,
    power: 1.22,
    pace: 54,
    a: [
      0, -2, -20, -35, -33, -33, -18, -2, -11, -8, -4, -3, -2, -7, -11, -2, -2, -1, 20, 7, 5, 27, 23,
      17, 21, 21, 22, 11, 14, 20, 16, 18, 17, 17, 16, 20, 20, 21, 28, 29, 32, 27, 43, 38, 37, 38, 50,
      52, 33, 19, 19, 22,
    ],
  },
];

export function buildTrack(trackNo) {
  const { a, step: spacing, power } = tracks[trackNo];
  const peak = Math.max(...a),
    base = Math.min(...a),
    norm = a.map((v) => (v - base) / (peak - base));
  const n = (i) => norm[clamp(i, 0, 51)];
  function sample(s) {
    const i = Math.floor(s),
      t = s - i,
      u = t * t * (3 - 2 * t);
    return mix(n(i), n(i + 1), u);
  }
  const roadEnd = spacing * 51;
  const heights = [];
  const curves = [];
  const headings = [];
  const centres = [];
  let heading = 0,
    center = 0;
  for (let i = 0; i <= Math.ceil((roadEnd + 900) / step); i++) {
    const z = i * step,
      t = z / spacing;
    const endFade = clamp((roadEnd - z) / 160, 0, 1),
      fade = clamp((z - 64) / 110, 0, 1) * endFade;
    const slope =
      (sample(t + 1.22) - sample(t - 1.22)) * 0.72 + (sample(t + 2.2) - sample(t - 2.2)) * 0.28;
    const k = Math.tanh(slope * 5.6) * power * 0.00365 * fade;
    curves.push(k);
    headings.push(heading);
    centres.push(center);
    center += heading * step + 0.5 * k * step * step;
    heading += k * step;
    const smooth = (sample(t - 1) + sample(t + 1) + sample(t) * 2) * 0.25;
    heights.push((smooth * 10 + sin(t * 0.64 + trackNo) * 1.8) * fade);
  }
  return { roadEnd, heights, curves, headings, centres, gates: makeGates(tracks[trackNo], trackNo) };
}
export function read(data, z) {
  const a = clamp(z / step, 0, data.length - 1.001),
    i = Math.floor(a);
  return mix(data[i], data[i + 1], a - i);
}

export function padLane(i) {
  return [-0.62, 0.62, 0, 0.62, -0.62, 0][Math.floor(i / 48) % 6] || 0;
}

function makeGates(course, trackNo) {
  const gates = [];
  const a = course.a;
  for (let i = 3; i <= 48; i += 3) {
    const change = a[i] - a[i - 3];
    if (!change) continue;
    const lane = (((Math.floor(i / 3) + Math.abs(change) + trackNo) % 3) - 1) * 3.84;
    gates.push({ hour: i, change, z: i * course.step, x: lane, green: change > 0 });
  }
  return gates;
}

export function newCar() {
  return {
    x: 0, z: 0, speed: 0, vx: 0, steer: 0, slip: 0, brake: false, boosting: false,
    energy: 68, lock: 0, bump: 0, drafting: false, lastPad: -1, runningGate: 0,
    combo: 0, maxx: 0, caught: 0, maxxes: 0,
  };
}

export function mask(keys) {
  return +keys.left | (+keys.right << 1) | (+keys.brake << 2) | (+keys.nitro << 3);
}

export function drive(v, { curves, gates }, bits, slipstream = false, effect = undefined) {
  const controls = { left: !!(bits & 1), right: !!(bits & 2), brake: !!(bits & 4), nitro: !!(bits & 8) };
  const s = Number(controls.right) - Number(controls.left);
  const k = read(curves, v.z + 5);
  v.steer = mix(v.steer, s, 1 - Math.exp(-dt * 10.6));
  v.brake = controls.brake;
  v.lock = Math.max(0, v.lock - dt);
  v.bump = Math.max(0, v.bump - dt);
  const boost = (v.maxx > 0 || (controls.nitro && v.energy > 0)) && !v.brake && v.lock <= 0;
  if (boost && !v.boosting) effect?.("boost");
  v.boosting = boost;
  v.drafting = slipstream;
  v.energy = clamp(v.energy + dt * (v.maxx > 0 ? 0 : boost ? -26 : slipstream ? 13 : 2.3), 0, 100);
  if (v.energy < 0.01) v.lock = 0.85;
  const margin = Math.abs(v.x);
  const top = v.maxx > 0 ? 90 : boost ? 79 : slipstream ? 62 : 57;
  const push = (v.maxx > 0 ? 26 : boost ? 17 : 11.8) * clamp(1 - (v.speed / top) ** 3, 0.12, 1);
  const drag = margin > 5.78 ? clamp((v.speed - 14) * 1.4, 0, 24) : 0;
  v.speed = clamp(v.speed + dt * ((v.brake ? -21 : v.speed > top ? -12 : push) - drag), 0, 90);
  const tire = clamp(v.speed / 14, 0, 1);
  const out = k * v.speed * v.speed * 0.57;
  const intent = v.steer * (v.brake ? 11.1 : 9.35) * tire - out;
  v.vx = mix(v.vx, intent, 1 - Math.exp(-dt * (v.brake ? 8.5 : 5.7)));
  v.x += v.vx * dt;
  v.slip = clamp((Math.abs(v.vx) + Math.abs(out) * 0.55 - 8.7) * 0.24 + (v.brake ? 0.31 : 0), 0, 1);
  if (margin > 5.78) v.slip = 0.8;
  if (Math.abs(v.x) > 6.41) {
    const dir = Math.sign(v.x);
    v.x = dir * 6.35;
    v.vx = -dir * 2;
    if (v.bump <= 0) {
      v.speed *= 0.75;
      v.bump = 0.72;
      v.lock = 0.55;
      effect?.("bump");
    }
  }
  v.z += v.speed * dt;
  tickMarket(v, gates, effect);
  const idx = Math.floor(v.z / step);
  if (idx % 48 === 26 && idx !== v.lastPad && Math.abs(v.x - padLane(idx) * roadW) < 1.56) {
    v.lastPad = idx;
    v.energy = Math.min(100, v.energy + 24);
    effect?.("charge");
  }
}

function tickMarket(v, gates, effect) {
  v.maxx = Math.max(0, v.maxx - dt);
  const gate = gates[v.runningGate];
  if (!gate || v.z + 1.75 < gate.z) return;
  v.runningGate++;
  if (Math.abs(gate.x - v.x) >= 1.57) return;
  if (gate.green) {
    v.caught++;
    v.energy = Math.min(100, v.energy + 32);
    effect?.("green");
    if (++v.combo >= 3) {
      v.maxx = 3.4;
      v.combo = 0;
      v.maxxes++;
      v.energy = 100;
      v.lock = 0;
      effect?.("surge");
    }
  } else {
    v.combo = 0;
    v.energy = Math.max(0, v.energy - 22);
    v.lock = 0.36;
    v.maxx = 0;
    effect?.("red");
  }
}

export function finishTime(ticks, car, roadEnd) {
  return ticks / HZ - Math.max(0, car.z - roadEnd) / Math.max(car.speed, 1);
}
