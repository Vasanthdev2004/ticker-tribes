import { warPoolByTicker } from "@ticker-tribes/shared";
import { eq } from "ponder";
import { type Context, ponder } from "ponder:registry";
import { clockState, member, snapshot, tribe, war, warArmy, warEntry, warScore as warScoreTable } from "ponder:schema";

import { dayOf, nextStreak, recruitCreditDue } from "./lib/armies";
import { type ValuedMember, poolTwapTick, valueMembers } from "./lib/valuation";
import {
  LIVE_UPDATE_EVERY,
  type WarWindow,
  holderChanges,
  latestStartedWar,
  priceMoveBps,
  rankArmies,
  warScore,
} from "./lib/war";

type Hex = `0x${string}`;
type Tribe = typeof tribe.$inferSelect;

/**
 * A tick every few minutes of block time (see ponder.config.ts). Jobs run on the first tick at or after their time,
 * so they do not depend on the block rate:
 * - daily snapshot: first tick of each UTC day
 * - Weekend War: baseline at the first tick after Friday 21:00 UTC, live scores hourly, final score at the first
 *   tick after Monday 00:00 UTC
 */
ponder.on("Clock:block", async ({ event, context }) => {
  const now = Number(event.block.timestamp);
  const day = dayOf(now);

  const state = await context.db.find(clockState, { id: 1 });
  const snapshotDue = state?.lastSnapshotDay !== day;

  const w = latestStartedWar(now);
  const current = await context.db.find(war, { id: w.id });
  let warJob: "baseline" | "live" | "final" | null = null;
  if (!current) warJob = now < w.endAt ? "baseline" : null; // a war that ended before we were running is skipped
  else if (current.status === "live") {
    if (now >= w.endAt) warJob = "final";
    else if (now - current.scoredAt >= LIVE_UPDATE_EVERY) warJob = "live";
  }

  if (!snapshotDue && !warJob) return;

  const { tribes, members } = await valueMembers(context, now);
  if (tribes.length === 0) return; // nothing to do until the first army exists

  if (snapshotDue) {
    await dailySnapshot(context, tribes, members, day, now);
    await context.db.insert(clockState).values({ id: 1, lastSnapshotDay: day }).onConflictDoUpdate({ lastSnapshotDay: day });
  }
  if (warJob === "baseline") await startWar(context, w, tribes, members, now);
  else if (warJob) await scoreWar(context, w, tribes, members, now, warJob === "final");
});

/** Active status, hold streaks, recruit credit and army totals. */
async function dailySnapshot(context: Context, tribes: Tribe[], members: ValuedMember[], day: number, now: number) {
  const totals = new Map<number, { active: number; value: bigint }>();
  const recruitsFor = new Map<Hex, number>();

  for (const { m, tribeId, valueUsdMicros, active } of members) {
    const streak = nextStreak(m, day, active);
    const credit = recruitCreditDue({ ...m, active, snapshotAt: now });
    if (credit) recruitsFor.set(m.referrer!, (recruitsFor.get(m.referrer!) ?? 0) + 1);

    await context.db.update(member, { account: m.account }).set({
      currentStreak: streak.currentStreak,
      longestStreak: streak.longestStreak,
      lastActiveDay: streak.lastActiveDay,
      active,
      valueUsdMicros,
      recruitCredited: m.recruitCredited || credit,
    });
    await context.db
      .insert(snapshot)
      .values({ day, account: m.account, tribeId, valueUsdMicros, active })
      .onConflictDoUpdate({ tribeId, valueUsdMicros, active });

    if (active) {
      const t = totals.get(tribeId) ?? { active: 0, value: 0n };
      totals.set(tribeId, { active: t.active + 1, value: t.value + valueUsdMicros });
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
}

/** Records who is active in which army and each army's starting pool price. */
async function startWar(context: Context, w: WarWindow, tribes: Tribe[], members: ValuedMember[], now: number) {
  const active = members.filter((x) => x.active);
  await context.db.insert(war).values({
    id: w.id,
    label: w.label,
    startAt: w.startAt,
    endAt: w.endAt,
    status: "live",
    baselineAt: now,
    scoredAt: now,
  });
  if (active.length > 0) {
    await context.db.insert(warEntry).values(active.map((x) => ({ warId: w.id, account: x.m.account, tribeId: x.tribeId })));
  }
  const ticks = await Promise.all(tribes.map((t) => poolTwapTick(context, t.ticker)));
  const rows = rankArmies(
    tribes.map((t, i) => {
      const startActive = active.filter((x) => x.tribeId === t.id).length;
      return {
        tribeId: t.id,
        startActive,
        active: startActive,
        gained: 0,
        lost: 0,
        startTick: ticks[i]!,
        lastTick: ticks[i]!,
        priceMoveBps: ticks[i] === null ? null : 0,
        score: 0,
      };
    }),
  );
  await context.db.insert(warArmy).values(rows.map((r) => ({ warId: w.id, ...r })));
  await recordScores(context, w.id, now, rows);
}

/** Live or final score: holders gained and lost since the baseline, plus the pool price move. */
async function scoreWar(
  context: Context,
  w: WarWindow,
  tribes: Tribe[],
  members: ValuedMember[],
  now: number,
  final: boolean,
) {
  const entries = await context.db.sql.select().from(warEntry).where(eq(warEntry.warId, w.id));
  const startMap = new Map(entries.map((e) => [e.account as string, e.tribeId]));
  const nowMap = new Map(members.filter((x) => x.active).map((x) => [x.m.account as string, x.tribeId]));
  const changes = holderChanges(startMap, nowMap);

  const ticks = await Promise.all(tribes.map((t) => poolTwapTick(context, t.ticker)));
  const scored = [];
  for (const [i, t] of tribes.entries()) {
    // An army added during the war has no row yet: it starts from zero, with no price term.
    const prev = await context.db.find(warArmy, { warId: w.id, tribeId: t.id });
    const startTick = prev?.startTick ?? null;
    const lastTick = ticks[i] ?? null;
    const move = startTick !== null && lastTick !== null ? priceMoveBps(startTick, lastTick, warPoolByTicker(t.ticker)?.stockIsToken1 ?? true) : null;
    const c = changes.get(t.id) ?? { gained: 0, lost: 0 };
    scored.push({
      tribeId: t.id,
      startActive: prev?.startActive ?? 0,
      active: [...nowMap.values()].filter((id) => id === t.id).length,
      gained: c.gained,
      lost: c.lost,
      startTick,
      lastTick,
      priceMoveBps: move,
      score: warScore({ gained: c.gained, lost: c.lost, priceMoveBps: move }),
    });
  }

  const ranked = rankArmies(scored);
  for (const r of ranked) {
    const { tribeId, ...rest } = r;
    await context.db
      .insert(warArmy)
      .values({ warId: w.id, tribeId, ...rest })
      .onConflictDoUpdate(rest);
  }
  await recordScores(context, w.id, now, ranked);
  await context.db.update(war, { id: w.id }).set({
    scoredAt: now,
    status: final ? "final" : "live",
    winnerTribeId: final ? (ranked[0]?.tribeId ?? null) : null,
  });
}

/** Appends one point per army to the war's score timeline. */
async function recordScores(
  context: Context,
  warId: number,
  at: number,
  rows: { tribeId: number; score: number; rank: number; active: number }[],
) {
  if (rows.length === 0) return;
  await context.db
    .insert(warScoreTable)
    .values(rows.map((r) => ({ warId, at, tribeId: r.tribeId, score: r.score, rank: r.rank, active: r.active })))
    .onConflictDoNothing();
}
