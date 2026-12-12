// A stand-in indexer API for working on the site pages without a chain.
//   pnpm --filter web dev:fixture        (serves on http://localhost:42069, the default INDEXER_URL)
// TEST DATA ONLY: the wallets are anvil's public test accounts and the numbers extend the scenario of
// apps/indexer/scripts/e2e-anvil.sh. Never point a deployed site at this.
import { createServer } from "node:http";
import { FOUNDING_STOCKS } from "../../../packages/shared/src/tokens.ts";

const TICKERS = FOUNDING_STOCKS.map((s) => s.ticker);
const ACTIVE = [42, 17, 23, 12, 9, 14, 31, 6, 19, 38];
const VALUE = [1840, 655, 910, 402, 310, 520, 1290, 188, 760, 1615];
const WALLETS = [
  "0x70997970c51812dc3a010c7d01b50e0d17dc79c8",
  "0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc",
  "0x90f79bf6eb2c4f870365e785982e1f101e93b906",
  "0x15d34aaf54267db7d7c367839aaf71a00a2c6a65",
  "0x9965507d1a55bcc2695c58ba16fb37d819b0a4dc",
  "0x976ea74026e726554db657fa54763abd0c3a0aa9",
  "0x14dc79964da2c08b23698b3d3cc7ca32193d9955",
  "0x23618e81e3f5cdf7f54c3d65f7fbc0abf5b21e8f",
];
const now = Math.floor(Date.now() / 1000);
const WEEK = 7 * 86_400;
let warStart = Math.floor(now / WEEK) * WEEK + 86_400 + 21 * 3600;
if (now < warStart) warStart -= WEEK; // the last war that started
const warEnd = warStart + 51 * 3600;
const live = now < warEnd;

const armies = TICKERS.map((ticker, i) => ({
  id: i + 1,
  ticker,
  token: FOUNDING_STOCKS[i].address,
  feed: FOUNDING_STOCKS[i].chainlinkFeed,
  open: true,
  members: ACTIVE[i] + 3 + (i % 4),
  activeMembers: ACTIVE[i],
  activeValueUsdMicros: String(VALUE[i] * 1_000_000 + 420_000),
  snapshotAt: now - 3600,
}));

const members = (tribeId) =>
  WALLETS.map((account, i) => ({
    account,
    tribeId,
    enlistedAt: now - (12 - i) * 86_400,
    firstEnlistedAt: now - (12 - i) * 86_400,
    referrer: i ? WALLETS[0] : null,
    active: i !== 5,
    valueUsdMicros: String((136 - i * 14) * 1_000_000),
    currentStreak: i === 5 ? 0 : 11 - i,
    longestStreak: 11 - i,
    lastActiveDay: Math.floor(now / 86_400),
    recruitCredited: i > 0 && i < 5,
    recruitCount: i === 0 ? 4 : i === 1 ? 2 : 0,
    defections: i === 3 ? 1 : 0,
  }));

const activity = WALLETS.map((account, i) => ({
  id: `0x${String(i).repeat(64)}-0`,
  account,
  kind: i === 3 ? "defect" : i === 6 ? "leave" : "enlist",
  fromTribeId: i === 3 ? 10 : i === 6 ? 1 : null,
  toTribeId: i === 6 ? null : 1,
  raw: "100000000",
  valueUsdMicros: String((136 - i * 14) * 1_000_000),
  txHash: `0x${(i + 1).toString(16).repeat(64).slice(0, 64)}`,
  timestamp: now - i * 5400,
}));

const SCORE = [
  ["TSLA", 9, 1, 240],
  ["NVDA", 7, 2, 310],
  ["MSTR", 6, 1, -420],
  ["SPCX", 4, 0, 95],
  ["AAPL", 3, 1, 40],
  ["META", 2, 0, -60],
  ["MSFT", 2, 1, 15],
  ["GOOGL", 1, 0, 0],
  ["AMZN", 1, 1, 120],
  ["SNDK", 0, 1, -180],
];
const warArmies = SCORE.map(([ticker, gained, lost, bps]) => {
  const a = armies.find((x) => x.ticker === ticker);
  return {
    tribeId: a.id,
    ticker,
    gained,
    lost,
    priceMoveBps: bps,
    startActive: a.activeMembers - gained + lost,
    active: a.activeMembers,
    score: (gained - lost) * 100 + Math.trunc(bps / 10),
  };
})
  .sort((a, b) => b.score - a.score || b.gained - a.gained || a.tribeId - b.tribeId)
  .map((a, i) => ({ ...a, rank: i + 1 }));

