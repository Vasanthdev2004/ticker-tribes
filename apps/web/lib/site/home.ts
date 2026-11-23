/**
 * The landing page (deal round 2): centred hero with the War Room window, the armies app-frame, the War Room,
 * a statement, ranks, how an army works, questions, the army picker, the close.
 */
import { RANKS, STOCK_TOKENS } from "@ticker-tribes/shared";

import {
  COMPANY,
  type Activity,
  type Army,
  type CurrentWar,
  type Member,
  type ScorePoint,
  nextWarWindow,
  pct,
  rankArmies,
  short,
  signed,
  usd,
  utc,
} from "./data";
import { html, raw, type Raw } from "./html";
import { MAIN_ACTION, arrow, footer, shell, type ShellOptions } from "./shell";
import { scoreChart } from "./war-room";

export interface HomeData {
  armies: Army[];
  live: boolean;
  war: CurrentWar;
  /** Streak leaders and recent activity of the top army, for the product window. */
  leaders: Member[];
  activity: Activity[];
  /** Every scoring of the current war, for the chart. */
  timeline: ScorePoint[];
}

const OPTIONS: ShellOptions = {
  title: "Ticker Tribes: army leaderboards for tokenized stocks on Base",
  description:
    "Hold $1 or more of a Coinbase tokenized stock in your own wallet to join its army, keep a daily hold streak, earn a rank, recruit friends and fight the Weekend War.",
  home: "",
  head: raw(`<script>document.documentElement.classList.add('mo-js');setTimeout(()=>document.documentElement.classList.add('mo-safe'),2500)</script>
<link rel="modulepreload" href="/assets/moments/moments.js">
<link rel="modulepreload" href="/assets/moments/lib.js">
<link rel="modulepreload" href="/assets/moments/letters-assemble/moment.js">
<link rel="modulepreload" href="/assets/moments/line-carries-colour/moment.js">`),
};

const holders = (n: number) => `${n} active`;

/** The War Room as a window: armies ranked by score, the rows arriving one by one (the hero's loop). */
function warWindow(d: HomeData, ranked: Army[]): Raw {
  const w = d.war.war;
  const rows = w
    ? w.armies.map((a) => ({ ticker: a.ticker, line: `${signed(a.gained - a.lost)} holders · ${pct(a.priceMoveBps)} price`, score: signed(a.score), rank: a.rank }))
    : ranked.map((a, i) => ({ ticker: a.ticker, line: `${holders(a.activeMembers)} at the start`, score: "0", rank: i + 1 }));
  const status = w?.status === "live" ? "Live" : w?.status === "final" ? `Final · ${w.label}` : utc((d.war.next ?? nextWarWindow(d.war.now)).startAt);
  return html`<div class="ui ui-panel ui-win tt-room" data-ui="window">
  <div class="ui-win__bar">
    <span class="ui-dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="ui-win__crumb">Ticker Tribes <i>/</i> <b>War Room</b></span>
    <span class="ui-spacer"></span>
    <span class="tt-chip">${status}</span>
  </div>
  <div class="ui-win__body">
    <nav class="ui-win__side" aria-hidden="true">
      <span class="ui-win__nav is-on">Standings<em>10</em></span>
      <span class="ui-win__nav">Score chart</span>
      <span class="ui-win__nav">Moves</span>
      <span class="ui-win__label">Points</span>
      <span class="ui-win__nav">+100 holder gained</span>
      <span class="ui-win__nav">−100 holder lost</span>
      <span class="ui-win__nav">±10 per 1% price</span>
    </nav>
    <div class="ui-win__main">
      <div class="ui-win__cols" aria-hidden="true"><span>Army</span><span>This war</span><span>Score</span><span>Rank</span></div>
      <ul class="ui-win__rows" data-ly-steps="520">
        ${rows.map(
          (r, i) =>
            html`<li class="ui-win__row" data-row${i < 5 ? raw(" data-step") : ""}><span class="ui-avatar tt-tick" data-tone="${(i % 5) + 1}">${r.ticker.slice(0, 2)}</span><span class="ui-win__who">${r.ticker} Army</span><span class="ui-win__sub">${r.line}</span><span class="ui-win__st${i === 0 ? " is-done" : ""}" data-st>${r.score}</span><span class="ui-win__age">#${r.rank}</span></li>`,
        )}
      </ul>
    </div>
  </div>
