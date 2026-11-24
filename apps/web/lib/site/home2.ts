/**
 * The home page, second design: a light, mostly greyscale page in Base's official palette (brand.base.org/color:
 * Base Blue #0000FF, white, the grey ramp) with blue kept for the main action and one highlight a screen, soft grey
 * tiles with a caption under each, pill buttons and a lot of air. Its stylesheet is public/v2.css; it does not load
 * the earlier design kit. Every number is the indexer's; nothing measured shows a dash.
 */
import { RANKS, STOCK_TOKENS } from "@ticker-tribes/shared";

import { stockLogo } from "../stock-logos";

import { COMPANY, type Army, type CurrentWar, type ScorePoint, nextWarWindow, pct, rankArmies, short, signed, usd, utc } from "./data";
import { html, raw, type Raw } from "./html";
import { insignia } from "./kit";
import { THEME_KEY } from "./theme";

export interface Home2Data {
  armies: Army[];
  available: boolean;
  war: CurrentWar;
  timeline: ScorePoint[] | null;
  /** The first soldier on the ranks board, whose Shareholder Card the page shows; none before anyone enlists. */
  topSoldier: string | null;
}

const TITLE = "Ticker Tribes: army leaderboards for tokenized stocks on Base";
const DESCRIPTION = "Enlist in a stock army with $1 or more of its Coinbase tokenized stock on Base. Keep a hold streak, recruit friends and compete in the Weekend War.";

const RING = raw('<svg class="v2-ring" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 5.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z"/></svg>');
const ARROW = raw('<svg class="v2-arrow" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 6h9M6.5 2.5 10 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>');

/** The company's mark on a white tile; the ticker in the brand colour where no permitted mark exists. */
function mark(ticker: string, size: number): Raw {
  const l = stockLogo(ticker);
  return l.src
    ? html`<span class="v2-mark${l.wide ? " is-wide" : ""}" style="--s: ${size}px" aria-hidden="true"><img src="${l.src}" alt="" decoding="async"></span>`
    : html`<span class="v2-mark is-type" style="--s: ${size}px; --brand: ${l.colour}" aria-hidden="true">${ticker}</span>`;
}

function nav(): Raw {
  return html`<header class="v2-nav">
  <div class="v2-wrap v2-nav__in">
    <a class="v2-brand" href="/">${RING}<span>Ticker Tribes</span></a>
    <nav class="v2-nav__links" aria-label="Main">
      <a href="#armies">Armies</a><a href="/war">War</a><a href="/ranks">Ranks</a><a href="/stats">Stats</a><a href="#questions">Questions</a>
    </nav>
    <div class="v2-nav__end">
      <button class="v2-theme" type="button" data-theme-toggle aria-label="Switch between light and dark">
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="4" fill="currentColor"/><path d="M10 1.5v2.2M10 16.3v2.2M1.5 10h2.2M16.3 10h2.2M4 4l1.5 1.5M14.5 14.5 16 16M4 16l1.5-1.5M14.5 5.5 16 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
      </button>
      <a class="v2-btn v2-btn--primary v2-btn--sm" href="#armies">Choose an army</a>
    </div>
  </div>
</header>`;
}

/** The War Room as a window: every army with this war's score, or its active holders before a war starts. */
function board(d: Home2Data): Raw {
  const w = d.war.war;
  const down = d.war.available === false || !d.available;
  const live = w?.status === "live";
  const next = d.war.next ?? nextWarWindow(d.war.now);
  const until = live ? w!.endAt : next.startAt;
  const rows = w?.armies?.length
    ? w.armies.map((a) => ({ ticker: a.ticker, line: `${signed(a.gained - a.lost)} holders · ${pct(a.priceMoveBps)} price`, value: signed(a.score), rank: `${a.rank}`, top: a.rank === 1 }))
    : rankArmies(d.armies).map((a, i) => {
        const measured = !down && a.snapshotAt !== null;
        const placed = measured && a.activeMembers > 0;
        return {
          ticker: a.ticker,
          line: measured ? `${usd(a.activeValueUsdMicros)} held` : down ? "Data unavailable" : "Awaiting first snapshot",
          value: measured ? `${a.activeMembers.toLocaleString("en-US")} active` : "—",
          rank: placed ? `${i + 1}` : "·",
          top: placed && i === 0,
        };
      });
  return html`<div class="v2-window" role="img" aria-label="The War Room: the ten stock armies and their standing">
  <div class="v2-window__bar">
    <span class="v2-window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="v2-window__title">War Room</span>
    <span class="v2-window__status">${live ? html`<i class="v2-live"></i>Live · ends in ` : w ? "Final · next war in " : "Next war in "}<b data-until="${until}">${utc(until)}</b></span>
  </div>
  <div class="v2-window__cols" aria-hidden="true"><span></span><span>Army</span><span>${w ? "This war" : "Holding"}</span><span>${w ? "Score" : "Holders"}</span></div>
  <ol class="v2-window__rows">
    ${rows.map(
      (r) =>
        html`<li${r.top ? raw(' class="is-top"') : ""}><span class="v2-window__rank">${r.rank}</span><span class="v2-window__army">${mark(r.ticker, 32)}<b>${r.ticker} Army</b><small>${COMPANY[r.ticker] ?? r.ticker}</small></span><span class="v2-window__line">${r.line}</span><span class="v2-window__value">${r.value}</span></li>`,
    )}
  </ol>
</div>`;
}

