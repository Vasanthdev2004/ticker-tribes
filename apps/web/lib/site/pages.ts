/** The data pages: one army, the Weekend War, the stats. Natural height, the same shell and type as the home page. */
import { STOCK_TOKENS, type StockToken } from "@ticker-tribes/shared";

import {
  COMPANY,
  type Activity,
  type Army,
  type CurrentWar,
  type Member,
  type Stats,
  type War,
  nextWarWindow,
  pct,
  rankArmies,
  short,
  signed,
  usd,
  utc,
} from "./data";
import { cardModel, recruitUrl, shareLinks, streakLine } from "./card";
import type { Recruit, Soldier } from "./data";
import { html, raw, type Raw } from "./html";
import { arrow, shell, type ShellOptions } from "./shell";

const dayLabel = (day: number) => utc(day * 86_400).slice(4, 10).replace(",", "");

const SCAN = "https://basescan.org";
const tx = (hash: string) => html`<a class="link mono" href="${SCAN}/tx/${hash}">${hash.slice(0, 10)}</a>`;
const wallet = (a: string) => html`<a class="mono" href="/soldier/${a}">${short(a)}</a>`;
const ago = (now: number, ts: number) => {
  const s = Math.max(0, now - ts);
  return s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86_400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86_400)} d ago`;
};

function appFooter(): Raw {
  return html`<footer class="app-footer">
  <div class="wrap">
    <span>&copy; 2026 Ticker Tribes &nbsp; Not available to US persons. Not investment advice.</span>
    <span><a href="/">Home</a> &nbsp; <a href="/war">Weekend War</a> &nbsp; <a href="/stats">Stats</a> &nbsp; <a href="https://github.com/Vasanthdev2004/ticker-tribes">Code on GitHub</a></span>
  </div>
