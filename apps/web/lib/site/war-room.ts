/**
 * The War Room (/war): the Weekend War as a live race. Armies slide to their rank as scores change, a chart of
 * every hourly scoring, and the feed of enlistments and defections. The page polls /war/live every 30 seconds
 * and moves the rows; everything shown comes from the indexer.
 */
import {
  COMPANY,
  type Activity,
  type Army,
  type CurrentWar,
  type ScorePoint,
  type War,
  type WarArmy,
  nextWarWindow,
  pct,
  rankArmies,
  short,
  signed,
  utc,
} from "./data";
import { html, raw, type Raw } from "./html";
import { pageHero, panel, podium, stockMark } from "./kit";
import type { ShellOptions } from "./shell";
import { shell2 as shell } from "./shell2";

/** One row per army in rank order: the war's scores, or every army at zero before the first war. */
export function standings(war: CurrentWar, armies: Army[]): WarArmy[] {
  if (war.available === false) return [];
  if (war.war) return war.war.armies;
  return rankArmies(armies).map((a, i) => ({
    tribeId: a.id,
    ticker: a.ticker,
    rank: i + 1,
    score: 0,
    gained: 0,
    lost: 0,
    startActive: a.activeMembers,
    active: a.activeMembers,
    priceMoveBps: 0,
  }));
}

// ── the score chart ──────────────────────────────────────────────────────────────────────────────────

const PAD = { l: 44, r: 56, t: 16, b: 32 };

/** An SVG line per army through every scoring of the war, the leaders in blue, the rest grey. */
export function chartSvg(war: CurrentWar, timeline: ScorePoint[], wide = false): Raw {
  const W = wide ? 1100 : 640;
  const H = wide ? 380 : 320;
  const w = war.war;
  const win = w ?? war.next ?? nextWarWindow(war.now);
  const x0 = win.startAt;
  const x1 = win.endAt;
  const scores = timeline.map((p) => p.score);
  const top = Math.max(100, ...scores);
  const bottom = Math.min(-100, ...scores);
  const X = (t: number) => PAD.l + ((Math.min(Math.max(t, x0), x1) - x0) / (x1 - x0)) * (W - PAD.l - PAD.r);
  const Y = (s: number) => PAD.t + ((top - s) / (top - bottom)) * (H - PAD.t - PAD.b);

  const byArmy = new Map<number, ScorePoint[]>();
  for (const p of timeline) byArmy.set(p.tribeId, [...(byArmy.get(p.tribeId) ?? []), p]);
  const current = new Map((w?.armies ?? []).map((a) => [a.tribeId, a]));
  const series = [...byArmy.entries()]
    .map(([id, pts]) => ({ id, pts, rank: current.get(id)?.rank ?? pts.at(-1)!.rank }))
    .sort((a, b) => b.rank - a.rank); // the leaders drawn last, on top

  const days = [
    { t: x0, label: "Fri 21:00" },
    { t: x0 + 15 * 3600, label: "Sat" },
    { t: x0 + 39 * 3600, label: "Sun" },
    { t: x1, label: "Mon 00:00" },
  ];
  const ticks = [top, 0, bottom];

  return html`<svg class="tt-chart" viewBox="0 0 ${W} ${H}" aria-hidden="true">
  ${ticks.map((s) => html`<line class="tt-chart__grid${s === 0 ? " is-zero" : ""}" x1="${PAD.l}" x2="${W - PAD.r}" y1="${Y(s)}" y2="${Y(s)}"/><text class="tt-chart__y" x="${PAD.l - 8}" y="${Y(s) + 4}">${signed(s)}</text>`)}
  ${days.map((d, i) => html`<text class="tt-chart__x${i === 0 ? " is-start" : i === days.length - 1 ? " is-end" : ""}" x="${X(d.t)}" y="${H - 8}">${d.label}</text>`)}
  ${
    series.length
      ? series.map(({ id, pts, rank }) => {
          const d = pts.map((p, i) => `${i ? "L" : "M"}${X(p.at).toFixed(1)} ${Y(p.score).toFixed(1)}`).join(" ");
          const last = pts.at(-1)!;
          const tone = rank === 1 ? "lead" : rank <= 3 ? "top" : "rest";
          return html`<path class="tt-chart__line is-${tone}" d="${d}" pathLength="1"/>${
            rank <= 5 ? html`<circle class="tt-chart__dot is-${tone}" cx="${X(last.at)}" cy="${Y(last.score)}" r="3.5"/><text class="tt-chart__end is-${tone}" x="${X(last.at) + 8}" y="${Y(last.score) + 4}">${current.get(id)?.ticker ?? ""}</text>` : ""
          }`;
        })
      : html`<path class="tt-chart__line is-rest" d="M${PAD.l} ${Y(0)} L${W - PAD.r} ${Y(0)}" pathLength="1"/>`
  }
</svg>`;
}

