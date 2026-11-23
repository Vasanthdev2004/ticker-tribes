import { describe, expect, it } from "vitest";
import { DAY, dayOf, nextStreak, recruitCreditDue, tickerFromBytes8 } from "../src/lib/armies";

describe("dayOf", () => {
  it("uses UTC days", () => {
    expect(dayOf(0)).toBe(0);
    expect(dayOf(DAY - 1)).toBe(0);
    expect(dayOf(DAY)).toBe(1);
  });
});

describe("tickerFromBytes8", () => {
  it("drops the zero padding", () => {
    expect(tickerFromBytes8("0x4e56444100000000")).toBe("NVDA");
    expect(tickerFromBytes8("0x474f4f474c000000")).toBe("GOOGL");
  });
});

describe("nextStreak", () => {
  const fresh = { currentStreak: 0, longestStreak: 0, lastActiveDay: null };

  it("starts at one", () => {
    expect(nextStreak(fresh, 10, true)).toEqual({ currentStreak: 1, longestStreak: 1, lastActiveDay: 10 });
  });

  it("adds one on consecutive days", () => {
    const s = nextStreak(nextStreak(fresh, 10, true), 11, true);
    expect(s).toEqual({ currentStreak: 2, longestStreak: 2, lastActiveDay: 11 });
  });

  it("ignores a second snapshot on the same day", () => {
    const s = nextStreak(fresh, 10, true);
    expect(nextStreak(s, 10, true)).toBe(s);
  });

  it("restarts at one after a missed day", () => {
    const s = { currentStreak: 5, longestStreak: 5, lastActiveDay: 10 };
    expect(nextStreak(s, 12, true)).toEqual({ currentStreak: 1, longestStreak: 5, lastActiveDay: 12 });
  });

  it("resets to zero when inactive and keeps the longest", () => {
    const s = { currentStreak: 5, longestStreak: 7, lastActiveDay: 10 };
    expect(nextStreak(s, 11, false)).toEqual({ currentStreak: 0, longestStreak: 7, lastActiveDay: 10 });
  });
});

describe("recruitCreditDue", () => {
  const base = { referrer: "0xabc", recruitCredited: false, firstEnlistedAt: 1_000, active: true, snapshotAt: 1_000 + DAY };

  it("credits an active recruit after 24 hours", () => expect(recruitCreditDue(base)).toBe(true));
  it("waits for 24 hours", () => expect(recruitCreditDue({ ...base, snapshotAt: 1_000 + DAY - 1 })).toBe(false));
  it("needs the recruit to be active", () => expect(recruitCreditDue({ ...base, active: false })).toBe(false));
  it("credits once", () => expect(recruitCreditDue({ ...base, recruitCredited: true })).toBe(false));
  it("needs a referrer", () => expect(recruitCreditDue({ ...base, referrer: null })).toBe(false));
});
