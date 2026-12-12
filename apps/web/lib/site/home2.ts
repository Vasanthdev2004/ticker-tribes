/** The landing page uses the same indexer responses as the War Room. The game loads only on /race. */
import { stockLogo } from "../stock-logos";
import { relayEnabled } from "../relay/config";

import type { DropSummary } from "./drops-summary";
import { COMPANY, type Army, type CurrentWar, type ScorePoint, nextWarWindow, pct, rankArmies, short, signed, usd, utc } from "./data";
import { html, raw, type Raw } from "./html";
import { ARROW, footer2, shell2 } from "./shell2";

export interface Home2Data {
  armies: Army[];
  available: boolean;
  war: CurrentWar;
  timeline: ScorePoint[] | null;
  /** The first soldier on the ranks board, whose Shareholder Card the page shows; none before anyone enlists. */
  topSoldier: string | null;
  /** The configured Drops with their accepted check-ins (lib/site/drops-summary.ts). */
  drops: DropSummary[];
}

const TITLE = "Ticker Tribes: Stock armies and weekend racing on Base";
const DESCRIPTION = "Enlist in a stock army with $1 or more of its Coinbase tokenized stock on Base. Compete in the Weekend War or race the score charts in 3D.";

/** The company's mark on a white tile; the ticker in the brand colour where no permitted mark exists. */
function mark(ticker: string, size: number): Raw {
  const l = stockLogo(ticker);
  return l.src
    ? html`<span class="v2-mark${l.wide ? " is-wide" : ""}" style="--s: ${size}px" aria-hidden="true"><img src="${l.src}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async"></span>`
    : html`<span class="v2-mark is-type" style="--s: ${size}px; --brand: ${l.colour}" aria-hidden="true">${ticker}</span>`;
}

const UP = html`<svg class="rt-arrow" aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 16 16 4M5 4h11v11"/></svg>`;
const PAD = html`<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h8c3 0 4 2 5 7l.6 3.2c.45 2.9-2.5 4.1-4.3 2L15 15H9l-2.3 3.2c-1.8 2.1-4.3 1-4.3-2L3 13c1-5 2-7 5-7Z"/><path d="M6 10.5h4M8 8.5v4m7-1h.1m2-2h.1"/></svg>`;

