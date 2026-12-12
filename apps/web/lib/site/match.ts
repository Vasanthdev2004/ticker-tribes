/**
 * A Weekend War matchup: two armies side by side, a link a holder sends to a friend
 * (/war/match?war=<war id>&a=NVDA&b=TSLA). A matchup has no score of its own: it compares the two armies' places
 * in the shared Weekend War, read from the indexer's record of that war, so a link always opens its own weekend.
 * Spectators need no wallet; each side has a Join button into the enlist flow, which links back here.
 */
import { tokenByTicker } from "@ticker-tribes/shared";

import { COMPANY, type Army, type War, type WarArmy, type WarWindow, pct, signed, usd, utc } from "./data";
import { html, raw, type Raw } from "./html";
import { pageHero, stockMark } from "./kit";
import { appFooter } from "./pages";
import type { ShellOptions } from "./shell";
import { shell2 as shell } from "./shell2";

/** One holder gained is worth this many points (docs/WEEKEND_WAR.md; the indexer's HOLDER_POINTS). */
export const HOLDER_POINTS = 100;

export type MatchState =
  /** The war is in the indexer: live or final. */
  | { kind: "scored"; war: War & { armies: WarArmy[] } }
  /** The war's window has not opened yet. */
  | { kind: "upcoming"; window: WarWindow }
  /** The window has opened but the indexer has not taken the baseline yet (it does within about ten minutes). */
  | { kind: "baseline"; window: WarWindow }
  /** The indexer could not be read. */
  | { kind: "unavailable"; window: WarWindow | null }
  /** No war has this id. */
  | { kind: "unknown" };

export interface MatchData {
  warId: number;
  a: string;
  b: string;
  state: MatchState;
  /** The armies' current counts, for the sides of a war that has no score yet. */
  armies: Army[];
  armiesAvailable: boolean;
  now: number;
  origin: string;
  /** A recruiter's wallet carried in the link, already validated; passed on to the join flow. */
  referrer: string | null;
}

/** Both tickers from the stock list and different, in the spelling of the list; null otherwise. */
export function matchPair(a: string | null | undefined, b: string | null | undefined): [string, string] | null {
  const ta = tokenByTicker((a ?? "").toUpperCase())?.ticker;
  const tb = tokenByTicker((b ?? "").toUpperCase())?.ticker;
  return ta && tb && ta !== tb ? [ta, tb] : null;
}

export const matchPath = (warId: number, a: string, b: string) => `/war/match?war=${warId}&a=${a}&b=${b}`;

/** The score split the page shows: holders are 100 x (gained - lost); the pool-price part is the rest of the official total. */
export function scoreParts(row: WarArmy) {
  const holders = HOLDER_POINTS * (row.gained - row.lost);
  return { holders, price: row.priceMoveBps === null ? 0 : row.score - holders, priceKnown: row.priceMoveBps !== null };
}