</footer>`;
}

function moves(list: Activity[], armies: Army[], now: number, empty: string): Raw {
  const name = new Map(armies.map((a) => [a.id, a.ticker]));
  if (!list.length) return html`<p class="app-empty">${empty}</p>`;
  return html`<table class="app-table">
    <thead><tr><th>Wallet</th><th>Move</th><th class="hide-sm">Value</th><th class="hide-sm">When</th><th class="num">Transaction</th></tr></thead>
    <tbody>${list.map(
      (x) => html`<tr><td>${wallet(x.account)}</td><td>${
        x.kind === "defect"
          ? `Defected ${name.get(x.fromTribeId ?? 0) ?? "?"} → ${name.get(x.toTribeId ?? 0) ?? "?"}`
          : x.kind === "leave"
            ? `Left ${name.get(x.fromTribeId ?? 0) ?? "?"}`
            : `Enlisted in ${name.get(x.toTribeId ?? 0) ?? "?"}`
      }</td><td class="hide-sm">${x.valueUsdMicros ? usd(x.valueUsdMicros) : ""}</td><td class="hide-sm">${ago(now, x.timestamp)}</td><td class="num">${tx(x.txHash)}</td></tr>`,
    )}</tbody>
  </table>`;
}

// ── /army/[ticker] ─────────────────────────────────────────────────────────────────────────────────

export interface ArmyData {
  token: StockToken;
  armies: Army[];
  leaders: Member[];
  generals: { account: string; recruitCount: number; currentStreak: number }[];
  activity: Activity[];
  war: CurrentWar;
}

export function armyPage(d: ArmyData): Raw {
  const t = d.token;
  const ranked = rankArmies(d.armies);
  const rank = ranked.findIndex((a) => a.ticker === t.ticker) + 1;
  const a = ranked[rank - 1]!;
  const warRow = d.war.war?.armies.find((x) => x.ticker === t.ticker);
  const o: ShellOptions = {
    title: `${t.ticker} Army: holders of ${COMPANY[t.ticker]} stock on Base`,
    description: `The ${t.ticker} Army on Ticker Tribes: ${a.activeMembers} active holders of ${t.symbol}, its hold-streak leaders, Generals and every enlistment.`,
    home: "/",
  };
  const main = html`<main id="top" class="app-main">
  <div class="wrap">
    <div class="app-head">
      <p class="app-crumb"><a href="/#join">Armies</a> / ${t.ticker}</p>
      <h1>${t.ticker} Army</h1>
      <p class="t-lead">${COMPANY[t.ticker]} stock as ${t.symbol} on Base. Hold $1 or more in your own wallet and you are a soldier.</p>
      <div class="btn-row">
        <a class="btn btn--primary" href="/account?army=${t.ticker}">Join ${t.ticker} Army${arrow()}</a>
        <a class="btn btn--secondary" href="${SCAN}/token/${t.address}">See ${t.symbol} on Basescan</a>
      </div>
    </div>
    <dl class="app-figs">
      <div><dt>Rank</dt><dd>#${rank} of ${ranked.length}</dd></div>
      <div><dt>Active holders</dt><dd>${a.activeMembers}</dd></div>
      <div><dt>Enlisted</dt><dd>${a.members}</dd></div>
      <div><dt>Held by active holders</dt><dd>${usd(a.activeValueUsdMicros)}</dd></div>
    </dl>
    ${
      warRow && d.war.war
        ? html`<div class="app-block">
      <h2>Weekend War ${d.war.war.label}${d.war.war.status === "live" ? ", live" : ", final"}</h2>
      <table class="app-table">
        <thead><tr><th>Rank</th><th>Holders gained</th><th>Holders lost</th><th>Price move</th><th class="num">Score</th></tr></thead>
        <tbody><tr><td>#${warRow.rank}</td><td>${warRow.gained}</td><td>${warRow.lost}</td><td>${pct(warRow.priceMoveBps)}</td><td class="num">${signed(warRow.score)}</td></tr></tbody>
      </table>
      <p><a class="link" href="/war">See the whole war</a></p>
    </div>`
        : ""
    }
    <div class="grid grid--top">
      <div class="app-block span-7">
        <h2>Hold-streak leaders</h2>
        ${
          d.leaders.length
            ? html`<table class="app-table">
          <thead><tr><th>#</th><th>Wallet</th><th class="hide-sm">Holding</th><th class="hide-sm">Best</th><th class="num">Streak</th></tr></thead>
          <tbody>${d.leaders.map(
            (m, i) => html`<tr><td>${i + 1}</td><td>${wallet(m.account)}</td><td class="hide-sm">${usd(m.valueUsdMicros)}</td><td class="hide-sm">${m.longestStreak} days</td><td class="num">${m.active ? `${m.currentStreak} days` : "inactive"}</td></tr>`,
          )}</tbody>
        </table>`
            : html`<p class="app-empty">No soldiers yet. The first wallet to enlist is Soldier #1.</p>`
        }
      </div>
      <div class="app-block span-4 start-9">
        <h2>Generals</h2>
        ${
          d.generals.length
            ? html`<table class="app-table">
          <thead><tr><th>Wallet</th><th class="num">Recruits</th></tr></thead>
          <tbody>${d.generals.map((g) => html`<tr><td>${wallet(g.account)}</td><td class="num">${g.recruitCount}</td></tr>`)}</tbody>
        </table>`
            : html`<p class="app-empty">No Generals yet. Recruit one soldier who holds for 24 hours and you are the first.</p>`
        }
        <p class="t-small muted">Your recruit link is this page's address with <span class="mono">?ref=yourWallet</span> at the end.</p>
      </div>
    </div>
    <div class="app-block">
      <h2>Latest moves</h2>
      ${moves(d.activity, d.armies, d.war.now, "Every enlistment and defection appears here with its transaction.")}
    </div>
  </div>