function hero(d: Home2Data): Raw {
  return html`<section class="v2-hero" aria-labelledby="hero-h">
  <div class="v2-wrap v2-hero__words">
    <span class="v2-hero__mark">${RING}</span>
    <h1 id="hero-h">Army leaderboards<br>for Base stocks.</h1>
    <p class="v2-lead">Hold $1 of a tokenized stock in your own wallet, join its army and fight the Weekend War.</p>
    <div class="v2-actions"><a class="v2-btn v2-btn--primary" href="#armies">Choose an army</a><a class="v2-btn v2-btn--quiet" href="/war">Open the War Room ${ARROW}</a></div>
  </div>
  <div class="v2-band">
    <div class="v2-band__in">${board(d)}</div>
  </div>
</section>`;
}

function statement(): Raw {
  return html`<section class="v2-statement" aria-label="When the war runs">
  <div class="v2-wrap">
    <span class="v2-dot" aria-hidden="true"></span>
    <p>Wall Street closes on Friday.<br>The war starts at 21:00 UTC.</p>
  </div>
</section>`;
}

/** Ten marks drifting round the ring: one army per stock. Positions are percentages of the stage. */
const ORBIT: [number, number, number][] = [
  [9, 16, -7], [27, 4, 5], [70, 6, -4], [88, 20, 8], [3, 56, 6],
  [20, 76, -5], [42, 88, 4], [64, 84, -6], [84, 68, 5], [93, 46, -8],
];

function orbit(): Raw {
  return html`<section class="v2-orbit" aria-labelledby="orbit-h">
  <div class="v2-orbit__stage" aria-hidden="true">
    <span class="v2-orbit__ring">${RING}</span>
    ${STOCK_TOKENS.map((t, i) => {
      const [x, y, r] = ORBIT[i % ORBIT.length]!;
      return html`<span class="v2-orbit__card" style="--x: ${x}%; --y: ${y}%; --r: ${r}deg; --d: ${(i % 5) * -1.3}s">${mark(t.ticker, 56)}<b>${t.ticker}</b></span>`;
    })}
  </div>
  <div class="v2-wrap v2-orbit__words">
    <h2 id="orbit-h">Ten stocks. Ten armies.</h2>
    <p class="v2-lead">One army for each Coinbase tokenized stock on Base. Your wallet can serve in one at a time.</p>
  </div>
</section>`;
}

function armies(d: Home2Data): Raw {
  const ranked = rankArmies(d.armies);
  const snapshotAt = Math.max(0, ...ranked.map((a) => a.snapshotAt ?? 0));
  const status = !d.available ? "Army data is temporarily unavailable" : snapshotAt ? `Counted at the daily snapshot · ${utc(snapshotAt)}` : "Awaiting the first daily snapshot";
  return html`<section class="v2-section" id="armies" aria-labelledby="armies-h">
  <div class="v2-wrap">
    <div class="v2-head">
      <h2 id="armies-h">Pick your army.</h2>
      <p class="v2-head__note">${status}</p>
    </div>
    <ul class="v2-armies">
      ${ranked.map((a, i) => {
        const measured = d.available && a.snapshotAt !== null;
        const placed = measured && a.activeMembers > 0;
        return html`<li>
          <a class="v2-army" href="/army/${a.ticker}">
            <span class="v2-tile v2-army__tile">
              <span class="v2-army__rank">${placed ? `#${i + 1}` : ""}</span>
              ${mark(a.ticker, 72)}
              <span class="v2-army__go">Open ${ARROW}</span>
            </span>
            <span class="v2-cap"><b>${a.ticker} Army.</b> ${measured ? html`${a.activeMembers.toLocaleString("en-US")} active ${a.activeMembers === 1 ? "holder" : "holders"}.` : html`${COMPANY[a.ticker] ?? a.ticker}.`}</span>
          </a>
        </li>`;
      })}
    </ul>
  </div>
</section>`;
}