function spark(points: ScorePoint[]) {
  if (points.length < 2) return null;
  const scores = points.map((p) => p.score);
  const min = Math.min(...scores);
  const range = Math.max(...scores) - min;
  const path = scores.map((score, i) => {
    const x = (i * 100) / (scores.length - 1);
    const y = range ? 23 - ((score - min) / range) * 22 : 12;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return html`<svg class="rt-spark" viewBox="0 0 100 24" aria-hidden="true" preserveAspectRatio="none"><polyline points="${path.join(" ")}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}

/** A new army can appear before its first Weekend War score. */
function standings(d: Home2Data) {
  const scores = d.war.available === false ? [] : d.war.war?.armies ?? [];
  const byRank = new Map(scores.map((row) => [row.ticker, row]));
  const rows = rankArmies(d.armies).map((army, i) => {
    const score = byRank.get(army.ticker);
    const known = d.available && army.snapshotAt !== null;
    const place = score?.rank ?? (!scores.length && known && army.activeMembers ? i + 1 : null);
    const history = score ? (d.timeline ?? []).filter(p => p.tribeId === score.tribeId).sort((a, b) => a.at - b.at) : [];
    const trend = spark(history);
    const direction = !score || !score.score ? "" : score.score > 0 ? "gain" : "loss";
    return { army, score, known, place, trend, direction, history };
  });
  return rows.sort((a, b) => (a.place ?? rows.length + 1) - (b.place ?? rows.length + 1));
}

type Table = ReturnType<typeof standings>;

function historyChart(points: ScorePoint[], ticker: string) {
  if (points.length < 2) return html`<p class="rt-pending">Waiting for two hourly scores to draw the chart.</p>`;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const values = points.map(p => p.score);
  const min = Math.min(...values);
  const range = Math.max(...values) - min;
  const coords = points.map(({ at, score }) => {
    const x = 600 * (at - first.at) / Math.max(1, last.at - first.at);
    const y = range ? 128 - 116 * (score - min) / range : 70;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });
  const time = (p: ScorePoint) => utc(p.at).split(", ")[1]!.slice(0, 5);
  return html`<div class="rt-plot" data-history="${JSON.stringify(points.map(p => [p.at, p.score]))}">
    <svg class="v2-chart" role="img" aria-label="${ticker} army points from ${signed(first.score)} to ${signed(last.score)}, ${utc(first.at)} to ${utc(last.at)}" viewBox="0 0 600 140" preserveAspectRatio="none">
      <defs><linearGradient id="area-${ticker}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="currentColor" stop-opacity=".15"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
      <path class="rt-gridline" d="M0 12H600 M0 70H600 M0 128H600" vector-effect="non-scaling-stroke"/>
      <polygon fill="url(#area-${ticker})" points="0,140 ${coords.join(" ")} 600,140"/>
      <polyline class="is-lead" points="${coords.join(" ")}" vector-effect="non-scaling-stroke"/>
    </svg>
    <span class="rt-marker" style="left:100%;top:${Number(coords[coords.length - 1]!.split(",")[1]) / 1.4}%"></span>
    <output hidden></output>
  </div>
  <div class="rt-axis"><span>${time(first)}</span><span>Hourly points · UTC</span><span>${time(last)}</span></div>`;
}

function board(d: Home2Data, rows: Table) {
  const war = d.war.war;
  const live = war?.status === "live" && d.war.available !== false;
  const label = d.war.available === false ? "Scores unavailable" : live ? "Live scores" : war ? "Final scores" : "Next round";
  const deadline = live ? war.endAt : (d.war.next ?? nextWarWindow(d.war.now)).startAt;
  const top = rows.filter(row => row.score).slice(0, 4);
  return html`<div class="v2-band" data-enter-media>
    <div class="v2-band__in v2-window rt-window" id="war">
      <div class="rt-toolbar">
        <a href="/war" class="rt-open">Weekend War ${UP}</a>
        <span class="rt-status">${live ? html`<i class="v2-live"></i>` : ""}${label}</span>
        ${d.war.available === false ? "" : html`<span class="rt-clock">${live ? "Ends in" : "Starts in"} <b data-until="${deadline}">${utc(deadline)}</b></span>`}
      </div>
      ${top.length ? html`<div class="rt-strip">
        <div class="rt-leaders" role="group" aria-label="Select an army to see its hourly score">
          ${top.map(({army, score, trend, direction}, i) => html`<button class="rt-pick ${direction}" type="button" aria-pressed="${String(i === 0)}" aria-controls="history-${army.ticker}">
            <span class="rt-place">${score!.rank}</span>${mark(army.ticker, 32)}<b>${army.ticker}</b>${trend}
            <span class="rt-score">${signed(score!.score)} <small>pts</small></span>
          </button>`)}
        </div>
        ${top.map(({army, score, history}, i) => html`<div id="history-${army.ticker}" class="rt-history"${i ? raw(" hidden") : ""}>
          <div class="rt-charttop"><a href="/army/${army.ticker}">${mark(army.ticker, 30)} ${army.ticker} Army ${UP}</a><strong>${signed(score!.score)} pts</strong></div>
          ${historyChart(history, army.ticker)}
        </div>`)}
      </div>` : html`<div class="rt-wait"><strong>${d.war.available === false ? "Scores unavailable" : war ? "Waiting for the first scores" : "The next Weekend War starts " + utc(deadline)}</strong>
        <a href="/war" class="v2-btn v2-btn--primary btn">Open the War Room ${ARROW}</a></div>`}
    </div>
  </div>`;
}

function hero(d: Home2Data, rows: Table) {
  return html`<section class="hero rt-hero" data-enter aria-labelledby="hero-h">
    <div class="wrap v2-wrap">
      <div class="rt-copy hero-text">
        ${!relayEnabled() ? html`<a class="rt-news" href="/race">${PAD} Race the Weekend ${ARROW}</a>`
          : html`<a class="rt-news" href="/race?relay=start"><span class="rt-flag" aria-hidden="true"></span> Pass the Wheel <i></i> NVDAc relay ${ARROW}</a>`}
        <h1 id="hero-h" data-moment="liquid-type" data-moment-opts='{"strength":0.35}'>Stocks are a team sport.</h1>
        <p class="v2-lead">Hold $1 in a tokenized stock on Base. Join its army and compete in the Weekend War.</p>
        <div class="v2-actions">
          <a class="v2-btn v2-btn--primary btn" href="#armies">Choose an army ${ARROW}</a>
          <a class="v2-btn v2-btn--quiet btn" href="/race">${PAD} Play 3D race</a>
        </div>
      </div>
      ${board(d, rows)}
    </div>
  </section>`;
}

function armies(d: Home2Data, rows: Table) {
  const w = d.war.war;
  const live = w?.status === "live";
  const next = d.war.next ?? nextWarWindow(d.war.now);
  const end = live ? w.endAt : next.startAt;
  const scored = rows.some((row) => row.score);
  return html`<section class="rt-roster rt-block" id="armies" aria-labelledby="armies-h">
  <div class="wrap v2-wrap">
    <div class="rt-intro">
      <div>
        <p class="rt-label">Weekend War <i></i> ${d.war.available === false ? "Scores unavailable" : html`${live ? "Ends in" : "Next in"} <b data-until="${end}">${utc(end)}</b>`}</p>
        <h2 id="armies-h">Choose an army</h2>
      </div>
      <p>One wallet, one army. Each new holder adds 100 points. A 1% price gain adds 10. <a href="/war">Open the War Room ${UP}</a></p>
    </div>
    <div class="rt-columns" aria-hidden="true"><span>Rank</span><span>Army</span><span>Active holders</span><span>${scored ? "Price move" : "Holdings"}</span><span>${scored ? live ? "War score" : "Final score" : "Score"}</span><span>View</span></div>
    <ol class="rt-ranking" aria-label="Armies and standings">
    ${rows.map(({ army: a, score, place, known, trend, direction }) => html`
      <li class="${direction}">
        <a class="rt-row" href="/army/${a.ticker}">
          <span class="rt-place">${place ? String(place).padStart(2, "0") : "—"}</span>
          <span class="rt-name">${mark(a.ticker, 34)}<strong>${a.ticker}</strong><small>${a.open ? COMPANY[a.ticker] : "Enlistment paused"}</small></span>
          <span class="rt-count">${known ? a.activeMembers.toLocaleString("en-US") : "—"}<span class="rt-sr"> active holders</span></span>
          <span class="rt-price">${scored ? score ? pct(score.priceMoveBps) : "—" : known ? usd(a.activeValueUsdMicros) : "—"}</span>
          <span class="rt-score">${trend}${score ? signed(score.score) : "—"}<span class="rt-sr"> points</span></span>
          ${UP}
        </a>
      </li>`)}
    </ol>
    <div class="rt-more">
      <span>${!d.available ? "Holder counts unavailable" : rows.some((r) => !r.known) ? "Missing counts await a daily snapshot" : "Holder counts update daily at 00:00 UTC"}${w && scored ? ` · Scores as of ${utc(w.scoredAt)}` : ""}</span>
      <div class="rt-stock-links">
        <a href="/war/match?a=NVDA&amp;b=TSLA">Compare armies ${UP}</a>
        <a href="/stocks">Explore stocks &amp; vote ${ARROW}</a>
      </div>
    </div>
  </div>
</section>`;
}

const COURSES = [
  { ticker: "NVDA", name: "Palm Coast" },
  { ticker: "TSLA", name: "Red Canyon" },
  { ticker: "SNDK", name: "Night Port" },
];

function race() {
  const pilot = relayEnabled();
  return html`<section id="race" class="rt-block rt-race" aria-labelledby="race-h" data-moment="iris-opens" data-moment-opts='{"from":"base"}'>
    <div class="wrap v2-wrap">
      <div class="rt-arcade">
        <div class="rt-story">
          <span class="rt-label"><span class="rt-flag" aria-hidden="true"></span> Race the Weekend</span>
          <h2 id="race-h">${pilot ? "Pass the Wheel" : "Race the weekend scores"}</h2>
          ${pilot ? html`<p>Take the first leg on Palm Coast. Verify your NVDAc holding and send a friend a link. They take over with your speed, lane and boost, no wallet needed.</p>
            <div class="rt-splits"><span>Captain <b>2,376 m</b></span><span>Guest <b>1,296 m</b></span></div>
            <a class="v2-btn v2-btn--primary btn rt-relay" href="/race?relay=start">Start a relay ${ARROW}</a>`
            : html`<p>Drive three circuits built from 52 hourly army scores. Race online or go for a personal best in a time trial.</p>
            <a class="v2-btn v2-btn--primary btn" href="/race">Enter the garage ${ARROW}</a>`}
        </div>
        <a class="rt-world m-zoom" href="${pilot ? "/race?relay=start" : "/race"}" aria-label="${pilot ? "Start a Palm Coast relay" : "Open the racing garage"}">
          <img src="/race/cover.jpg" alt="" width="1200" height="800" loading="lazy">
        </a>
      </div>
      <div class="rt-circuit-title"><h3>Race tracks</h3>
        <a href="/race?match=1">Find a race ${UP}</a><a href="/race?board=1">Global leaderboard ${UP}</a>
      </div>
      <div class="rt-circuits">
        ${COURSES.map(({ ticker, name }) => html`<a href="/race?army=${ticker}" class="rt-course m-zoom"><img src="/race/${ticker.toLowerCase()}.webp" width="540" height="270" alt="" loading="lazy"><span><small>${ticker}c</small>${name}</span>${UP}</a>`)}
      </div>
    </div>
  </section>`;
}

/** One Drop as a window: both groups against their targets, and what is still needed. Counts are stored check-ins. */
function dropWindow(x: DropSummary): Raw {
  const lanes = (["a", "b"] as const).map((k) => x.lanes[k]);
  const known = lanes.every((l) => l.count !== null);
  const short = lanes.filter((l) => l.count !== null && l.count < l.target).map((l) => `${l.target - l.count!} more ${l.name.replace(/ holders$/, "")} ${l.target - l.count! === 1 ? "holder" : "holders"}`);
  const status = !known ? "Counts unavailable" : x.cleared ? "Unlocked" : `Locked · needs ${short.join(" and ")}`;
  return html`<a class="v2-drop" href="${x.path}">
  <span class="v2-drop__top"><b>${x.title}</b><em${x.cleared ? raw(' class="is-open"') : ""}>${status}</em></span>
  <span class="v2-drop__release">${x.hosts.map((h) => html`<span><small>${h.name} commits</small>${h.release}</span>`)}</span>
  ${lanes.map((l) => {
    const n = l.count ?? 0;
    const ticker = l.symbol.replace(/c$/, "");
    return html`<span class="v2-drop__lane"><span class="v2-drop__name">${COMPANY[ticker] ? mark(ticker, 24) : ""}${l.name}</span><span class="v2-drop__bar" aria-hidden="true"><i style="--p: ${Math.min(1, n / l.target)}"></i></span><span class="v2-drop__n">${l.count === null ? "—" : `${n} of ${l.target}`}</span></span>`;
  })}
  <span class="v2-drop__foot">Holdings counted at Base block #${x.snapshotBlock}${x.countsAave ? ", Aave collateral included" : ""} <span class="v2-drop__go">Open the Drop ${ARROW}</span></span>
</a>`;
}

function clubhouse(d: Home2Data) {
  const drop = d.drops[0];
  return html`<section id="drops" class="rt-block rt-club" aria-labelledby="drops-h">
    <div class="wrap v2-wrap">
      <div class="rt-drop-head">
        <h2 id="drops-h">Holder Drops</h2>
        <p class="v2-lead">Two stock armies can open a release together. Each needs enough verified holders to check in.</p>
      </div>
      <div class="rt-club-grid">
        <div class="rt-release">${drop ? dropWindow(drop) : html`<p>Check <a href="/drops">the Drops board</a> for the next release.</p>`}</div>
        <ol class="rt-steps">
          <li><b>Check the targets</b><span>The host lists the release, the two stocks and the number of holders each group needs.</span></li>
          <li><b>Sign your check-in</b><span>One message confirms participation. Your balance at the snapshot block determines eligibility.</span></li>
          <li><b>Open the release</b><span>Both groups must reach their targets. Anyone can replay the public proof.</span></li>
        </ol>
      </div>
      <div class="v2-actions">
        <a class="v2-btn v2-btn--primary btn" href="/drops">Explore Drops ${ARROW}</a>
        <a class="v2-btn v2-btn--quiet btn" href="/proof#drops">Verify a Drop ${UP}</a>
      </div>
    </div>
  </section>`;
}

const QUESTIONS: [string, string][] = [
  ["Do I need a wallet to race?", "Solo races, public races and guest relay legs are free to play without a wallet. Publishing a relay as captain requires a signature from a wallet holding at least $1 of NVDAc. Racing does not earn Weekend War points."],
  ["When is the Weekend War?", "It starts Friday at 21:00 UTC and ends Monday at 00:00 UTC. Armies earn or lose 100 points per active holder gained or lost and 10 points per 1% price change, capped at a 20% move."],
  ["Does Ticker Tribes hold my stock?", "No. The registry holds no funds and only reads balances. The stock stays in your wallet."],
  ["Who can join an army?", "Anyone who can hold these stocks. Coinbase tokenized stocks are not sold to US persons."],
  ["What does it cost to enlist?", "Only the network fee. The minimum holding is $1 of the stock."],
  ["Can I switch armies?", "Yes, with $1 of the new stock. Your streak and rank start again."],
  ["Does a quick buy and sell count for the streak?", "No. Only wallets holding at the daily snapshot, just after 00:00 UTC, count."],
];

function questions(who: string | null): Raw {
  return html`<section class="rt-block rt-faq" id="questions" aria-labelledby="questions-h">
  <div class="wrap v2-wrap v2-faq">
    <div>
      <h2 id="questions-h">Questions</h2>
      <p class="v2-faq__note">Your Shareholder Card tracks your army, rank and holding streak. <a href="/ranks">See the ranks</a></p>
      <a class="rt-member" href="${who ? `/soldier/${who}` : "/ranks"}">
        <img src="/card/${who ?? "0x0000000000000000000000000000000000000000"}" width="1200" height="630" loading="lazy" decoding="async" alt="${who ? `View the Shareholder Card of ${short(who)}` : "Preview a Shareholder Card and explore the ranks"}">
      </a>
    </div>
    <div class="v2-faq__list">
      ${QUESTIONS.map(([q, a]) => html`<details><summary>${q}<i aria-hidden="true"></i></summary><p>${a}</p></details>`)}
      <div class="rt-references">
        <a class="v2-btn v2-btn--primary btn" href="/proof">Check the proof ${UP}</a>
        <a class="v2-btn v2-btn--quiet btn" href="https://github.com/Vasanthdev2004/ticker-tribes">Read the code ${UP}</a>
      </div>
    </div>
  </div>
</section>`;
}

export function homePage2(d: Home2Data): Raw {
  const rows = standings(d);
  const main = html`<main id="top" tabindex="-1">
    ${hero(d, rows)}
    ${armies(d, rows)}
    ${race()}
    ${clubhouse(d)}
    ${questions(d.topSoldier)}
  </main>`;
  const head = html`<script>document.documentElement.classList.add('m-enter');setTimeout(()=>document.documentElement.classList.add('m-enter-done'),700)</script>
    <link rel="stylesheet" href="/assets/motion/motion.css">
    <link rel="stylesheet" href="/tribes/landing.css">
    <script type="module" src="/assets/motion/motion.js"></script>
    <script type="module" src="/assets/moments/moments.js"></script>`;
  return shell2({ title: TITLE, description: DESCRIPTION, home: "", head }, main, footer2({ home: "", full: true }), false);
}
