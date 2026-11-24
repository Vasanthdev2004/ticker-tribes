/** The data pages: one army, the stats, a soldier. Each opens on the lit page hero (kit.ts); the data sits in panels below. */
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
import { insignia, pageHero, panel, stockMark } from "./kit";
import { arrow, shell, type ShellOptions } from "./shell";

const dayLabel = (day: number) => utc(day * 86_400).slice(4, 10).replace(",", "");

const SCAN = "https://basescan.org";
const tx = (hash: string) => html`<a class="link mono" href="${SCAN}/tx/${hash}">${hash.slice(0, 10)}</a>`;
const wallet = (a: string) => html`<a class="mono" href="/soldier/${a}">${short(a)}</a>`;
const ago = (now: number, ts: number) => {
  const s = Math.max(0, now - ts);
  return s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86_400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86_400)} d ago`;
};

export function appFooter(): Raw {
  return html`<footer class="app-footer">
  <div class="wrap">
    <span>&copy; 2026 Ticker Tribes &nbsp; Not available to US persons. Not investment advice. Stock names and logos are trademarks of their owners.</span>
    <span><a href="/">Home</a> &nbsp; <a href="/war">War Room</a> &nbsp; <a href="/ranks">Ranks</a> &nbsp; <a href="/stats">Stats</a> &nbsp; <a href="https://github.com/Vasanthdev2004/ticker-tribes">Code on GitHub</a></span>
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
  const maxStreak = Math.max(1, ...d.leaders.map((m) => m.currentStreak));
  const main = html`<main id="top" class="app-main has-hero">
  ${pageHero({
    crumb: html`<a href="/#armies">Armies</a> / ${t.ticker}`,
    title: `${t.ticker} Army`,
    lead: `${COMPANY[t.ticker]} stock as ${t.symbol} on Base. Hold $1 or more in your own wallet and you are a soldier.`,
    actions: html`<a class="btn btn--primary" href="/account?army=${t.ticker}">Join ${t.ticker} Army${arrow()}</a>
        <a class="btn btn--secondary tt-btn-glass" href="${SCAN}/token/${t.address}">See ${t.symbol} on Basescan</a>`,
    side: html`<div class="tt-armyseal">${stockMark(t.ticker, "xl")}<span class="tt-armyseal__tick">${t.ticker}</span><span class="tt-armyseal__rank">#${rank}<small> of ${ranked.length}</small></span><span class="tt-armyseal__label">by active holders</span></div>`,
    stats: [
      { label: "Active holders", value: a.activeMembers },
      { label: "Enlisted", value: a.members },
      { label: "Held by active holders", value: usd(a.activeValueUsdMicros) },
      { label: "Weekend War", value: warRow ? html`#${warRow.rank} <small>${signed(warRow.score)}</small>` : "Not started" },
    ],
    seed: 5 + rank,
  })}
  <div class="wrap">
    ${
      warRow && d.war.war
        ? panel(
            `Weekend War ${d.war.war.label}`,
            html`<div class="tt-warline">
        <div><span>Rank</span><b>#${warRow.rank}</b></div>
        <div><span>Holders gained</span><b>+${warRow.gained}</b></div>
        <div><span>Holders lost</span><b>${warRow.lost ? `−${warRow.lost}` : "0"}</b></div>
        <div><span>Price move</span><b>${pct(warRow.priceMoveBps)}</b></div>
        <div class="is-score"><span>Score</span><b>${signed(warRow.score)}</b></div>
      </div>`,
            { aside: html`${d.war.war.status === "live" ? html`<span class="app-live">Live</span> ` : "Final · "}<a class="link" href="/war">Open the War Room</a>` },
          )
        : ""
    }
    <div class="grid grid--top">
      <div class="span-8">${panel(
        "Hold-streak leaders",
        d.leaders.length
          ? html`<ol class="tt-bars">${d.leaders.map(
              (m, i) => html`<li><span class="tt-bars__n">${i + 1}</span><a class="mono" href="/soldier/${m.account}">${short(m.account)}</a><span class="tt-bars__track"><span class="tt-bars__bar" style="--w: ${Math.round(((m.active ? m.currentStreak : 0) / maxStreak) * 100)}"></span></span><span class="tt-bars__val hide-sm">${usd(m.valueUsdMicros)}</span><b class="tt-bars__val">${m.active ? `${m.currentStreak} d` : "inactive"}</b></li>`,
            )}</ol>`
          : html`<p class="app-empty">No soldiers yet. The first wallet to enlist is Soldier #1.</p>`,
        { aside: "Days in a row at $1 or more" },
      )}</div>
      <div class="span-4 start-9">${panel(
        "Generals",
        d.generals.length
          ? html`<ul class="tt-generals">${d.generals.map(
              (g) => html`<li><a class="mono" href="/soldier/${g.account}">${short(g.account)}</a><b>${g.recruitCount}</b><span>recruits</span></li>`,
            )}</ul>`
          : html`<p class="app-empty">No recruiters yet. Recruit one soldier who holds for 24 hours and you lead this list.</p>`,
        { aside: html`${insignia(7, 20)}` },
      )}
      <p class="t-small muted tt-note-line">Your recruit link is this page's address with <span class="mono">?ref=yourWallet</span> at the end.</p></div>
    </div>
    ${panel("Latest moves", moves(d.activity, d.armies, d.war.now, "Every enlistment and defection appears here with its transaction."))}
  </div>
