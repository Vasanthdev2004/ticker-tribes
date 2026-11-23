import { describe, expect, it } from "vitest";
import { STOCK_TOKENS, tokenByAddress, tokenByTicker } from "./tokens";

describe("STOCK_TOKENS", () => {
  it("has 10 unique tickers and addresses", () => {
    expect(STOCK_TOKENS).toHaveLength(10);
    expect(new Set(STOCK_TOKENS.map((t) => t.ticker)).size).toBe(10);
    expect(new Set(STOCK_TOKENS.map((t) => t.address)).size).toBe(10);
  });

  it("stores lowercase 20-byte B20 precompile addresses", () => {
    for (const t of STOCK_TOKENS) {
      expect(t.address).toMatch(/^0xb2[0-9a-f]{38}$/);
    }
  });

  it("has a lowercase Chainlink feed for every token", () => {
    for (const t of STOCK_TOKENS) {
      expect(t.chainlinkFeed).toMatch(/^0x[0-9a-f]{40}$/);
    }
    expect(new Set(STOCK_TOKENS.map((t) => t.chainlinkFeed)).size).toBe(10);
  });

  it("looks tokens up by any-case address and ticker", () => {
    const nvda = tokenByTicker("nvda");
    expect(nvda?.symbol).toBe("NVDAc");
    expect(tokenByAddress(nvda!.address.toUpperCase().replace("0X", "0x"))?.ticker).toBe("NVDA");
  });
});
