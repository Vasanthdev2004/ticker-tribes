import { chainlinkAbi, clPoolAbi, uiMultiplierAbi, usdMicros, warPoolByTicker } from "@ticker-tribes/shared";
import { and, eq, isNotNull } from "ponder";
import type { Context } from "ponder:registry";
import { balance, member, registryConfig, tribe } from "ponder:schema";
import { BaseError, ContractFunctionRevertedError } from "viem";

import { DEFAULT_MAX_PRICE_AGE, DEFAULT_MIN_USD_MICROS } from "./armies";
import { TWAP_SECONDS, twapTick } from "./war";

const TOKEN_DECIMALS = 8;

type Tribe = typeof tribe.$inferSelect;
type Member = typeof member.$inferSelect;

export interface ValuedMember {
  m: Member;
  tribeId: number;
  valueUsdMicros: bigint;
  active: boolean;
}

/**
 * Values every enlisted member at the current block: raw balance of their army's stock x B20 UI multiplier x
 * Chainlink price. Active means at least the registry minimum ($1) at a price no older than `maxPriceAge`.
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

  const prices = new Map<number, { multiplier: bigint; price: bigint; decimals: number } | null>();
  await Promise.all(
    tribes.map(async (t) => {
      const [multiplier, round, decimals] = await Promise.all([
        context.client.readContract({ abi: uiMultiplierAbi, address: t.token, functionName: "uiMultiplier" }),
        context.client.readContract({ abi: chainlinkAbi, address: t.feed, functionName: "latestRoundData" }),
        context.client.readContract({ abi: chainlinkAbi, address: t.feed, functionName: "decimals" }),
      ]);
      const [, answer, , updatedAt] = round;
      const fresh = answer > 0n && now - Number(updatedAt) <= maxAge;
      prices.set(t.id, fresh ? { multiplier, price: answer, decimals } : null);
    }),
  );

  const rows = await context.db.sql
    .select({ m: member, raw: balance.raw })
    .from(member)
    .innerJoin(tribe, eq(tribe.id, member.tribeId))
    .leftJoin(balance, and(eq(balance.account, member.account), eq(balance.token, tribe.token)))
    .where(isNotNull(member.tribeId));

  const members = rows.map(({ m, raw }) => {
    const tribeId = m.tribeId!;
    const p = prices.get(tribeId);
    const valueUsdMicros = p ? usdMicros(raw ?? 0n, TOKEN_DECIMALS, p.multiplier, p.price, p.decimals) : 0n;
    return { m, tribeId, valueUsdMicros, active: !!p && valueUsdMicros >= minUsd };
  });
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
