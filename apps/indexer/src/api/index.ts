import { STOCK_TOKENS } from "@ticker-tribes/shared";
import { Hono } from "hono";
import { and, desc, eq, gt } from "ponder";
import { db } from "ponder:api";
import { balance, tokenStat } from "ponder:schema";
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

export default app;
