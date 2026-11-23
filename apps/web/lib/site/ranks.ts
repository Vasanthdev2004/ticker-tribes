/** /ranks: the rank ladder and the board of every enlisted soldier across the ten armies, best rank first. */
import { RANKS, STOCK_TOKENS, compareSoldiers, rankOf } from "@ticker-tribes/shared";

import { type SoldierRow, short } from "./data";
import { html, type Raw } from "./html";
import { appFooter } from "./pages";
import { shell, type ShellOptions } from "./shell";

const tickerOf = (id: number) => STOCK_TOKENS[id - 1]?.ticker ?? "?";

export function ranksPage(d: { soldiers: SoldierRow[] }): Raw {
  // A sold-out soldier (streak 0) is a Recruit whatever its recruits, so ranks come from the current streak.
  const board = [...d.soldiers].sort(compareSoldiers).slice(0, 50);
  const counts = RANKS.map((r) => d.soldiers.filter((s) => rankOf(s.currentStreak, s.recruitCount).level === r.level).length);
  const o: ShellOptions = {
    title: "Ranks: every soldier of the ten stock armies on Ticker Tribes",
    description: "Soldiers rise from Recruit to General on their hold streak and the recruits who stayed. The board of every army's soldiers, best rank first.",
    home: "/",
    current: "ranks",
  };
  const main = html`<main id="top" class="app-main">
  <div class="wrap">
    <div class="app-head">
      <p class="app-crumb">Ranks across all ten armies</p>
      <h1>Ranks, from Recruit to General</h1>
      <p class="t-lead">A rank is earned from two onchain numbers: your hold streak, the days in a row you held $1 or more at the snapshot, and your recruits who held for 24 hours. Selling below $1 resets the streak, and the rank with it.</p>
    </div>
    <div class="grid grid--top">
      <div class="app-block span-5">
        <h2>The ladder</h2>
        <table class="tt-ladder">
          <thead><tr><th>Rank</th><th class="num">Streak</th><th class="num">Recruits</th><th class="num">Soldiers</th></tr></thead>
          <tbody>${[...RANKS].reverse().map(
            (r) => html`<tr><td><span class="tt-rank" data-level="${r.level}">${r.level}</span>${r.name}</td><td class="num">${r.streak ? `${r.streak} d` : "0"}</td><td class="num">${r.recruits}</td><td class="num">${counts[r.level]}</td></tr>`,
          )}</tbody>
        </table>
      </div>
      <div class="app-block span-7 start-6">
        <h2>The board</h2>
        ${
          board.length
            ? html`<table class="app-table tt-board">
          <thead><tr><th>#</th><th>Soldier</th><th>Rank</th><th class="hide-sm">Army</th><th class="num">Streak</th><th class="num">Recruits</th></tr></thead>
          <tbody>${board.map((s, i) => {
            const r = rankOf(s.currentStreak, s.recruitCount);
            return html`<tr${i === 0 ? html` class="is-win"` : ""}><td>${i + 1}</td><td><a class="mono" href="/soldier/${s.account}">${short(s.account)}</a></td><td><span class="tt-rank" data-level="${r.level}">${r.level}</span>${r.name}</td><td class="hide-sm"><a href="/army/${tickerOf(s.tribeId)}">${tickerOf(s.tribeId)}</a></td><td class="num">${s.currentStreak} d</td><td class="num">${s.recruitCount}</td></tr>`;
          })}</tbody>
        </table>`
            : html`<p class="app-empty">No soldiers yet. The first wallet to enlist is Soldier #1, and a Private after its first snapshot.</p>`
        }
      </div>
    </div>
  </div>
</main>`;
  return shell(o, main, appFooter());
}
