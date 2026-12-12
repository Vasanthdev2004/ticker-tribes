import { HZ, tracks } from "./engine.js";
import { advanceGrid, cpuGrid, cpuResults } from "./cpu.js";
import { recordGrid } from "./grid-entry.js";

const $ = (id) => document.getElementById(id);
export const time = (ms) => Math.floor(ms / 60000) + ":" + ((ms % 60000) / 1000).toFixed(3).padStart(6, "0");
const esc = (text) => String(text).replace(/[^a-zA-Z0-9_-]/g, "");
const mine = (room) => room.drivers.find((p) => p.you);
const track = (code) => tracks.find((t) => t.stock === code);
const pad = (n) => String(n).padStart(2, "0");

const boards = ["easy", "medium", "hard", "online"];
const label = (value) => value[0].toUpperCase() + value.slice(1);

function setBoard(query, course, level) {
  query.set("army", course);
  query.set("board", "1");
  query.set("difficulty", level);
}

async function request(data, course, board = "online") {
  const filter = board === "online" ? "" : "&difficulty=" + board;
  const response = await fetch(course ? "/api/race?course=" + course + filter : "/api/race", {
    method: course ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    body: course ? undefined : JSON.stringify(data),
    keepalive: data?.action === "leave" || data?.action === "gridFinish",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status });
  return result;
}

