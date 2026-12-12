// The engine reports contact through feedback and advances runningGate even on a
// miss. Read both once per crossing, without repeating collision math or touching
// the inputs used for server verification.
export function createDebrief() {
  let track, gates, contact;
  /** @type {{ gate: ReturnType<typeof import('./engine.js').buildTrack>['gates'][number], seconds: number, speed: number, x: number, combo: number, result: string }[]} */
  let events = [];
  function reset(course, route) {
    track = course;
    gates = route;
    events = [];
    contact = "";
  }
  function effect(event) {
    if (event === "red" || event === "green" || event === "surge") contact = event;
  }
  function sample(car, seconds) {
    if (car.runningGate !== events.length + 1) return;
    const gate = gates[events.length];
    events.push({
      gate,
      seconds,
      speed: Math.round(car.speed * 3.6),
      x: car.x,
      combo: car.combo,
      result: contact || (gate.green ? "miss" : "dodge"),
    });
    contact = "";
  }
  function report() {
    if (!events.length || events.length !== gates.length) return null;
    const count = (key) => events.filter((e) => e.result === key).length;
    const surges = count("surge"),
      caught = surges + count("green"),
      dodged = count("dodge");
    // Start with the first missed surge opportunity, then a red impact or missed refill.
    const focus = events.findIndex((e) => e.result === "miss" && e.combo === 2);
    const first = (...keys) => events.findIndex((e) => keys.includes(e.result));
    const selected = [focus, first("red"), first("miss"), first("surge"), 0].find((i) => i >= 0);
    return {
      events,
      surges,
      caught,
      greens: caught + count("miss"),
      dodged,
      reds: dodged + count("red"),
      selected,
    };
  }
  function mount(sheet) {
    const lap = report();
    if (lap) showReview(sheet, track, lap);
  }
  return { reset, effect, sample, report, mount };
}

const outcome = { green: "Collected", surge: "Surge", red: "Red hit", miss: "Missed", dodge: "Dodged" };
const lane = (x) => (x === 0 ? "center" : x < 0 ? "left" : "right");
const signed = (n) => (n > 0 ? "+" + n : String(n));

export function advice({ gate, x, result, combo }) {
  if (result === "miss") {
    const target = combo === 2 ? "trigger a surge" : "collect the green candle";
    return `Aim for the ${lane(gate.x)} lane before ${gate.z} m to ${target}.`;
  }
  if (result === "red") {
    const safe = gate.x ? "center" : x < 0 ? "left" : "right";
    return `Move into the ${safe} lane before ${gate.z} m to avoid the boost penalty.`;
  }
  if (result === "dodge")
    return `You passed ${Math.abs(x - gate.x).toFixed(1)} m to the ${lane(x - gate.x)} of the red candle.`;
  if (result === "surge") return `Your third green at ${gate.z} m triggered 3.4 seconds of free boost.`;
  return `You collected green ${combo} of 3 at ${gate.z} m. Avoid red candles to keep the chain.`;
}

// One candle per playable gate. Its wick spans the four hourly observations
// in that three-hour interval. The body connects the opening and closing scores.
function candles(scores, events) {
  const min = Math.min(...scores),
    max = Math.max(...scores);
  const y = (n) => 6 + (64 * (max - n)) / (max - min || 1);
  return events
    .map(({ gate: { hour, green } }) => {
      const points = scores.slice(hour - 3, hour + 1);
      const top = y(Math.max(...points)),
        bottom = y(Math.min(...points));
      const start = y(points[0]),
        end = y(points[3]);
      return `<svg viewBox="0 0 20 76" preserveAspectRatio="none" aria-hidden="true" class="${green ? "lap-up" : "lap-down"}">
      <path d="M10 ${top}V${bottom}" stroke="currentColor"/>
      <rect x="5" y="${Math.min(start, end)}" width="10" height="${Math.max(2, Math.abs(start - end))}" rx="1" fill="currentColor"/>
    </svg>`;
    })
    .join("");
}

function showReview(sheet, track, lap) {
  const { events, surges, caught, greens, dodged, reds, selected } = lap;
  const last = events.length - 1;
  const view = document.createElement("details");
  view.className = "lap-review";
  view.innerHTML = `
    <summary>
      <span>Review lap</span>
      <span class="lap-total">${surges} surge${surges === 1 ? "" : "s"}</span>
      <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="m4 7 6 6 6-6" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>
      <span class="lap-stats"><span class="lap-up">${caught}/${greens} greens collected</span><span>${dodged}/${reds} reds dodged</span></span>
    </summary>
    <div class="lap-heading"><b>${track.stock} Army score</b><span>Dec 4–6, 2026</span></div>
    <div class="lap-chart" style="--column: ${100 / events.length}%">
      ${candles(track.a, events)}
      <input type="range" aria-label="Inspect candle" min="0" max="${last}" value="${selected}" step="1">
    </div>
    <div class="lap-controls">
      <button type="button" aria-label="Previous candle"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="m12 3-6 6 6 6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></button>
      <div aria-live="polite" aria-atomic="true"><b></b><span></span></div>
      <button type="button" aria-label="Next candle"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="m6 3 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></button>
    </div>
    <p class="lap-tip"></p>`;
  const [prev, next] = view.querySelectorAll("button");
  const slider = view.querySelector("input");
  const bars = view.querySelectorAll(".lap-chart svg");
  const label = view.querySelector(".lap-controls b");
  const detail = view.querySelector(".lap-controls span");
  const tip = view.querySelector(".lap-tip");
  function inspect(i) {
    const event = events[i];
    const { gate, result, speed, seconds } = event;
    bars.forEach((bar, j) => bar.classList.toggle("selected", i === j));
    slider.value = i;
    label.textContent = `${outcome[result]} · ${lane(gate.x)} lane`;
    label.className = gate.green ? "lap-up" : "lap-down";
    detail.textContent = `${gate.z} m · ${seconds.toFixed(2)} s · ${speed} km/h`;
    const change = `${signed(gate.change)} ${Math.abs(gate.change) === 1 ? "pt" : "pts"} in 3h`;
    tip.textContent = change + ". " + advice(event);
    slider.setAttribute(
      "aria-valuetext",
      `Candle ${i + 1} of ${events.length}. ${label.textContent}. ${detail.textContent}. ${tip.textContent}`,
    );
  }
  slider.oninput = () => inspect(slider.valueAsNumber);
  prev.onclick = () => inspect(slider.valueAsNumber === 0 ? last : slider.valueAsNumber - 1);
  next.onclick = () => inspect(slider.valueAsNumber === last ? 0 : slider.valueAsNumber + 1);
  inspect(selected);
  sheet.querySelector(".actions").before(view);
}