</div>`;
}

function hero(d: HomeData, ranked: Army[]): Raw {
  const w = d.war;
  const next = w.next ?? nextWarWindow(w.now);
  const pill = w.war?.status === "live" ? `Weekend War live until ${utc(w.war.endAt)}` : `Next Weekend War starts ${utc(next.startAt)}`;
  return html`<section class="hero hero--centred" data-enter aria-labelledby="hero-h">
    <div class="wrap"><div class="hero-text">
      <div class="hero__c">
        <a class="pill" href="/war"><span>${pill}</span><span class="muted">War Room</span></a>
        <h1 id="hero-h" aria-label="Army leaderboards for Base stocks"><span class="ly-mark" aria-hidden="true"></span> Army leaderboards for Base stocks</h1>
        <p class="hero__lead">Hold $1 or more of NVDA, TSLA or eight other Coinbase tokenized stocks in your own wallet and you are a soldier in that stock's army.</p>
        <div class="btn-row"><a class="btn btn--primary" href="#join">${MAIN_ACTION}</a><a class="btn btn--secondary" href="#armies">See the ten armies</a></div>
      </div>
      <div class="hero__window" data-fx="gradient-mesh" data-fx-palette='{"bg":"#050b22","surface":"#0b2a8f","accent":"#0052ff","ink":"#f4f6fa","muted":"#7f9bff"}' data-fx-seed="11" role="img" aria-label="The War Room: ten stock armies ranked by their Weekend War score">
        <div class="ly-piece" aria-hidden="true">${warWindow(d, ranked)}</div>
      </div>
    </div></div>
  </section>`;
}

/** The armies list as the kit's window fragment: one row per army, ranked by active holders. */
function armiesWindow(ranked: Army[], war: CurrentWar): Raw {
  return html`<div class="ui ui-panel ui-win" data-ui="window">
  <div class="ui-win__bar">
    <span class="ui-dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="ui-win__crumb">Ticker Tribes <i>/</i> <b>Armies</b></span>
    <span class="ui-spacer"></span>
  </div>
  <div class="ui-win__body">
    <nav class="ui-win__side" aria-hidden="true">
      <span class="ui-win__nav is-on">Armies<em>${ranked.length}</em></span>
      <span class="ui-win__nav">War${war.war?.status === "live" ? raw("<em>live</em>") : ""}</span>
      <span class="ui-win__nav">Ranks</span>
      <span class="ui-win__nav">Stats</span>
      <span class="ui-win__label">Top armies</span>
      ${ranked.slice(0, 3).map((a) => html`<span class="ui-win__nav"><span class="ui-win__hash">#</span>${a.ticker}</span>`)}
    </nav>
    <div class="ui-win__main">
      <div class="ui-win__cols" aria-hidden="true"><span>Army</span><span>Held</span><span>Holders</span><span>Rank</span></div>
      <ul class="ui-win__rows">
        ${ranked.map(
          (a, i) => html`<li class="ui-win__row" data-row><span class="ui-avatar tt-tick" data-tone="${(i % 5) + 1}">${a.ticker.slice(0, 2)}</span><span class="ui-win__who">${a.ticker} Army</span><span class="ui-win__sub">${COMPANY[a.ticker]} · ${usd(a.activeValueUsdMicros)} held</span><span class="ui-win__st${a.activeMembers > 0 ? " is-done" : ""}" data-st>${holders(a.activeMembers)}</span><span class="ui-win__age">#${i + 1}</span></li>`,
        )}
      </ul>
    </div>
  </div>
