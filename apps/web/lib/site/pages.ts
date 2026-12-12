/** The data pages: one army, the stats, a soldier. Each opens on the lit page hero (kit.ts); the data sits in panels below. */
import type { StockToken } from "@ticker-tribes/shared";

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
import { cardModel, recruitUrl, shareLinks, streakLine, shareText } from "./card";
import type { Recruit, Soldier } from "./data";
import { html, raw, type Raw } from "./html";
import { insignia, pageHero, panel, stockMark } from "./kit";
import { arrow, type ShellOptions } from "./shell";
import { footer2, shell2 as shell } from "./shell2";

const dayLabel = (day: number) => utc(day * 86_400).slice(4, 10).replace(",", "");

const SCAN = "https://basescan.org";
const tx = (hash: string) => html`<a class="link mono" href="${SCAN}/tx/${hash}">${hash.slice(0, 10)}</a>`;
const wallet = (a: string) => html`<a class="mono" href="/soldier/${a}">${short(a)}</a>`;
const ago = (now: number, ts: number) => {
  const s = Math.max(0, now - ts);
  return s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86_400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86_400)} d ago`;
};

export function appFooter(): Raw {
  return footer2({ home: "/" });
}

/** Invalid shared links still give visitors a way back to a real army or profile. */
export function missingProfile(kind: "army" | "soldier"): Raw {
  const army = kind === "army";
  const title = army ? "Army not found" : "Invalid wallet address";
  const lead = army
    ? "This ticker isn’t on the roster. See which stock armies are competing this weekend."
    : "A Shareholder Card link needs a Base wallet address. Open your own profile or check the address in the link.";
  const hero = pageHero({
    crumb: "Ticker Tribes / 404",
    title, lead,
    actions: html`<a class="btn btn--primary" href="${army ? "/#armies" : "/me"}">${army ? "Choose an army" : "My army"}${arrow()}</a>
      <a class="btn btn--secondary" href="/">Back home</a>`,
  });
  return shell(
    { title: `${title} · Ticker Tribes`, description: lead, home: "/", head: html`<meta name="robots" content="noindex">` },
    html`<main id="top" class="app-main has-hero">${hero}</main>`,
    appFooter(),
  );
}

function moves(list: Activity[] | null, armies: Army[], now: number, empty: string): Raw {
  const name = new Map(armies.map((a) => [a.id, a.ticker]));
  if (!list) return html`<p class="app-empty">Activity is temporarily unavailable.</p>`;
  if (!list.length) return html`<p class="app-empty">${empty}</p>`;
  return html`<table class="app-table tt-moves">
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
  relay?: Awaited<ReturnType<typeof import("../relay/store").fastest>>;
  token: StockToken;
  referrer: string | null;
  armies: Army[];
  available: boolean;
  leaders: Member[] | null;
  generals: { account: string; recruitCount: number; currentStreak: number }[] | null;
  activity: Activity[] | null;
  war: CurrentWar;
}

