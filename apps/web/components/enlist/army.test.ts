import { tokenByTicker } from "@ticker-tribes/shared";
import { expect, it } from "vitest";

import { armyUrl, directoryLink, initialArmy, isOpenRegistration } from "./army";

const roster = [
  { id: 1, ticker: "NVDA", open: false },
  { id: 11, ticker: "INTC", open: true },
  { id: 12, ticker: "ANT", open: true },
];

it("enlists with the registered ID and never substitutes a stock for a bad deep link", () => {
  expect(initialArmy(roster)).toBe(roster[1]);
  expect(initialArmy(roster, "ant")).toEqual({ id: 12, ticker: "ANT", open: true });
  for (const invalid of ["", "NVDA", "CRCL", "ABC", ["ANT", "INTC"]]) {
    expect(initialArmy(roster, invalid)).toBeUndefined();
  }
  expect(initialArmy([])).toBeUndefined();
});

it("routes pending stocks to a local search and keeps valid referral links", () => {
  const ref = "0x" + "a".repeat(40);
  expect(directoryLink("ANT", ref)).toBe(`/stocks?q=ANT&ref=${ref}`);
  expect(directoryLink("ABC&view=active", "bad")).toBe("/stocks?q=ABC%26view%3Dactive");
  expect(directoryLink(["ANT", "NVDA"])).toBe("/stocks");
});

it("preserves attribution and the matchup when changing the army in the URL", () => {
  const url = armyUrl("https://example.com/account?army=NVDA&ref=test&back=%2Fwar%2Fmatch%3Fa%3DNVDA#join", "INTC");
  expect(url.searchParams.getAll("army")).toEqual(["INTC"]);
  expect(url.searchParams.get("ref")).toBe("test");
  expect(url.searchParams.get("back")).toBe("/war/match?a=NVDA");
  expect(url.hash).toBe("#join");
});

it("fails closed if the live tribe changed or the wallet cannot read it", () => {
  const token = tokenByTicker("INTC")!;
  const registration = { token: token.address.toUpperCase(), feed: token.chainlinkFeed, open: true };
  expect(isOpenRegistration(registration, token)).toBe(true);
  expect(isOpenRegistration(undefined, token)).toBe(false);
  expect(isOpenRegistration({ ...registration, open: false }, token)).toBe(false);
  expect(isOpenRegistration({ ...registration, feed: tokenByTicker("ANT")!.chainlinkFeed }, token)).toBe(false);
  expect(isOpenRegistration({ ...registration, token: tokenByTicker("ANT")!.address }, token)).toBe(false);
});