</div>`;
}

/** The open army beside the list: its facts, its streak leaders and its latest enlistments. */
function armyPane(a: Army, rank: number, d: HomeData): Raw {
  const token = STOCK_TOKENS.find((t) => t.ticker === a.ticker)!;
  const leaders = d.leaders.slice(0, 5);
  const recent = d.activity.slice(0, 4);
  const byId = new Map(d.armies.map((x) => [x.id, x.ticker]));
  return html`<div class="ui ui-panel tt-army">
  <div class="tt-army__head">
    <span class="ui-avatar tt-tick tt-tick--lg" data-tone="1">${a.ticker.slice(0, 2)}</span>
    <div><b>${a.ticker} Army</b><small>${COMPANY[a.ticker]} · ${token.symbol} on Base</small></div>
    <span class="ui-spacer"></span>
    <span class="tt-chip">#${rank} of 10</span>
  </div>
  <div class="tt-army__stats">
    <div><small>Active holders</small><b>${a.activeMembers}</b></div>
    <div><small>Enlisted</small><b>${a.members}</b></div>
    <div><small>Held by active</small><b>${usd(a.activeValueUsdMicros)}</b></div>
    <div><small>Minimum</small><b>$1.00</b></div>
  </div>
  <div class="tt-army__label">Hold-streak leaders</div>
  ${
    leaders.length
      ? leaders.map(
          (m, i) => html`<div class="tt-row"><span class="tt-row__n">${i + 1}</span><span class="tt-row__who">${short(m.account)}</span><span class="tt-row__meta">${usd(m.valueUsdMicros)}</span><span class="tt-chip${m.active ? "" : " tt-chip--off"}">${m.currentStreak}-day streak</span></div>`,
        )
      : html`<div class="tt-row tt-row--empty">No soldiers yet. The first wallet to enlist is Soldier #1.</div>`
  }
  <div class="tt-army__label">Latest moves</div>
  ${
    recent.length
      ? recent.map(
          (x) => html`<div class="tt-row"><span class="tt-row__n">${x.kind === "defect" ? "⇄" : x.kind === "leave" ? "−" : "+"}</span><span class="tt-row__who">${short(x.account)}</span><span class="tt-row__meta">${
            x.kind === "defect"
              ? `defected ${byId.get(x.fromTribeId ?? 0) ?? "?"} → ${byId.get(x.toTribeId ?? 0) ?? "?"}`
              : x.kind === "leave"
                ? `left ${byId.get(x.fromTribeId ?? 0) ?? "?"}`
                : `enlisted in ${byId.get(x.toTribeId ?? 0) ?? "?"}`
          }</span><span class="tt-row__tx">tx ${x.txHash.slice(0, 8)}</span></div>`,
        )
      : html`<div class="tt-row tt-row--empty">Every enlistment and defection is listed here with its transaction.</div>`
  }
  <div class="tt-army__label">How this army is counted</div>
  <div class="tt-row"><span class="tt-row__n">1</span><span class="tt-row__who">Balance</span><span class="tt-row__meta">${token.symbol} tokens in your own wallet</span></div>
  <div class="tt-row"><span class="tt-row__n">2</span><span class="tt-row__who">Price</span><span class="tt-row__meta">Chainlink ${a.ticker} feed, at most 4 days old</span></div>
  <div class="tt-row"><span class="tt-row__n">3</span><span class="tt-row__who">Snapshot</span><span class="tt-row__meta">daily, just after 00:00 UTC</span></div>
