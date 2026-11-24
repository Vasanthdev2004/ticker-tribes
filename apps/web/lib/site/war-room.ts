/**
 * The War Room (/war): the Weekend War as a live race. Armies slide to their rank as scores change, a chart of
 * every hourly scoring, and the feed of enlistments and defections. The page polls /war/live every 30 seconds
 * and moves the rows; everything shown comes from the indexer.
 */
import { STOCK_TOKENS } from "@ticker-tribes/shared";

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
import { shell, type ShellOptions } from "./shell";

const tickerOf = (id: number) => STOCK_TOKENS[id - 1]?.ticker ?? "?";

/** One row per army in rank order: the war's scores, or every army at zero before the first war. */
export function standings(war: CurrentWar, armies: Army[]): WarArmy[] {
  if (war.war?.armies.length) return war.war.armies;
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
  const rankNow = new Map((w?.armies ?? []).map((a) => [a.tribeId, a.rank]));
  const series = [...byArmy.entries()]
    .map(([id, pts]) => ({ id, pts, rank: rankNow.get(id) ?? pts.at(-1)!.rank }))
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
            rank <= 5 ? html`<circle class="tt-chart__dot is-${tone}" cx="${X(last.at)}" cy="${Y(last.score)}" r="3.5"/><text class="tt-chart__end is-${tone}" x="${X(last.at) + 8}" y="${Y(last.score) + 4}">${tickerOf(id)}</text>` : ""
          }`;
        })
      : html`<path class="tt-chart__line is-rest" d="M${PAD.l} ${Y(0)} L${W - PAD.r} ${Y(0)}" pathLength="1"/>`
  }
</svg>`;
}

/** The chart in a panel with its head: the home page's War Room picture and the War Room's own chart. */
export function scoreChart(war: CurrentWar, timeline: ScorePoint[], o: { compact?: boolean; wide?: boolean } = {}): Raw {
  const w = war.war;
  const next = war.next ?? nextWarWindow(war.now);
  const status = w?.status === "live" ? "Live" : w ? "Final" : `Starts ${utc(next.startAt)}`;
  const lead = w?.armies[0];
  return html`<div class="ui ui-panel tt-chartcard${o.compact ? " is-compact" : ""}" data-war-chart>
  <div class="tt-check__head"><b>${w ? `Score by hour · ${w.label}` : "Score by hour"}</b><span class="tt-chip">${status}</span></div>
  ${chartSvg(war, timeline, o.wide)}
  <div class="tt-check__line"><span>${lead && w ? `${lead.ticker} Army leads with ${signed(lead.score)}` : "Every army starts the war at 0"}</span><code>hourly</code></div>
</div>`;
}

// ── the race board ───────────────────────────────────────────────────────────────────────────────────

/** Each row sits at its rank (CSS transform from --rank), so a new order slides the rows into place. */
export function raceBoard(rows: WarArmy[]): Raw {
  const max = Math.max(100, ...rows.map((r) => Math.abs(r.score)));
  return html`<ol class="tt-race" style="--n: ${rows.length}" data-race>
  ${rows.map((r) => {
    const w = Math.round((Math.abs(r.score) / max) * 100);
    return html`<li class="tt-race__row${r.rank === 1 && r.score > 0 ? " is-lead" : ""}" style="--rank: ${r.rank}" data-army="${r.tribeId}">
      <span class="tt-race__rank" data-f="rank">${r.rank}</span>
      <a class="tt-race__army" href="/army/${r.ticker}">${stockMark(r.ticker, "sm")}<b class="tt-race__tick">${r.ticker}</b><span class="tt-race__name">${COMPANY[r.ticker] ?? r.ticker}</span></a>
      <span class="tt-race__track" aria-hidden="true"><span class="tt-race__bar${r.score < 0 ? " is-neg" : ""}" style="--w: ${w}" data-f="bar"></span></span>
      <span class="tt-race__stat hide-sm" data-f="holders">${signed(r.gained - r.lost)} holders</span>
      <span class="tt-race__stat hide-sm" data-f="price">${pct(r.priceMoveBps)}</span>
      <b class="tt-race__score" data-f="score">${signed(r.score)}</b>
    </li>`;
  })}
</ol>`;
}

// ── the feed ─────────────────────────────────────────────────────────────────────────────────────────