</main>`;
  return shell(o, main, appFooter());
}

// ── /war ───────────────────────────────────────────────────────────────────────────────────────────

export function warPage(d: { war: CurrentWar; wars: War[] }): Raw {
  const w = d.war.war;
  const next = d.war.next ?? (w?.status === "live" ? null : nextWarWindow(d.war.now));
  const o: ShellOptions = {
    title: "Weekend War: the score of every stock army on Ticker Tribes",
    description: "Every weekend from Friday 21:00 UTC the ten stock armies are scored on holders gained and lost and the onchain price move. Live standings and past wars.",
    home: "/",
    current: "war",
  };
  const main = html`<main id="top" class="app-main">
  <div class="wrap">
    <div class="app-head">
      <p class="app-crumb">Friday 21:00 UTC to Monday 00:00 UTC, every weekend</p>
      <h1>${w ? `Weekend War ${w.label}` : "Weekend War"}</h1>
      <p class="t-lead">${
        w?.status === "live"
          ? html`<span class="app-live">Live.</span> Scores update every hour from onchain data. Ends in <span class="app-countdown" data-until="${w.endAt}">${utc(w.endAt)}</span>`
          : w
            ? `Final. ${w.armies[0]?.ticker ?? ""} Army won.`
            : "No war has started yet."
      }</p>
      ${
        w?.status !== "live"
          ? html`<p>The next war starts ${utc((next ?? nextWarWindow(d.war.now)).startAt)}, in <span class="app-countdown" data-until="${(next ?? nextWarWindow(d.war.now)).startAt}"></span></p>`
          : ""
      }
    </div>
    ${
      w
        ? html`<dl class="app-figs">
      <div><dt>Status</dt><dd>${w.status === "live" ? "Live" : "Final"}</dd></div>
      <div><dt>Started, UTC</dt><dd>${utc(w.startAt).slice(4, -4)}</dd></div>
      <div><dt>${w.status === "live" ? "Ends" : "Ended"}</dt><dd>${utc(w.endAt).slice(4, -4)}</dd></div>
      <div><dt>Last scored</dt><dd>${utc(w.scoredAt).slice(4, -4)}</dd></div>
    </dl>
    <div class="app-block">
      <h2>Standings</h2>
      <table class="app-table">
        <thead><tr><th>#</th><th>Army</th><th class="hide-sm">Holders at start</th><th class="hide-sm">Now</th><th>Gained</th><th>Lost</th><th>Price</th><th class="num">Score</th></tr></thead>
        <tbody>${w.armies.map(
          (a) => html`<tr${a.rank === 1 ? raw(' class="is-win"') : ""}><td>${a.rank}</td><td><a href="/army/${a.ticker}">${a.ticker} Army</a></td><td class="hide-sm">${a.startActive}</td><td class="hide-sm">${a.active}</td><td>${a.gained}</td><td>${a.lost}</td><td>${pct(a.priceMoveBps)}</td><td class="num">${signed(a.score)}</td></tr>`,
        )}</tbody>
      </table>
    </div>`
        : ""
    }
    <div class="grid grid--top">
      <div class="app-block span-7">
        <h2>How the score is counted</h2>
        <ul class="rows">
          <li><span class="rows__name">Holder gained</span><p>A wallet that was not an active holder of the army when the war started and is one now.</p><span class="rows__value">+100</span></li>
          <li><span class="rows__name">Holder lost</span><p>A wallet that was an active holder at the start and is not now: it sold below $1 or defected.</p><span class="rows__value">−100</span></li>
          <li><span class="rows__name">Price move</span><p>10 points per 1% move of the stock's Aerodrome USDC pool, 30-minute average, counted up to 20%.</p><span class="rows__value">±10</span></li>
        </ul>
        <p><a class="link" href="https://github.com/Vasanthdev2004/ticker-tribes/blob/main/docs/WEEKEND_WAR.md">Read the rules in full</a></p>
      </div>
      <div class="app-block span-4 start-9">
        <h2>Past wars</h2>
        ${
          d.wars.filter((x) => x.status === "final").length
            ? html`<table class="app-table"><thead><tr><th>War</th><th class="num">Winner</th></tr></thead><tbody>${d.wars
                .filter((x) => x.status === "final")
                .map((x) => html`<tr><td>${x.label}</td><td class="num">${STOCK_TOKENS[(x.winnerTribeId ?? 0) - 1]?.ticker ?? "none"}</td></tr>`)}</tbody></table>`
            : html`<p class="app-empty">No finished wars yet.</p>`
        }
      </div>
    </div>
  </div>
