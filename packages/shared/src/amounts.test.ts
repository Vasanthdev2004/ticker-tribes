import { describe, expect, it } from "vitest";
import { WAD, fromUiAmount, isActiveHolding, sharePrice, toUiAmount, usdMicros } from "./amounts";

describe("toUiAmount / fromUiAmount", () => {
  it("is the identity at multiplier 1", () => {
    expect(toUiAmount(123n, WAD)).toBe(123n);
    expect(fromUiAmount(123n, WAD)).toBe(123n);
  });

  it("doubles after a 2-for-1 split", () => {
    expect(toUiAmount(100n, 2n * WAD)).toBe(200n);
    expect(fromUiAmount(200n, 2n * WAD)).toBe(100n);
  });

  it("applies a dividend multiplier of 1.02", () => {
    const m = (102n * WAD) / 100n;
    expect(toUiAmount(10n ** 18n, m)).toBe((102n * 10n ** 18n) / 100n);
  });

  it("rejects a zero multiplier", () => {
    expect(() => fromUiAmount(1n, 0n)).toThrow();
  });
});

describe("usdMicros", () => {
  it("values 0.01 share at $150 (8-decimal feed) as $1.50", () => {
    const raw = 10n ** 16n; // 0.01 with 18 decimals
    const price = 150n * 10n ** 8n;
    expect(usdMicros(raw, 18, price, 8)).toBe(1_500_000n);
  });

  it("values SNDK by raw x feed, as observed on Base after its 8-for-1 split", () => {
    // A simulated $5 buy returned 0.00752700 raw SNDKc; the feed read $663.76 per raw token.
    expect(usdMicros(752_700n, 8, 66_376_000_000n, 8)).toBe(4_996_121n);
    // One wallet share (8 per raw token) is the feed price / 8.
    expect(sharePrice(66_376_000_000n, 8n * WAD)).toBe(8_297_000_000n);
  });

  it("returns 0 for a missing price", () => {
    expect(usdMicros(10n ** 18n, 18, 0n, 8)).toBe(0n);
  });
});

describe("isActiveHolding", () => {
  it("needs at least $1", () => {
    expect(isActiveHolding(999_999n)).toBe(false);
    expect(isActiveHolding(1_000_000n)).toBe(true);
  });
});
