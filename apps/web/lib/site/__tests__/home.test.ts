import { STOCK_TOKENS } from "@ticker-tribes/shared";
import { expect, it } from "vitest";

import { homePage, type HomeData } from "../home";

const snapshotAt = Date.UTC(2026, 10, 24, 0, 4) / 1000;
const data: HomeData = {
  armies: STOCK_TOKENS.map((token, i) => ({
    id: i + 1,
    ticker: token.ticker,
    token: token.address,
    open: true,
    members: 0,
    activeMembers: 0,
    activeValueUsdMicros: "0",
    snapshotAt,
  })),
  available: true,
  war: { now: snapshotAt, war: null, next: null },
  timeline: [],
};

function armyBoard(input = data) {
  return homePage(input).value.match(/<section[^>]*id="armies".*?<\/section>/s)?.[0] ?? "";
}

it("puts all registered army links in the first picker and keeps the join anchor", () => {
  const page = homePage(data).value;
  expect(page).toMatch(/<a class="btn btn--primary" href="#armies">Choose an army/);
  expect(page).not.toMatch(/<section[^>]*id="join"/);
  const board = armyBoard();
  expect(board).toContain('id="join"');
  expect([...board.matchAll(/<a [^>]*href="\/army\/([^"]+)"/g)].map((match) => match[1])).toEqual(
    STOCK_TOKENS.map((token) => token.ticker),
  );
});

it("shows observed zeros and a timestamp only when army data is available", () => {
  const board = armyBoard();
  expect(board).toContain("Daily snapshot · Tue 24 Nov, 00:04 UTC");
  expect(board).toContain("0<small>active</small>");
  expect(board).not.toContain("#1");

  const unavailable = armyBoard({ ...data, available: false });
  expect(unavailable).toContain("Army data is temporarily unavailable.");
  expect(unavailable).not.toContain("Daily snapshot ·");
  expect(unavailable).not.toContain("0<small>active</small>");
  expect(unavailable).toContain('href="/army/NVDA"');
});

it("does not show measurements for an army awaiting its first snapshot", () => {
  const armies = data.armies.map((army, i) => (i === 0 ? { ...army, snapshotAt: null } : army));
  const mixed = armyBoard({ ...data, armies });
  const firstRow = mixed.match(/<a [^>]*href="\/army\/NVDA".*?<\/a>/s)?.[0];
  expect(firstRow).toBeDefined();
  expect(firstRow).not.toContain("0<small>active</small>");
  expect(mixed).toContain("0<small>active</small>");
});
