/**
 * Soldier ranks. A rank is earned from two numbers the indexer keeps for every wallet:
 * the current hold streak (consecutive daily snapshots active in its army) and the
 * recruits credited to it (wallets it brought in that stayed active through a snapshot
 * at least 24 hours after enlisting). Selling below $1 resets the streak, and with it the rank.
 *
 * The ladder is built for the season: the top ranks are reachable within its first week.
 */
export interface Rank {
  /** 0 (Recruit) to 7 (General). */
  level: number;
  name: string;
  /** Hold streak, in days, needed. */
  streak: number;
  /** Credited recruits needed. */
  recruits: number;
}

export const RANKS: readonly Rank[] = [
  { level: 0, name: "Recruit", streak: 0, recruits: 0 },
  { level: 1, name: "Private", streak: 1, recruits: 0 },
  { level: 2, name: "Corporal", streak: 3, recruits: 0 },
  { level: 3, name: "Sergeant", streak: 5, recruits: 1 },
  { level: 4, name: "Lieutenant", streak: 7, recruits: 2 },
  { level: 5, name: "Captain", streak: 7, recruits: 4 },
  { level: 6, name: "Major", streak: 7, recruits: 7 },
  { level: 7, name: "General", streak: 7, recruits: 10 },
];

/** The highest rank both numbers reach. */
export function rankOf(currentStreak: number, recruitCount: number): Rank {
  let best = RANKS[0]!;
  for (const r of RANKS) if (currentStreak >= r.streak && recruitCount >= r.recruits) best = r;
  return best;
}

/** The next rank and what is still missing for it; null at General. */
export function nextRank(currentStreak: number, recruitCount: number): { rank: Rank; days: number; recruits: number } | null {
  const now = rankOf(currentStreak, recruitCount);
  const next = RANKS[now.level + 1];
  if (!next) return null;
  return { rank: next, days: Math.max(0, next.streak - currentStreak), recruits: Math.max(0, next.recruits - recruitCount) };
}

/** Orders soldiers for a board: rank, then recruits, then streak, then who enlisted first. */
export function compareSoldiers(
  a: { currentStreak: number; recruitCount: number; firstEnlistedAt: number },
  b: { currentStreak: number; recruitCount: number; firstEnlistedAt: number },
): number {
  return (
    rankOf(b.currentStreak, b.recruitCount).level - rankOf(a.currentStreak, a.recruitCount).level ||
    b.recruitCount - a.recruitCount ||
    b.currentStreak - a.currentStreak ||
    a.firstEnlistedAt - b.firstEnlistedAt
  );
}
