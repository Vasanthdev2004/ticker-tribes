import { describe, expect, it } from "vitest";
import { countsAsHolder, holderDelta } from "../src/lib/holders";

describe("holderDelta", () => {
  it("counts a new holder", () => expect(holderDelta(0n, 5n)).toBe(1));
  it("counts a holder leaving", () => expect(holderDelta(5n, 0n)).toBe(-1));
  it("ignores changes that keep the holding", () => expect(holderDelta(5n, 2n)).toBe(0));
  it("ignores zero to zero", () => expect(holderDelta(0n, 0n)).toBe(0));
});

describe("countsAsHolder", () => {
  it("needs a non-zero raw balance", () => {
    expect(countsAsHolder(0n)).toBe(false);
    expect(countsAsHolder(1n)).toBe(true);
  });
});
