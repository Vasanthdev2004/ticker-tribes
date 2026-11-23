/**
 * Holder counting. Adapted from the indexer in our earlier giwa-launchpad project (commit 47c6cf4):
 * here any non-zero raw balance counts, and only the zero address is excluded.
 */

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as const;

export function countsAsHolder(raw: bigint): boolean {
  return raw > 0n;
}

/** +1 when a balance becomes a holding, -1 when it stops being one, 0 otherwise. */
export function holderDelta(before: bigint, after: bigint): number {
  const was = countsAsHolder(before);
  const is = countsAsHolder(after);
  return was === is ? 0 : is ? 1 : -1;
}