/** The chart in a panel with its head: the home page's War Room picture and the War Room's own chart. */
export function scoreChart(war: CurrentWar, timeline: ScorePoint[] | null, o: { compact?: boolean; wide?: boolean } = {}): Raw {
  const w = war.war;
  const next = war.next ?? nextWarWindow(war.now);
  const status = war.available === false ? "Unavailable" : w?.status === "live" ? "Live" : w ? "Final" : `Starts ${utc(next.startAt)}`;
  const lead = w?.armies[0];
  const summary = lead && w
    ? w.status === "live" && w.armies.every((a) => a.score === 0)
      ? "Every army is at 0"
      : `${lead.ticker} Army ${w.status === "final" ? "finished first" : "leads"} with ${signed(lead.score)}`
    : w ? "No scores yet" : "Every army starts the war at 0";
  return html`<div class="ui ui-panel tt-chartcard${o.compact ? " is-compact" : ""}" data-war-chart>
  <div class="tt-check__head"><b>${w ? `Score by hour · ${w.label}` : "Score by hour"}</b><span class="tt-chip">${status}</span></div>
  ${timeline === null || war.available === false
    ? html`<p class="app-empty">Score history is temporarily unavailable.</p>`
    : html`${chartSvg(war, timeline, o.wide)}<div class="tt-check__line"><span>${summary}</span><code>hourly</code></div>`}
</div>`;
}

// ── the race board ───────────────────────────────────────────────────────────────────────────────────

/** Each row sits at its rank (CSS transform from --rank), so a new order slides the rows into place. */
export function raceBoard(rows: WarArmy[]): Raw {
  const max = scoreScale(rows);
  return html`<ol class="tt-race" style="--n: ${rows.length}" data-race>${rows.map((r) => raceRow(r, max))}</ol>`;
}

const scoreScale = (rows: WarArmy[]) => Math.max(100, ...rows.map((r) => Math.abs(r.score)));

function raceRow(r: WarArmy, max: number): Raw {
  const w = Math.round((Math.abs(r.score) / max) * 100);
  return html`<li class="tt-race__row${r.rank === 1 && r.score > 0 ? " is-lead" : ""}" style="--rank: ${r.rank}" data-army="${r.tribeId}">
      <span class="tt-race__rank" data-f="rank">${r.rank}</span>
      <a class="tt-race__army" href="/army/${r.ticker}">${stockMark(r.ticker, "sm")}<b class="tt-race__tick">${r.ticker}</b><span class="tt-race__name">${COMPANY[r.ticker] ?? r.ticker}</span></a>
      <b class="tt-race__score" data-f="score">${signed(r.score)}</b>
      <span class="tt-race__details"><span class="tt-race__stat" data-f="holders">${signed(r.gained - r.lost)} net holders</span><span class="tt-race__stat" data-f="price">${pct(r.priceMoveBps)} price</span></span>
      <span class="tt-race__track" aria-hidden="true"><span class="tt-race__bar${r.score < 0 ? " is-neg" : ""}" style="--w: ${w}" data-f="bar"></span></span>
    </li>`;
}

