import { HZ, drive, mask, newCar } from "./engine.js";
import { LIMIT, PASS, VERSION, road } from "./relay-core.js";

const $ = id => document.getElementById(id);
const stamp = ms => Math.floor(ms / 60000) + ":" + ((ms % 60000) / 1000).toFixed(3).padStart(6, "0");
const preface = `<div class="row panel-nav">
  <a class="relay-back" href="/race"><svg class="line-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg> Garage</a>
  <span class="micro highlight">Pass the Wheel / NVDAc · Palm Coast</span>
</div>`;
const controls = '<p>Steer with ← → or A/D, brake with ↓ or S, boost with Space or W. On touch, hold the on-screen buttons. You can steer during the countdown.</p>';
const escape = value => String(value).replace(/[&<>"']/g, ch => "&#" + ch.charCodeAt(0) + ";");
const storage = "tickertribes:relay:" + VERSION;
async function request(url, body) {
  const response = await fetch(url, body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Verification pending.");
  return data;
}

export async function openRelay(params, ui) {
  const id = params.get("relay");
  const run = params.get("run");
  const captain = id === "start";
  const sheet = $("sheet");
  let pass, result, car, replayId, showing, animation, name = "", inputs = "", last, accumulator;
  let deadline, paused, lastNumber, splitAt, comparison = "";
  const base = "/race?relay=" + encodeURIComponent(id);
  const api = "/api/race/relay";
  const proof = api + "?id=" + encodeURIComponent(id);
  const link = () => base + (result ? "&run=" + result.id : "");
  const stats = v => `<div class="relay-stats">
    <b>${Math.round(v.speed * 3.6)}<small>km/h</small></b>
    <b>${v.combo} / 3<small>Green candles</small></b>
    <b>${Math.floor(v.energy)}<small>Boost</small></b>
    <b>${((road.roadEnd - v.z) / 1000).toFixed(2)}<small>km left</small></b>
  </div>`;
  function evidence() {
    const { wallet, block, valueUsdMicros } = pass.proof;
    return `<details class="relay-evidence"><summary>Stockholder proof · Base block ${escape(block)}</summary>
      <p>Verified at least $1 of NVDAc at
      <a href="https://basescan.org/block/${encodeURIComponent(block)}" target="_blank" rel="noopener">block ${escape(block)} ↗</a>
      for <a href="https://basescan.org/address/${encodeURIComponent(wallet)}" target="_blank" rel="noopener">${escape(wallet.slice(0, 6))}…${escape(wallet.slice(-4))} ↗</a>.
      Snapshot value $${(Number(valueUsdMicros) / 1e6).toFixed(2)}.
      <a href="${proof}" target="_blank" rel="noopener">Signature and driving inputs ↗</a></p></details>`;
  }

  function panel(title, content) {
    cancelAnimationFrame(animation);
    showing = "panel";
    ui.panel();
    sheet.innerHTML = preface + "<h2>" + title + "</h2>" + content;
    sheet.scrollTop = 0;
    sheet.setAttribute("aria-label", "Pass the Wheel");
    sheet.querySelector("h2")?.setAttribute("tabindex", "-1");
    sheet.querySelector("h2")?.focus({ preventScroll: true });
  }

  function share(url) {
    const field = $("relayUrl");
    field.value = location.origin + url;
    field.onfocus = () => field.select();
    $("shareRelay").onclick = async () => {
      try {
        await navigator.clipboard.writeText(field.value);
        $("shareRelay").textContent = "Link copied";
      } catch {
        field.focus();
        field.select();
        $("shareRelay").textContent = "Copy the selected link";
      }
    };
  }

  function invitation() {
    const info = pass.leg;
    ui.render(info.car, info.ticks / HZ, "relay", "", "");
    const mine = params.has("invite");
    panel(mine ? "Send the wheel." : "Can you finish my lap?",
      `<p>${escape(pass.proof.name)} · Verified NVDAc holder · ${stamp(info.ms)}</p>` +
      stats(info.car) + evidence() +
      (mine ? '<p>Send this link to a friend. They take over your car at the same speed, in the same lane, with your boost.</p>' +
        '<input id="relayUrl" readonly aria-label="Invitation URL"><div class="actions"><button class="primary" id="shareRelay">Copy invitation</button></div>' :
        (result ? `<p>Beat ${escape(result.name)}’s guest split of ${stamp(result.split)}.</p>` : "") + controls +
        '<label class="relay-label">Public guest name<input id="guest" autocomplete="off" maxlength="14" required placeholder="2–14 letters, numbers, - or _"></label>' +
        '<p class="relay-note">Your name, time and replay will be public. No wallet needed.</p>' +
        '<p id="guestError" role="status" class="net-status"></p><div class="actions"><button id="take" class="primary">Take the wheel</button></div>') +
      '<div class="actions"><button class="secondary" id="approach">Replay approach</button></div>');
    if (mine) share(base);
    else {
      $("guest").value = name;
      $("guest").onkeydown = e => { if (e.key === "Enter") $("take").click(); };
      $("take").onclick = () => {
        name = $("guest").value.trim();
        if (!/^[a-z0-9][a-z0-9_-]{1,13}$/i.test(name)) {
          $("guestError").textContent = "Use 2–14 letters, numbers, underscores or dashes.";
          $("guest").focus();
          return;
        }
        begin();
      };
    }
    $("approach").onclick = () => {
      if ($("guest")) name = $("guest").value;
      preview(false);
    };
  }

  function finalCard() {
    const captainName = escape(pass.proof.name);
    panel("One lap. Two drivers.",
      `<div class="relay-time">${stamp(result.ms)}</div>
      <div class="row"><span>${captainName} · Verified holder</span><b>${stamp(pass.leg.ms)}</b></div>
      <div class="row"><span>${escape(result.name)} · Guest</span><b>${stamp(result.split)}</b></div>` +
      comparison + evidence() +
      '<p class="relay-note">Only driving time counts. A challenger starts at the same corner with the same car.</p>' +
      '<input id="relayUrl" readonly aria-label="Challenge URL"><div class="actions"><button id="shareRelay" class="primary">Challenge a friend</button>' +
      '<button id="rematch" class="secondary">Beat this split</button><button id="watch" class="secondary">Replay lap</button></div>');
    share(link());
    $("watch").onclick = () => preview(true);
    $("rematch").onclick = invitation;
  }

  function preview(full) {
    const recorded = pass.inputs + (full ? result.inputs : "");
    const startAt = full ? 0 : Math.max(0, recorded.length - HZ * 2);
    let tick = 0;
    const v = newCar();
    const step = () => drive(v, road, parseInt(recorded[tick++], 16));
    while (tick < startAt) step();
    const started = performance.now();
    showing = "replay";
    replayId = full ? finalCard : invitation;
    const render = t => {
      const target = Math.min(recorded.length, startAt + Math.floor((t - started) * HZ * (full ? 4 : 1) / 1000));
      while (tick < target) step();
      ui.render(v, tick / HZ, "finish", "", full ? (tick < pass.leg.ticks ? "Captain · 4×" : "Guest · 4×") : "Approaching the handoff");
      if (tick >= recorded.length) replayId();
      else animation = requestAnimationFrame(render);
    };
    render(started);
  }

  async function postFinish() {
    panel("Checking the lap…", "<p>Replaying both splits against the saved handoff.</p>");
    try {
      const previous = result;
      result = await request(api, { action: "finish", id, name, inputs });
      comparison = "";
      if (previous) {
        const delta = result.split - previous.split;
        const change = delta ? (Math.abs(delta) / 1000).toFixed(3) + " s " + (delta < 0 ? "faster than " : "slower than ") : "Tied with ";
        comparison = `<p class="highlight">${change}${escape(previous.name)}’s guest split.</p>`;
      }
      history.replaceState(null, "", link());
      finalCard();
    } catch (e) {
      panel("Finish pending", `<p role="alert">${escape(e.message)}</p><div class="actions"><button id="retryFinish" class="primary">Retry finish</button></div>`);
      $("retryFinish").onclick = postFinish;
    }
  }

  function handoff() {
    try {
      sessionStorage.setItem(storage, inputs);
    } catch {
      panel("Storage is unavailable", '<p>Allow tab storage to keep your opening drive, then try saving again.</p><button id="retrySave" class="primary">Save drive</button>');
      $("retrySave").onclick = handoff;
      return;
    }
    panel("Pass the Wheel", stats(car) +
      '<p>The car is frozen just past 2,376 m. Sign once with a qualifying NVDAc wallet to publish this drive. Waiting never counts.</p>' +
      '<div class="actions"><button class="primary" id="verifyLeg">Verify and share</button><button id="again" class="secondary">Drive again</button></div>');
    $("verifyLeg").onclick = () => location.assign("/relay");
    $("again").onclick = () => begin();
  }
  function begin(resume = false) {
    if (!resume) {
      inputs = "";
      car = captain ? newCar() : { ...pass.leg.car };
      splitAt = captain ? 0 : pass.leg.ticks;
    }
    showing = "count";
    paused = false;
    ui.ready();
    accumulator = 0;
    lastNumber = 0;
    deadline = performance.now() + 3000;
    draw(performance.now());
  }

  function draw(t) {
    const dt = showing === "count" ? 0 : Math.max(0, (t - last) / 1000);
    last = t;
    const number = Math.max(0, Math.ceil((deadline - t) / 1000));
    if (showing === "count" && number !== lastNumber) {
      ui.beep(number);
      lastNumber = number;
    }
    if (!number) showing = "racing";
    // Countdown and waiting do not advance physics. Preserve held steering on GO.
    accumulator += dt * HZ;
    while (accumulator >= 1) {
      if (inputs.length + splitAt >= LIMIT) {
        panel("Lap timed out", '<button class="primary" id="again">Restart leg</button>');
        $("again").onclick = () => begin();
        return;
      }
      const bits = mask(ui.controls);
      const old = car.z;
      inputs += bits.toString(16);
      drive(car, road, bits, false, ui.feedback);
      if (old < 3024 && car.z >= 3024) ui.tell("Hour 42 · −20 → +20 army points", 2.3);
      accumulator--;
      if (car.z >= (captain ? PASS : road.roadEnd)) {
        ui.render(car, (splitAt + inputs.length) / HZ, "finish", "", "");
        if (captain) handoff();
        else void postFinish();
        return;
      }
    }
    const label = captain ? Math.ceil(PASS - car.z) + " m to handoff" : result
      ? "Split " + stamp(Math.round(inputs.length * 1000 / HZ)) + " · Beat " + stamp(result.split) : "Guest leg";
    ui.render(car, (splitAt + inputs.length) / HZ, showing, number || (inputs.length < HZ / 2 ? "GO" : ""), label);
    animation = requestAnimationFrame(draw);
  }

  ui.onPause(() => {
    if (showing === "replay") {
      cancelAnimationFrame(animation);
      replayId();
      return;
    }
    if (paused || !["count", "racing"].includes(showing)) return;
    paused = true;
    panel("Relay paused", '<div class="actions"><button id="resumeLeg" class="primary">Resume</button><button id="restartLeg" class="secondary">Restart leg</button></div>');
    $("resumeLeg").onclick = () => begin(true);
    $("restartLeg").onclick = () => begin(false);
  });

  if (captain) {
    panel("One car. Two drivers.", "<p>Drive 2,376 m, then sign to share the car with a friend. Publishing requires $1 of NVDAc in a Base wallet. Every guest inherits your speed, lane and remaining boost.</p>" +
      controls + '<div class="actions"><button class="primary" id="openLeg">Start opening leg</button></div>');
    $("openLeg").onclick = () => begin();
    return;
  }
  panel("Loading Palm Coast…", "<p>Checking the invitation and the captain’s replay.</p>");
  try {
    ({ pass, result } = await request(proof + (run ? "&run=" + encodeURIComponent(run) : "")));
    if (pass.proof.version !== VERSION) throw new Error("This course version has retired.");
    if (result) {
      const v = { ...pass.leg.car };
      for (const bit of result.inputs) drive(v, road, parseInt(bit, 16));
      ui.render(v, result.ms / 1000, "finish", "", "");
      finalCard();
    } else if (params.has("invite") || matchMedia("(prefers-reduced-motion: reduce)").matches) invitation();
    else preview(false);
  } catch (e) {
    panel("Relay unavailable", `<p role="alert">${escape(e.message)}</p><p><a href="${base}">Retry handoff</a></p>`);
  }
}