function side(d: MatchData, ticker: string, row: WarArmy | undefined, ahead: boolean, other: WarArmy | undefined): Raw {
  const army = d.armies.find((x) => x.ticker === ticker);
  const back = encodeURIComponent(matchPath(d.warId, d.a, d.b));
  const join = `/account?army=${ticker}&back=${back}${d.referrer ? `&ref=${d.referrer}` : ""}`;
  const parts = row ? scoreParts(row) : null;
  const measured = d.armiesAvailable && !!army && army.snapshotAt !== null;
  return html`<article class="tt-side${ahead ? " is-ahead" : ""}">
    <header class="tt-side__head">
      ${stockMark(ticker, "lg")}
      <div><h2>${ticker} Army</h2><p>${COMPANY[ticker] ?? ticker}</p></div>
      ${row && d.state.kind === "scored" ? html`<span class="tt-side__rank">#${row.rank} of ${d.state.war.armies.length}</span>` : ""}
    </header>
    ${
      row && parts
        ? html`<p class="tt-side__score">${signed(row.score)}<small>points</small></p>
    ${ahead ? html`<p class="tt-side__tag">${other && other.score === row.score ? "Ahead on the tie-break" : "Ahead"}</p>` : ""}
    <dl class="tt-side__rows">
      <div><dt>Holder points</dt><dd>${signed(parts.holders)}</dd></div>
      <div><dt>Net holders this war</dt><dd>${signed(row.gained - row.lost)} <small>${row.gained} gained, ${row.lost} lost</small></dd></div>
      <div><dt>Price points</dt><dd>${parts.priceKnown ? signed(parts.price) : "unavailable"} <small>${parts.priceKnown ? `${pct(row.priceMoveBps)} pool price` : "counts as 0"}</small></dd></div>
      <div><dt>Active holders at the last scoring</dt><dd>${row.active}</dd></div>
    </dl>`
        : html`<p class="tt-side__score is-empty">—<small>no score yet</small></p>
    <dl class="tt-side__rows">
      <div><dt>Active holders now</dt><dd>${measured ? army!.activeMembers.toLocaleString("en-US") : d.armiesAvailable ? "awaiting snapshot" : "unavailable"}</dd></div>
      <div><dt>Held by them</dt><dd>${measured ? usd(army!.activeValueUsdMicros) : "—"}</dd></div>
    </dl>`
    }
    <div class="tt-side__actions">
      ${army?.open ? html`<a class="btn btn--primary" href="${join}">Join ${ticker} Army</a>` : ""}
      <a class="link" href="/army/${ticker}">See the army</a>
    </div>
  </article>`;
}

function picker(d: MatchData): Raw {
  const options = (selected: string) => d.armies.map((t) => html`<option value="${t.ticker}"${t.ticker === selected ? raw(" selected") : ""}>${t.ticker} Army</option>`);
  return html`<form class="tt-pickmatch" method="get" action="/war/match">
    ${d.state.kind === "unknown" ? "" : html`<input type="hidden" name="war" value="${d.warId}">`}
    <label>Your army<select name="a">${options(d.a)}</select></label>
    <span aria-hidden="true">vs</span>
    <label>Rival<select name="b">${options(d.b)}</select></label>
    <button class="btn btn--secondary" type="submit">Make this matchup</button>
  </form>`;
}

export function matchPage(d: MatchData): Raw {
  const s = d.state;
  const war = s.kind === "scored" ? s.war : null;
  const window = s.kind === "upcoming" || s.kind === "baseline" ? s.window : s.kind === "unavailable" ? s.window : null;
  const label = war?.label ?? window?.label ?? "";
  const rowA = war?.armies.find((x) => x.ticker === d.a);
  const rowB = war?.armies.find((x) => x.ticker === d.b);
  // the war's own order decides: rank already applies score, then holders gained, then the lower army id
  const aheadA = !!rowA && !!rowB && rowA.rank < rowB.rank;
  const aheadB = !!rowA && !!rowB && rowB.rank < rowA.rank;
  const url = `${d.origin}${matchPath(d.warId, d.a, d.b)}`;
  const live = war?.status === "live";

  const status =
    s.kind === "scored"
      ? live
        ? html`Live. Ends in <b data-until="${war!.endAt}">${utc(war!.endAt)}</b> · last scored ${utc(war!.scoredAt)}`
        : html`Final. Ended ${utc(war!.endAt)} · last scored ${utc(war!.scoredAt)}`
      : s.kind === "upcoming"
        ? html`Starts in <b data-until="${s.window.startAt}">${utc(s.window.startAt)}</b> · ${utc(s.window.startAt)}`
        : s.kind === "baseline"
          ? html`Waiting for baseline. The war opened ${utc(s.window.startAt)}; the first reading is taken within about ten minutes.`
          : s.kind === "unavailable"
            ? html`Score unavailable. The scoring service could not be reached; this page retries on its own.`
            : html`This link does not match a Weekend War and two different armies.`;

  const lead =
    s.kind === "scored"
      ? aheadA || aheadB
        ? live
          ? `${aheadA ? d.a : d.b} Army is ahead for now. A new qualifying holder adds ${HOLDER_POINTS} points at the next hourly scoring.`
          : `${aheadA ? d.a : d.b} Army finished ahead. This war is final.`
        : "Level so far."
      : s.kind === "unknown"
        ? "Pick two armies below to make a matchup for the current weekend."
        : `Two armies, one weekend. Hold $1 or more of a side's stock, enlist, and you count for ${HOLDER_POINTS} points at the next scoring.`;

  const o: ShellOptions = {
    title: s.kind === "unknown" ? "Matchup not found · Ticker Tribes" : `${d.a} Army vs ${d.b} Army${label ? `: Weekend War ${label}` : ""} on Ticker Tribes`,
    description: s.kind === "unknown" ? lead : `${d.a} Army against ${d.b} Army in the Weekend War${label ? ` of ${label}` : ""}: scores, holders and the pool-price points, from onchain data on Base.`,
    home: "/",
    current: "war",
    origin: d.origin,
    path: matchPath(d.warId, d.a, d.b),
    embedButton: "Pick a side",
    // a live or pending matchup re-reads itself once a minute
    head: live || s.kind === "baseline" || s.kind === "unavailable" ? raw('<meta http-equiv="refresh" content="60">') : undefined,
  };

  const main = html`<main id="top" class="app-main has-hero">
  ${pageHero({
    crumb: html`<a href="/war">Weekend War</a>${label ? html` / ${label}` : ""}`,
    title: s.kind === "unknown" ? "Matchup not found" : html`${d.a} <span class="tt-phero__dim">vs</span> ${d.b}`,
    lead,
    actions: s.kind === "unknown" ? undefined : html`<button class="btn btn--primary" type="button" data-copy="${url}" data-copied="Link copied">Copy matchup link</button><a class="btn btn--secondary" href="/war">Open the War Room</a>`,
  })}
  <div class="wrap">
    <p class="tt-matchstatus${live ? " is-live" : ""}" role="status">${status}</p>
    ${
      s.kind === "unknown"
        ? ""
        : html`<div class="tt-match">
      ${side(d, d.a, rowA, aheadA, rowB)}
      <span class="tt-match__vs" aria-hidden="true">vs</span>
      ${side(d, d.b, rowB, aheadB, rowA)}
    </div>
    <p class="tt-matchnote">A matchup compares the two armies' places in the shared Weekend War. Score = ${HOLDER_POINTS} × (holders gained − holders lost) + 10 per 1% move of the stock's pool price, scored every hour. <a class="link" href="https://github.com/Vasanthdev2004/ticker-tribes/blob/main/docs/WEEKEND_WAR.md">The rules</a></p>`
    }
    <section class="tt-panel">
      <div class="tt-panel__head"><h2>Make your own matchup</h2></div>
      ${picker(d)}
    </section>
  </div>
</main>`;
  return shell(o, main, appFooter());
}