// ── the feed ─────────────────────────────────────────────────────────────────────────────────────────

const ago = (now: number, ts: number) => {
  const s = Math.max(0, now - ts);
  return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86_400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86_400)} d ago`;
};

export function feed(list: Activity[] | null, now: number, armies: Army[]): Raw {
  const tickerOf = (id: number) => armies.find((army) => army.id === id)?.ticker ?? "—";
  if (!list) return html`<p class="app-empty">Recent moves are temporarily unavailable.</p>`;
  if (!list.length) return html`<p class="app-empty">Enlistments and defections appear here as they happen, each with its transaction.</p>`;
  return html`<ul class="tt-feed">
  ${list.map(
    (x) => html`<li class="tt-feed__item" data-id="${x.id}">
      <span class="tt-feed__icon is-${x.kind}" aria-hidden="true">${x.kind === "defect" ? "⇄" : x.kind === "leave" ? "−" : "+"}</span>
      <span class="tt-feed__text"><a class="mono" href="/soldier/${x.account}">${short(x.account)}</a> ${
        x.kind === "defect"
          ? html`defected from ${tickerOf(x.fromTribeId ?? 0)} to <b>${tickerOf(x.toTribeId ?? 0)}</b>`
          : x.kind === "leave"
            ? html`left ${tickerOf(x.fromTribeId ?? 0)}`
            : html`enlisted in <b>${tickerOf(x.toTribeId ?? 0)}</b>`
      }</span>
      <a class="tt-feed__when" href="https://basescan.org/tx/${x.txHash}">${ago(now, x.timestamp)}</a>
    </li>`,
  )}
