import { chainlinkAbi, clPoolAbi, erc20Abi, usdMicros, warPoolByTicker } from "@ticker-tribes/shared";
import { isNotNull } from "ponder";
import type { Context } from "ponder:registry";
import { member, registryConfig, tribe } from "ponder:schema";
import { BaseError, ContractFunctionRevertedError } from "viem";

import { DEFAULT_MAX_PRICE_AGE, DEFAULT_MIN_USD_MICROS } from "./armies";
import { TWAP_SECONDS, twapTick } from "./war";

const TOKEN_DECIMALS = 8;
/** balanceOf calls sent at once. */
const BATCH = 50;

type Tribe = typeof tribe.$inferSelect;
type Member = typeof member.$inferSelect;

export interface ValuedMember {
  m: Member;
  tribeId: number;
  valueUsdMicros: bigint;
  active: boolean;
}

/**
 * Values every enlisted member at the current block: the wallet's raw balance of its army's stock (balanceOf)
 * x the Chainlink price of one raw token. Active means at least the registry minimum ($1) at a price no older than `maxPriceAge`.
 *
 * RPC errors are not caught: Ponder retries, then stops, instead of marking everyone inactive.
 * Reading past blocks (backfill) needs an archive RPC.
 */
export async function valueMembers(context: Context, now: number): Promise<{ tribes: Tribe[]; members: ValuedMember[] }> {
  const tribes = await context.db.sql.select().from(tribe);
  if (tribes.length === 0) return { tribes, members: [] };

  const config = await context.db.find(registryConfig, { id: 1 });
  const minUsd = config?.minUsdMicros ?? DEFAULT_MIN_USD_MICROS;
  const maxAge = config?.maxPriceAge ?? DEFAULT_MAX_PRICE_AGE;

  // The feed prices one raw token, so the UI multiplier is not applied (packages/shared/src/amounts.ts).
  const prices = new Map<number, { price: bigint; decimals: number } | null>();
  await Promise.all(
    tribes.map(async (t) => {
      const [round, decimals] = await Promise.all([
        context.client.readContract({ abi: chainlinkAbi, address: t.feed, functionName: "latestRoundData" }),
        context.client.readContract({ abi: chainlinkAbi, address: t.feed, functionName: "decimals" }),
      ]);
      const [, answer, , updatedAt] = round;
      const fresh = answer > 0n && now - Number(updatedAt) <= maxAge;
      prices.set(t.id, fresh ? { price: answer, decimals } : null);
    }),
  );

  // Balances come straight from each token, for enlisted wallets only, at this block.
  const enlisted = await context.db.sql.select().from(member).where(isNotNull(member.tribeId));
  const tokenOf = new Map(tribes.map((t) => [t.id, t.token]));
  const members: ValuedMember[] = [];
  for (let i = 0; i < enlisted.length; i += BATCH) {
    const batch = enlisted.slice(i, i + BATCH);
    const raws = await Promise.all(
      batch.map((m) => {
        const token = tokenOf.get(m.tribeId!);
        const p = prices.get(m.tribeId!);
        // No fresh price: the wallet cannot count today, so its balance is not needed.
        if (!token || !p) return 0n;
        return context.client.readContract({ abi: erc20Abi, address: token, functionName: "balanceOf", args: [m.account] });
      }),
    );
    batch.forEach((m, j) => {
      const tribeId = m.tribeId!;
      const p = prices.get(tribeId);
      const valueUsdMicros = p ? usdMicros(raws[j]!, TOKEN_DECIMALS, p.price, p.decimals) : 0n;
      members.push({ m, tribeId, valueUsdMicros, active: !!p && valueUsdMicros >= minUsd });
    });
  }
  return { tribes, members };
}

/**
 * 30-minute average tick of an army's war price pool, or null if it has no pool or the pool reverts (for example
 * not enough observation history). RPC errors are rethrown.
 */
export async function poolTwapTick(context: Context, ticker: string): Promise<number | null> {
  const pool = warPoolByTicker(ticker);
  if (!pool) return null;
  try {
    const [cumulatives] = await context.client.readContract({
      abi: clPoolAbi,
      address: pool.pool,
      functionName: "observe",
      args: [[TWAP_SECONDS, 0]],
    });
    return twapTick([cumulatives[0]!, cumulatives[1]!], TWAP_SECONDS);
  } catch (e) {
    if (e instanceof BaseError && e.walk((x) => x instanceof ContractFunctionRevertedError)) return null;
    throw e;
  }
}
