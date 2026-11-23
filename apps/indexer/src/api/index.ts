import { Hono } from "hono";
import { and, count, desc, eq, gt, isNotNull, sql } from "ponder";
import { db } from "ponder:api";
import { activity, member, snapshot, tribe, war, warArmy, warScore } from "ponder:schema";
import { isAddress } from "viem";

import { BPS_PER_POINT, HOLDER_POINTS, PRICE_CAP_BPS, TWAP_SECONDS, warWindowAt } from "../lib/war";

const app = new Hono();

type Hex = `0x${string}`;

/** JSON with bigints as decimal strings. */
const json = <T>(value: T) => JSON.parse(JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
const limitOf = (q: string | undefined, def = 50) => Math.min(Math.max(Number(q ?? def) || def, 1), 200);
const tribeIdOf = (s: string) => {
  const id = Number(s);
  return Number.isInteger(id) && id > 0 && id < 65_536 ? id : null;
};

/** Every army with enlisted members, active members and active value at the latest daily snapshot. */
app.get("/armies", async (c) => {
  const rows = await db.select().from(tribe).orderBy(desc(tribe.activeMembers), tribe.id);
  return c.json(json(rows));
});

app.get("/armies/:id", async (c) => {
  const id = tribeIdOf(c.req.param("id"));
  if (!id) return c.json({ error: "invalid army id" }, 400);
  const [row] = await db.select().from(tribe).where(eq(tribe.id, id));
  if (!row) return c.json({ error: "unknown army" }, 404);
  return c.json(json(row));
});

/** Members of one army. `sort=streak` (default), `value` or `recent`. */
app.get("/armies/:id/members", async (c) => {
  const id = tribeIdOf(c.req.param("id"));
  if (!id) return c.json({ error: "invalid army id" }, 400);
  const order = { streak: desc(member.currentStreak), value: desc(member.valueUsdMicros), recent: desc(member.enlistedAt) }[
    c.req.query("sort") ?? "streak"
  ];
  if (!order) return c.json({ error: "sort must be streak, value or recent" }, 400);
  const rows = await db
    .select()
    .from(member)
    .where(eq(member.tribeId, id))
    .orderBy(order, member.enlistedAt)
    .limit(limitOf(c.req.query("limit")));
  return c.json(json(rows));
});

/** Generals: the army's top recruiters (recruits that stayed active for 24 hours). */
app.get("/armies/:id/generals", async (c) => {
  const id = tribeIdOf(c.req.param("id"));
  if (!id) return c.json({ error: "invalid army id" }, 400);
  const rows = await db
    .select({ account: member.account, recruitCount: member.recruitCount, currentStreak: member.currentStreak })
    .from(member)
    .where(and(eq(member.tribeId, id), gt(member.recruitCount, 0)))
    .orderBy(desc(member.recruitCount), member.firstEnlistedAt)
    .limit(limitOf(c.req.query("limit"), 10));
  return c.json(json(rows));
});

/** One wallet: army, streak, recruits, soldier number and daily history. */
app.get("/members/:address", async (c) => {
  const address = c.req.param("address");
  if (!isAddress(address)) return c.json({ error: "invalid address" }, 400);
  const account = address.toLowerCase() as Hex;
  const [row] = await db.select().from(member).where(eq(member.account, account));
  if (!row) return c.json({ error: "not enlisted" }, 404);

  // Soldier number: position by first enlistment across all armies, 1-based.
  const [earlier] = await db.select({ n: count() }).from(member).where(sql`${member.firstEnlistedAt} < ${row.firstEnlistedAt}`);
  const history = await db
    .select({ day: snapshot.day, tribeId: snapshot.tribeId, active: snapshot.active, valueUsdMicros: snapshot.valueUsdMicros })
    .from(snapshot)
    .where(eq(snapshot.account, account))
    .orderBy(desc(snapshot.day))
    .limit(60);
  return c.json(json({ ...row, soldierNumber: (earlier?.n ?? 0) + 1, history }));
});

/**
 * Enlisted soldiers across every army, for the ranks board: the most recruits first, then the longest streak.
 * The web app orders them by rank (packages/shared ranks.ts), which needs both numbers.
 */
app.get("/soldiers", async (c) => {
  const rows = await db
    .select({
      account: member.account,
      tribeId: member.tribeId,
      active: member.active,
      currentStreak: member.currentStreak,
      longestStreak: member.longestStreak,
      recruitCount: member.recruitCount,
      firstEnlistedAt: member.firstEnlistedAt,
    })
    .from(member)
    .where(isNotNull(member.tribeId))
    .orderBy(desc(member.recruitCount), desc(member.currentStreak), member.firstEnlistedAt)
    .limit(limitOf(c.req.query("limit"), 100));
  return c.json(json(rows));
});

/** Recruits of one wallet. */
app.get("/members/:address/recruits", async (c) => {
  const address = c.req.param("address");
  if (!isAddress(address)) return c.json({ error: "invalid address" }, 400);
  const rows = await db
    .select({ account: member.account, tribeId: member.tribeId, active: member.active, credited: member.recruitCredited })
    .from(member)
    .where(eq(member.referrer, address.toLowerCase() as Hex))
    .orderBy(desc(member.firstEnlistedAt))
    .limit(limitOf(c.req.query("limit")));
  return c.json(json(rows));
});

/** Public feed of enlistments, defections and departures. Optional `army` filter. */
app.get("/activity", async (c) => {
  const army = c.req.query("army");
  const id = army ? tribeIdOf(army) : null;
  if (army && !id) return c.json({ error: "invalid army id" }, 400);
  const rows = await db
    .select()
    .from(activity)
    .where(id ? sql`${activity.toTribeId} = ${id} or ${activity.fromTribeId} = ${id}` : undefined)
    .orderBy(desc(activity.timestamp))
    .limit(limitOf(c.req.query("limit")));
  return c.json(json(rows));
});

/** Totals for the stats page. */
app.get("/stats", async (c) => {
  const [totals] = await db
    .select({
      everEnlisted: count(),
      enlisted: sql<number>`count(*) filter (where ${member.tribeId} is not null)`.mapWith(Number),
      active: sql<number>`count(*) filter (where ${member.active})`.mapWith(Number),
      recruited: sql<number>`count(*) filter (where ${member.recruitCredited})`.mapWith(Number),
      recruiters: sql<number>`count(*) filter (where ${member.recruitCount} > 0)`.mapWith(Number),
      defections: sql<number>`coalesce(sum(${member.defections}), 0)`.mapWith(Number),
    })
    .from(member);
  return c.json(totals);
});

/** Published scoring rules, so the app can show them next to the scores. */
const RULES = {
  window: "Friday 21:00 UTC to Monday 00:00 UTC",
  holderPoints: HOLDER_POINTS,
  bpsPerPoint: BPS_PER_POINT,
  priceCapBps: PRICE_CAP_BPS,
  twapSeconds: TWAP_SECONDS,
};

async function warWithArmies(id: number) {
  const [w] = await db.select().from(war).where(eq(war.id, id));
  if (!w) return null;
  const armies = await db
    .select({
      tribeId: warArmy.tribeId,
      ticker: tribe.ticker,
      rank: warArmy.rank,
      score: warArmy.score,
      gained: warArmy.gained,
      lost: warArmy.lost,
      startActive: warArmy.startActive,
      active: warArmy.active,
      priceMoveBps: warArmy.priceMoveBps,
    })
    .from(warArmy)
    .innerJoin(tribe, eq(tribe.id, warArmy.tribeId))
    .where(eq(warArmy.warId, id))
    .orderBy(warArmy.rank);
  return { ...w, armies, rules: RULES };
}

/** Past and running wars, newest first. */
app.get("/wars", async (c) => {
  const rows = await db.select().from(war).orderBy(desc(war.id)).limit(limitOf(c.req.query("limit"), 20));
  return c.json(rows);
});

/**
 * The war to show now: the latest war the indexer has recorded (running or finished), plus the next start time
 * when no war is running. `war` is null before the first war has started. Chosen from indexed data, not the
 * wall clock, so it is right even while the indexer is catching up.
 */
app.get("/wars/current", async (c) => {
  const now = Math.floor(Date.now() / 1000);
  const [latest] = await db.select({ id: war.id }).from(war).orderBy(desc(war.id)).limit(1);
  const current = latest ? await warWithArmies(latest.id) : null;
  const next = warWindowAt(Math.max(now, current?.endAt ?? 0));
  return c.json({ now, war: current, next: current?.status === "live" ? null : next, rules: RULES });
});

/** Every scoring of one war (baseline, hourly, final): one point per army, oldest first, for the chart. */
app.get("/wars/:id/timeline", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id)) return c.json({ error: "invalid war id" }, 400);
  const rows = await db
    .select({ at: warScore.at, tribeId: warScore.tribeId, score: warScore.score, rank: warScore.rank, active: warScore.active })
    .from(warScore)
    .where(eq(warScore.warId, id))
    .orderBy(warScore.at, warScore.tribeId);
  return c.json(rows);
});

app.get("/wars/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id)) return c.json({ error: "invalid war id" }, 400);
  const w = await warWithArmies(id);
  if (!w) return c.json({ error: "unknown war" }, 404);
  return c.json(w);
});

export default app;
