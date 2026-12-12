/** /ranks: the rank ladder and the board of every enlisted soldier, best rank first. */
import { compareSoldiers, rankOf } from "@ticker-tribes/shared";

import { type Army, type SoldierRow, short } from "./data";
import { html, type Raw } from "./html";
import { RANKS, insignia, pageHero, panel, podium, rankNeeds } from "./kit";
import { appFooter } from "./pages";
import type { ShellOptions } from "./shell";
import { shell2 as shell } from "./shell2";

export function ranksPage(d: { soldiers: SoldierRow[] | null; armies: Army[] }): Raw {
  const tickerOf = new Map(d.armies.map((army) => [army.id, army.ticker]));
  // A sold-out soldier (streak 0) is a Recruit whatever its recruits, so ranks come from the current streak.
  const soldiers = d.soldiers ?? [];
  const board = [...soldiers].sort(compareSoldiers).slice(0, 50);
  const rankOfRow = (s: SoldierRow) => rankOf(s.currentStreak, s.recruitCount);
  const counts = RANKS.map((r) => soldiers.filter((s) => rankOfRow(s).level === r.level).length);
  const generals = counts[RANKS.length - 1] ?? 0;
  const longest = soldiers.reduce((m, s) => Math.max(m, s.currentStreak), 0);
  const recruits = soldiers.reduce((m, s) => Math.max(m, s.recruitCount), 0);
  const o: ShellOptions = {
    title: "Ranks across every stock army on Ticker Tribes",
    path: "/ranks",
    embedButton: "See the ranks",
    description: "Soldiers rise from Recruit to General on their hold streak and the recruits who stayed. The board of every army's soldiers, best rank first.",
    home: "/",
    current: "ranks",
  };
  const top3 = board.slice(0, 3);
  const main = html`<main id="top" class="app-main has-hero">
  ${pageHero({
    crumb: "Ranks across all armies",
    title: "Ranks, from Recruit to General",
    lead: "Two onchain numbers set your rank: your hold streak, the days in a row you held $1 or more at the snapshot, and your recruits who held for 24 hours. Selling below $1 resets the streak, and the rank with it.",
    side: html`<div class="tt-phero__badge">${insignia(7, 132)}<span>General</span></div>`,
    stats: d.soldiers ? [
      { label: "Soldiers ranked", value: d.soldiers.length },
      { label: "Generals", value: generals },
      { label: "Longest streak now", value: `${longest} d` },
      { label: "Most recruits", value: recruits },
    ] : undefined,
    seed: 19,
  })}
  <div class="wrap">
    <div class="tt-ladder-grid">${[...RANKS].reverse().map(
      (r) => html`<div class="tt-rankcard" data-level="${r.level}">
        ${insignia(r.level, 44)}
        <b>${r.name}</b>
        <span>${rankNeeds(r)}</span>
        ${d.soldiers ? html`<em>${counts[r.level]} ${counts[r.level] === 1 ? "soldier" : "soldiers"}</em>` : ""}
      </div>`,
    )}</div>
    ${
      top3.length >= 3
        ? podium(
            top3.map((s, i) => {
              const r = rankOfRow(s);
              return {
                place: i + 1,
                head: html`${insignia(r.level, 28)} ${r.name}`,
                big: html`<span class="tt-podium__addr">${short(s.account)}</span>`,
                meta: `${tickerOf.get(s.tribeId) ?? "Unknown"} Army · ${s.currentStreak}-day streak · ${s.recruitCount} recruits`,
                href: `/soldier/${s.account}`,
              };
            }),
          )
        : ""
    }
    ${panel(
      "The board",
      board.length
        ? html`<table class="app-table tt-board">
          <thead><tr><th>#</th><th>Soldier</th><th>Rank</th><th class="hide-sm">Army</th><th class="num">Streak</th><th class="num">Recruits</th></tr></thead>
          <tbody>${board.map((s, i) => {
            const r = rankOfRow(s);
            const ticker = tickerOf.get(s.tribeId);
            return html`<tr${i === 0 ? html` class="is-win"` : ""}><td>${i + 1}</td><td><a class="mono" href="/soldier/${s.account}">${short(s.account)}</a></td><td><span class="tt-rankname" data-level="${r.level}">${insignia(r.level, 22)}${r.name}</span></td><td class="hide-sm">${ticker ? html`<a href="/army/${ticker}">${ticker}</a>` : "—"}</td><td class="num">${s.currentStreak} d</td><td class="num">${s.recruitCount}</td></tr>`;
          })}</tbody>
        </table>`
        : html`<p class="app-empty">${d.soldiers ? "No soldiers ranked yet." : "Soldier rankings are temporarily unavailable."}</p>`,
      { aside: "Rank, then recruits, then streak" },
    )}
  </div>
</main>`;
  return shell(o, main, appFooter());
}
