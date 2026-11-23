/** Pure army rules, shared by the indexing functions and their tests. */

export const DAY = 86_400;

/** UTC day number of a unix timestamp. */
export function dayOf(timestamp: number): number {
  return Math.floor(timestamp / DAY);
}

/** bytes8 ticker (right-padded with zero bytes) to a string. */
export function tickerFromBytes8(hex: `0x${string}`): string {
  let out = "";
  for (let i = 2; i + 2 <= hex.length; i += 2) {
    const code = Number.parseInt(hex.slice(i, i + 2), 16);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out;
}

export interface Streak {
  currentStreak: number;
  longestStreak: number;
  lastActiveDay: number | null;
}

/**
 * Hold streak after a daily snapshot. Active on consecutive days adds one; a gap restarts at one; inactive resets
 * to zero. A second snapshot on the same day changes nothing, so snapshots can repeat safely.
 */
export function nextStreak(prev: Streak, day: number, active: boolean): Streak {
  if (!active) return { currentStreak: 0, longestStreak: prev.longestStreak, lastActiveDay: prev.lastActiveDay };
  if (prev.lastActiveDay === day) return prev;
  const current = prev.lastActiveDay === day - 1 ? prev.currentStreak + 1 : 1;
  return { currentStreak: current, longestStreak: Math.max(prev.longestStreak, current), lastActiveDay: day };
}

/** A recruit counts for its referrer once it is active at a snapshot at least 24 hours after first enlisting. */
export function recruitCreditDue(m: {
  referrer: string | null;
  recruitCredited: boolean;
  firstEnlistedAt: number;
  active: boolean;
  snapshotAt: number;
}): boolean {
  return !!m.referrer && !m.recruitCredited && m.active && m.snapshotAt - m.firstEnlistedAt >= DAY;
}

/** TribeRegistry defaults; the contract emits no events for its initial settings. */
export const DEFAULT_MIN_USD_MICROS = 1_000_000n;
export const DEFAULT_MAX_PRICE_AGE = 4 * DAY;
