import { describe, expect, it } from "vitest";
import {
  HOUR,
  holderChanges,
  latestStartedWar,
  priceMoveBps,
  rankArmies,
  twapTick,
  warScore,
  warWindowAt,
} from "../src/lib/war";

const WAR1 = 1795813200; // Fri 2026-11-27 21:00 UTC
const WAR1_END = 1795996800; // Mon 2026-11-30 00:00 UTC
const WAR2 = 1796418000; // Fri 2026-12-04 21:00 UTC

describe("warWindowAt", () => {
  it("finds War #1 from the Thursday before", () => {
    const w = warWindowAt(Date.parse("2026-11-26T10:00:00Z") / 1000);
    expect(w).toEqual({ id: WAR1, startAt: WAR1, endAt: WAR1_END, label: "2026-11-27" });
  });

  it("is War #1 from its first second to its last", () => {
    expect(warWindowAt(WAR1).id).toBe(WAR1);
    expect(warWindowAt(WAR1 - 1).id).toBe(WAR1);
    expect(warWindowAt(WAR1_END - 1).id).toBe(WAR1);
  });

  it("moves to War #2 at Monday 00:00", () => {
    expect(warWindowAt(WAR1_END)).toMatchObject({ id: WAR2, label: "2026-12-04" });
  });

  it("keeps the 51-hour length", () => {
    const w = warWindowAt(WAR2);
    expect(w.endAt - w.startAt).toBe(51 * HOUR);
  });
});

describe("latestStartedWar", () => {
  it("is last weekend's war on a Wednesday", () => {
    expect(latestStartedWar(Date.parse("2026-12-02T12:00:00Z") / 1000).id).toBe(WAR1);
  });
  it("is the running war during a weekend", () => {
    expect(latestStartedWar(WAR2 + HOUR).id).toBe(WAR2);
  });
});

describe("twapTick", () => {
  it("averages the cumulatives (live NVDAc/USDC pool numbers, 2026-11-23)", () => {
    expect(twapTick([-17270743307n, -17276328274n], 1800)).toBe(-3103);
  });
  it("rounds toward negative infinity", () => {
    expect(twapTick([0n, -3n], 2)).toBe(-2);
    expect(twapTick([0n, 3n], 2)).toBe(1);
  });
});

describe("priceMoveBps", () => {
  it("a lower tick means a higher stock price when the stock is token1", () => {
    expect(priceMoveBps(-3100, -3588, true)).toBe(500); // 1.0001^488 = +5.0%
  });
  it("and the other way round when the stock is token0", () => {
    expect(priceMoveBps(100, 588, false)).toBe(500);
  });
  it("is zero for no move", () => {
    expect(priceMoveBps(-3100, -3100, true)).toBe(0);
  });
});

describe("warScore", () => {
  it("counts holders most", () => {
    expect(warScore({ gained: 3, lost: 1, priceMoveBps: 0 })).toBe(200);
  });
  it("adds 10 points per 1% of price move", () => {
    expect(warScore({ gained: 0, lost: 0, priceMoveBps: 500 })).toBe(50);
    expect(warScore({ gained: 0, lost: 0, priceMoveBps: -155 })).toBe(-15);
  });
  it("caps the price move at 20%", () => {
    expect(warScore({ gained: 0, lost: 0, priceMoveBps: 9_000 })).toBe(200);
    expect(warScore({ gained: 0, lost: 0, priceMoveBps: -9_000 })).toBe(-200);
  });
  it("ignores a missing price", () => {
    expect(warScore({ gained: 1, lost: 0, priceMoveBps: null })).toBe(100);
  });
});

describe("rankArmies", () => {
  it("orders by score, then gained, then army id", () => {
    const r = rankArmies([
      { tribeId: 1, gained: 1, lost: 0, priceMoveBps: 0, score: 100 },
      { tribeId: 2, gained: 2, lost: 1, priceMoveBps: 0, score: 100 },
      { tribeId: 3, gained: 0, lost: 0, priceMoveBps: 0, score: 0 },
      { tribeId: 4, gained: 0, lost: 0, priceMoveBps: 0, score: 0 },
      { tribeId: 5, gained: 0, lost: 0, priceMoveBps: 3000, score: 200 },
    ]);
    expect(r.map((a) => [a.tribeId, a.rank])).toEqual([
      [5, 1],
      [2, 2],
      [1, 3],
      [3, 4],
      [4, 5],
    ]);
  });
});

describe("holderChanges", () => {
  it("counts joins, sells and defections", () => {
    const start = new Map([
      ["a", 1],
      ["b", 1],
      ["c", 2],
    ]);
    const now = new Map([
      ["a", 1], // stayed
      ["c", 1], // defected 2 -> 1
      ["d", 2], // new
    ]); // b sold
    const r = holderChanges(start, now);
    expect(r.get(1)).toEqual({ gained: 1, lost: 1 });
    expect(r.get(2)).toEqual({ gained: 1, lost: 1 });
  });
});
