import { RANKS } from "@ticker-tribes/shared";

import {
  COMPANY,
  type Army,
  type CurrentWar,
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
import { stockLogo } from "../stock-logos";
import { insignia, stockMark } from "./kit";
import { MAIN_ACTION, arrow, footer, shell, type ShellOptions } from "./shell";
import { scoreChart } from "./war-room";

export interface HomeData {
  armies: Army[];
  available: boolean;
  war: CurrentWar;
  timeline: ScorePoint[] | null;
  /** The first soldier on the ranks board, whose Shareholder Card the page shows; none before anyone enlists. */
  topSoldier?: string | null;
}

const OPTIONS: ShellOptions = {
  title: "Ticker Tribes: army leaderboards for tokenized stocks on Base",
  description:
    "Enlist in a stock army with $1 or more of its Coinbase tokenized stock on Base. Keep a hold streak, recruit friends and compete in the Weekend War.",
  home: "",
  head: raw(`<script>document.documentElement.classList.add('mo-js');setTimeout(()=>document.documentElement.classList.add('mo-safe'),2500)</script>
<link rel="modulepreload" href="/assets/moments/moments.js">
<link rel="modulepreload" href="/assets/moments/lib.js">
<link rel="modulepreload" href="/assets/moments/line-carries-colour/moment.js">`),
};

/** Ticks the hero's countdown once a second; without script the line shows the date. */
const HERO_CLOCK = `<script>(()=>{const c=document.querySelector('[data-home-until]');const u=Number(c&&c.dataset.homeUntil);if(!u)return;const p=n=>String(n).padStart(2,'0');const t=()=>{let s=Math.max(0,u-Math.floor(Date.now()/1000));const d=Math.floor(s/86400);s%=86400;c.textContent=(d?d+'d ':'')+p(Math.floor(s/3600))+':'+p(Math.floor(s%3600/60))+':'+p(s%60)};t();setInterval(t,1000)})()</script>`;

/** The first five armies of the board: this war's score, or active holders before a war; a dash when nothing is measured. */
function heroRows(d: HomeData): Raw {
  const w = d.war.war;
  const down = d.war.available === false || !d.available;
  const rows = w
    ? w.armies.slice(0, 5).map((a) => ({ ticker: a.ticker, line: `${signed(a.gained - a.lost)} holders · ${pct(a.priceMoveBps)} price`, value: signed(a.score), rank: `${a.rank}` }))
    : rankArmies(d.armies)
        .slice(0, 5)
        .map((a, i) => {
          const measured = !down && a.snapshotAt !== null;
          return {
            ticker: a.ticker,
            line: measured ? (COMPANY[a.ticker] ?? a.ticker) : down ? "Data unavailable" : "Awaiting first snapshot",
            value: measured ? `${a.activeMembers.toLocaleString("en-US")} active` : "—",
            rank: measured && a.activeMembers > 0 ? `${i + 1}` : "·",
          };
        });
  return html`<ol class="tt-hero__rows">${rows.map(
    (r) => html`<li><span class="tt-hero__rank">${r.rank}</span>${stockMark(r.ticker, "md")}<span class="tt-hero__army"><b>${r.ticker} Army</b><small>${r.line}</small></span><span class="tt-hero__value">${r.value}</span></li>`,
  )}</ol>`;
}

/**
 * The first screen: the words on the left, the live board on the right (the countdown to the next war over the
 * first five armies), and a ruled strip of four figures closing it. Flat on the ground, like the data pages.
 */
function hero(d: HomeData): Raw {
  const w = d.war;
  const live = w.war?.status === "live";
  const next = w.next ?? nextWarWindow(w.now);
  const until = live ? w.war!.endAt : next.startAt;
  const measured = d.available && d.armies.some((a) => a.snapshotAt !== null);
  const active = d.armies.reduce((n, a) => n + a.activeMembers, 0);
  const held = d.armies.reduce((n, a) => n + BigInt(a.activeValueUsdMicros), 0n);
  return html`<section class="hero tt-hero" data-enter aria-labelledby="hero-h">
    <div class="wrap"><div class="hero-text tt-hero__in">
      <div class="tt-hero__grid">
        <div class="tt-hero__words">
          <p class="tt-hero__kicker">Coinbase tokenized stocks on Base</p>
          <h1 id="hero-h">Army leaderboards for Base stocks</h1>
          <p class="hero__lead">Hold $1 or more of a stock in your own wallet, enlist in its army and fight the Weekend War.</p>
          <div class="btn-row"><a class="btn btn--primary" href="#armies">${MAIN_ACTION}${arrow()}</a><a class="btn btn--secondary" href="/war">Open the War Room</a></div>
        </div>
        <div class="tt-hero__board">
          <div class="tt-hero__clock">
            <p class="tt-hero__label">${live ? html`<span class="app-live">The war ends in</span>` : "The next war starts in"}</p>
            <p class="tt-hero__time" data-home-until="${until}">${utc(until)}</p>
            <p class="tt-hero__at">${utc(until)}</p>
          </div>
          ${heroRows(d)}
        </div>
      </div>
      <dl class="tt-glass tt-hero__strip" style="--n: 4">
        <div><dt>Armies</dt><dd>10</dd></div>
        <div><dt>Active holders</dt><dd>${measured ? active.toLocaleString("en-US") : "—"}</dd></div>
        <div><dt>Held by them</dt><dd>${measured ? usd(held) : "—"}</dd></div>
        <div><dt>To join</dt><dd>$1 <small>of the stock</small></dd></div>
      </dl>
    </div></div>
    ${raw(HERO_CLOCK)}
  </section>`;
}

function armies(d: HomeData): Raw {
  const ranked = rankArmies(d.armies);
  const snapshotAt = Math.max(0, ...ranked.map((army) => army.snapshotAt ?? 0));
  const status = !d.available
    ? "Army data is temporarily unavailable."
    : snapshotAt
      ? `Daily snapshot · ${utc(snapshotAt)}`
      : "Awaiting the first daily snapshot.";

  // rank numbers and the share bar appear once any army has an active holder; before that every row is level
  const mostActive = Math.max(0, ...ranked.map((army) => (d.available && army.snapshotAt !== null ? army.activeMembers : 0)));
  const anyPlaced = mostActive > 0;

  return html`<section class="section" id="armies" aria-labelledby="armies-h">
    <span id="join" aria-hidden="true"></span>
    <div class="wrap">
      <div class="grid grid--top">
        <h2 class="span-5" id="armies-h">Choose a stock army</h2>
        <p class="span-6 start-7 tt-lede">The board ranks armies by the number of enlisted wallets holding at least $1 at the daily snapshot.</p>
      </div>
      <div class="tt-army-picker${anyPlaced ? " has-ranks" : ""}">
        <p class="tt-army-picker__status"><span class="tt-army-picker__dot${d.available && snapshotAt ? " is-live" : ""}" aria-hidden="true"></span>${status}</p>
        <ul class="tt-army-picker__list">
          ${ranked.map((army, i) => {
            const measured = d.available && army.snapshotAt !== null;
            const placed = measured && army.activeMembers > 0;
            const share = placed ? Math.max(4, Math.round((army.activeMembers / mostActive) * 100)) : 0;
            return html`<li class="tt-army-row" style="--brand: ${stockLogo(army.ticker).colour}">
              <a class="tt-army-row__main" href="/army/${army.ticker}">
                ${anyPlaced ? html`<span class="tt-army-row__rank">${placed ? `#${i + 1}` : "—"}</span>` : ""}
                ${stockMark(army.ticker, "md")}
                <span class="tt-army-row__name"><strong>${army.ticker} Army</strong><small>${COMPANY[army.ticker]}</small></span>
                <span class="tt-army-row__bar" aria-hidden="true"><i style="--w: ${share}%"></i></span>
                <span class="tt-army-row__metrics">${
                  measured
                    ? html`<span class="tt-army-row__count">${army.activeMembers.toLocaleString("en-US")}<small>active</small></span><span class="tt-army-row__held">${usd(army.activeValueUsdMicros)} held</span>`
                    : html`<span class="tt-army-row__held">${d.available ? "Awaiting snapshot" : "—"}</span>`
                }</span>
              </a>
              <a class="btn btn--secondary btn--sm tt-army-row__join" href="/account?army=${army.ticker}" aria-label="Join the ${army.ticker} Army">Join${arrow()}</a>
            </li>`;
          })}
        </ul>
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
        <div class="span-4 stack-5">
          <h2 id="war-h">A war every weekend</h2>
          <p class="t-lead">From Friday 21:00 UTC to Monday 00:00, while Wall Street is closed, armies are scored every hour on the holders they win and lose.</p>
          <ul class="rows">
            <li><span class="rows__name">Holder gained</span><span class="rows__value">+100</span></li>
            <li><span class="rows__name">Holder lost</span><span class="rows__value">−100</span></li>
            <li><span class="rows__name">Price move, per 1%</span><span class="rows__value">±10</span></li>
          </ul>
          <a class="link" href="/war">Open the War Room</a>
        </div>
        <div class="span-8 start-5 tt-room-chart tt-home-chart" data-visual role="img" aria-label="${w.available === false ? "War scores are temporarily unavailable" : w.war ? `The score of every army through the Weekend War ${w.war.label}` : `The score chart of the next Weekend War, starting ${utc(next.startAt)}`}">
          ${scoreChart(d.war, d.timeline)}
        </div>
      </div>
    </div>
  </section>`;
}

/** What a soldier is, beside a real Shareholder Card: the first soldier of the ranks board, or the plain card before anyone enlists. */
function statement(d: HomeData): Raw {
  const who = d.topSoldier ?? null;
  const card = html`<img class="soldier-card" src="/card/${who ?? "0x0000000000000000000000000000000000000000"}" width="1200" height="630" loading="lazy" decoding="async" alt="${who ? `The Shareholder Card of ${short(who)}: army, rank, soldier number and hold streak` : "A Shareholder Card before anyone has enlisted"}">`;
  return html`<section class="section" id="soldier" aria-labelledby="soldier-h">
    <div class="wrap">
      <div class="grid grid--top">
        <div class="span-5 stack-5">
          <h2 id="soldier-h">Every soldier has a number</h2>
          <p class="t-lead">Your wallet gets its number the moment you enlist. It goes on your Shareholder Card with your rank.</p>
          <ul class="rows">
            <li><span class="rows__name">Soldier number</span><span class="rows__value">the order you enlisted in</span></li>
            <li><span class="rows__name">Hold streak</span><span class="rows__value">days in a row at $1 or more</span></li>
            <li><span class="rows__name">Recruits</span><span class="rows__value">friends who held for 24 hours</span></li>
          </ul>
        </div>
        <div class="span-7 start-6 tt-cardshow" data-visual>
          ${who ? html`<a href="/soldier/${who}" aria-label="The soldier page of ${short(who)}">${card}</a>` : card}
        </div>
      </div>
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
            <thead><tr><th scope="col">Rank</th><th scope="col" class="num">Hold streak</th><th scope="col" class="num">Recruits</th></tr></thead>
            <tbody>
              ${[...RANKS].reverse().map(
                (r) => html`<tr>
                  <th scope="row"><span class="tt-rankname">${insignia(r.level, 40)}<span>${r.name}<span class="sr-only">, level ${r.level}</span></span></span></th>
                  <td class="num">${r.streak ? `${r.streak} ${r.streak === 1 ? "day" : "days"}` : "enlisted"}</td>
                  <td class="num">${r.recruits || "none"}</td>
                </tr>`,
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
        <article class="tt-step span-4">
          <span class="tt-step__n" aria-hidden="true">1</span>
          <h3 class="t-card">Enlist with $1 of the stock</h3>
          <p>Buy $5 on Base and enlist in one go, or use stock you already hold.</p>
          <div class="tt-step__fig" aria-hidden="true">
            <div class="ui ui-panel tt-check">
              <div class="tt-check__head"><b>Holding check</b><span class="tt-chip">Active</span></div>
              <div class="tt-check__line"><span>Tokens in your wallet</span><code>balanceOf</code></div>
              <div class="tt-check__line"><span>× Chainlink price</span><code>latestRoundData</code></div>
              <div class="tt-check__sum"><span>At least</span><b>$1.00</b></div>
            </div>
          </div>
        </article>
        <article class="tt-step span-4">
          <span class="tt-step__n" aria-hidden="true">2</span>
          <h3 class="t-card">Hold through each snapshot</h3>
          <p>Each day at $1 or more just after 00:00 UTC adds a day to your streak.</p>
          <div class="tt-step__fig" aria-hidden="true">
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
        <article class="tt-step span-4">
          <span class="tt-step__n" aria-hidden="true">3</span>
          <h3 class="t-card">Share your recruit link</h3>
          <p>A recruit counts for you once they have held $1 for 24 hours.</p>
          <div class="tt-step__fig" aria-hidden="true">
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

export function homePage(d: HomeData): Raw {
  const main = html`<main id="top">
  ${hero(d)}
  ${armies(d)}
  ${war(d)}
  ${statement(d)}
  ${ranks()}
  ${how()}
  ${questions()}
</main>`;
  return shell(OPTIONS, main, footer(OPTIONS, { h2: "Join an army with $1 of stock", line: "Enlisting costs a network fee. The stock stays in your wallet." }));
}