const ago = (now: number, ts: number) => {
  const s = Math.max(0, now - ts);
  return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86_400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86_400)} d ago`;
};

export function feed(list: Activity[], now: number): Raw {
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
  wars: War[];
  armies: Army[];
  timeline: ScorePoint[];
  activity: Activity[];
}

function statusPill(d: WarRoomData): Raw {
  const w = d.war.war;
  return w?.status === "live" ? html`<span class="tt-status is-live"><span class="app-live">Live</span></span>` : w ? html`<span class="tt-status">Final</span>` : html`<span class="tt-status">Next war</span>`;
}

/** The big clock beside the title: time to the end of a live war, else to the next war's start. */
function clock(d: WarRoomData): Raw {
  const w = d.war.war;
  const next = d.war.next ?? nextWarWindow(d.war.now);
  const live = w?.status === "live";
  const until = live ? w!.endAt : next.startAt;
  return html`<div class="tt-clock">
    ${statusPill(d)}
    <p class="tt-clock__label">${live ? "The war ends in" : "The next war starts in"}</p>
    <p class="tt-clock__time" data-until="${until}">${utc(until)}</p>
    <p class="tt-clock__at">${live ? `Monday 00:00 UTC` : utc(next.startAt)}</p>
  </div>`;
}

export function warRoomPage(d: WarRoomData, footer: Raw): Raw {
  const w = d.war.war;
  const rows = standings(d.war, d.armies);
  const lead = w?.armies[0];
  const gained = w ? w.armies.reduce((s, a) => s + a.gained, 0) : 0;
  const lost = w ? w.armies.reduce((s, a) => s + a.lost, 0) : 0;
  const o: ShellOptions = {
    title: "War Room: the Weekend War, live, on Ticker Tribes",
    description:
      "Every weekend from Friday 21:00 UTC the ten stock armies are scored on holders won and lost and the onchain price move. Live standings, the score by hour and every move.",
    home: "/",
    current: "war",
  };
  const finals = d.wars.filter((x) => x.status === "final");
  const top3 = w && w.armies.length >= 3 && w.armies[0]!.score !== 0 ? w.armies.slice(0, 3) : [];
  const main = html`<main id="top" class="app-main has-hero tt-room-page" data-war-live="${w?.status === "live" ? "1" : "0"}">
  ${pageHero({
    crumb: "Weekend War · Friday 21:00 to Monday 00:00 UTC",
    title: w ? html`War Room <span class="tt-phero__dim">${w.label}</span>` : "War Room",
    lead: w
      ? w.status === "live"
        ? "Ten armies, scored every hour from onchain data: holders won and lost, and the stock's onchain price move."
        : `${lead?.ticker ?? ""} Army won the war of ${w.label}. The board below is final; the next war starts on Friday.`
      : "Ten armies, scored every hour from Friday 21:00 UTC, while Wall Street is closed. Every army starts at 0.",
    side: clock(d),
    stats: [
      { label: "Leading", value: lead && w ? html`${lead.ticker} <small>${signed(lead.score)}</small>` : "None yet" },
      { label: "Holders won", value: signed(gained) },
      { label: "Holders lost", value: lost ? `−${lost}` : "0" },
      { label: "Last scored", value: w ? utc(w.scoredAt).slice(4, 17) : "Not started" },
    ],
    seed: 3,
  })}
  <div class="wrap">
    ${
      top3.length
        ? podium(
            top3.map((a, i) => ({
              place: i + 1,
              head: html`${stockMark(a.ticker, "md")} ${a.ticker} · ${COMPANY[a.ticker] ?? a.ticker}`,
              big: signed(a.score),
              meta: `${signed(a.gained - a.lost)} holders · ${pct(a.priceMoveBps)} price`,
              href: `/army/${a.ticker}`,
            })),
          )
        : ""
    }
    <div class="grid grid--top tt-room-grid">
      <div class="span-8">${panel("Standings", raceBoard(rows), { aside: html`<span data-war-updated>${w ? `Scored ${utc(w.scoredAt).slice(4)}` : "Every army at 0 until the war starts"}</span>` })}</div>
      <div class="span-4 start-9">${panel("Moves", html`<div data-war-feed>${feed(d.activity, d.war.now)}</div>`, { cls: "tt-panel--feed" })}</div>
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
        html`<p class="tt-panel__text">Scores are counted every hour from the start of the war; the board at Monday 00:00 UTC is final. Armies are ranked by score, then by holders gained. <a class="link" href="https://github.com/Vasanthdev2004/ticker-tribes/blob/main/docs/WEEKEND_WAR.md">Read the rules in full</a></p>`,
      )}</div>
      <div class="span-4 start-9">${panel(
        "Past wars",
        finals.length
          ? html`<table class="app-table"><thead><tr><th>War</th><th class="num">Winner</th></tr></thead><tbody>${finals.map(
              (x) => html`<tr><td>${x.label}</td><td class="num"><a href="/army/${tickerOf(x.winnerTribeId ?? 0)}">${tickerOf(x.winnerTribeId ?? 0)}</a></td></tr>`,
            )}</tbody></table>`
          : html`<p class="app-empty">No finished wars yet.</p>`,
      )}</div>
    </div>
  </div>
