import { describe, expect, it } from "vitest";

import { RANKS, compareSoldiers, nextRank, rankOf } from "./ranks";

describe("rankOf", () => {
  it("starts at Recruit", () => expect(rankOf(0, 0).name).toBe("Recruit"));
  it("climbs on streak alone to Corporal", () => {
    expect(rankOf(1, 0).name).toBe("Private");
    expect(rankOf(3, 0).name).toBe("Corporal");
    expect(rankOf(30, 0).name).toBe("Corporal");
  });
  it("needs recruits from Sergeant up", () => {
    expect(rankOf(5, 1).name).toBe("Sergeant");
    expect(rankOf(7, 2).name).toBe("Lieutenant");
    expect(rankOf(7, 10).name).toBe("General");
  });
  it("needs the streak too: recruits alone do not lift a soldier who sold", () => {
    expect(rankOf(0, 50).name).toBe("Recruit");
    expect(rankOf(6, 10).name).toBe("Sergeant");
  });
  it("has eight ranks in order", () => {
    expect(RANKS.map((r) => r.level)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
});

describe("nextRank", () => {
  it("says what is missing", () => {
    expect(nextRank(3, 0)).toEqual({ rank: RANKS[3], days: 2, recruits: 1 });
  });
  it("is null at General", () => expect(nextRank(9, 12)).toBeNull());
});

describe("compareSoldiers", () => {
  it("orders by rank, recruits, streak, then first enlisted", () => {
    const s = (currentStreak: number, recruitCount: number, firstEnlistedAt = 0) => ({ currentStreak, recruitCount, firstEnlistedAt });
    const list = [s(3, 0), s(7, 2), s(9, 0), s(7, 3), s(3, 0, -1)].sort(compareSoldiers);
    expect(list).toEqual([s(7, 3), s(7, 2), s(9, 0), s(3, 0, -1), s(3, 0)]);
  });
});
