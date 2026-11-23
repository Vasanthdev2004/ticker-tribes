import { describe, it, expect } from "vitest";
import { computeStreak } from "../streak";

describe("computeStreak", () => {
  // -------------------------------------------------------------------------
  // Paid round advances streak
  // -------------------------------------------------------------------------
  describe("paid round", () => {
    it("advances streak from 0 when first ever paid round", () => {
      const result = computeStreak(0, 0, null, 135, true);
      expect(result.newStreak).toBe(1);
      expect(result.newLongestStreak).toBe(1);
    });

    it("advances streak on consecutive days (gap = 1)", () => {
      const result = computeStreak(3, 5, 134, 135, true);
      expect(result.newStreak).toBe(4);
      expect(result.newLongestStreak).toBe(5); // 5 is still longest
    });

    it("updates longestStreak when newStreak exceeds it", () => {
      const result = computeStreak(5, 5, 134, 135, true);
      expect(result.newStreak).toBe(6);
      expect(result.newLongestStreak).toBe(6);
    });

    it("preserves streak when the round has 0 correct answers (paid = participation)", () => {
      // This simulates the bug: even with 0 correct answers, paid round should advance streak.
      // The caller passes isPaidRound=true regardless of totalCorrect.
      const result = computeStreak(3, 7, 134, 135, true);
      expect(result.newStreak).toBe(4);
      expect(result.newLongestStreak).toBe(7);
    });
  });

  // -------------------------------------------------------------------------
  // Missed day resets streak
  // -------------------------------------------------------------------------
  describe("missed day", () => {
    it("resets streak to 1 when user skipped exactly one day (gap = 2)", () => {
      // lastPaidDayId = 133, todayDayId = 135 → gap = 2 → reset then increment
      const result = computeStreak(5, 10, 133, 135, true);
      expect(result.newStreak).toBe(1);
      expect(result.newLongestStreak).toBe(10); // longest unchanged
    });

    it("resets streak to 1 when user was absent for many days", () => {
      const result = computeStreak(7, 7, 100, 135, true);
      expect(result.newStreak).toBe(1);
      expect(result.newLongestStreak).toBe(7);
    });

    it("does NOT reset when gap is exactly 1 (consecutive days)", () => {
      const result = computeStreak(7, 7, 134, 135, true);
      expect(result.newStreak).toBe(8);
      expect(result.newLongestStreak).toBe(8);
    });
  });

  // -------------------------------------------------------------------------
  // Free-play does NOT advance streak
  // -------------------------------------------------------------------------
  describe("free-play round", () => {
    it("leaves streak unchanged on free-play round", () => {
      const result = computeStreak(5, 10, 134, 135, false);
      expect(result.newStreak).toBe(5);
      expect(result.newLongestStreak).toBe(10);
    });

    it("leaves streak at 0 for free-play when user has no prior streak", () => {
      const result = computeStreak(0, 0, null, 135, false);
      expect(result.newStreak).toBe(0);
      expect(result.newLongestStreak).toBe(0);
    });

    it("does not break or advance streak even on same day as lastPaidDayId", () => {
      // User already did a paid round today (day 135); now tries free-play
      const result = computeStreak(3, 7, 135, 135, false);
      expect(result.newStreak).toBe(3);
      expect(result.newLongestStreak).toBe(7);
    });
  });
});
