import { STOCK_TOKENS } from "@ticker-tribes/shared";
import { Hono } from "hono";
import { and, count, desc, eq, gt, sql } from "ponder";
import { db } from "ponder:api";
import { activity, balance, member, snapshot, tokenStat, tribe } from "ponder:schema";
import { isAddress } from "viem";

const app = new Hono();

/** Holder and transfer totals per stock. */
app.get("/tokens", async (c) => {
  const rows = await db.select().from(tokenStat);
  const stats = new Map(rows.map((r) => [r.token, r]));
  return c.json(
    STOCK_TOKENS.map((t) => ({
      ticker: t.ticker,
      symbol: t.symbol,
      address: t.address,
      holderCount: stats.get(t.address)?.holderCount ?? 0,
      transferCount: stats.get(t.address)?.transferCount ?? 0,
    })),
  );
});

/** Raw balances of one account across the stocks (raw, not UI amounts; the app applies the multiplier). */
app.get("/accounts/:address", async (c) => {
  const address = c.req.param("address");
  if (!isAddress(address)) return c.json({ error: "invalid address" }, 400);
  const rows = await db
    .select({ token: balance.token, raw: balance.raw, updatedAt: balance.updatedAt })
    .from(balance)
    .where(and(eq(balance.account, address.toLowerCase() as `0x${string}`), gt(balance.raw, 0n)));
  return c.json(rows.map((r) => ({ ...r, raw: r.raw.toString() })));
});

/** Largest raw holders of one stock. */
app.get("/tokens/:address/holders", async (c) => {
  const address = c.req.param("address");
  if (!isAddress(address)) return c.json({ error: "invalid address" }, 400);
  const limit = Math.min(Number(c.req.query("limit") ?? 50) || 50, 200);
  const rows = await db
    .select({ account: balance.account, raw: balance.raw })
    .from(balance)
    .where(and(eq(balance.token, address.toLowerCase() as `0x${string}`), gt(balance.raw, 0n)))
    .orderBy(desc(balance.raw))
    .limit(limit);
  return c.json(rows.map((r) => ({ ...r, raw: r.raw.toString() })));
});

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

export default app;