</main>
<script>${raw(LIVE_SCRIPT)}</script>`;
  return shell(o, main, footer);
}

/** What /war/live returns: the board's numbers, the chart and the feed, ready to drop in. */
export function liveJson(d: WarRoomData) {
  const w = d.war.war;
  return {
    status: w?.status ?? "waiting",
    updated: w ? `Scored ${utc(w.scoredAt).slice(4)}` : "Every army at 0 until the war starts",
    rows: standings(d.war, d.armies).map((r) => ({ id: r.tribeId, rank: r.rank, score: r.score, holders: r.gained - r.lost, price: r.priceMoveBps })),
    chart: scoreChart(d.war, d.timeline, { wide: true }).value,
    feed: feed(d.activity, d.war.now).value,
  };
}

/**
 * Polls /war/live every 30 seconds while the tab is visible and moves the rows to their new rank. The rows slide
 * by CSS (transform from --rank); new moves in the feed flash once. Under reduced motion the CSS keeps them still.
 */
const LIVE_SCRIPT = `(function(){
var page=document.querySelector('[data-war-live]');if(!page)return;
var signed=function(n){return n>0?'+'+n:n<0?'\\u2212'+(-n):'0'};
var pct=function(b){if(b===null)return 'n/a';return (b>0?'+':b<0?'\\u2212':'')+(Math.abs(b)/100).toFixed(2)+'%'};
function apply(d){
  var max=Math.max(100,...d.rows.map(function(r){return Math.abs(r.score)}));
  d.rows.forEach(function(r){var li=page.querySelector('[data-army="'+r.id+'"]');if(!li)return;
    var before=li.querySelector('[data-f=score]').textContent;
    li.style.setProperty('--rank',r.rank);li.classList.toggle('is-lead',r.rank===1&&r.score>0);
    li.querySelector('[data-f=rank]').textContent=r.rank;
    var s=li.querySelector('[data-f=score]');s.textContent=signed(r.score);
    var b=li.querySelector('[data-f=bar]');b.style.setProperty('--w',Math.round(Math.abs(r.score)/max*100));b.classList.toggle('is-neg',r.score<0);
    var h=li.querySelector('[data-f=holders]');if(h)h.textContent=signed(r.holders)+' holders';
    var p=li.querySelector('[data-f=price]');if(p)p.textContent=pct(r.price);
    if(before!==s.textContent){li.classList.remove('is-changed');void li.offsetWidth;li.classList.add('is-changed')}});
  var u=page.querySelector('[data-war-updated]');if(u)u.textContent=d.updated;
  var c=page.querySelector('[data-war-chart-host]');if(c)c.innerHTML=d.chart;
  var f=page.querySelector('[data-war-feed]');if(f){var seen={};f.querySelectorAll('[data-id]').forEach(function(x){seen[x.dataset.id]=1});
    f.innerHTML=d.feed;f.querySelectorAll('[data-id]').forEach(function(x){if(!seen[x.dataset.id]&&Object.keys(seen).length)x.classList.add('is-new')})}
}
function poll(){if(document.hidden)return;fetch('/war/live',{cache:'no-store'}).then(function(r){return r.ok?r.json():null}).then(function(d){if(d)apply(d)}).catch(function(){})}
setInterval(poll,30000);document.addEventListener('visibilitychange',poll);
})();`;
