// Checks the indexer API after scripts/e2e-anvil.sh has played out its scenario.
const { API, WAR_ID, A1, A2, A3, A4, A5, A6 } = process.env;
const get = async (path) => (await fetch(`${API}${path}`)).json();
const lc = (a) => a.toLowerCase();

let failed = 0;
function expect(label, actual, wanted) {
  const ok = JSON.stringify(actual) === JSON.stringify(wanted);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}: ${JSON.stringify(actual)}${ok ? "" : ` (wanted ${JSON.stringify(wanted)})`}`);
}

// Armies after Monday's snapshot. NVDA: A1 ($136) and A4 ($272) active; A2 sold in the war, A3 sold on Thursday.
const armies = await get("/armies");
const nvda = armies.find((a) => a.id === 1);
const tsla = armies.find((a) => a.id === 2);
expect("NVDA ticker", nvda.ticker, "NVDA");
expect("NVDA enlisted (A1, A2, A3, A4)", nvda.members, 4);
expect("NVDA active (A1, A4)", nvda.activeMembers, 2);
expect("NVDA active value $136 + $272", nvda.activeValueUsdMicros, "408000000");
expect("TSLA enlisted and active (A6)", [tsla.members, tsla.activeMembers, tsla.activeValueUsdMicros], [1, 1, "250000000"]);

// Daily snapshots ran Fri, Sat, Sun, Mon.
const m = async (a) => get(`/members/${a}`);
const a1 = await m(A1);
expect("A1 streak over four daily snapshots", [a1.currentStreak, a1.longestStreak, a1.history.length], [4, 4, 4]);
expect("A1 recruits (A2 counted on Friday, A3 sold)", a1.recruitCount, 1);
expect("A1 soldier number", a1.soldierNumber, 1);
const a2 = await m(A2);
expect("A2 credited, then sold: streak kept as longest", [a2.recruitCredited, a2.active, a2.currentStreak, a2.longestStreak], [true, false, 0, 1]);
const a3 = await m(A3);
expect("A3 never active", [a3.active, a3.longestStreak, a3.recruitCredited], [false, 0, false]);
const a4 = await m(A4);
expect("A4 in NVDA after one defection", [a4.tribeId, a4.defections, a4.active, a4.currentStreak], [1, 1, true, 4]);
expect("A5 left", (await m(A5)).tribeId, null);
const a6 = await m(A6);
expect("A6 joined TSLA in the war", [a6.tribeId, a6.active, a6.currentStreak], [2, true, 3]);

expect("NVDA generals", (await get("/armies/1/generals")).map((g) => g.account), [lc(A1)]);
expect("stats", await get("/stats"), { everEnlisted: 6, enlisted: 5, active: 3, recruited: 1, recruiters: 1, defections: 1 });

// Weekend War #1. NVDA: 3 active at the start (A1, A2, A4), lost A2, price +5% = -100 + 50.
// TSLA: 0 at the start, gained A6, no price move = +100.
const war = await get(`/wars/${WAR_ID}`);
expect("war label, status, winner", [war.label, war.status, war.winnerTribeId], ["2026-11-27", "final", 2]);
const row = (ticker) => {
  const a = war.armies.find((x) => x.ticker === ticker);
  return [a.rank, a.score, a.startActive, a.active, a.gained, a.lost, a.priceMoveBps];
};
expect("TSLA [rank, score, startActive, active, gained, lost, bps]", row("TSLA"), [1, 100, 0, 1, 1, 0, 0]);
expect("NVDA [rank, score, startActive, active, gained, lost, bps]", row("NVDA"), [2, -50, 3, 2, 0, 1, 500]);
expect("war list", (await get("/wars")).map((w) => w.id), [Number(WAR_ID)]);
const timeline = await get(`/wars/${WAR_ID}/timeline`);
const at = [...new Set(timeline.map((p) => p.at))];
expect("timeline starts at zero for every army", timeline.filter((p) => p.at === at[0]).every((p) => p.score === 0), true);
expect("timeline ends at the final scores", timeline.filter((p) => p.at === at.at(-1)).map((p) => [p.tribeId, p.score]).sort((a, b) => a[0] - b[0]).slice(0, 2), [[1, -50], [2, 100]]);
const soldiers = await get("/soldiers");
expect("soldiers: enlisted only, most recruits first", [soldiers.length, soldiers[0].account], [5, lc(A1)]);

if (failed) {
  console.error(`${failed} check(s) failed`);
  process.exit(1);
}
console.log("all checks passed");