export function armyPage(d: ArmyData): Raw {
  const t = d.token;
  const a = d.armies.find((army) => army.ticker === t.ticker)!;
  const ranked = rankArmies(d.armies.filter((army) => army.snapshotAt !== null));
  const rank = ranked.findIndex((a) => a.ticker === t.ticker) + 1;
  const measured = d.available && a.snapshotAt !== null;
  const freshness = !d.available ? "Army data temporarily unavailable" : a.snapshotAt ? `Snapshot · ${utc(a.snapshotAt)}` : "Awaiting first daily snapshot";
  const warRow = d.war.war?.armies.find((x) => x.ticker === t.ticker);
  const o: ShellOptions = {
    title: `${t.ticker} Army: holders of ${COMPANY[t.ticker]} stock on Base`,
    path: `/army/${t.ticker}${d.referrer ? `?ref=${d.referrer}` : ""}`,
    embedButton: a.open ? `Join the ${t.ticker} Army` : `See the ${t.ticker} Army`,
    description: `Track active holders of ${t.symbol}, hold-streak leaders, recruiters and enlistments in the ${t.ticker} Army.`,
    home: "/",
  };
  const maxStreak = Math.max(1, ...(d.leaders ?? []).map((m) => m.currentStreak));
  const main = html`<main id="top" class="app-main has-hero">
  ${pageHero({
    crumb: html`<a href="/#armies">Armies</a> / ${t.ticker}`,
    title: `${t.ticker} Army`,
    lead: `${COMPANY[t.ticker]} stock as ${t.symbol} on Base. ${a.open ? "Hold $1 or more in your wallet to enlist." : "Enlistment is currently closed."}`,
    actions: html`${a.open
      ? html`<a class="btn btn--primary" href="/account?army=${t.ticker}${d.referrer ? `&ref=${d.referrer}` : ""}">Join ${t.ticker} Army${arrow()}</a>`
      : html`<a class="btn btn--primary" href="/stocks">Explore stocks${arrow()}</a>`}
        <a class="btn btn--secondary" href="/war/match?a=${t.ticker}&amp;b=${t.ticker === "NVDA" ? "TSLA" : "NVDA"}${d.referrer ? `&amp;ref=${d.referrer}` : ""}">Challenge a rival</a>
        ${["NVDA", "TSLA", "SNDK"].includes(t.ticker) ? html`<a class="btn btn--secondary" href="/race?army=${t.ticker}">Race ${t.ticker}</a>` : ""}`,
    side: html`<div class="tt-armyseal">${stockMark(t.ticker, "xl")}
      <div>${measured ? html`<span class="tt-armyseal__rank">#${rank}<small> of ${ranked.length}</small></span><span class="tt-armyseal__label">by active holders</span>` : html`<span class="tt-armyseal__tick">${t.ticker}</span>`}
      <a href="${SCAN}/token/${t.address}">${t.symbol} on Basescan${arrow()}</a></div>
    </div>`,
    stats: [
      { label: "Active holders", value: measured ? a.activeMembers : "—", note: freshness },
      { label: "Enlisted", value: d.available ? a.members : "—" },
      { label: "Held by active holders", value: measured ? usd(a.activeValueUsdMicros) : "—" },
      { label: "Weekend War", value: warRow ? html`#${warRow.rank} <small>${signed(warRow.score)}</small>` : d.war.available === false ? "Unavailable" : "Not started" },
    ],
    seed: 5 + rank,
  })}
  <div class="wrap">
    ${t.ticker === "NVDA" && d.relay !== undefined ? html`<section class="tt-pilot">
      <div>
        <h2>Pass the Wheel</h2>
        ${d.relay ? html`<p>Fastest pair in <b>${(d.relay.ms / 1000).toFixed(3)} s</b> · Verified NVDAc captain <b>${d.relay.captain}</b> and guest <b>${d.relay.guest}</b></p>`
          : html`<p>Drive the first leg of Palm Coast with NVDAc. Invite a guest to finish it. The fastest verified pair appears here until Friday at 21:00 UTC.</p>`}
        <div class="btn-row"><a class="btn btn--primary" href="/race?relay=start">Start a relay${arrow()}</a>
          ${d.relay ? html`<a href="/race?relay=${d.relay.id}&amp;run=${d.relay.result}">Replay or challenge</a>` : ""}</div>
      </div>
      <img src="/race/nvda.webp" width="540" height="270" alt="" loading="lazy">
    </section>` : ""}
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
        d.leaders?.length
          ? html`<ol class="tt-bars">${d.leaders.map(
              (m, i) => html`<li><span class="tt-bars__n">${i + 1}</span><a class="mono" href="/soldier/${m.account}">${short(m.account)}</a><span class="tt-bars__track"><span class="tt-bars__bar" style="--w: ${Math.round(((m.active ? m.currentStreak : 0) / maxStreak) * 100)}"></span></span><span class="tt-bars__val hide-sm">${usd(m.valueUsdMicros)}</span><b class="tt-bars__val">${m.active ? `${m.currentStreak} d` : "inactive"}</b></li>`,
            )}</ol>`
          : html`<p class="app-empty">${d.leaders && d.available ? "No soldiers listed yet." : "Streak leaders are temporarily unavailable."}</p>`,
        { aside: "Days in a row at $1 or more" },
      )}</div>
      <div class="span-4 start-9">${panel(
        "Generals",
        d.generals?.length
          ? html`<ul class="tt-generals">${d.generals.map(
              (g) => html`<li><a class="mono" href="/soldier/${g.account}">${short(g.account)}</a><b>${g.recruitCount}</b><span>recruits</span></li>`,
            )}</ul>`
          : html`<p class="app-empty">${d.generals && d.available ? "No recruits have qualified yet." : "Recruiter data is temporarily unavailable."}</p>`,
        { aside: html`${insignia(7, 20)}` },
      )}
      ${a.open ? html`<p class="t-small muted tt-note-line">Your recruit link is this page's address with <span class="mono">?ref=yourWallet</span> at the end.</p>` : ""}</div>
    </div>
    ${panel("Latest moves", moves(d.activity, d.armies, d.war.now, "Every enlistment and defection appears here with its transaction."))}
  </div>
