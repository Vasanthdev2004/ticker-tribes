/**
 * Weekend War rules (published in docs/WEEKEND_WAR.md; change both together, and never during a war).
 *
 * Window: Friday 21:00 UTC (NYSE close) to Monday 00:00 UTC (end of Sunday).
 * Army score = (active holders gained - active holders lost) * HOLDER_POINTS
 *            + clamp(weekend price move in bps, +-PRICE_CAP_BPS) / BPS_PER_POINT
 */

import { DAY } from "./armies";

export const HOUR = 3_600;
export const WEEK = 7 * DAY;
/** 1970-01-01 was a Thursday, so a Friday starts 1 day after a week boundary counted from the epoch. */
const FRIDAY_OFFSET = 1 * DAY;
export const WAR_START_OFFSET = FRIDAY_OFFSET + 21 * HOUR; // Friday 21:00 UTC
export const WAR_LENGTH = 3 * HOUR + 2 * DAY; // to Monday 00:00 UTC

export const HOLDER_POINTS = 100;
/** 10 bps (0.1%) of weekend price move = 1 point, so 1% = 10 points and one holder outweighs a 10% move. */
export const BPS_PER_POINT = 10;
/** Price move counts up to +-20%. */
export const PRICE_CAP_BPS = 2_000;
/** Pool prices are 30-minute time-weighted averages, so one swap at a boundary cannot move the score. */
export const TWAP_SECONDS = 1_800;
/** Live scores update at most this often. */
export const LIVE_UPDATE_EVERY = HOUR;

export interface WarWindow {
  /** War id: unix time of its Friday 21:00 UTC start. */
  id: number;
  startAt: number;
  endAt: number;
  /** "2026-11-27": the Friday's UTC date. */
  label: string;
}

/** The war whose window contains `ts`, or else the next one to start. */
export function warWindowAt(ts: number): WarWindow {
  // Weeks counted from the epoch start on Thursday 00:00 UTC, so a whole war (Fri 21:00 to Mon 00:00) sits
  // inside one such week.
  const weekStart = Math.floor(ts / WEEK) * WEEK;
  let startAt = weekStart + WAR_START_OFFSET;
  if (ts >= startAt + WAR_LENGTH) startAt += WEEK;
  return windowFrom(startAt);
}

export function windowFrom(startAt: number): WarWindow {
  return { id: startAt, startAt, endAt: startAt + WAR_LENGTH, label: new Date((startAt - 21 * HOUR) * 1000).toISOString().slice(0, 10) };
}

/** The most recent war that has started at or before `ts` (running or finished). */
export function latestStartedWar(ts: number): WarWindow {
  const w = warWindowAt(ts);
  return ts >= w.startAt ? w : windowFrom(w.startAt - WEEK);
}

/** Average tick over the window from Uniswap-v3-style `observe([secondsAgo, 0])` tick cumulatives. */
export function twapTick(tickCumulatives: readonly [bigint, bigint], seconds: number): number {
  const delta = tickCumulatives[1] - tickCumulatives[0];
  // Round toward negative infinity, as the Uniswap OracleLibrary does.
  let tick = delta / BigInt(seconds);
  if (delta < 0n && delta % BigInt(seconds) !== 0n) tick -= 1n;
  return Number(tick);
}

/**
 * Price move of the stock between two average ticks, in basis points. A pool tick prices token1 in token0:
 * token1/token0 = 1.0001^tick. Our pools are USDC (token0) / stock (token1), so the stock's USDC price is
 * proportional to 1.0001^-tick. The raw-token price is used, which already includes splits (raw balances never
 * change; see packages/shared/src/amounts.ts).
 */
export function priceMoveBps(startTick: number, endTick: number, stockIsToken1: boolean): number {
  const delta = stockIsToken1 ? startTick - endTick : endTick - startTick;
  return Math.round((1.0001 ** delta - 1) * 10_000);
}

export function warScore(a: { gained: number; lost: number; priceMoveBps: number | null }): number {
  const bps = a.priceMoveBps === null ? 0 : Math.max(-PRICE_CAP_BPS, Math.min(PRICE_CAP_BPS, a.priceMoveBps));
  return (a.gained - a.lost) * HOLDER_POINTS + Math.trunc(bps / BPS_PER_POINT);
}

export interface ArmyResult {
  tribeId: number;
  gained: number;
  lost: number;
  priceMoveBps: number | null;
  score: number;
}

/** Rank by score, then holders gained, then the lower army id. Rank 1 wins; ties share nothing, the order decides. */
export function rankArmies<T extends ArmyResult>(armies: T[]): (T & { rank: number })[] {
  return [...armies]
    .sort((a, b) => b.score - a.score || b.gained - a.gained || a.tribeId - b.tribeId)
    .map((a, i) => ({ ...a, rank: i + 1 }));
}

/**
 * Gained and lost active holders per army, comparing who was an active member of which army at the war start
 * with who is now. A defector from A to B is lost by A and gained by B.
 */
export function holderChanges(
  start: Map<string, number>, // account -> army it was active in at the start
  now: Map<string, number>, // account -> army it is active in now
): Map<number, { gained: number; lost: number }> {
  const out = new Map<number, { gained: number; lost: number }>();
  const bump = (id: number, key: "gained" | "lost") => {
    const r = out.get(id) ?? { gained: 0, lost: 0 };
    r[key] += 1;
    out.set(id, r);
  };
  for (const [account, id] of now) if (start.get(account) !== id) bump(id, "gained");
  for (const [account, id] of start) if (now.get(account) !== id) bump(id, "lost");
  return out;
}