</ul>`;
}

// ── the page ─────────────────────────────────────────────────────────────────────────────────────────

export interface WarRoomData {
  war: CurrentWar;
  wars: War[] | null;
  armies: Army[];
  timeline: ScorePoint[] | null;
  activity: Activity[] | null;
}

const UNAVAILABLE = "Live updates are temporarily unavailable. Retrying automatically.";

function roomView(d: WarRoomData) {
  const w = d.war.war;
  const status = d.war.available === false ? "unavailable" : w?.status ?? "waiting";
  const lead = w?.armies[0];
  const winner = w?.armies.find((a) => a.tribeId === w.winnerTribeId);
  const anyScore = w?.armies.some((a) => a.score !== 0);
  const leader = w?.status === "final" ? winner : anyScore ? lead : undefined;
  const next = d.war.next ?? nextWarWindow(d.war.now);
  const live = w?.status === "live";
  const boundary = live ? w.endAt : next.startAt;
  const until = d.war.now < boundary ? boundary : null;
  const stamp = w ? html`<time datetime="${new Date(w.scoredAt * 1000).toISOString()}">${utc(w.scoredAt).slice(4)}</time>` : null;
  const rows = standings(d.war, d.armies);
  const topThree = w && w.armies.length >= 3 && anyScore ? w.armies.slice(0, 3) : [];

  return {
    status,
    until,
    boundary,
    rows,
    parts: {
      title: w ? html`War Room <span class="tt-phero__dim">${w.label}</span>` : html`War Room`,
      intro: html`${live
        ? "Every hour, armies earn points for net holder gains and their stock’s onchain price movement."
        : w && winner
          ? `${winner.ticker} Army won the war of ${w.label}. The board below is final.`
          : "Armies compete every weekend on active holders and onchain price movement."}`,
      phase: live
        ? html`<span class="tt-status is-live"><span class="app-live">Live</span></span>`
        : html`<span class="tt-status">${w ? "Final" : status === "unavailable" ? "Updates unavailable" : until ? "Next war" : "Awaiting scores"}</span>`,
      "clock-label": html`${until ? live ? "The war ends in" : "The next war starts in" : live ? "Scheduled end" : "Scheduled start"}`,
      "clock-at": until ? html`${utc(boundary)}` : html``,
      "lead-label": html`${w?.status === "final" ? "Winner" : "Leading"}`,
      leader: leader ? html`${leader.ticker} <small>${signed(leader.score)}</small>` : status === "unavailable" ? html`—` : html`<small>None yet</small>`,
      gained: html`${status === "unavailable" ? "—" : signed(w?.armies.reduce((s, a) => s + a.gained, 0) ?? 0)}`,
      lost: html`${status === "unavailable" ? "—" : signed(-(w?.armies.reduce((s, a) => s + a.lost, 0) ?? 0))}`,
      // a word, not a time: dash when the indexer is down (the status pill says why), else a small note that fits the tile
      timestamp: stamp ?? (status === "unavailable" ? html`—` : html`<small>Not started</small>`),
      updated: stamp ? html`Scored ${stamp}` : html`${status === "unavailable" ? "" : "Awaiting the first score"}`,
      empty: rows.length
        ? html``
        : html`<p class="app-empty">${status === "unavailable" ? "Standings are temporarily unavailable." : "No army scores yet."}</p>`,
      podium: topThree.length
        ? podium(topThree.map((a, i) => ({
            place: i + 1,
            head: html`${stockMark(a.ticker, "md")} ${a.ticker} · ${COMPANY[a.ticker] ?? a.ticker}`,
            big: signed(a.score),
            meta: `${signed(a.gained - a.lost)} holders · ${pct(a.priceMoveBps)} price`,
            href: `/army/${encodeURIComponent(a.ticker)}`,
          })))
        : html``,
      history: pastWars(d.wars, d.armies),
    },
  };
}

function pastWars(wars: War[] | null, armies: Army[]): Raw {
  if (wars === null) return html`<p class="app-empty">Past wars are temporarily unavailable.</p>`;
  const finals = wars.filter((w) => w.status === "final");
  if (!finals.length) return html`<p class="app-empty">No finished wars yet.</p>`;
  return html`<table class="app-table"><thead><tr><th>War</th><th class="num">Winner</th></tr></thead><tbody>${finals.map((w) => {
    const ticker = armies.find((a) => a.id === w.winnerTribeId)?.ticker;
    return html`<tr><td>${w.label}</td><td class="num">${ticker ? html`<a href="/army/${ticker}">${ticker}</a>` : "—"}</td></tr>`;
  })}</tbody></table>`;
}

export function warRoomPage(d: WarRoomData, footer: Raw): Raw {
  const { status, until, boundary, rows, parts } = roomView(d);
  const o: ShellOptions = {
    title: "War Room: the Weekend War, live, on Ticker Tribes",
    path: "/war",
    embedButton: "Open the War Room",
    description:
      "Every weekend from Friday 21:00 UTC the stock armies are scored on holders won and lost and the onchain price move. Live standings, the score by hour and every move.",
    home: "/",
    current: "war",
  };
  const main = html`<main id="top" class="app-main has-hero tt-room-page" data-war-status="${status}">
  ${pageHero({
    crumb: "Weekend War · Friday 21:00 to Monday 00:00 UTC",
    title: html`<span data-war-part="title">${parts.title}</span>`,
    lead: html`<span data-war-part="intro">${parts.intro}</span>`,
    actions: html`<a class="btn btn--primary" href="/war/match?a=NVDA&amp;b=TSLA">Challenge a rival</a><a class="btn btn--secondary" href="/race">Race the Weekend</a>`,
    side: html`<div class="tt-clock">
      <div data-war-part="phase">${parts.phase}</div>
      <p class="tt-clock__label" data-war-part="clock-label">${parts["clock-label"]}</p>
      <p class="tt-clock__time" data-war-until="${until}">${utc(boundary)}</p>
      <p class="tt-clock__at" data-war-part="clock-at">${parts["clock-at"]}</p>
    </div>`,
    stats: [
      { label: html`<span data-war-part="lead-label">${parts["lead-label"]}</span>`, value: html`<span data-war-part="leader">${parts.leader}</span>` },
      { label: "Holders won", value: html`<span data-war-part="gained">${parts.gained}</span>` },
      { label: "Holders lost", value: html`<span data-war-part="lost">${parts.lost}</span>` },
      { label: "Last scored", value: html`<span data-war-part="timestamp">${parts.timestamp}</span>` },
    ],
    seed: 3,
  })}
  <div class="wrap">
    <div data-war-part="podium">${parts.podium}</div>
    <div class="grid grid--top tt-room-grid">
      <div class="span-8">${panel("Standings", html`<p class="tt-room-updated" data-war-error aria-live="polite">${status === "unavailable" ? UNAVAILABLE : ""}</p><div data-war-part="empty">${parts.empty}</div>${raceBoard(rows)}`, { cls: "tt-standings", aside: html`<span data-war-part="updated">${parts.updated}</span>` })}</div>
      <div class="span-4 start-9">${panel("Moves", html`<div data-war-feed>${feed(d.activity, d.war.now, d.armies)}</div>`, { cls: "tt-panel--feed" })}</div>
    </div>
    ${panel("Score by hour", html`<div class="tt-room-chart" data-war-chart-host>${scoreChart(d.war, d.timeline, { wide: true })}</div>`, { aside: "Every army's score at each hourly scoring" })}
    <div class="tt-rules">
      <div class="tt-rule"><b>+100</b><span>Holder gained</span><p>A wallet that was not an active holder when the war started and is one now.</p></div>
      <div class="tt-rule is-neg"><b>−100</b><span>Holder lost</span><p>An active holder at the start that sold below $1 or defected.</p></div>
      <div class="tt-rule"><b>±10</b><span>Per 1% price move</span><p>The stock's Aerodrome USDC pool, 30-minute average, counted up to 20%.</p></div>
    </div>
    <div class="grid grid--top">
      <div class="span-8">${panel(
        "How a war is won",
        html`<p class="tt-panel__text">The board updates hourly until Monday at 00:00 UTC. The highest score wins. Holders gained break a tie. <a class="link" href="https://github.com/Vasanthdev2004/ticker-tribes/blob/main/docs/WEEKEND_WAR.md">Read the rules in full</a></p><div class="tt-war-links btn-row"><a class="btn btn--primary" href="/#armies">Choose an army</a>${process.env.TICKER_CUPS ? html`<a class="btn btn--secondary" href="/cups">Stockholder Cups</a>` : ""}${process.env.TICKER_DROPS ? html`<a class="btn btn--secondary" href="/drops">Explore Drops</a>` : ""}</div>`,
      )}</div>
      <div class="span-4 start-9">${panel("Past wars", html`<div data-war-part="history">${parts.history}</div>`)}</div>
    </div>
  </div>
