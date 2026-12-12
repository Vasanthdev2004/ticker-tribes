import { district } from "./districts.js";
import { step } from "./engine.js";

// Rotate the road into a landscape inset. Derive the outline from the same
// world-space centre line that the renderer uses, including the curved bends.
export function mapRoute(length, centerLine) {
  const [endX, , endZ] = centerLine(length);
  const turn = Math.atan2(endX, endZ);
  const c = Math.cos(turn),
    s = Math.sin(turn);
  const points = [];
  for (let i = 0; i <= Math.ceil(length / step); i++) {
    const [x, , f] = centerLine(Math.min(length, i * step));
    points.push([f * c + x * s, x * c - f * s]);
  }
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const minX = Math.min(...xs),
    minY = Math.min(...ys);
  const w = Math.max(...xs) - minX,
    h = Math.max(...ys) - minY;
  const scale = Math.min(220 / w, 120 / h);
  return points.map(([x, y]) => [
    +(110 + (x - minX - w / 2) * scale).toFixed(2),
    +(60 + (y - minY - h / 2) * scale).toFixed(2),
  ]);
}

const signed = (n) => (n > 0 ? "+" + n : String(n));
const $ = (id) => document.getElementById(id);

export function explore({ trackNo, course, circuit, centerLine, render, garage, start }) {
  const line = mapRoute(circuit.roadEnd, centerLine);
  const path = "M" + line.join(" ");
  $("scoutPath").setAttribute("d", path);
  $("scoutTravel").setAttribute("d", path);
  $("scoutTravel").setAttribute("pathLength", "1");
  $("scoutTrack").textContent = course.name + "  /  " + course.stock + "c";
  const range = $("scoutPosition");
  range.max = circuit.roadEnd;
  const a = course.a,
    lo = Math.min(...a),
    hi = Math.max(...a);
  const y = (value) => 50 - (46 * (value - lo)) / (hi - lo);
  const wave = a.map((v, i) => i * 10 + "," + y(v)).join(" ");
  document.querySelector(".scout-chart svg").innerHTML =
    '<polygon points="0,54 ' +
    wave +
    ' 510,54" fill="#4487ff40"/>' +
    '<polyline points="' +
    wave +
    '" fill="none" stroke="#83b9ff" stroke-width="2" vector-effect="non-scaling-stroke"/>' +
    circuit.gates
      .map(
        (g) =>
          '<rect x="' +
          (g.hour * 10 - 1) +
          '" width="2" height="6" y="' +
          (y(a[g.hour]) - 3) +
          '" fill="' +
          (g.green ? "#67ffbb" : "#ff8791") +
          '"/>',
      )
      .join("");
  const label = $("scoutGate");
  let frame = 0,
    z = 0,
    last = 0;
  function move(value) {
    z = Math.min(value, circuit.roadEnd);
    const point = line[z === circuit.roadEnd ? line.length - 1 : Math.round(z / step)];
    $("scoutPin").setAttribute("cx", point[0]);
    $("scoutPin").setAttribute("cy", point[1]);
    $("scoutTravel").setAttribute("stroke-dasharray", z / circuit.roadEnd + " 1");
    range.value = z;
    const hour = Math.floor(z / course.step);
    const day = ["Fri", "Sat", "Sun", "Mon"][Math.floor((21 + hour) / 24)];
    const at = day + " " + String((21 + hour) % 24).padStart(2, "0") + ":00 UTC";
    const score = signed(a[hour]) + " pts";
    const area = district(trackNo, z)[1];
    $("scoutArea").textContent = area;
    $("scoutDistance").textContent = (z / 1000).toFixed(2) + " km";
    $("scoutScore").textContent = "War replay · " + at + " · " + score;
    range.setAttribute("aria-valuetext", area + ", " + Math.round(z) + " meters, " + score);
    const gate = circuit.gates.find((g) => g.z >= z);
    if (gate) {
      const lane = gate.x < 0 ? "left" : gate.x > 0 ? "right" : "center";
      label.textContent = signed(gate.change) + " pts in 3h · " + Math.ceil(gate.z - z) + " m ahead";
      label.dataset.move = gate.green ? "up" : "down";
      $("scoutAdvice").textContent = gate.green
        ? "Take the " + lane + " lane for 32 boost"
        : "Avoid the " + lane + " lane to keep your boost";
    } else {
      label.textContent = "Finish straight";
      label.dataset.move = "";
      $("scoutAdvice").textContent = "Use your remaining boost";
    }
    render(z);
  }
  function pause() {
    cancelAnimationFrame(frame);
    frame = 0;
    $("tour").textContent = z === circuit.roadEnd ? "Replay" : "Fly over";
  }
  function tick(time) {
    move(z + 100 * Math.min(0.1, Math.max(0, (time - last) / 1000)));
    last = time;
    if (z >= circuit.roadEnd || document.hidden) pause();
    else frame = requestAnimationFrame(tick);
  }
  range.oninput = () => {
    move(range.valueAsNumber);
    pause();
  };
  $("tour").onclick = () => {
    if (frame) return pause();
    if (z >= circuit.roadEnd) z = 0;
    last = performance.now();
    $("tour").textContent = "Pause";
    frame = requestAnimationFrame(tick);
  };
  $("scoutBack").onclick = garage;
  $("scoutLaunch").onclick = start;
  pause();
  move(0);
  $("scoutBack").focus({ preventScroll: true });
  return pause;
}