</main>`;
  return shell(o, main, appFooter());
}

// ── /stats ─────────────────────────────────────────────────────────────────────────────────────────

export function statsPage(d: { stats: Stats; armies: Army[]; live: boolean; activity: Activity[]; now: number }): Raw {
  const s = d.stats;
  const ranked = rankArmies(d.armies);
  const rate = s.everEnlisted ? Math.round((s.recruiters / s.everEnlisted) * 100) : 0;
  const registry = process.env.NEXT_PUBLIC_REGISTRY_ADDRESS;
  const o: ShellOptions = {
    title: "Ticker Tribes stats: holders, recruits and defections, all from onchain events",
    description: "Unique holders per stock army, recruits that held for 24 hours and defections on Ticker Tribes. Every number links back to a Base transaction.",
    home: "/",
    current: "stats",
  };
  const main = html`<main id="top" class="app-main">
  <div class="wrap">
    <div class="app-head">
      <p class="app-crumb">Counted from TribeRegistry events and daily balance snapshots on Base</p>
      <h1>Stats</h1>
      <p class="t-lead">${
        d.live
          ? "Wallets, not transactions. A wallet is active while it holds $1 or more of its army's stock at the daily snapshot."
          : "Enlisting has not opened yet, so every count is zero. Numbers appear here with the first onchain enlistment."
      }</p>
    </div>
    <dl class="app-figs">
      <div><dt>Active holders</dt><dd>${s.active}</dd></div>
      <div><dt>Enlisted now</dt><dd>${s.enlisted}</dd></div>
      <div><dt>Recruits that held 24 hours</dt><dd>${s.recruited}</dd></div>
      <div><dt>Soldiers who recruited</dt><dd>${rate}%</dd></div>
    </dl>
    <div class="grid grid--top">
      <div class="app-block span-7">
        <h2>Armies</h2>
        <table class="app-table">
          <thead><tr><th>#</th><th>Army</th><th class="hide-sm">Enlisted</th><th>Active</th><th class="num">Held by active</th></tr></thead>
          <tbody>${ranked.map(
            (a, i) => html`<tr><td>${i + 1}</td><td><a href="/army/${a.ticker}">${a.ticker} Army</a></td><td class="hide-sm">${a.members}</td><td>${a.activeMembers}</td><td class="num">${usd(a.activeValueUsdMicros)}</td></tr>`,
          )}</tbody>
        </table>
      </div>
      <div class="app-block span-4 start-9">
        <h2>Totals</h2>
        <ul class="rows">
          <li><span class="rows__name">Ever enlisted</span><span class="rows__value">${s.everEnlisted}</span></li>
          <li><span class="rows__name">Soldiers with a recruit</span><span class="rows__value">${s.recruiters}</span></li>
          <li><span class="rows__name">Defections</span><span class="rows__value">${s.defections}</span></li>
        </ul>
        <p class="t-small muted">${
          registry
            ? html`Registry contract: <a class="mono" href="${SCAN}/address/${registry}">${short(registry)}</a>. `
            : ""
        }<a class="link" href="https://github.com/Vasanthdev2004/ticker-tribes">Check the counting code</a></p>
      </div>
    </div>
    <div class="app-block">
      <h2>Latest moves</h2>
      ${moves(d.activity, d.armies, d.now, "Every enlistment and defection appears here with its transaction.")}
    </div>
  </div>
