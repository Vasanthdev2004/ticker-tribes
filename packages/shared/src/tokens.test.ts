import { describe, expect, it } from "vitest";
import { WAR_PRICE_POOLS, warPoolByTicker } from "./pools";
import { EXPANSION_STOCKS, FOUNDING_STOCKS, STOCK_TOKENS, tokenByAddress, tokenByTicker } from "./tokens";

describe("STOCK_TOKENS", () => {
  it("keeps the original deployment order separate from the expansion candidates", () => {
    expect(FOUNDING_STOCKS.map(t => t.ticker)).toEqual(["NVDA", "META", "AAPL", "GOOGL", "AMZN", "MSFT", "MSTR", "SNDK", "SPCX", "TSLA"]);
    expect(EXPANSION_STOCKS.map(t => t.ticker)).toEqual(["ANT", "CRCL", "INTC"]);
    expect(STOCK_TOKENS).toEqual([...FOUNDING_STOCKS, ...EXPANSION_STOCKS]);
    expect(new Set(STOCK_TOKENS.map((t) => t.ticker)).size).toBe(STOCK_TOKENS.length);
    expect(new Set(STOCK_TOKENS.map((t) => t.address)).size).toBe(STOCK_TOKENS.length);
  });

  it("maps each configured token to a unique USDC pool", () => {
    expect(new Set(WAR_PRICE_POOLS.map(p => p.pool)).size).toBe(STOCK_TOKENS.length);
    for (const token of STOCK_TOKENS) {
      expect(tokenByAddress(token.address)).toBe(tokenByTicker(token.ticker));
      expect(token.symbol).toBe(`${token.ticker}c`);
      expect(warPoolByTicker(token.ticker)?.pool).toMatch(/^0x[0-9a-f]{40}$/);
    }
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
    expect(new Set(STOCK_TOKENS.map((t) => t.chainlinkFeed)).size).toBe(STOCK_TOKENS.length);
  });

  it("looks tokens up by any-case address and ticker", () => {
    const nvda = tokenByTicker("nvda");
    expect(nvda?.symbol).toBe("NVDAc");
    expect(tokenByAddress(nvda!.address.toUpperCase().replace("0X", "0x"))?.ticker).toBe("NVDA");
  });
});
