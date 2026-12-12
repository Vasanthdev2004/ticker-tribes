import { expect, it, vi } from "vitest";
import { STOCK_TOKENS } from "@ticker-tribes/shared";
import { homePage2, type Home2Data } from "../home2";

const now = 1796418000;

it("features the relay locally and on Vercel with shared storage", () => {
  try {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("DATABASE_URL", "");
    const page = homePage2(base).value;
    const opening = page.split("<h1")[0]!.split('class="rt-copy hero-text"')[1]!;
    expect(opening).toContain('href="/race?relay=start"');
    expect(opening).toContain("NVDAc relay");
    expect(opening).toContain("Pass the Wheel");
    expect(page).toContain('rt-relay" href="/race?relay=start"');
    vi.stubEnv("VERCEL", "1");
    expect(homePage2(base).value).not.toContain("/race?relay=start");
    vi.stubEnv("DATABASE_URL", "postgres://test.invalid/relay");
    const deployed = homePage2(base).value;
    expect(deployed).toContain("NVDAc relay");
    expect(deployed).toContain('rt-relay" href="/race?relay=start"');
  } finally { vi.unstubAllEnvs(); }
});
const armies = STOCK_TOKENS.map(({ address, ticker }, index) => ({
  id: index + 1, ticker, token: address, open: true, members: 0, activeMembers: 0,
  activeValueUsdMicros: "0", snapshotAt: now,
}));
const base: Home2Data = {
  available: true, armies, timeline: null, drops: [], topSoldier: null,
  war: { now, war: null, next: null },
};
const round = {
  id: now, label: "2026-12-04", startAt: now, endAt: now + 183600, status: "live" as const,
  baselineAt: now, scoredAt: now + 3600, winnerTribeId: null,
  armies: [
    { ticker: "TSLA", tribeId: 10, rank: 2, score: -9, gained: 0, lost: 0, startActive: 0, active: 0, priceMoveBps: -90 },
    { ticker: "NVDA", tribeId: 1, rank: 1, score: 0, gained: 0, lost: 0, startActive: 0, active: 0, priceMoveBps: 0 },
  ],
};

it("shows live standings by ranked score, including zero, and draws only measured history", () => {
  const page = homePage2({
    ...base,
    war: { ...base.war, war: round },
    timeline: [
      { at: now + 3600, tribeId: 10, score: -9, rank: 2, active: 0 },
      { at: now, tribeId: 10, score: 0, rank: 1, active: 0 },
    ],
  }).value;
  const strip = page.split('class="rt-strip"')[1]!.split("</section>")[0]!;
  expect(page).toContain("Live scores");
  expect(strip.indexOf("/army/NVDA")).toBeLessThan(strip.indexOf("/army/TSLA"));
  expect(strip).toContain("0 <small>pts");
  expect(strip).toContain("−9 <small>pts");
  expect(strip).toContain('points="0.0,1.0 100.0,23.0"');
  expect(strip.match(/class="rt-spark"/g)).toHaveLength(1);
  expect(strip.match(/class="v2-chart"/g)).toHaveLength(1);
  expect(strip).toContain('aria-pressed="true" aria-controls="history-NVDA"');
  expect(strip).toContain('aria-pressed="false" aria-controls="history-TSLA"');
  expect(strip).toContain('id="history-TSLA" class="rt-history" hidden');
  expect(strip).toContain('data-history="[[1796418000,0],[1796421600,-9]]"');
  expect(strip).toContain("Waiting for two hourly scores");
});

it("keeps all army pages, proof and playable tracks available during an outage", () => {
  const page = homePage2({ ...base, available: false, war: { ...base.war, available: false } }).value;
  expect(page).toContain("Scores unavailable");
  expect(page).toContain("Holder counts unavailable");
  expect(page).not.toContain("Live scores");
  expect(page).not.toContain('class="rt-count">0');
  for (const { ticker } of armies) expect(page).toContain(`href="/army/${ticker}"`);
  for (const ticker of ["NVDA", "TSLA", "SNDK"]) expect(page).toContain(`href="/race?army=${ticker}"`);
  expect(page).toContain('href="/proof#drops"');
  expect(page).toContain("Check <a href=\"/drops\">");
});

it("distinguishes the next round from a completed one and keeps the theme control and in-page links", () => {
  expect(homePage2(base).value).toContain("Next round");
  const page = homePage2({ ...base, war: { ...base.war, war: { ...round, status: "final" } } }).value;
  expect(page).toContain("Final scores");
  expect(page).not.toContain("Live scores");
  expect(page.match(/data-theme-toggle aria-label/g)).toHaveLength(1);
  const scripts = Array.from(page.matchAll(/<script src="([^"]+)" defer/g), m => m[1]);
  expect(scripts).toEqual(["/vendor/lenis.min.js", "/v2.js", "/tribes/landing.js"]);
  for (const id of ["top", "war", "armies", "race", "drops", "questions"]) {
    expect(page.match(new RegExp(`id="${id}"`, "g"))).toHaveLength(1);
  }
});