</main>`;
  return shell(o, main, appFooter());
}

// ── /soldier/[address] ─────────────────────────────────────────────────────────────────────────────

export function soldierPage(d: { address: string; member: Soldier | null; armies: Army[]; recruits: Recruit[]; origin: string }): Raw {
  const c = cardModel(d.member, d.armies);
  const name = new Map(d.armies.map((a) => [a.id, a.ticker]));
  const o: ShellOptions = {
    title: c ? `Soldier #${c.soldierNumber} of the ${c.ticker} Army on Ticker Tribes` : "Shareholder Card on Ticker Tribes",
    description: c
      ? `${c.wallet} holds ${c.company} stock on Base in the ${c.ticker} Army: ${streakLine(c).toLowerCase()}, ${c.recruits} recruits.`
      : "This wallet is not in a stock army yet. Hold $1 of a Coinbase tokenized stock on Base to join one.",
    home: "/",
    image: `/card/${d.address}`,
    origin: d.origin,
  };
  const links = c ? shareLinks(d.origin, c) : null;
  const main = html`<main id="top" class="app-main">
  <div class="wrap">
    <div class="app-head">
      <p class="app-crumb">${c ? html`<a href="/army/${c.ticker}">${c.ticker} Army</a> / ` : ""}<a class="mono" href="${SCAN}/address/${d.address}">${short(d.address)}</a></p>
      <h1>${c ? `Soldier #${c.soldierNumber} of the ${c.ticker} Army` : "This wallet is not in an army"}</h1>
      <p class="t-lead">${
        c
          ? `Enlisted ${c.enlisted}. ${c.active ? `Holding ${c.holding} of ${c.company} stock. Hold streak: ${c.streak} ${c.streak === 1 ? "day" : "days"}.` : "Holding less than $1 at the last snapshot, so the streak is at zero."}`
          : "Hold $1 or more of a Coinbase tokenized stock on Base, enlist, and the Shareholder Card appears here."
      }</p>
    </div>
    <div class="grid grid--top">
      <div class="span-7">
        <img class="soldier-card" src="/card/${d.address}" width="1200" height="630" alt="${
          c ? `Shareholder Card: ${c.ticker} Army, Soldier #${c.soldierNumber}, ${streakLine(c)}` : "Shareholder Card: join an army"
        }">
      </div>
      <div class="app-block span-4 start-9">
        ${
          c && links
            ? html`<h2>Share the card</h2>
        <div class="soldier-share">
          <a class="btn btn--primary" href="${links.x}">Post on X${arrow()}</a>
          <a class="btn btn--secondary" href="${links.farcaster}">Cast on Farcaster</a>
          <a class="btn btn--secondary" href="${links.telegram}">Send on Telegram</a>
          <button class="btn btn--secondary" type="button" data-copy="${recruitUrl(d.origin, c)}" data-copied="Recruit link copied">Copy the recruit link</button>
        </div>
        <p class="t-small muted">Anyone who enlists through the link counts as a recruit of this wallet once they have held $1 or more for 24 hours.</p>`
            : html`<h2>Get a card</h2>
        <div class="soldier-share"><a class="btn btn--primary" href="/#join">Join an army${arrow()}</a></div>`
        }
      </div>
    </div>
    ${
      c && d.member
        ? html`<dl class="app-figs">
      <div><dt>Hold streak</dt><dd>${c.active ? `${c.streak} days` : "0 days"}</dd></div>
      <div><dt>Longest streak</dt><dd>${c.longestStreak} days</dd></div>
      <div><dt>Recruits counted</dt><dd>${c.recruits}</dd></div>
      <div><dt>Defections</dt><dd>${d.member.defections}</dd></div>
    </dl>
    <div class="grid grid--top">
      <div class="app-block span-7">
        <h2>Daily snapshots</h2>
        ${
          d.member.history.length
            ? html`<table class="app-table">
          <thead><tr><th>Day, UTC</th><th>Army</th><th>Holding</th><th class="num">Counted</th></tr></thead>
          <tbody>${d.member.history.slice(0, 14).map(
            (h) => html`<tr><td>${dayLabel(h.day)}</td><td>${name.get(h.tribeId) ?? "?"}</td><td>${usd(h.valueUsdMicros)}</td><td class="num">${h.active ? "Active" : "Below $1"}</td></tr>`,
          )}</tbody>
        </table>`
            : html`<p class="app-empty">The first snapshot is taken just after 00:00 UTC on the day after enlisting.</p>`
        }
      </div>
      <div class="app-block span-4 start-9">
        <h2>Recruits</h2>
        ${
          d.recruits.length
            ? html`<table class="app-table">
          <thead><tr><th>Wallet</th><th class="num">Status</th></tr></thead>
          <tbody>${d.recruits.map((r) => html`<tr><td>${wallet(r.account)}</td><td class="num">${r.credited ? "Counted" : r.active ? "Holding, under 24 hours" : "Not holding"}</td></tr>`)}</tbody>
        </table>`
            : html`<p class="app-empty">No recruits yet.</p>`
        }
      </div>
    </div>`
        : ""
    }
  </div>
</main>`;
  return shell(o, main, appFooter());
}