</main>`;
  return shell(o, main, appFooter());
}

// ── /war ───────────────────────────────────────────────────────────────────────────────────────────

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
  const max = Math.max(1, ...ranked.map((a) => a.activeMembers));
  const main = html`<main id="top" class="app-main has-hero">
  ${pageHero({
    crumb: "Counted from TribeRegistry events and daily balance snapshots on Base",
    title: "Stats",
    lead: d.live
      ? "Wallets, not transactions. A wallet is active while it holds $1 or more of its army's stock at the daily snapshot."
      : "Enlisting has not opened yet, so every count is zero. Numbers appear here with the first onchain enlistment.",
    stats: [
      { label: "Active holders", value: s.active },
      { label: "Enlisted now", value: s.enlisted },
      { label: "Recruits that held 24 hours", value: s.recruited },
      { label: "Soldiers who recruited", value: `${rate}%` },
    ],
    seed: 23,
  })}
  <div class="wrap">
    <div class="grid grid--top">
      <div class="span-8">${panel(
        "Armies by active holders",
        html`<ol class="tt-bars tt-bars--army">${ranked.map(
          (a, i) => html`<li><span class="tt-bars__n">${i + 1}</span><a class="tt-bars__army" href="/army/${a.ticker}">${stockMark(a.ticker, "sm")}<b class="tt-bars__tick">${a.ticker}</b><span class="hide-sm">${COMPANY[a.ticker] ?? ""}</span></a><span class="tt-bars__track"><span class="tt-bars__bar" style="--w: ${Math.round((a.activeMembers / max) * 100)}"></span></span><span class="tt-bars__val hide-sm">${usd(a.activeValueUsdMicros)}</span><b class="tt-bars__val">${a.activeMembers}</b></li>`,
        )}</ol>`,
        { aside: `${ranked.length} armies` },
      )}</div>
      <div class="span-4 start-9">${panel(
        "Totals",
        html`<ul class="rows">
          <li><span class="rows__name">Ever enlisted</span><span class="rows__value">${s.everEnlisted}</span></li>
          <li><span class="rows__name">Soldiers with a recruit</span><span class="rows__value">${s.recruiters}</span></li>
          <li><span class="rows__name">Defections</span><span class="rows__value">${s.defections}</span></li>
        </ul>
        <p class="t-small muted">${
          registry ? html`Registry contract: <a class="mono" href="${SCAN}/address/${registry}">${short(registry)}</a>. ` : ""
        }<a class="link" href="https://github.com/Vasanthdev2004/ticker-tribes">Check the counting code</a></p>`,
      )}</div>
    </div>
    ${panel("Latest moves", moves(d.activity, d.armies, d.now, "Every enlistment and defection appears here with its transaction."))}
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
  const card = html`<img class="soldier-card" src="/card/${d.address}" width="1200" height="630" alt="${
    c ? `Shareholder Card: ${c.ticker} Army, Soldier #${c.soldierNumber}, ${streakLine(c)}` : "Shareholder Card: join an army"
  }">`;
  const main = html`<main id="top" class="app-main has-hero">
  ${pageHero({
    crumb: html`${c ? html`<a href="/army/${c.ticker}">${c.ticker} Army</a> / ` : ""}<a class="mono" href="${SCAN}/address/${d.address}">${short(d.address)}</a>`,
    title: c ? html`<span class="tt-phero__rank">${insignia(c.rankLevel, 48)}</span>${c.rank} of the ${c.ticker} Army` : "This wallet is not in an army",
    lead: c
      ? `Soldier #${c.soldierNumber}, enlisted ${c.enlisted}. ${c.active ? `Holding ${c.holding} of ${c.company} stock.` : "Holding less than $1 at the last snapshot, so the streak is at zero."}`
      : "Hold $1 or more of a Coinbase tokenized stock on Base, enlist, and the Shareholder Card appears here.",
    actions: c && links
      ? html`<a class="btn btn--primary" href="${links.x}">Post on X${arrow()}</a><button class="btn btn--secondary tt-btn-glass" type="button" data-copy="${recruitUrl(d.origin, c)}" data-copied="Recruit link copied">Copy the recruit link</button>`
      : html`<a class="btn btn--primary" href="/#join">Join an army${arrow()}</a>`,
    side: card,
    stats: c
      ? [
          { label: "Rank", value: c.rank },
          { label: "Hold streak", value: `${c.active ? c.streak : 0} d`, note: `Best ${c.longestStreak} d` },
          { label: "Recruits counted", value: c.recruits },
          { label: "Next rank", value: html`<small>${c.nextRank ?? "Top rank"}</small>` },
        ]
      : undefined,
    seed: 31,
  })}
  ${
    c && d.member && links
      ? html`<div class="wrap">
    <div class="grid grid--top">
      <div class="span-8">${panel(
        "Daily snapshots",
        d.member.history.length
          ? html`<div class="tt-days">${d.member.history
              .slice(0, 28)
              .reverse()
              .map((h) => html`<span class="tt-day${h.active ? " is-on" : ""}" title="${dayLabel(h.day)}: ${usd(h.valueUsdMicros)}"><small>${dayLabel(h.day)}</small>${name.get(h.tribeId) ?? "?"}</span>`)}</div>`
          : html`<p class="app-empty">The first snapshot is taken just after 00:00 UTC on the day after enlisting.</p>`,
        { aside: "Last 28 days, 00:00 UTC" },
      )}</div>
      <div class="span-4 start-9">${panel(
        "Share the card",
        html`<div class="soldier-share">
          <a class="btn btn--secondary" href="${links.farcaster}">Cast on Farcaster</a>
          <a class="btn btn--secondary" href="${links.telegram}">Send on Telegram</a>
        </div>
        <p class="t-small muted">Anyone who enlists through your recruit link counts once they have held $1 or more for 24 hours.</p>`,
      )}</div>
    </div>
    ${panel(
      "Recruits",
      d.recruits.length
        ? html`<table class="app-table"><thead><tr><th>Wallet</th><th class="num">Status</th></tr></thead><tbody>${d.recruits.map(
            (r) => html`<tr><td>${wallet(r.account)}</td><td class="num">${r.credited ? "Counted" : r.active ? "Holding, under 24 hours" : "Not holding"}</td></tr>`,
          )}</tbody></table>`
        : html`<p class="app-empty">No recruits yet. Copy the recruit link above and share it.</p>`,
    )}
  </div>`
      : ""
  }
</main>`;
  return shell(o, main, appFooter());
}