/** One line per army over the war's hourly scores; the leader in Base blue. Empty before the first scoring. */
function chart(d: Home2Data): Raw | null {
  const w = d.war.war;
  const t = d.timeline;
  if (!w?.armies?.length || !t || t.length < 2) return null;
  const W = 640;
  const H = 240;
  const scores = t.map((p) => p.score);
  const lo = Math.min(0, ...scores);
  const hi = Math.max(1, ...scores);
  const span = Math.max(1, w.endAt - w.startAt);
  const x = (at: number) => ((Math.min(Math.max(at, w.startAt), w.endAt) - w.startAt) / span) * W;
  const y = (s: number) => H - ((s - lo) / (hi - lo)) * (H - 16) - 8;
  const leader = w.armies.find((a) => a.rank === 1)?.tribeId;
  const lines = w.armies.map((a) => {
    const pts = t.filter((p) => p.tribeId === a.tribeId).sort((p, q) => p.at - q.at);
    if (pts.length < 2) return html``;
    return html`<polyline class="${a.tribeId === leader ? "is-lead" : ""}" points="${pts.map((p) => `${x(p.at).toFixed(1)},${y(p.score).toFixed(1)}`).join(" ")}"/>`;
  });
  return html`<svg class="v2-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Each army's score through the Weekend War ${w.label}"><line class="v2-chart__zero" x1="0" x2="${W}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"/>${lines}</svg>`;
}

function features(d: Home2Data): Raw {
  const w = d.war.war;
  const who = d.topSoldier;
  const c = chart(d);
  const lead = w?.armies?.find((a) => a.rank === 1);
  return html`<section class="v2-section" id="war" aria-labelledby="war-h">
  <div class="v2-wrap">
    <div class="v2-head v2-head--centre">
      <h2 id="war-h">A war every weekend.</h2>
      <p class="v2-lead">Friday 21:00 UTC to Monday 00:00, while the stock market is closed.</p>
    </div>
    <div class="v2-bento">
      <article class="v2-cell v2-cell--wide">
        <div class="v2-tile v2-tile--pad">
          ${
            c
              ? html`<div class="v2-chartbox"><p class="v2-chartbox__top">${lead ? html`${mark(lead.ticker, 28)}<b>${lead.ticker} Army</b><span>${signed(lead.score)}</span>` : ""}<em>${w!.status === "live" ? "Live" : `Final · ${w!.label}`}</em></p>${c}<p class="v2-chartbox__axis"><span>Fri 21:00</span><span>Sat</span><span>Sun</span><span>Mon 00:00</span></p></div>`
              : html`<div class="v2-week" aria-hidden="true"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span class="is-on">Fri</span><span class="is-on">Sat</span><span class="is-on">Sun</span><i></i></div>`
          }
        </div>
        <p class="v2-cap"><b>Scored every hour.</b> Armies are ranked by score, then by holders gained. <a href="/war">Open the War Room</a></p>
      </article>
      <article class="v2-cell">
        <div class="v2-tile v2-tile--pad">
          <dl class="v2-rules">
            <div><dt>Holder gained</dt><dd>+100</dd></div>
            <div><dt>Holder lost</dt><dd class="is-neg">−100</dd></div>
            <div><dt>Per 1% price move</dt><dd>±10</dd></div>
          </dl>
        </div>
        <p class="v2-cap"><b>Three numbers.</b> That is the whole score.</p>
      </article>
      <article class="v2-cell">
        <div class="v2-tile v2-tile--pad">
          <ol class="v2-ladder">
            ${[...RANKS].reverse().map((r) => html`<li>${insignia(r.level, 30)}<b>${r.name}</b><span>${r.streak ? `${r.streak} d` : "enlisted"}${r.recruits ? ` · ${r.recruits} ${r.recruits === 1 ? "recruit" : "recruits"}` : ""}</span></li>`)}
          </ol>
        </div>
        <p class="v2-cap"><b>Recruit to General.</b> A hold streak and recruits who stayed set your rank. <a href="/ranks">See the ranks</a></p>
      </article>
      <article class="v2-cell v2-cell--wide">
        <div class="v2-tile v2-tile--card">
          ${who ? html`<a href="/soldier/${who}" aria-label="The soldier page of ${short(who)}">` : ""}<img src="/card/${who ?? "0x0000000000000000000000000000000000000000"}" width="1200" height="630" loading="lazy" decoding="async" alt="${who ? `The Shareholder Card of ${short(who)}` : "A Shareholder Card before anyone has enlisted"}">${who ? raw("</a>") : ""}
        </div>
        <p class="v2-cap"><b>Every soldier has a number.</b> It goes on your Shareholder Card with your army, rank and streak.</p>
      </article>
    </div>
  </div>
</section>`;
}

