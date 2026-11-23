/**
 * Badge eligibility helpers shared between the sign and mint/record routes.
 */

/** Map from badge type name to numeric contract level (1-4). */
export const BADGE_TYPE_TO_LEVEL: Record<string, number> = {
  bronze: 1,
  silver: 2,
  gold: 3,
  perfect: 4,
};

/** Map from numeric contract level to badge type name. */
export const LEVEL_TO_BADGE_TYPE: Record<number, string> = {
  1: "bronze",
  2: "silver",
  3: "gold",
  4: "perfect",
};

/** Minimum streak required per badge type (perfect has no streak requirement). */
export const BADGE_STREAK_REQUIREMENT: Record<string, number> = {
  bronze: 3,
  silver: 7,
  gold: 30,
  perfect: 0,
};

/**
 * Check whether a user with the given stats is eligible for a badge.
 *
 * @param badgeType  "bronze" | "silver" | "gold" | "perfect"
 * @param currentStreak  User's current daily streak from DB.
 * @param isPerfect  Whether the user has a 10/10 score on the relevant day (for "perfect" badge).
 */
export function isEligibleForBadge(
  badgeType: string,
  currentStreak: number,
  isPerfect = false
): boolean {
  switch (badgeType) {
    case "bronze":
      return currentStreak >= 3;
    case "silver":
      return currentStreak >= 7;
    case "gold":
      return currentStreak >= 30;
    case "perfect":
      return isPerfect;
    default:
      return false;
  }
}

/**
 * Map a level (1-4) to the corresponding badge type string.
 * Returns null for invalid levels.
 */
export function levelToBadgeType(level: number): string | null {
  return LEVEL_TO_BADGE_TYPE[level] ?? null;
}