</main>`;
  return shell(o, main, appFooter());
}

// ── /stats ─────────────────────────────────────────────────────────────────────────────────────────

export function statsPage(d: { stats: Stats | null; armies: Army[]; available: boolean; activity: Activity[] | null; now: number }): Raw {
  const s = d.stats;
  const ranked = rankArmies(d.armies.filter((army) => army.snapshotAt !== null));
  const rate = s?.everEnlisted ? Math.round((s.recruiters / s.everEnlisted) * 100) : 0;
  const snapshotAt = Math.max(0, ...d.armies.map((a) => a.snapshotAt ?? 0));
  const snapshotLabel = !d.available ? "Army data temporarily unavailable" : snapshotAt ? `Latest snapshot · ${utc(snapshotAt)}` : "Awaiting first daily snapshot";
  const registry = process.env.NEXT_PUBLIC_REGISTRY_ADDRESS;
  const o: ShellOptions = {
    title: "Ticker Tribes stats: holders, recruits and defections, all from onchain events",
    path: "/stats",
    embedButton: "See the numbers",
    description: "Unique holders per stock army, recruits that held for 24 hours and defections on Ticker Tribes. Every number links back to a Base transaction.",
    home: "/",
    current: "stats",
  };
  const max = Math.max(1, ...ranked.map((a) => a.activeMembers));
  const main = html`<main id="top" class="app-main has-hero">
  ${pageHero({
    crumb: html`<a href="/proof">Technical proof</a> / Base mainnet`,
    title: "Stats",
    lead: s ? "A wallet counts as active when it holds at least $1 of its army’s stock at the daily snapshot." : "Participation totals are temporarily unavailable.",
    stats: [
      { label: "Active holders", value: s && snapshotAt ? s.active : "—", note: snapshotLabel },
      { label: "Enlisted now", value: s?.enlisted ?? "—" },
      { label: "Recruits that held 24 hours", value: s?.recruited ?? "—" },
      { label: "Soldiers who recruited", value: s ? `${rate}%` : "—" },
    ],
    seed: 23,
  })}
  <div class="wrap">
    <div class="grid grid--top">
      <div class="span-8">${panel(
        "Armies by active holders",
        d.available && snapshotAt ? html`<ol class="tt-bars tt-bars--army">${ranked.map(
          (a, i) => html`<li><span class="tt-bars__n">${i + 1}</span><a class="tt-bars__army" href="/army/${a.ticker}">${stockMark(a.ticker, "sm")}<b class="tt-bars__tick">${a.ticker}</b><span class="hide-sm">${COMPANY[a.ticker] ?? ""}</span></a><span class="tt-bars__track"><span class="tt-bars__bar" style="--w: ${Math.round((a.activeMembers / max) * 100)}"></span></span><span class="tt-bars__val hide-sm">${usd(a.activeValueUsdMicros)}</span><b class="tt-bars__val">${a.activeMembers}</b></li>`,
        )}</ol>` : html`<p class="app-empty">${snapshotLabel}</p>`,
        { aside: snapshotAt ? snapshotLabel : undefined },
      )}</div>
      <div class="span-4 start-9">${panel(
        "Totals",
        html`<ul class="rows">
          <li><span class="rows__name">Ever enlisted</span><span class="rows__value">${s?.everEnlisted ?? "—"}</span></li>
          <li><span class="rows__name">Soldiers with a recruit</span><span class="rows__value">${s?.recruiters ?? "—"}</span></li>
          <li><span class="rows__name">Defections</span><span class="rows__value">${s?.defections ?? "—"}</span></li>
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

/**
 * What a soldier has to do next, in three tiles: the countdown to the next daily snapshot and what it will do to
 * the streak, how far the next rank is, and where the army stands in the Weekend War.
 */
function duty(c: NonNullable<ReturnType<typeof cardModel>>, war: CurrentWar): Raw {
  const now = war.now;
  const nextSnapshot = (Math.floor(now / 86_400) + 1) * 86_400;
  const streak = c.active ? c.streak : 0;
  const snapshotLine = c.snapshotPending
    ? "The first snapshot in this army. Hold $1 or more through it to start the streak."
    : c.active
      ? `Hold $1 or more through it and the streak becomes ${streak + 1} ${streak + 1 === 1 ? "day" : "days"}.`
      : "Below $1 at the last snapshot, so the streak is at 0. Hold $1 or more through the next one to start again.";
  const t = c.nextTarget;
  const bar = (label: string, have: number, need: number) =>
    html`<div class="tt-duty__bar"><span>${label}</span><b>${Math.min(have, need)} of ${need}</b><i><em style="--w: ${need ? Math.min(100, Math.round((have / need) * 100)) : 100}%"></em></i></div>`;
  const w = war.war;
  const row = w?.armies?.find((a) => a.ticker === c.ticker);
  const next = war.next ?? nextWarWindow(now);
  return html`<div class="tt-duty">
    <section class="tt-duty__tile">
      <h2>Next snapshot</h2>
      <p class="tt-duty__big" data-until="${nextSnapshot}">${utc(nextSnapshot)}</p>
      <p class="tt-duty__note">${snapshotLine}</p>
    </section>
    <section class="tt-duty__tile">
      <h2>${t ? html`Next rank: ${t.name}` : "Top rank reached"}</h2>
      ${
        t
          ? html`${bar("Hold streak, days", streak, t.streak)}${t.recruits ? bar("Recruits counted", c.recruits, t.recruits) : ""}`
          : html`<p class="tt-duty__note">General: a 7-day hold streak and 10 recruits who stayed. Keep both to keep the rank.</p>`
      }
      <p class="tt-duty__note"><a class="link" href="/ranks">How ranks are earned</a></p>
    </section>
    <section class="tt-duty__tile">
      <h2>${c.ticker} Army in the Weekend War</h2>
      ${
        row && w
          ? html`<p class="tt-duty__big">#${row.rank} <small>${signed(row.score)}</small></p>
      <p class="tt-duty__note">${w.status === "live" ? "Live" : `Final, ${w.label}`} · ${signed(row.gained - row.lost)} holders · ${pct(row.priceMoveBps)} price</p>`
          : html`<p class="tt-duty__big" data-until="${next.startAt}">${utc(next.startAt)}</p>
      <p class="tt-duty__note">${war.available === false ? "War scores are temporarily unavailable. The next war starts" : "Until the next war starts,"} ${utc(next.startAt)}.</p>`
      }
      <p class="tt-duty__note"><a class="link" href="/war">Open the War Room</a></p>
    </section>
  </div>`;
}

export function soldierPage(d: { address: string; member: Soldier | null; armies: Army[]; recruits: Recruit[] | null; origin: string; unavailable: boolean; war?: CurrentWar }): Raw {
  const c = d.unavailable ? null : cardModel(d.member, d.armies);
  const open = d.armies.find((a) => a.id === d.member?.tribeId)?.open;
  const name = new Map(d.armies.map((a) => [a.id, a.ticker]));
  const o: ShellOptions = {
    title: c ? `Soldier #${c.soldierNumber} of the ${c.ticker} Army on Ticker Tribes` : "Shareholder Card on Ticker Tribes",
    description: c
      ? `Soldier #${c.soldierNumber} in the ${c.ticker} Army. ${streakLine(c)}. ${c.recruits} recruits.`
      : d.unavailable ? "Soldier data is temporarily unavailable." : "This wallet is not in a stock army yet. Hold $1 of a Coinbase tokenized stock on Base to join one.",
    home: "/",
    image: `/card/${d.address}`, // the card route draws the plain card while data is unavailable
    path: `/soldier/${d.address}`,
    embedImage: `/card/${d.address}?embed=1`,
    embedButton: c && open ? `Join the ${c.ticker} Army` : "Choose an army",
    origin: d.origin,
  };
  const links = c ? shareLinks(d.origin, c) : null;
  const card = html`<img class="soldier-card" src="/card/${d.address}" width="1200" height="630" alt="${
    c ? `Shareholder Card: ${c.ticker} Army, Soldier #${c.soldierNumber}, ${streakLine(c)}` : "Shareholder Card: join an army"
  }">`;
  const main = html`<main id="top" class="app-main has-hero">
  ${pageHero({
    crumb: html`${c ? html`<a href="/army/${c.ticker}">${c.ticker} Army</a> / ` : ""}<a class="mono" href="${SCAN}/address/${d.address}">${short(d.address)}</a>`,
    title: c ? html`<span class="tt-phero__rank">${insignia(c.rankLevel, 48)}</span>${c.rank} of the ${c.ticker} Army` : d.unavailable ? "Soldier data unavailable" : "This wallet is not in an army",
    lead: c
      ? `Soldier #${c.soldierNumber}, enlisted ${c.enlisted}. ${c.snapshotPending ? "Awaiting the first daily snapshot since joining this army." : c.active ? `Held ${c.holding} of ${c.company} stock at the last snapshot.` : "Inactive at the last daily snapshot."}`
      : d.unavailable ? "Refresh to check this wallet’s membership again." : "Hold $1 or more of a Coinbase tokenized stock on Base, enlist, and the Shareholder Card appears here.",
    actions: c && open
      ? html`<a class="btn btn--primary" href="/account?army=${c.ticker}&amp;ref=${c.account}">Join ${c.ticker} Army${arrow()}</a>`
      : html`<a class="btn btn--primary" href="/#armies">Choose an army${arrow()}</a>`,
    side: d.unavailable ? undefined : card,
    stats: c
      ? [
          { label: "Rank", value: c.rank },
          { label: "Hold streak", value: c.snapshotPending ? "Pending" : `${c.active ? c.streak : 0} d`, note: `Best ${c.longestStreak} d` },
          { label: "Recruits counted", value: c.recruits },
          { label: "Held at the last snapshot", value: c.snapshotPending ? "Pending" : c.holding },
        ]
      : undefined,
    seed: 31,
  })}
  ${
    c && d.member && links
      ? html`<div class="wrap">
    ${duty(c, d.war ?? { now: Math.floor(Date.now() / 1000), war: null, next: null })}
    ${open ? html`<section class="tt-recruit">
      <div>
        <h2>Your recruit link</h2>
        <p>Anyone who enlists through it counts for this soldier once they have held $1 or more for 24 hours.</p>
      </div>
      <div class="tt-recruit__row">
        <code>${recruitUrl(d.origin, c)}</code>
        <button class="btn btn--primary" type="button" data-copy="${recruitUrl(d.origin, c)}" data-copied="Copied">Copy link</button>
      </div>
    </section>` : ""}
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
          <a class="btn btn--secondary" href="${links.x}">Post on X</a>
          <a class="btn btn--secondary" href="${links.farcaster}" data-cast="${d.origin}/soldier/${d.address}" data-cast-text="${shareText(c)}">Cast on Farcaster</a>
          <a class="btn btn--secondary" href="${links.telegram}">Send on Telegram</a>
        </div>
        <p class="t-small muted">The card carries the recruit link.</p>`,
      )}</div>
    </div>
    ${panel(
      "Recruits",
      d.recruits?.length
        ? html`<table class="app-table"><thead><tr><th>Wallet</th><th class="num">Status</th></tr></thead><tbody>${d.recruits.map(
            (r) => html`<tr><td>${wallet(r.account)}</td><td class="num">${r.credited ? "Counted" : r.active ? "Holding, under 24 hours" : "Not holding"}</td></tr>`,
          )}</tbody></table>`
        : html`<p class="app-empty">${d.recruits ? "No recruits yet." : "Recruit data is temporarily unavailable."}</p>`,
    )}
  </div>`
      : ""
  }
</main>`;
  return shell(o, main, appFooter());
}