const QUESTIONS: [string, string][] = [
  ["Does Ticker Tribes hold my stock?", "No. The registry holds no funds and only reads balances. The stock stays in your wallet."],
  ["Who can join an army?", "Anyone who can hold these stocks. Coinbase tokenized stocks are not sold to US persons."],
  ["What does it cost to enlist?", "Only the network fee. The minimum holding is $1 of the stock."],
  ["Can I switch armies?", "Yes, with $1 of the new stock. Your streak and rank start again."],
  ["Does a quick buy and sell count for the streak?", "No. Only wallets holding at the daily snapshot, just after 00:00 UTC, count."],
];

function questions(): Raw {
  return html`<section class="v2-section" id="questions" aria-labelledby="questions-h">
  <div class="v2-wrap v2-faq">
    <div>
      <h2 id="questions-h">Questions</h2>
      <p class="v2-faq__note">The contract, the indexer and the scoring rules are open source. <a href="https://github.com/Vasanthdev2004/ticker-tribes">Read the code</a></p>
    </div>
    <div class="v2-faq__list">
      ${QUESTIONS.map(([q, a]) => html`<details><summary>${q}<i aria-hidden="true"></i></summary><p>${a}</p></details>`)}
    </div>
  </div>
</section>`;
}

function footer(): Raw {
  return html`<footer class="v2-footer">
  <div class="v2-wrap">
    <div class="v2-cta">
      <h2>Join an army with $1 of stock.</h2>
      <a class="v2-btn v2-btn--primary" href="#armies">Choose an army</a>
    </div>
    <div class="v2-footer__cols">
      <div><h3>Armies</h3>${STOCK_TOKENS.slice(0, 5).map((t) => html`<a href="/army/${t.ticker}">${t.ticker} Army</a>`)}</div>
      <div><h3>More armies</h3>${STOCK_TOKENS.slice(5).map((t) => html`<a href="/army/${t.ticker}">${t.ticker} Army</a>`)}</div>
      <div><h3>Game</h3><a href="/war">War Room</a><a href="/ranks">Ranks</a><a href="/stats">Stats</a><a href="#questions">Questions</a></div>
      <div><h3>Open source</h3><a href="https://github.com/Vasanthdev2004/ticker-tribes">Code on GitHub</a></div>
      <p class="v2-footer__legal">© 2026 Ticker Tribes. Not available to US persons. Not investment advice. Stock names, tickers and logos are trademarks of their owners.</p>
    </div>
  </div>
  <p class="v2-footer__word" aria-hidden="true">tribes</p>
</footer>`;
}

/** Before paint: the stored theme. After load: the theme button and the countdown. */
const BOOT = `try{if(localStorage.getItem('${THEME_KEY}')==='dark')document.documentElement.dataset.theme='dark'}catch(e){}`;
const SCRIPT = `(()=>{const r=document.documentElement;document.querySelector('[data-theme-toggle]')?.addEventListener('click',()=>{const d=r.dataset.theme==='dark';if(d)delete r.dataset.theme;else r.dataset.theme='dark';try{localStorage.setItem('${THEME_KEY}',d?'light':'dark')}catch(e){}});const c=document.querySelector('[data-until]');const u=Number(c&&c.dataset.until);if(u){const p=n=>String(n).padStart(2,'0');const t=()=>{let s=Math.max(0,u-Math.floor(Date.now()/1000));const d=Math.floor(s/86400);s%=86400;c.textContent=(d?d+'d ':'')+p(Math.floor(s/3600))+':'+p(Math.floor(s%3600/60))+':'+p(s%60)};t();setInterval(t,1000)}})()`;

export function homePage2(d: Home2Data): Raw {
  return html`<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${TITLE}</title>
<meta name="description" content="${DESCRIPTION}">
<meta property="og:title" content="${TITLE}">
<meta property="og:description" content="${DESCRIPTION}">
<meta property="og:type" content="website">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#ffffff">
<script>${raw(BOOT)}</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap">
<link rel="stylesheet" href="/v2.css">
</head>
<body>
<a class="v2-skip" href="#top">Skip to content</a>
${nav()}
<main id="top">
${hero(d)}
${statement()}
${orbit()}
${armies(d)}
${features(d)}
${questions()}
</main>
${footer()}
<script>${raw(SCRIPT)}</script>
</body>
</html>`;
}
