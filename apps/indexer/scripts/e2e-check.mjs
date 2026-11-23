// Checks the indexer API after scripts/e2e-anvil.sh has played out its scenario.
const { API, A1, A2, A3, A4, A5 } = process.env;
const get = async (path) => (await fetch(`${API}${path}`)).json();

let failed = 0;
function expect(label, actual, wanted) {
  const ok = JSON.stringify(actual) === JSON.stringify(wanted);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}: ${JSON.stringify(actual)}${ok ? "" : ` (wanted ${JSON.stringify(wanted)})`}`);
}

const armies = await get("/armies");
const nvda = armies.find((a) => a.id === 1);
const tsla = armies.find((a) => a.id === 2);
expect("NVDA army ticker", nvda.ticker, "NVDA");
expect("NVDA enlisted (A1, A2, A3, A4)", nvda.members, 4);
expect("NVDA active (A3 sold)", nvda.activeMembers, 3);
expect("NVDA active value: $136 + $68 + $272", nvda.activeValueUsdMicros, "476000000");
expect("TSLA enlisted (A4 defected, A5 left)", tsla.members, 0);

const m = async (a) => get(`/members/${a}`);
const a1 = await m(A1);
expect("A1 streak after two daily snapshots", [a1.currentStreak, a1.longestStreak], [2, 2]);
expect("A1 recruits (A2 held 24h, A3 sold)", a1.recruitCount, 1);
expect("A1 soldier number", a1.soldierNumber, 1);
expect("A1 history days", a1.history.length, 2);

const a2 = await m(A2);
expect("A2 referrer", a2.referrer, A1.toLowerCase());
expect("A2 credited", a2.recruitCredited, true);

const a3 = await m(A3);
expect("A3 inactive, no streak, not credited", [a3.active, a3.currentStreak, a3.recruitCredited], [false, 0, false]);

const a4 = await m(A4);
expect("A4 in NVDA after one defection", [a4.tribeId, a4.defections, a4.active], [1, 1, true]);

const a5 = await m(A5);
expect("A5 left", a5.tribeId, null);

const generals = await get("/armies/1/generals");
expect("NVDA generals", generals.map((g) => g.account), [A1.toLowerCase()]);

const activity = await get("/activity");
expect("activity kinds", activity.map((x) => x.kind).sort(), ["defect", "enlist", "enlist", "enlist", "enlist", "enlist", "leave"]);

const stats = await get("/stats");
expect("stats", stats, { everEnlisted: 5, enlisted: 4, active: 3, recruited: 1, recruiters: 1, defections: 1 });

if (failed) {
  console.error(`${failed} check(s) failed`);
  process.exit(1);
}
console.log("all checks passed");
