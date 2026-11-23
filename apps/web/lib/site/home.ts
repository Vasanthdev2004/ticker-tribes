/** The landing page: hero, the product window, how an army works, the Weekend War, the army picker, questions. */
import { STOCK_TOKENS } from "@ticker-tribes/shared";

import {
  COMPANY,
  type Activity,
  type Army,
  type CurrentWar,
  type Member,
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

export interface HomeData {
  armies: Army[];
  live: boolean;
  war: CurrentWar;
  /** Streak leaders and recent activity of the top army, for the product window. */
  leaders: Member[];
  activity: Activity[];
}

const OPTIONS: ShellOptions = {
  title: "Ticker Tribes: army leaderboards for tokenized stocks on Base",
  description:
    "Hold $1 or more of a Coinbase tokenized stock in your own wallet to join its army, keep a daily hold streak, recruit friends and fight the Weekend War.",
  home: "",
  head: raw(`<script>document.documentElement.classList.add('mo-js');setTimeout(()=>document.documentElement.classList.add('mo-safe'),2500)</script>
<link rel="modulepreload" href="/assets/moments/moments.js">
<link rel="modulepreload" href="/assets/moments/lib.js">
<link rel="modulepreload" href="/assets/moments/pinned-chapters/moment.js">
<link rel="modulepreload" href="/assets/moments/word-highlight/moment.js">`),
};

const holders = (n: number) => `${n} active`;

/** The armies list as the kit's window fragment: one row per army, ranked. */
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
      <span class="ui-win__nav">Recruits</span>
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

function hero(d: HomeData, ranked: Army[]): Raw {
  const w = d.war;
  const next = w.next ?? nextWarWindow(w.now);
  const proof =
    w.war?.status === "live"
      ? `Weekend War ${w.war.label} is live until ${utc(w.war.endAt)}.`
      : `Ten armies. The next Weekend War starts ${utc(next.startAt)}.`;
  return html`<section class="hero hero--collage" data-enter aria-labelledby="hero-h">
    <div class="wrap"><div class="hero-text grid hero__grid">
      <div class="hero__text span-5">
        <h1 id="hero-h">Army leaderboards for tokenized stocks on Base</h1>
        <p class="hero__lead">Hold $1 or more of NVDA, TSLA or eight other Coinbase tokenized stocks in your own wallet and you are in that stock's army. Armies fight every weekend.</p>
        <div class="btn-row"><a class="btn btn--primary" href="#join">${MAIN_ACTION}${arrow()}</a><a class="btn btn--secondary" href="#war">See the war rules</a></div>
        <p class="hero__proof">${proof}</p>
      </div>
      <div class="hero__art span-6 start-7" data-fx="grain-gradient" data-fx-palette='{"bg":"#050b22","surface":"#0b2a8f","accent":"#0052ff","ink":"#f4f6fa","muted":"#7f9bff"}' data-fx-seed="7" role="img" aria-label="The Ticker Tribes army leaderboard: ten stock armies ranked by active holders, and the Weekend War scoring">
        <div class="ly-piece ly-piece--main" aria-hidden="true">${armiesWindow(ranked, w)}</div>
        <div class="ly-piece ly-piece--note ui tt-note" aria-hidden="true" data-ly-steps="700">
          <div class="tt-note__row"><h5>Weekend War score</h5><span class="tt-chip" data-step data-step-at="4">${w.war?.status === "live" ? "Live" : "Fri 21:00 UTC"}</span></div>
          <div class="tt-note__line" data-step><i>+</i><span><b>100 points</b> per holder gained</span></div>
          <div class="tt-note__line" data-step><i class="warn">−</i><span><b>100 points</b> per holder lost</span></div>
          <div class="tt-note__line" data-step><i>+</i><span><b>10 points</b> per 1% price move</span></div>
        </div>
      </div>
    </div></div>
  </section>`;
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
  <div class="tt-row"><span class="tt-row__n">4</span><span class="tt-row__who">War price</span><span class="tt-row__meta">30-minute average from the Aerodrome USDC pool</span></div>
</div>`;
}

function product(d: HomeData, ranked: Army[]): Raw {
  const top = ranked[0]!;
  return html`<section class="section" id="armies" aria-labelledby="armies-h">
    <div class="wrap">
      <div class="grid grid--top">
        <h2 class="span-5" id="armies-h">Ten armies on one leaderboard</h2>
        <p class="span-6 start-7 tt-lede">Each army is one stock. The board ranks armies by active holders, the wallets holding $1 or more at the daily snapshot. Open an army for its streak leaders and every enlistment. <a class="link" href="/stats">See the stats</a></p>
      </div>
      <div class="ui app fill" role="img" aria-label="The army leaderboard beside the open ${top.ticker} Army: its holders, streak leaders and latest moves">
        <div class="app__pane app__pane--list">${armiesWindow(ranked, d.war)}</div>
        <div class="app__pane app__pane--open">${armyPane(top, 1, d)}</div>
      </div>
    </div>
  </section>`;
}

/** Three steps, pinned for two screens (the page's one moment). Each step's picture is drawn UI. */
function how(): Raw {
  return html`<section class="section" id="how" style="--h: 2" data-moment="pinned-chapters" aria-labelledby="how-h">
    <div class="wrap mo-pc__grid">
      <div class="mo-pc__text">
        <h2 id="how-h">How an army works</h2>
        <ol class="mo-pc__steps">
          <li class="mo-pc__step">
            <h3>Hold $1 of the stock to enlist</h3>
            <p>Buy the token on Base, or use what you already hold. Enlisting records your army onchain. The stock never leaves your wallet.</p>
            <figure class="mo-pc__visual tt-fig" role="img" aria-label="The holding check: wallet token balance times the Chainlink price of one token must be at least one dollar">
              <div class="ui ui-panel tt-check">
                <div class="tt-check__head"><b>Holding check</b><span class="tt-chip">Active</span></div>
                <div class="tt-check__line"><span>Token balance in your wallet</span><code>balanceOf</code></div>
                <div class="tt-check__line"><span>× Chainlink price of one token</span><code>latestRoundData</code></div>
                <div class="tt-check__line"><span>Splits and dividends</span><code>already in the price</code></div>
                <div class="tt-check__sum"><span>Must be at least</span><b>$1.00</b></div>
              </div>
            </figure>
          </li>
          <li class="mo-pc__step">
            <h3>Keep your daily hold streak</h3>
            <p>A snapshot just after 00:00 UTC checks every soldier. Each day at $1 or more adds a day. Drop below and the streak goes back to zero.</p>
            <figure class="mo-pc__visual tt-fig" role="img" aria-label="A week of snapshots: three days held, one day below a dollar that resets the streak, then the streak starts again">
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
                <div class="tt-check__line"><span>Thursday: below $1 at the snapshot</span><code>streak 0</code></div>
              </div>
            </figure>
          </li>
          <li class="mo-pc__step">
            <h3>Recruits count after 24 hours</h3>
            <p>Share your link. A recruit counts for you once they have held $1 or more for 24 hours. The top recruiters are the army's Generals.</p>
            <figure class="mo-pc__visual tt-fig" role="img" aria-label="A recruit link, the recruit enlisting, twenty-four hours active, then the recruit counted">
              <div class="ui ui-panel tt-check">
                <div class="tt-check__head"><b>Recruit link</b><span class="tt-chip">Counted</span></div>
                <div class="tt-link"><code>/army/NVDA?ref=0xYourWallet</code></div>
                <div class="tt-check__line"><span>Recruit enlists through the link</span><code>Enlisted</code></div>
                <div class="tt-check__line"><span>Holds $1 or more for 24 hours</span><code>snapshot</code></div>
                <div class="tt-check__sum"><span>Your recruits</span><b>+1</b></div>
              </div>
            </figure>
          </li>
        </ol>
      </div>
      <div class="mo-pc__visuals frame"></div>
    </div>
  </section>`;
}

/** One statement in its own screen; the words turn to ink as it crosses the middle (the page's second moment). */
function statement(): Raw {
  return html`<section class="section statement" id="weekend" data-moment="word-highlight" aria-label="The weekend">
    <div class="wrap">
      <p class="t-label">The weekend</p>
      <p class="mo-wh__text">Wall Street closes at 21:00 UTC on Friday. Tokenized stocks on Base keep trading, so for 51 hours every stock army fights for <strong>new holders</strong>.</p>
    </div>
  </section>`;
}

function war(d: HomeData): Raw {
  const w = d.war;
  const next = w.next ?? nextWarWindow(w.now);
  const standings = w.war?.armies.slice(0, 6) ?? [];
  return html`<section class="section" id="war" style="--hm: 2" aria-labelledby="war-h">
    <div class="wrap">
      <div class="section-head">
        <h2 id="war-h">The Weekend War. <span class="muted">Friday 21:00 UTC to Monday 00:00.</span></h2>
      </div>
      <div class="grid grid--top fill">
        <div class="span-5">
          <ul class="rows">
            <li><span class="rows__name">Holder gained</span><p>A wallet that reaches $1 of your stock, or defects to you.</p><span class="rows__value">+100</span></li>
            <li><span class="rows__name">Holder lost</span><p>A wallet that sells below $1, or defects away.</p><span class="rows__value">−100</span></li>
            <li><span class="rows__name">Price move</span><p>Per 1% while Wall Street is closed, counted up to 20%.</p><span class="rows__value">±10</span></li>
          </ul>
        </div>
        <div class="frame frame--lit span-6 start-7 tt-warframe" role="img" aria-label="${standings.length ? `The Weekend War ${w.war!.label} standings` : "The Weekend War score sheet"}">
          <div class="ui ui-panel tt-war">
            <div class="tt-check__head"><b>${w.war ? `Weekend War ${w.war.label}` : "Weekend War"}</b><span class="tt-chip">${w.war?.status === "live" ? "Live" : w.war?.status === "final" ? "Final" : utc(next.startAt)}</span></div>
            <div class="tt-war__cols"><span>Army</span><span>Holders</span><span>Price</span><span>Score</span></div>
            ${
              standings.length
                ? standings.map(
                    (a) => html`<div class="tt-war__row"><span><i>${a.rank}</i>${a.ticker}</span><span>${signed(a.gained - a.lost)}</span><span>${pct(a.priceMoveBps)}</span><b>${signed(a.score)}</b></div>`,
                  )
                : d.armies.slice(0, 6).map((a, i) => html`<div class="tt-war__row"><span><i>${i + 1}</i>${a.ticker}</span><span>0</span><span>0.00%</span><b>0</b></div>`)
            }
            <div class="tt-check__line"><span>Price source</span><code>Aerodrome 30-min TWAP</code></div>
          </div>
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
          <div class="faq__item"><h3>What does enlisting cost?</h3><p>Only the network fee. The minimum holding is $1.</p></div>
          <div class="faq__item"><h3>Can I switch armies?</h3><p>Yes, with $1 of the new stock. Your streak restarts.</p></div>
          <div class="faq__item"><h3>Can I buy the stock, enlist and sell?</h3><p>It gains nothing. Only holders at the snapshot count.</p></div>
        </div>
      </div>
    </div>
  </section>`;
}

export function homePage(d: HomeData): Raw {
  const ranked = rankArmies(d.armies);
  const main = html`<main id="top">
  ${hero(d, ranked)}
  ${product(d, ranked)}
  ${how()}
  ${statement()}
  ${war(d)}
  ${questions()}
  ${join(ranked, d)}
</main>`;
  return shell(OPTIONS, main, footer(OPTIONS, { h2: "Join an army with $1 of stock", line: "Enlisting costs a network fee. The stock stays in your wallet." }));
}