</div>`;
}

function armies(d: HomeData, ranked: Army[]): Raw {
  const top = ranked[0]!;
  return html`<section class="section" id="armies" aria-labelledby="armies-h">
    <div class="wrap">
      <div class="grid grid--top">
        <h2 class="span-5" id="armies-h">Ten armies on one board</h2>
        <p class="span-6 start-7 tt-lede">Each army is one stock. Armies rank by active holders: wallets holding $1 or more at the daily snapshot. <a class="link" href="/army/${top.ticker}">Open the ${top.ticker} Army</a></p>
      </div>
      <div class="ui app fill" role="img" aria-label="The army board beside the open ${top.ticker} Army: its holders, streak leaders and latest moves">
        <div class="app__pane app__pane--list">${armiesWindow(ranked, d.war)}</div>
        <div class="app__pane app__pane--open">${armyPane(top, 1, d)}</div>
      </div>
    </div>
  </section>`;
}

function war(d: HomeData): Raw {
  const w = d.war;
  const next = w.next ?? nextWarWindow(w.now);
  return html`<section class="section" id="war" aria-labelledby="war-h">
    <div class="wrap">
      <div class="grid grid--top">
        <div class="span-5 stack-5">
          <h2 id="war-h">A war every weekend</h2>
          <p class="t-lead">From Friday 21:00 UTC to Monday 00:00, while Wall Street is closed, armies are scored every hour on the holders they win and lose.</p>
          <ul class="rows">
            <li><span class="rows__name">Holder gained</span><span class="rows__value">+100</span></li>
            <li><span class="rows__name">Holder lost</span><span class="rows__value">−100</span></li>
            <li><span class="rows__name">Price move, per 1%</span><span class="rows__value">±10</span></li>
          </ul>
          <a class="link" href="/war">Open the War Room</a>
        </div>
        <div class="frame frame--lit span-6 start-7 tt-warframe" role="img" aria-label="${w.war ? `The score of every army through the Weekend War ${w.war.label}` : `The score chart of the next Weekend War, starting ${utc(next.startAt)}`}">
          ${scoreChart(d.war, d.timeline, { compact: true })}
        </div>
      </div>
    </div>
  </section>`;
}

/** One statement in its own screen; its letters fly into the line (the page's first moment). */
function statement(): Raw {
  return html`<section class="section" id="soldier" data-moment="letters-assemble" aria-labelledby="soldier-h">
    <div class="wrap">
      <h2 class="mo-la__type" id="soldier-h">Every holder is a soldier</h2>
      <p class="mo-la__sub">Your wallet gets a soldier number when it enlists. The daily snapshot keeps your streak, and the streak and your recruits set your rank.</p>
    </div>
  </section>`;
}

/** The rank ladder, on the surface ground; a line climbs through it and brings it in (the second moment). */
function ranks(): Raw {
  return html`<section class="section ground-surface" id="ranks" data-moment="line-carries-colour" data-moment-opts='{"from": "base"}' aria-labelledby="ranks-h">
    <div class="wrap">
      <div class="grid grid--top">
        <div class="span-5 stack-5">
          <h2 id="ranks-h">The rank ladder, Recruit to General</h2>
          <p class="t-lead">A rank needs a hold streak, and from Sergeant up, recruits who stayed. Sell below $1 and the streak and the rank start again.</p>
          <a class="link" href="/ranks">See the ranks board</a>
        </div>
        <div class="span-6 start-7">
          <table class="tt-ladder">
            <thead><tr><th>Rank</th><th class="num">Hold streak</th><th class="num">Recruits</th></tr></thead>
            <tbody>
              ${[...RANKS].reverse().map(
                (r) => html`<tr><td><span class="tt-rank" data-level="${r.level}">${r.level}</span>${r.name}</td><td class="num">${r.streak ? `${r.streak} ${r.streak === 1 ? "day" : "days"}` : "enlisted"}</td><td class="num">${r.recruits || "none"}</td></tr>`,
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </section>`;
}

function how(): Raw {
  return html`<section class="section ground-surface" id="how" aria-labelledby="how-h">
    <div class="wrap">
      <div class="section-head">
        <h2 id="how-h">Join an army in 3 steps</h2>
      </div>
      <div class="grid fill">
        <article class="card card--open span-4">
          <h3 class="t-card">Enlist with $1 of the stock</h3>
          <p>Buy $5 on Base and enlist in one go, or use stock you already hold.</p>
          <div class="panel tt-fig" aria-hidden="true">
            <div class="ui ui-panel tt-check">
              <div class="tt-check__head"><b>Holding check</b><span class="tt-chip">Active</span></div>
              <div class="tt-check__line"><span>Tokens in your wallet</span><code>balanceOf</code></div>
              <div class="tt-check__line"><span>× Chainlink price</span><code>latestRoundData</code></div>
              <div class="tt-check__sum"><span>At least</span><b>$1.00</b></div>
            </div>
          </div>
        </article>
        <article class="card card--open span-4">
          <h3 class="t-card">Hold through each snapshot</h3>
          <p>Each day at $1 or more just after 00:00 UTC adds a day to your streak.</p>
          <div class="panel tt-fig" aria-hidden="true">
            <div class="ui ui-panel tt-week">
              <div class="tt-check__head"><b>Daily snapshots</b><span class="tt-chip">Streak 2</span></div>
              <div class="tt-week__days">
                <div class="is-on"><small>Mon</small><b>1</b></div>
                <div class="is-on"><small>Tue</small><b>2</b></div>
                <div class="is-on"><small>Wed</small><b>3</b></div>
                <div class="is-off"><small>Thu</small><b>0</b></div>
                <div class="is-on"><small>Fri</small><b>1</b></div>
                <div class="is-on"><small>Sat</small><b>2</b></div>
                <div><small>Sun</small><b>·</b></div>
              </div>
            </div>
          </div>
        </article>
        <article class="card card--open span-4">
          <h3 class="t-card">Share your recruit link</h3>
          <p>A recruit counts for you once they have held $1 for 24 hours.</p>
          <div class="panel tt-fig" aria-hidden="true">
            <div class="ui ui-panel tt-check">
              <div class="tt-check__head"><b>Recruit link</b><span class="tt-chip">Counted</span></div>
              <div class="tt-link"><code>/army/NVDA?ref=0xYou</code></div>
              <div class="tt-check__line"><span>Held $1 for 24 hours</span><code>snapshot</code></div>
              <div class="tt-check__sum"><span>Your recruits</span><b>+1</b></div>
            </div>
          </div>
        </article>
      </div>
    </div>
  </section>`;
}

function questions(): Raw {
  return html`<section class="section" id="questions" aria-labelledby="questions-h">
    <div class="wrap">
      <div class="grid grid--top">
        <div class="span-5 stack-4">
          <h2 id="questions-h">Questions</h2>
          <p>The contract, the indexer and the scoring rules are open source.</p>
          <p><a class="link" href="https://github.com/Vasanthdev2004/ticker-tribes">Read the code on GitHub</a></p>
        </div>
        <div class="faq span-6 start-7">
          <div class="faq__item"><h3>Does Ticker Tribes hold my stock?</h3><p>No. The registry holds no funds and only reads balances.</p></div>
          <div class="faq__item"><h3>Who can join an army?</h3><p>Anyone who can hold these stocks. They are not sold to US persons.</p></div>
          <div class="faq__item"><h3>What does the enlist transaction cost?</h3><p>Only the network fee. The minimum holding is $1.</p></div>
          <div class="faq__item"><h3>Can I switch armies?</h3><p>Yes, with $1 of the new stock. Your streak and rank restart.</p></div>
          <div class="faq__item"><h3>Does a quick buy and sell count for the streak?</h3><p>No. Only holders at the snapshot count.</p></div>
        </div>
      </div>
    </div>
  </section>`;
}

function join(ranked: Army[], d: HomeData): Raw {
  const half = Math.ceil(ranked.length / 2);
  const col = (list: Army[], offset: number) => html`<ul class="rows tt-pick span-4${offset ? " start-5" : ""}">
          ${list.map(
            (a, i) => html`<li><a class="tt-pick__link" href="/army/${a.ticker}"><span class="tt-tick tt-tick--row" aria-hidden="true">${a.ticker}</span><span class="tt-pick__name">${a.ticker} Army<small>${COMPANY[a.ticker]} · #${offset + i + 1}</small></span><span class="tt-pick__n">${holders(a.activeMembers)}</span></a></li>`,
          )}
        </ul>`;
  // The Shareholder Card of the top army's streak leader, or of Soldier #1 before anyone has enlisted.
  const top = ranked[0]!;
  const leader = d.leaders[0];
  return html`<section class="section" id="join" style="--hm: 2" aria-labelledby="join-h">
    <div class="wrap">
      <div class="section-head">
        <h2 id="join-h">Pick one of ten armies. <span class="muted">One army per wallet at a time.</span></h2>
      </div>
      <div class="grid">
        ${col(ranked.slice(0, half), 0)}
        ${col(ranked.slice(half), half)}
        <div class="frame frame--lit span-4 start-9 tt-warframe" role="img" aria-label="A Shareholder Card: ${top.ticker} Army, a soldier's number and hold streak">
          <div class="ui ui-panel tt-card">
            <div class="tt-card__top"><span class="tt-tick tt-tick--row">${top.ticker}</span><span class="tt-chip">${leader?.active === false ? "Inactive" : "Active"}</span></div>
            <b class="tt-card__army">${top.ticker} Army</b>
            <span class="tt-card__who">${leader ? short(leader.account) : "Your wallet"}</span>
            <div class="tt-card__figs">
              <div><small>Hold streak</small><b>${leader ? `${leader.currentStreak} days` : "Day 1"}</b></div>
              <div><small>Recruits</small><b>${leader ? leader.recruitCount : 0}</b></div>
              <div><small>Holding</small><b>${leader ? usd(leader.valueUsdMicros) : "$1.00+"}</b></div>
            </div>
            <div class="tt-check__line"><span>Shareholder Card</span><code>tickertribes</code></div>
          </div>
        </div>
      </div>
    </div>
  </section>`;
}

export function homePage(d: HomeData): Raw {
  const ranked = rankArmies(d.armies);
  const main = html`<main id="top">
  ${hero(d, ranked)}
  ${armies(d, ranked)}
  ${war(d)}
  ${statement()}
  ${ranks()}
  ${how()}
  ${questions()}
  ${join(ranked, d)}
</main>`;
  return shell(OPTIONS, main, footer(OPTIONS, { h2: "Join an army with $1 of stock", line: "Enlisting costs a network fee. The stock stays in your wallet." }));
}

export { arrow };
