import { describe, expect, it } from "vitest";
import { keccak256, toFunctionSelector, toHex } from "viem";
import { DOCUMENTED_SELECTORS, POLICY_SCOPES } from "../src/b20";
import { rawForUsd } from "../src/math";

describe("B20 signatures", () => {
  for (const [signature, selector] of Object.entries(DOCUMENTED_SELECTORS)) {
    it(`${signature} matches the documented selector`, () => {
      expect(toFunctionSelector(`function ${signature}`)).toBe(selector);
    });
  }

  it("policy scopes are keccak256 of their names", () => {
    for (const [name, value] of Object.entries(POLICY_SCOPES)) {
      expect(keccak256(toHex(name))).toBe(value);
    }
  });
});

describe("rawForUsd", () => {
  const WAD = 10n ** 18n;

  it("needs 0.01 share for $1 at $100 (18 decimals, 8-decimal feed)", () => {
    expect(rawForUsd(1_000_000n, 18, WAD, 100n * 10n ** 8n, 8)).toBe(10n ** 16n);
  });

  it("needs half the raw amount after a 2-for-1 split", () => {
    expect(rawForUsd(1_000_000n, 18, 2n * WAD, 100n * 10n ** 8n, 8)).toBe(5n * 10n ** 15n);
  });

  it("returns undefined without a usable price", () => {
    expect(rawForUsd(1_000_000n, 18, WAD, 0n, 8)).toBeUndefined();
  });
});