export function createOnline(ui) {
  let session, generation = 0, quitBy = 0;
  const sheet = $("sheet");
  const pause = $("pause");
  const pauseIcon = pause.innerHTML;
  const gap = $("liveGap");
  const name = () => ui.load("driver") || "Racer" + Math.floor(1000 + Math.random() * 9000);

  function reset(course = ui.course(), boardLevel) {
    generation++;
    if (session) {
      clearTimeout(session.timer);
      clearInterval(session.clock);
    }
    session = null;
    quitBy = 0;
    gap.hidden = true;
    pause.innerHTML = pauseIcon;
    pause.setAttribute("aria-label", "Pause");
    sheet.classList.remove("net-panel");
    // Change the board and its share link together, even while times are loading.
    const url = new URL(location.href);
    const query = url.searchParams;
    if (boardLevel || query.has("board") || query.has("room") || query.has("match")) {
      query.delete("room");
      query.delete("match");
      if (boardLevel) {
        setBoard(query, course, boardLevel);
      } else if (query.has("board")) {
        query.set("army", course);
        query.delete("board");
        query.delete("difficulty");
      }
      if (url.href !== location.href) history.replaceState(history.state, "", url);
    }
  }

  function exit() {
    if (session && !session.done) {
      request({ action: "leave", code: session.room.code }).catch(() => {});
    }
    reset();
    ui.garage();
  }

  function panel(label, title, content) {
    ui.panel();
    sheet.classList.add("net-panel");
    sheet.innerHTML = '<div class="row panel-nav"><button id="netBack"><svg class="line-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg> Garage</button>' +
      '<span class="micro highlight">' + label + '</span></div><h2>' + title +
      '</h2>' + content + '<p role="status" class="net-status" id="netStatus"></p>';
    sheet.setAttribute("aria-label", title);
    $("netBack").onclick = exit;
    $("netBack").focus({ preventScroll: true });
  }

  function status(message) {
    if ($("netStatus")) $("netStatus").textContent = message;
  }
  function errorText(error) {
    return error.status ? error.message : "Connection lost. Check your network and retry.";
  }

  function menu(course = ui.course(), invite = "") {
    reset(course);
    panel(course + "c / " + track(course).name, "Multiplayer", `
      <label class="micro" for="driver">Public driver name</label>
      <input id="driver" maxlength="14" autocomplete="off" autocapitalize="off" spellcheck="false">
      <fieldset class="bot-settings">
        <legend class="micro">Bot difficulty</legend>
        <div class="bot-options"></div>
      </fieldset>
      <button class="quick-match primary" id="find">
        <svg viewBox="0 0 32 24" aria-hidden="true" fill="currentColor"><path d="M4 2h8l-2 6H2zm16 0h8l-2 6h-8zM10 8h8l-2 6H8zm16 0h6l-2 6h-6zM2 14h6l-2 6H0zm14 0h8l-2 6h-8z"/></svg>
        <span>Find a race</span>
        <svg class="line-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>
      </button>
      <p>Up to four drivers on a random track. After 10 seconds alone, you’ll race three CPU rivals. Only player times count.</p>
      <div class="rule micro">Race this circuit</div>
      <div class="actions">
        <button id="host" class="secondary">Private room</button>
        <button id="solo" class="secondary">Ranked solo</button>
      </div>
      <label class="micro" for="code">Room code</label>
      <div class="net-tabs room-entry">
        <input id="code" maxlength="8" placeholder="8 characters" autocomplete="off" autocapitalize="characters" spellcheck="false">
        <button class="net-small" id="join">Join room</button>
      </div>
      <button id="showBoard" class="highlight">Global leaderboard →</button>`);
    ui.difficulty.mount(sheet.querySelector(".bot-settings"));
    $("driver").value = name();
    $("code").value = invite;
    if (invite) {
      status("You’re invited. Choose a name and join the room.");
      $("join").focus();
    }
    $("find").onclick = () => enter("find", course);
    $("host").onclick = () => enter("create", course);
    $("join").onclick = () => enter("join", course);
    $("solo").onclick = () => enter("ranked", course);
    $("code").onkeydown = (event) => { if (event.key === "Enter") $("join").click(); };
    $("showBoard").onclick = () => board(course, "online");
  }

  async function enter(action, course) {
    const driver = $("driver").value.trim();
    const code = $("code").value.trim().toUpperCase();
    if (!/^[a-z0-9][a-z0-9_-]{1,13}$/i.test(driver))
      return status("Use 2–14 letters, numbers, underscores or dashes.");
    if (action === "join" && !/^[A-HJ-NP-Z2-9]{8}$/.test(code))
      return status("Enter the eight-character room code.");
    ui.initAudio();
    const token = ++generation;
    const sent = performance.now();
    const buttons = sheet.querySelectorAll("button:not(#netBack)");
    buttons.forEach((b) => b.disabled = true);
    status(action === "find" ? "Finding a public grid…" : "Connecting…");
    try {
      const room = await request({ action, course, name: driver, code, paint: ui.paint() });
      if (generation !== token) {
        if (room.public && !room.start) request({ action: "leave", code: room.code }).catch(() => {});
        return;
      }
      if (mine(room)?.ticks) return status("This driver is already in a race.");
      ui.save("driver", driver);
      session = {
        room, active: false, busy: false, done: false, results: false, rivals: [],
        log: "", latency: Infinity, lastOk: performance.now(),
      };
      if (!room.start) {
        if (room.public) search(session);
        else lobby(room);
      }
      accept(session, room, sent);
      schedule(session);
    } catch (error) {
      if (generation === token) status(errorText(error));
    } finally {
      buttons.forEach((b) => b.disabled = false);
    }
  }

  function search(s) {
    panel("Public race / " + s.room.course + "c", track(s.room.course).name, `
      <div class="match-rail">
        <span class="micro highlight" id="matchLabel" role="status">Searching</span>
        <b id="matchTime" class="mono"></b>
      </div>
      <div id="roster"></div>
      <div id="waitBar"><i></i></div><p id="matchHint"></p>
      <button id="cancelMatch" class="net-small">Cancel search</button>`);
    $("cancelMatch").onclick = () => { exit(); menu(); };
    s.updateClock = () => {
      const deadline = s.room.closes || s.room.cpuAt;
      const remaining = deadline - performance.now() - s.offset;
      const left = Math.ceil(remaining / 1000);
      const duration = s.room.closes ? 7000 : 10000;
      const fraction = remaining / duration;
      $("waitBar").firstElementChild.style.transform = "scaleX(" + Math.max(0, Math.min(1, fraction)) + ")";
      $("matchTime").textContent = s.room.closes
        ? left > 0 ? "Grid locks in " + left + "s" : "Locking grid…"
        : left > 0 ? "Bots in " + left + "s" : "Checking grid…";
    };
    s.clock = setInterval(s.updateClock, 250);
  }

  function matchRoster(s) {
    const drivers = s.room.drivers;
    const count = drivers.length;
    const label = (count > 1 ? "Match found" : "Searching") + " · " + count + "/4";
    if ($("matchLabel").textContent !== label) $("matchLabel").textContent = label;
    $("roster").innerHTML = drivers.map((p) => line(p, "Ready")).join("") +
      '<div class="net-line vacancy"><i></i><span>Open slot</span></div>'.repeat(4 - count);
    $("matchHint").textContent = count > 1
      ? "Waiting briefly for more drivers. The countdown starts automatically."
      : "Looking for players. If no one joins in 10 seconds, you’ll race three CPU rivals.";
    s.updateClock();
    status("");
  }

  function lobby(room) {
    panel(room.course + "c / " + track(room.course).name, "Starting grid", `
      <div class="row"><b id="roomCode" class="mono"></b><button id="invite" class="net-small">Copy invite link</button></div>
      <div id="roster"></div>
      <p>Everyone starts together. No contact or pausing. Your finish counts toward the global board.</p>
      <div class="actions"><button id="launch" class="primary">Start race</button></div>`);
    $("roomCode").textContent = room.code;
    $("launch").onclick = () => {
      ui.initAudio();
      session.startRequested = true;
      sync(session);
    };
    $("invite").onclick = async () => {
      const link = location.origin + "/race?army=" + room.course + "&room=" + room.code;
      try {
        await navigator.clipboard.writeText(link);
        if ($("invite")) $("invite").textContent = "Copied!";
      } catch {
        status("Share code " + room.code + " or this link: " + link);
      }
    };
  }

  function line(p, right, rank) {
    const chip = rank ? '<b class="place" data-rank="' + rank + '">' + pad(rank) + '</b>' :
      '<i style="background:' + ui.colors[p.paint][2] + '"></i>';
    return '<div class="net-line' + (p.you ? " highlight" : "") + '">' + chip +
      '<strong>' + esc(p.name) + ' <small>' + (p.cpu ? "CPU" : "#" + esc(p.tag)) + (p.you ? " · YOU" : "") +
      '</small></strong><b class="mono">' + right + '</b></div>';
  }

  async function board(course = ui.course(), level = ui.difficulty.level) {
    if (session) exit();
    reset(course, level);
    const token = generation;
    const live = level === "online";
    panel("World times / " + track(course).name, "Leaderboard", `
      <div class="net-tabs" id="boardTracks" role="group" aria-label="Circuit">${tracks.map((t) =>
        `<button class="net-tab" aria-pressed="${course === t.stock}">${t.stock}</button>`).join("")}</div>
      <div id="boardLevels" role="group" aria-label="Grid difficulty or online racing">${boards.map((value) =>
        `<button data-level="${value}" aria-pressed="${level === value}">${label(value)}</button>`).join("")}</div>
      <div class="rank-head micro"><span>Rank</span><span>Driver</span><span>Best time</span></div>
      <div id="boardRows" aria-live="polite">Loading times…</div>
      <div id="personal"></div>
      <div class="actions"><button id="compete" class="primary">Race ${course} · ${label(level)}</button>
        <button id="copyBoard" class="secondary">Copy link</button></div>
      <p>${live ? "Top 20 verified times from multiplayer and ranked solo." :
        "Top 20 verified Grid times on " + label(level) + ". Only your fastest finish counts."}</p>`);
    sheet.querySelectorAll("#boardTracks button, #boardLevels button").forEach((b) => b.onclick = () => {
      const group = b.parentElement.id;
      if (b.dataset.level) board(course, b.dataset.level);
      else board(b.textContent, level);
      $(group).querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
    });
    $("copyBoard").onclick = async () => {
      // Share only the selection, without carrying a visitor's referral or other query data.
      const link = new URL("/race", location.origin);
      setBoard(link.searchParams, course, level);
      try {
        await navigator.clipboard.writeText(link.href);
        if (generation === token) $("copyBoard").textContent = "Link copied";
      } catch {
        if (generation === token) status("Copy this link: " + link.href);
      }
    };
    $("compete").onclick = () => {
      if (live) return menu(course);
      reset(course);
      ui.difficulty.select(level);
      ui.grid(course);
    };
    try {
      const { rows } = await request(null, course, level);
      if (token !== generation) return;
      $("boardRows").innerHTML = rows.length
        ? rows.slice(0, 20).map((p) => line(p, time(p.ms), p.place)).join("")
        : "<p>" + (live ? "Finish an online race" : "Finish a Grid race on " + label(level)) +
          " to set the first time on " + track(course).name + ".</p>";
      const you = rows.find((p) => p.you);
      if (you) $("personal").innerHTML = '<p class="highlight">Your best · #' + you.place + " · " + time(you.ms) + "</p>";
    } catch (error) {
      if (token !== generation) return;
      $("boardRows").textContent = errorText(error);
    }
  }

  function accept(s, room, sent) {
    const now = performance.now();
    const me = mine(room);
    const others = room.drivers.filter((p) => !p.you);
    const latency = now - sent;
    if (!s.active && latency < s.latency) {
      s.latency = latency;
      s.offset = room.now - (now - Math.min(latency / 2, 200));
    }
    s.room = room;
    s.lastOk = now;
    if (!room.start) {
      if (room.public) return matchRoster(s);
      $("roster").innerHTML = room.drivers.map((p, i) => line(p, i ? "Ready" : "Host")).join("");
      const launch = $("launch");
      launch.disabled = !room.drivers[0].you || !others.length;
      launch.textContent = !room.drivers[0].you ? "Waiting for host" : others.length
        ? "Start race · " + room.drivers.length + "/4" : "Invite a driver";
      return;
    }
    if (!s.active) {
      clearInterval(s.clock);
      s.active = true;
      s.rivals = room.cpuRace
        ? cpuGrid(me.paint, ui.difficulty.level)
        : others.map((p) => ({ x: 0, z: 0, speed: 0, ghost: true, paint: p.paint }));
      sheet.classList.remove("net-panel");
      pause.innerHTML = '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M6 18 18 6"/></svg>';
      pause.setAttribute("aria-label", "Leave race");
      ui.start(room.course, me.paint);
      if (room.cpuRace) {
        gap.hidden = false;
        gap.textContent = "3 CPU rivals · " + ui.difficulty.level + " · " + track(room.course).name;
      }
    }
    others.forEach((p, i) => {
      const r = s.rivals[i];
      r.sample = p;
      r.out = p.out;
      r.brake = p.brake;
      r.speed = p.speed;
    });
    if (s.results) standings(s);
  }

  function schedule(s, delay) {
    if (session !== s) return;
    clearTimeout(s.timer);
    if (s.results && s.room.drivers.every((p) => p.out || p.ms)) return;
    let rate = !s.active ? 1200 : s.done ? 1500 : s.room.drivers.length > 1 ? 550 : 2600;
    // Ask the server to finalize a solo search as the displayed timer expires.
    if (s.room.cpuAt) {
      const remaining = s.room.cpuAt - s.offset - performance.now();
      rate = Math.min(rate, Math.max(100, remaining + 30));
    }
    s.timer = setTimeout(() => sync(s), delay ?? rate);
  }

  async function sync(s) {
    if (!s || session !== s || s.busy) return;
    s.busy = true;
    clearTimeout(s.timer);
    const sent = performance.now();
    const from = mine(s.room).ticks;
    const action = s.startRequested ? "start" : "sync";
    s.startRequested = false;
    let retry;
    try {
      const data = { action, code: s.room.code, from, inputs: s.log.slice(from, from + 2048) };
      const room = await request(data);
      if (session !== s) return;
      accept(s, room, sent);
      if (s.startRequested || (s.done && !mine(room).ms)) retry = 80;
    } catch (error) {
      if (session !== s) return;
      if (action === "start" && error.status === 400) status(error.message);
      else if (error.status === 425) retry = 450;
      else if ([400, 403, 404, 409, 410].includes(error.status) || performance.now() - s.lastOk > 25000) {
        reset();
        panel("Online / " + s.room.course, "Race ended", "<p></p>");
        sheet.querySelector("p").textContent = errorText(error);
        return;
      } else {
        if (!s.active || s.results) status("Reconnecting…");
        retry = 900;
      }
    } finally {
      s.busy = false;
      schedule(s, retry);
    }
  }

  function standings(s) {
    const me = mine(s.room);
    const sorted = s.room.drivers.concat(s.cpuResults ?? []).sort((a, b) =>
      (a.ms || Infinity) - (b.ms || Infinity) || Number(a.out) - Number(b.out) || b.z - a.z);
    $("finishList").innerHTML = sorted.map((p, i) =>
      line(p, p.ms ? time(p.ms) : p.out ? "DNF" : "Racing", p.ms ? i + 1 : 0)).join("");
    $("finishBoard").disabled = !me.ms;
    status(me.ms ? "" : "Checking inputs with the race server…");
    if (me.ms && !s.checked) {
      s.checked = true;
      request(null, s.room.course).then(({ rows }) => {
        if (s !== session) return;
        const you = rows.find((p) => p.you);
        if (you) $("worldPlace").textContent = "Global #" + you.place + " · Best " + time(you.ms);
      }).catch(() => {});
    }
  }

  function elapsed() {
    return (performance.now() + session.offset - session.room.start) / 1000;
  }

  function interpolate(dt, z) {
    const s = session;
    const t = elapsed();
    let nearest, delta = Infinity;
    if (s.room.cpuRace) advanceGrid(s.rivals, ui.road(), s.log.length);
    for (const r of s.rivals) {
      if (r.cpu) {
        // Pass through one another without blocking the player's camera.
        r.ghost = Math.abs(r.z - z) < 5;
        if (Math.abs(r.z - z) < Math.abs(delta)) { nearest = r; delta = r.z - z; }
        continue;
      }
      const p = r.sample;
      if (p.out) { r.z = -1000; continue; }
      const age = Math.max(0, t - p.ticks / HZ);
      // Draw a smoothed estimate only. Official placement always uses server finish times.
      const target = p.z + (p.ms ? 0 : Math.min(age, 1.6) * p.speed);
      const weight = 1 - Math.exp(-dt * 8);
      r.x += (p.x - r.x) * weight;
      r.z += p.ms ? 0 : p.speed * dt;
      r.z += (target - r.z) * weight;
      if (Math.abs(r.z - z) < Math.abs(delta)) { nearest = p; delta = r.z - z; }
    }
    const now = performance.now();
    gap.hidden = false;
    if (quitBy > now) gap.textContent = "Tap × again to leave";
    else if (now - s.lastOk > 5500) gap.textContent = "Reconnecting…";
    else if (nearest) gap.textContent = (nearest.cpu ? "CPU " : "") + nearest.name + " · " + (delta > 0 ? "+" : "") + Math.round(delta) + " m";
    else gap.hidden = true;
  }

  return {
    name, board,
    record(name) {
      return recordGrid(request, { name, course: ui.course(), paint: ui.paint(), difficulty: ui.difficulty.level });
    },
    init() {
      $("multiplayer").onclick = () => menu();
      $("leaderboard").onclick = () => board();
      const query = new URLSearchParams(location.search);
      if (query.has("room")) menu(ui.course(), query.get("room").toUpperCase().slice(0, 8));
      else if (query.has("board")) {
        const level = query.get("difficulty");
        const army = query.get("army")?.toUpperCase();
        board(track(army) ? army : ui.course(), boards.includes(level) ? level : ui.difficulty.level);
      }
      else if (query.has("match")) menu();
      window.addEventListener("pagehide", () => {
        if (session?.room.public && !session.active) exit();
      });
    },
    get active() { return !!session?.active; },
    get rivals() { return session.rivals; },
    get ticks() { return session.log.length; },
    input(bits) { session.log += bits.toString(16); },
    elapsed, interpolate, exit,
    confirmExit() {
      if (performance.now() < quitBy) exit();
      else {
        quitBy = performance.now() + 3500;
        gap.hidden = false;
        gap.textContent = "Tap × again to leave";
      }
    },
    finish() {
      session.done = true;
      if (session.room.cpuRace) session.cpuResults = cpuResults(session.rivals, ui.road());
      gap.hidden = true;
      sync(session);
    },
    results() {
      const s = session;
      s.results = true;
      panel(s.room.course + "c / " + track(s.room.course).name + (s.room.cpuRace ? " / " + ui.difficulty.level : ""), s.room.cpuRace ? "CPU race results" : "Race results", `
        <div id="finishList"></div><p class="highlight" id="worldPlace"></p>
        ${s.room.cpuRace ? "<p>CPU times are simulated. Only your time can enter the leaderboard.</p>" : ""}
        <div class="actions"><button class="primary" id="finishBoard">Leaderboard</button>
        <button class="secondary" id="again">Race again</button></div>`);
      $("finishBoard").onclick = () => board(s.room.course, "online");
      if (s.room.public) $("again").textContent = "Find next race";
      $("again").onclick = () => {
        exit();
        menu(s.room.course);
        if (s.room.public) $("find").click();
      };
      standings(s);
    },
  };
}
