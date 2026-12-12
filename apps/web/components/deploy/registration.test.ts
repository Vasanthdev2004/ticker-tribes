import { EXPANSION_STOCKS, FOUNDING_STOCKS } from "@ticker-tribes/shared";
import { stringToHex, type Address } from "viem";
import { describe, expect, it } from "vitest";

import { registrationCall, registrationState, registry, type RegistrySnapshot } from "./registration";

const stock = EXPANSION_STOCKS[0]!;
const owner: Address = "0x0000000000000000000000000000000000000001";
const other = FOUNDING_STOCKS[0]!.address;
const ticker = stringToHex(stock.ticker, { size: 8 });
const tribe = { id: 31, token: stock.address, feed: stock.chainlinkFeed, ticker, open: true };
const evidence = {
  symbol: stock.symbol, decimals: 8, feedDecimals: 8, feedName: "Coinbase ANT / USD",
  answer: 1000n, updatedAt: 900n, now: 1000n, maxAge: 100n,
};
const snapshot: RegistrySnapshot = {
  owner, count: 10, blockNumber: 123n, rows: [{ stock, status: { state: "ready" } }],
};

describe("owner registration", () => {
  it("builds one addTribe call for a known, unregistered candidate at the freshness boundary", () => {
    expect(registrationState(stock, 0, [], evidence)).toEqual({ state: "ready" });
    expect(registrationCall(snapshot, owner, stock.ticker)).toMatchObject({
      account: owner, address: registry, functionName: "addTribe",
      args: [ticker, stock.address, stock.chainlinkFeed],
    });
  });

  it("rejects changed owner, arbitrary ticker and a refreshed registration", () => {
    expect(() => registrationCall(snapshot, other, stock.ticker)).toThrow("owner");
    expect(() => registrationCall(snapshot, owner, "OTHER")).toThrow();
    const status = registrationState(stock, 31, [tribe], evidence);
    expect(() => registrationCall({ ...snapshot, rows: [{ stock, status }] }, owner, stock.ticker)).toThrow();
  });

  it("uses real registry IDs and never re-adds a closed army", () => {
    expect(registrationState(stock, 31, [{ ...tribe, open: false }], evidence))
      .toEqual({ state: "registered", id: 31, open: false });
  });

  it("blocks ticker collisions, conflicting feeds, and inconsistent lookup results", () => {
    expect(registrationState(stock, 0, [{ ...tribe, token: other }], evidence).state).toBe("blocked");
    expect(registrationState(stock, 31, [{ ...tribe, feed: other }], evidence).state).toBe("blocked");
    expect(registrationState(stock, 31, [], evidence).state).toBe("blocked");
    expect(registrationState(stock, 0, [tribe], evidence).state).toBe("blocked");
  });

  it.each([
    { answer: 0n }, { answer: -1n }, { updatedAt: 0n }, { updatedAt: 899n }, { updatedAt: 1001n },
    { symbol: "OTHERc" }, { decimals: 18 }, { feedDecimals: 6 }, { feedName: "Coinbase ANTX" },
  ])("blocks invalid preflight data %o", change => {
    expect(registrationState(stock, 0, [], { ...evidence, ...change }).state).toBe("blocked");
  });
});
