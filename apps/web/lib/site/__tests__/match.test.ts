import { expect, it } from "vitest";

import type { Army, War, WarArmy } from "../data";
import { type MatchData, matchPage, matchPair, matchPath, scoreParts } from "../match";

const row = (over: Partial<WarArmy>): WarArmy => ({ tribeId: 1, ticker: "NVDA", rank: 1, score: 0, gained: 0, lost: 0, startActive: 0, active: 0, priceMoveBps: 0, ...over });
const armies: Army[] = ["NVDA", "TSLA"].map((ticker, i) => ({ id: i + 1, ticker, token: "0x0", open: true, members: 0, activeMembers: 0, activeValueUsdMicros: "0", snapshotAt: 1 }));
const war: War & { armies: WarArmy[] } = {
  id: 1796418000, label: "2026-12-04", startAt: 1796418000, endAt: 1796601600, status: "live", baselineAt: 1796418046, scoredAt: 1796421646, winnerTribeId: null,
  armies: [row({ ticker: "TSLA", tribeId: 10, rank: 1, score: 212, gained: 2, lost: 0, active: 2, priceMoveBps: 120 }), row({ ticker: "NVDA", rank: 2, score: -8, priceMoveBps: -80 })],
};
const base: MatchData = { warId: war.id, a: "NVDA", b: "TSLA", state: { kind: "scored", war }, armies, armiesAvailable: true, now: war.startAt + 4000, origin: "https://t.example", referrer: null };
const window = { id: 5, startAt: 100, endAt: 200, label: "2026-12-11" };

it("accepts two different tickers of the stock list only", () => {
  expect(matchPair("nvda", "TSLA")).toEqual(["NVDA", "TSLA"]);
  expect(matchPair("NVDA", "NVDA")).toBeNull();
  expect(matchPair("NVDA", "DOGE")).toBeNull();
  expect(matchPair(null, "TSLA")).toBeNull();
});

it("splits the official total into holder points and the price part", () => {
  expect(scoreParts(row({ score: 212, gained: 2, lost: 0, priceMoveBps: 120 }))).toEqual({ holders: 200, price: 12, priceKnown: true });
  expect(scoreParts(row({ score: -100, gained: 0, lost: 1, priceMoveBps: null }))).toEqual({ holders: -100, price: 0, priceKnown: false });
});

it("shows both scores, marks the army the war ranks higher, and sends joins back to the same matchup", () => {
  const out = matchPage(base).value;
  expect(out).toContain("+212");
  expect(out).toContain("#1 of 2");
  expect(out).not.toContain('value="ANT"');
  expect(out).toContain("−8");
  expect(out).toMatch(/tt-side is-ahead">[\s\S]*?TSLA Army/);
  expect(out.match(/is-ahead/g)).toHaveLength(1);
  const back = encodeURIComponent(matchPath(war.id, "NVDA", "TSLA"));
  expect(out).toContain(`href="/account?army=NVDA&amp;back=${back}"`);
  expect(out).toContain(`data-copy="https://t.example/war/match?war=${war.id}&amp;a=NVDA&amp;b=TSLA"`);
  expect(matchPage({ ...base, referrer: "0x" + "a".repeat(40) }).value).toContain(`&amp;ref=0x${"a".repeat(40)}"`);
});

it("offers the registered armies in the comparison picker without inviting new members to a closed army", () => {
  const out = matchPage({ ...base, armies: [{ ...armies[0]!, open: false }, armies[1]!, { ...armies[0]!, id: 11, ticker: "INTC" }] }).value;
  expect(out).toContain('value="INTC"');
  expect(out).not.toContain('value="CRCL"');
  expect(out).not.toContain("/account?army=NVDA");
});

it("says so when a pool price is missing and counts it as zero", () => {
  const w = { ...war, armies: [war.armies[0]!, row({ ticker: "NVDA", rank: 2, score: 0, priceMoveBps: null })] };
  const out = matchPage({ ...base, state: { kind: "scored", war: w } }).value;
  expect(out).toContain("unavailable");
  expect(out).toContain("counts as 0");
});

it("keeps upcoming, waiting, unavailable and unknown apart and shows no score for them", () => {
  const upcoming = matchPage({ ...base, state: { kind: "upcoming", window } }).value;
  expect(upcoming).toContain("Starts in");
  expect(upcoming).toContain("no score yet");
  expect(upcoming).toContain("Join NVDA Army");
  expect(matchPage({ ...base, state: { kind: "baseline", window } }).value).toContain("Waiting for baseline");
  expect(matchPage({ ...base, state: { kind: "unavailable", window: null } }).value).toContain("Score unavailable");
  const unknown = matchPage({ ...base, state: { kind: "unknown" } }).value;
  expect(unknown).toContain("does not match a Weekend War");
  expect(unknown).not.toContain("tt-side");
  expect(unknown).toContain("Make this matchup");
});

it("calls a finished war final and a level pair level", () => {
  const final = { ...war, status: "final" as const };
  expect(matchPage({ ...base, state: { kind: "scored", war: final } }).value).toContain("Final. Ended");
  const tie = { ...war, armies: [row({ ticker: "TSLA", tribeId: 10, rank: 1, score: 0 }), row({ ticker: "NVDA", rank: 2, score: 0 })] };
  expect(matchPage({ ...base, a: "TSLA", b: "NVDA", state: { kind: "scored", war: tie } }).value).toContain("Ahead on the tie-break");
});
