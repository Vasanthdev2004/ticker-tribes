/**
 * Pure streak calculation helpers.
 *
 * Streak rules (per PRD §6 / §8 "Round Failure Flow"):
 * - A PAID completed round always advances the streak by 1 (participation, not performance).
 * - A FREE-PLAY round does NOT advance the streak.
 * - A streak BREAKS when the user skips an entire day (last paid dayId is more than 1 behind today).
 *
 * All functions are pure (no DB calls) so they can be unit-tested without mocking.
 */

export interface StreakUpdate {
  newStreak: number;
  newLongestStreak: number;
}

/**
 * Compute the new streak and longestStreak values after a round is submitted.
 *
 * @param currentStreak   - The user's streak before this round.
 * @param longestStreak   - The user's all-time longest streak before this round.
 * @param lastPaidDayId   - The dayId of the last PAID round the user completed (null if none).
 * @param todayDayId      - The dayId for the round being submitted now.
 * @param isPaidRound     - Whether the current round was paid (usdc_paid > 0).
 */
export function computeStreak(
  currentStreak: number,
  longestStreak: number,
  lastPaidDayId: number | null,
  todayDayId: number,
  isPaidRound: boolean
): StreakUpdate {
  // Free-play rounds don't count toward streak at all — return unchanged.
  if (!isPaidRound) {
    return { newStreak: currentStreak, newLongestStreak: longestStreak };
  }

  let streak = currentStreak;

  // Gap detection: if the user's last paid round was more than 1 day ago, streak resets.
  if (lastPaidDayId !== null) {
    const gap = todayDayId - lastPaidDayId;
    if (gap > 1) {
      // Missed at least one full day — reset before incrementing.
      streak = 0;
    }
    // gap === 1 means consecutive days — keep streak.
    // gap === 0 shouldn't happen (can't submit two paid rounds same day), but guard anyway.
  }
  // lastPaidDayId === null means first ever paid round — start at 0 and increment below.

  // Paid completed round always advances streak.
  streak += 1;

  const newLongest = Math.max(longestStreak, streak);
  return { newStreak: streak, newLongestStreak: newLongest };
}