</main>
<script>${raw(LIVE_SCRIPT)}</script>`;
  return shell(o, main, footer);
}

/** What /war/live returns: the board's numbers, the chart and the feed, ready to drop in. */
export function liveJson(d: WarRoomData) {
  const { status, until, boundary, parts, rows } = roomView(d);
  const max = scoreScale(rows);
  return {
    status,
    updated: d.war.war ? `Scored ${utc(d.war.war.scoredAt).slice(4)}` : "Awaiting the first score",
    until,
    boundary: utc(boundary),
    parts: Object.fromEntries(Object.entries(parts).map(([name, part]) => [name, part.value])),
    rows: rows.map((r) => ({
      id: r.tribeId,
      rank: r.rank,
      score: r.score,
      holders: r.gained - r.lost,
      price: r.priceMoveBps,
      scoreText: signed(r.score),
      holdersText: `${signed(r.gained - r.lost)} net holders`,
      priceText: `${pct(r.priceMoveBps)} price`,
      width: Math.round((Math.abs(r.score) / max) * 100),
      lead: r.rank === 1 && r.score > 0,
      negative: r.score < 0,
      html: raceRow(r, max).value,
    })),
    chart: scoreChart(d.war, d.timeline, { wide: true }).value,
    feed: feed(d.activity, d.war.now, d.armies).value,
  };
}

/**
 * Polls /war/live every 30 seconds while the tab is visible and moves the rows to their new rank. The rows slide
 * by CSS (transform from --rank); new moves in the feed flash once. Under reduced motion the CSS keeps them still.
 */
const LIVE_SCRIPT = `(function(){
const page = document.querySelector('[data-war-status]');
if (!page) return;
const board = page.querySelector('[data-race]');
const clock = page.querySelector('[data-war-until]');
const notice = page.querySelector('[data-war-error]');
const chart = page.querySelector('[data-war-chart-host]');
const feed = page.querySelector('[data-war-feed]');
const parts = new Map(Array.from(page.querySelectorAll('[data-war-part]'), node => [node.dataset.warPart, node]));
const lastHtml = new WeakMap();
const pad = n => String(n).padStart(2, '0');

function tick() {
  const until = Number(clock.dataset.warUntil);
  if (!until) return;
  const seconds = Math.max(0, Math.floor(until - Date.now() / 1000));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor(seconds % 86400 / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  clock.textContent = (days ? days + 'd ' : '') + pad(hours) + ':' + pad(minutes) + ':' + pad(seconds % 60);
}

function replace(node, html) {
  if ((lastHtml.get(node) ?? node.innerHTML) !== html) node.innerHTML = html;
  lastHtml.set(node, html);
}

function updateRows(rows) {
  const current = new Map(Array.from(board.children, row => [Number(row.dataset.army), row]));
  board.style.setProperty('--n', rows.length);
  const focused = document.activeElement;
  rows.forEach((r, i) => {
    let row = current.get(r.id);
    current.delete(r.id);
    if (!row) {
      board.insertAdjacentHTML('beforeend', r.html);
      row = board.lastElementChild;
    }
    if (board.children[i] !== row) board.insertBefore(row, board.children[i]);
    const score = row.querySelector('[data-f=score]');
    const changed = score.textContent !== r.scoreText;
    row.style.setProperty('--rank', r.rank);
    row.classList.toggle('is-lead', r.lead);
    row.querySelector('[data-f=rank]').textContent = r.rank;
    score.textContent = r.scoreText;
    const bar = row.querySelector('[data-f=bar]');
    bar.style.setProperty('--w', r.width);
    bar.classList.toggle('is-neg', r.negative);
    row.querySelector('[data-f=holders]').textContent = r.holdersText;
    row.querySelector('[data-f=price]').textContent = r.priceText;
    if (changed) {
      row.classList.remove('is-changed');
      void row.offsetWidth;
      row.classList.add('is-changed');
    }
  });
  current.forEach(row => row.remove());
  if (board.contains(focused) && document.activeElement !== focused) focused.focus({ preventScroll: true });
}

function apply(data) {
  page.dataset.warStatus = data.status;
  notice.textContent = '';
  for (const [name, html] of Object.entries(data.parts)) {
    const part = parts.get(name);
    if (part) replace(part, html);
  }
  clock.dataset.warUntil = data.until ?? '';
  if (data.until) tick();
  else clock.textContent = data.boundary;
  updateRows(data.rows);
  replace(chart, data.chart);
  const previous = new Set(Array.from(feed.querySelectorAll('[data-id]'), node => node.dataset.id));
  replace(feed, data.feed);
  if (previous.size) feed.querySelectorAll('[data-id]').forEach(node => {
    if (!previous.has(node.dataset.id)) node.classList.add('is-new');
  });
}

let pending = false;
async function poll() {
  if (document.hidden || pending) return;
  pending = true;
  try {
    const response = await fetch('/war/live', { cache: 'no-store', signal: AbortSignal.timeout(12000) });
    if (response.ok) apply(await response.json());
    else notice.textContent = ${JSON.stringify(UNAVAILABLE)};
  } catch {
    notice.textContent = ${JSON.stringify(UNAVAILABLE)};
  } finally {
    pending = false;
  }
}
tick();
setInterval(tick, 1000);
setInterval(poll, 30000);
document.addEventListener('visibilitychange', poll);
})();`;
