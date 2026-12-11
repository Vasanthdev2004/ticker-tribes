import { and, eq, sql } from "drizzle-orm";
import { db } from "../db";
import { tickerDrops } from "../db/schema";
import { dropRulesHash, type DropEntry, type DropRules } from "./rules";

export async function readDrop(rules: DropRules) {
  const [row] = await db.select().from(tickerDrops).where(eq(tickerDrops.id, rules.id));
  if (row && row.rulesHash !== dropRulesHash(rules)) throw new Error("Published Drop rules changed");
  return row;
}

export async function ensureDrop(rules: DropRules) {
  await db.insert(tickerDrops).values({ id: rules.id, rulesHash: dropRulesHash(rules) }).onConflictDoNothing();
}

export async function addDropEntry(rules: DropRules, entry: DropEntry) {
  await ensureDrop(rules);
  // One statement: Postgres rechecks the predicate under the row lock, so the capacity and "one group per wallet"
  // hold when requests arrive in parallel, on any number of app instances.
  const [row] = await db.update(tickerDrops)
    .set({ entries: sql`${tickerDrops.entries} || ${JSON.stringify([entry])}::jsonb` })
    .where(and(
      eq(tickerDrops.id, rules.id), eq(tickerDrops.rulesHash, dropRulesHash(rules)),
      sql`jsonb_array_length(${tickerDrops.entries}) < ${rules.capacity}`,
      sql`NOT (${tickerDrops.entries} @> ${JSON.stringify([{ wallet: entry.wallet }])}::jsonb)`,
    )).returning();
  return row ?? readDrop(rules);
}
