/**
 * /proof: what a judge needs to check the project without the repository. Addresses and endpoints are fixed
 * facts of the deployment; the figures are read from the indexer when the page is asked for, with the time of
 * the read, and say "unavailable" when it cannot be reached.
 */
import type { CurrentWar, Stats, War } from "./data";
import type { DropSummary } from "./drops-summary";
import { utc } from "./data";
import { html, type Raw } from "./html";
import { pageHero, panel } from "./kit";
import { appFooter } from "./pages";
import type { ShellOptions } from "./shell";
import { shell2 as shell } from "./shell2";

const REGISTRY = "0x3d692261f454e68ed9cff83e0066b7da48a9aabd";
const DEPLOY_TX = "0x1d779a837051efdadf0d40973e40be9fb60309788f04c4c9cacbbd8de477f505";
const INDEXER = "https://indexer-production-96a5f2b0.up.railway.app";
const REPO = "https://github.com/Vasanthdev2004/ticker-tribes";

export function proofPage(d: { stats: Stats | null; wars: War[] | null; war: CurrentWar; now: number; origin: string; drops: DropSummary[]; armyCount: number | null }): Raw {
  const o: ShellOptions = {
    title: "Ticker Tribes: technical proof",
    description: "The Base registry, the scoring service, the measured numbers and the reused code behind Ticker Tribes.",
    home: "/",
    origin: d.origin,
    path: "/proof",
    embedButton: "Open the War Room",
  };
  const s = d.stats;
  const row = (k: Raw | string, v: Raw | string | number) => html`<tr><td>${k}</td><td class="num">${v}</td></tr>`;
  const ext = (href: string, text: string) => html`<a class="link mono" href="${href}">${text}</a>`;
  const main = html`<main id="top" class="app-main has-hero tt-proof">
  ${pageHero({
    crumb: html`<a href="/stats">Stats</a> / Base mainnet`,
    title: "Technical proof",
    lead: "Trace the numbers back to Base. Check the registry, review holder counts and replay the rules behind each result.",
    actions: html`<a class="btn btn--primary" href="/war">Open the War Room</a>${d.drops[0] ? html`<a class="btn btn--secondary" href="${d.drops[0].path}">Verify a Drop</a>` : ""}<a class="btn btn--secondary" href="/war/match?a=NVDA&amp;b=TSLA">See a matchup</a>${process.env.TICKER_CUPS ? html`<a class="btn btn--secondary" href="/cups">Verify a Cup</a>` : ""}`,
  })}
  <div class="wrap tt-proof__layout">
    <nav aria-label="Technical proof" class="tt-proof__index">
      <a href="#registry">Registry</a><a href="#measured">Participation</a><a href="#scoring">Weekend War</a>
      <a href="#drops">Drops</a><a href="#joining">Joining and buying</a><a href="#code">Source code</a>
    </nav>
    <div class="tt-proof__sections">
    <div id="registry">${panel(
      "On Base mainnet",
      html`<table class="app-table"><tbody>
        ${row("TribeRegistry", ext(`https://basescan.org/address/${REGISTRY}`, REGISTRY))}
        ${row("Deployment transaction", ext(`https://basescan.org/tx/${DEPLOY_TX}`, `${DEPLOY_TX.slice(0, 18)}…`))}
        ${row("Deploy block", "61617353")}
        ${row("Supported armies in the registry", d.armyCount === null ? "unavailable" : ext(`${INDEXER}/armies`, String(d.armyCount)))}
        ${row("What the registry holds", "No funds. It records enlistments and checks the $1 holding at enlist time.")}
      </tbody></table>`,
    )}</div>
    <div id="measured">${panel(
      "Participation",
      s
        ? html`<table class="app-table"><tbody>
        ${row("Wallets ever enlisted", s.everEnlisted)}
        ${row("Enlisted now", s.enlisted)}
        ${row("Active at the last daily snapshot ($1 or more held)", s.active)}
        ${row("Recruits counted (held 24 hours)", s.recruited)}
        ${row("Defections", s.defections)}
        ${row("Weekend Wars scored", d.wars ? d.wars.length : "unavailable")}
        ${row("Trading volume, daily active users", "Not measured")}
      </tbody></table>`
        : html`<p class="app-empty">The figures are temporarily unavailable.</p>`,
      { aside: `Read ${utc(d.now)}` },
    )}</div>
    <div id="scoring">${panel(
      "How a Weekend War is scored",
      html`<p class="tt-panel__text">Friday 21:00 UTC to Monday 00:00 UTC. Score = 100 × (active holders gained − lost) + 10 points per 1% move of the stock's Aerodrome USDC pool price (30-minute average, capped at 20%). The indexer takes a baseline at the start, scores every hour and marks the war final at the end. Ranking: score, then holders gained, then the lower army id.</p>
      <table class="app-table"><tbody>
        ${row("Rules", ext(`${REPO}/blob/main/docs/WEEKEND_WAR.md`, "docs/WEEKEND_WAR.md"))}
        ${row("Scoring API", ext(`${INDEXER}/wars/current`, "/wars/current"))}
        ${row("All wars", ext(`${INDEXER}/wars`, "/wars"))}
        ${row(html`<a href="/race">Race the Weekend</a>`, ext(`${INDEXER}/wars/1796418000/timeline`, "Dec 4–6 course data"))}
        ${row("Armies and holders", ext(`${INDEXER}/armies`, "/armies"))}
        ${d.war.war ? row(`Latest war, ${d.war.war.label}`, html`${d.war.war.status} · last scored ${utc(d.war.war.scoredAt)}`) : ""}
      </tbody></table>`,
    )}</div>
    <div id="drops">${panel(
      "Drops",
      html`<p class="tt-panel__text">A Drop is a release a host commits to. It opens only when holders of two different stocks each reach a target. Holdings are read from the registry at one finalized Base block fixed in advance (with Aave V4 collateral counted when the rules say so), so buying after the snapshot does not count. Holders sign one message, with no transaction; the app accepts a check-in only after reading that wallet's holding at the snapshot block. The proof is public: the rules, their fingerprint and every signed entry. The host's own page re-checks every signature and holding through its own RPC before it serves the release, using the same verifier as the app's tests.</p>
      <table class="app-table"><tbody>
        ${d.drops.length
          ? d.drops.map((x) => html`
        ${row(`${x.title} (${x.id})`, html`<a class="link" href="${x.path}">Drop page</a> · ${ext(`${d.origin}/api/drops/${x.id}`, "public proof")}`)}
        ${row("Check-ins accepted", x.lanes.a.count === null ? "unavailable" : `${x.lanes.a.name} ${x.lanes.a.count} of ${x.lanes.a.target} · ${x.lanes.b.name} ${x.lanes.b.count} of ${x.lanes.b.target}`)}
        ${row("Snapshot block", html`<a class="link mono" href="https://basescan.org/block/${x.snapshotBlock}">${x.snapshotBlock}</a>`)}
        ${row("Rules fingerprint", html`<span class="mono">${x.rulesHash.slice(0, 18)}…</span>`)}
        ${x.hosts.map((h) => row(`Host page, ${h.name}`, html`${ext(h.url, new URL(h.url).host)} · ${ext(new URL("status.json", h.url).toString(), "status.json")}`))}`)
          : row("Drops open now", "None")}
        ${row("Rules and verification", ext(`${REPO}/blob/main/docs/DROPS.md`, "docs/DROPS.md"))}
        ${row("Host verifier", ext(`${REPO}/tree/main/examples/drop-host`, "examples/drop-host"))}
      </tbody></table>`,
    )}</div>
    <div id="joining">${panel(
      "Joining and buying",
      html`<p class="tt-panel__text">A wallet that already holds $1 or more of a stock enlists with one transaction, <span class="mono">enlist</span> on the registry. A visitor without the stock can buy $2 or more of it on the join page: an exact USDC approval and a swap through the stock's Aerodrome pool into their own wallet, then the same enlistment. The buy option is shown only to requests from a known country outside the United States and its territories (an unknown country gets the holder-only flow), and every visitor confirms they are not a US person before any step. The registry and the app never hold funds.</p>`,
    )}</div>
    <div id="code">${panel(
      "New work and reused code",
      html`<p class="tt-panel__text">Written this season: the TribeRegistry contract and its tests, the indexer's snapshot, streak, recruit and Weekend War scoring, the site, the Shareholder Card, the matchup page, Stockholder Cups, Race the Weekend, Drops and the Drop host verifier, and the Telegram bot (code only; not hosted). Reused from the same team's earlier work, each import in its own labelled commit: sign-in, card and badge foundations from WhoCasted, and indexer scaffolding from giwa-launchpad. Company marks come from open logo sets (CC0) and are trademarks of their owners.</p>
      <table class="app-table"><tbody>
        ${row("Repository", ext(REPO, "Vasanthdev2004/ticker-tribes"))}
        ${row("Reuse list", ext(`${REPO}#what-is-reused`, "README, What is reused"))}
      </tbody></table>`,
    )}</div>
    </div>
  </div>
</main>`;
  return shell(o, main, appFooter());
}
