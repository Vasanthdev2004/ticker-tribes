import { chainlinkAbi, uiMultiplierAbi, usdMicros } from "@ticker-tribes/shared";
import { and, eq, isNotNull } from "ponder";
import { ponder } from "ponder:registry";
import { balance, member, registryConfig, snapshot, tribe } from "ponder:schema";

import { DEFAULT_MAX_PRICE_AGE, DEFAULT_MIN_USD_MICROS, dayOf, nextStreak, recruitCreditDue } from "./lib/armies";

type Hex = `0x${string}`;

const TOKEN_DECIMALS = 8;

/**
 * Once a day: price every army's stock at this block, mark each member active or not ($1+ of their army's stock
 * at a fresh price), update hold streaks, and credit referrers for recruits that stayed active for 24 hours.
 */
ponder.on("DailySnapshot:block", async ({ event, context }) => {
  const now = Number(event.block.timestamp);
  const day = dayOf(now);

  const tribes = await context.db.sql.select().from(tribe);
  if (tribes.length === 0) return;

  const config = await context.db.find(registryConfig, { id: 1 });
  const minUsd = config?.minUsdMicros ?? DEFAULT_MIN_USD_MICROS;
  const maxAge = config?.maxPriceAge ?? DEFAULT_MAX_PRICE_AGE;

  // Price each army once at this block. A non-positive or stale price means nobody in that army counts as active
  // today. RPC errors are not caught: Ponder retries, then stops, instead of wiping everyone's streak.
  // Backfilling past snapshots needs an archive RPC.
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

  const totals = new Map<number, { active: number; value: bigint }>();
  const recruitsFor = new Map<Hex, number>();

  for (const { m, raw } of rows) {
    const tribeId = m.tribeId!;
    const p = prices.get(tribeId);
    const value = p ? usdMicros(raw ?? 0n, TOKEN_DECIMALS, p.multiplier, p.price, p.decimals) : 0n;
    const active = !!p && value >= minUsd;

    const streak = nextStreak(m, day, active);
    const credit = recruitCreditDue({ ...m, active, snapshotAt: now });
    if (credit) recruitsFor.set(m.referrer!, (recruitsFor.get(m.referrer!) ?? 0) + 1);

    await context.db.update(member, { account: m.account }).set({
      currentStreak: streak.currentStreak,
      longestStreak: streak.longestStreak,
      lastActiveDay: streak.lastActiveDay,
      active,
      valueUsdMicros: value,
      recruitCredited: m.recruitCredited || credit,
    });
    await context.db
      .insert(snapshot)
      .values({ day, account: m.account, tribeId, valueUsdMicros: value, active })
      .onConflictDoUpdate({ tribeId, valueUsdMicros: value, active });

    if (active) {
      const t = totals.get(tribeId) ?? { active: 0, value: 0n };
      totals.set(tribeId, { active: t.active + 1, value: t.value + value });
    }
  }

  for (const [referrer, n] of recruitsFor) {
    await context.db.update(member, { account: referrer }).set((row) => ({ recruitCount: row.recruitCount + n }));
  }
  for (const t of tribes) {
    const total = totals.get(t.id) ?? { active: 0, value: 0n };
    await context.db
      .update(tribe, { id: t.id })
      .set({ activeMembers: total.active, activeValueUsdMicros: total.value, snapshotAt: now });
  }
});