const war = {
  id: warStart,
  label: new Date((warStart - 21 * 3600) * 1000).toISOString().slice(0, 10),
  startAt: warStart,
  endAt: warEnd,
  status: live ? "live" : "final",
  baselineAt: warStart + 420,
  scoredAt: live ? now - 900 : warEnd + 480,
  winnerTribeId: live ? null : warArmies[0].tribeId,
};
const rules = { window: "Friday 21:00 UTC to Monday 00:00 UTC", holderPoints: 100, bpsPerPoint: 10, priceCapBps: 2000, twapSeconds: 1800 };
const nextStart = warStart + WEEK;
const next = live ? null : { id: nextStart, startAt: nextStart, endAt: nextStart + 51 * 3600, label: new Date((nextStart - 21 * 3600) * 1000).toISOString().slice(0, 10) };

// Hourly scorings from the baseline to now (or the end), each army moving towards its final score.
const lastAt = live ? now - 900 : warEnd + 480;
const timeline = [];
for (let at = warStart + 420, k = 0; at <= lastAt; at += 3600, k++) {
  const f = Math.min(1, (at - warStart) / (lastAt - warStart));
  const pts = warArmies.map((a, i) => ({ tribeId: a.tribeId, score: Math.round(a.score * f + Math.sin(k / 3 + i) * 40 * f * (1 - f)), active: a.active }));
  [...pts].sort((x, y) => y.score - x.score || x.tribeId - y.tribeId).forEach((p, r) => timeline.push({ at, ...p, rank: r + 1 }));
}
const soldiers = TICKERS.flatMap((_, t) => members(t + 1).slice(0, 3 + (t % 3)).map((m, i) => ({ ...m, account: `0x${(t * 16 + i + 1).toString(16).padStart(40, "0")}`, recruitCount: Math.max(0, m.recruitCount + ((t * 7) % 11) - 2 * i), currentStreak: Math.max(0, m.currentStreak - (t % 4)) })))
  .sort((a, b) => b.recruitCount - a.recruitCount || b.currentStreak - a.currentStreak);

const routes = [
  [/^\/armies$/, () => armies],
  [/^\/armies\/(\d+)$/, (m) => armies.find((a) => a.id === Number(m[1])) ?? null],
  [/^\/armies\/(\d+)\/members$/, (m) => members(Number(m[1]))],
  [/^\/armies\/(\d+)\/generals$/, (m) => members(Number(m[1])).filter((x) => x.recruitCount > 0).map(({ account, recruitCount, currentStreak }) => ({ account, recruitCount, currentStreak }))],
  [/^\/members\/(0x[0-9a-fA-F]{40})$/, (m) => { const x = members(1).find((y) => y.account === m[1].toLowerCase()); return x ? { ...x, soldierNumber: WALLETS.indexOf(x.account) + 1, history: Array.from({ length: x.currentStreak }, (_, i) => ({ day: Math.floor(now / 86_400) - i, tribeId: 1, active: true, valueUsdMicros: x.valueUsdMicros })) } : null; }],
  [/^\/members\/(0x[0-9a-fA-F]{40})\/recruits$/, (m) => (m[1].toLowerCase() === WALLETS[0] ? members(1).slice(1, 6).map((r) => ({ account: r.account, tribeId: 1, active: r.active, credited: r.recruitCredited })) : [])],
  [/^\/activity$/, () => activity],
  [/^\/stats$/, () => ({ everEnlisted: 251, enlisted: 236, active: 211, recruited: 74, recruiters: 39, defections: 12 })],
  [/^\/wars$/, () => [war]],
  [/^\/wars\/(\d+)\/timeline$/, (m) => (Number(m[1]) === war.id ? timeline : [])],
  [/^\/soldiers$/, () => soldiers],
  [/^\/wars\/current$/, () => ({ now, war: { ...war, armies: warArmies, rules }, next, rules })],
  [/^\/wars\/(\d+)$/, (m) => (Number(m[1]) === war.id ? { ...war, armies: warArmies, rules } : null)],
];

const port = Number(process.env.PORT ?? 42069);
createServer((req, res) => {
  const path = new URL(req.url, "http://x").pathname.replace(/\/$/, "") || "/";
  for (const [re, f] of routes) {
    const m = path.match(re);
    if (!m) continue;
    const body = f(m);
    res.writeHead(body === null ? 404 : 200, { "content-type": "application/json" });
    return res.end(JSON.stringify(body ?? { error: "not found" }));
  }
  res.writeHead(404, { "content-type": "application/json" }).end('{"error":"not found"}');
}).listen(port, () => console.log(`fixture indexer (TEST DATA) on http://localhost:${port}`));
