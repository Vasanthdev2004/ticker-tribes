import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "../db";
import { tickerCups } from "../db/schema";
import { cupRulesHash, type CupEntry, type CupResult, type CupRules } from "./rules";

export async function readRoster(rules: CupRules) {
  const [row] = await db.select().from(tickerCups).where(eq(tickerCups.id, rules.id));
  if (row && row.rulesHash !== cupRulesHash(rules)) throw new Error("Published Cup rules changed");
  return row;
}

export async function ensureRoster(rules: CupRules) {
  await db.insert(tickerCups).values({ id: rules.id, rulesHash: cupRulesHash(rules) }).onConflictDoNothing();
}

export async function addEntry(rules: CupRules, entry: CupEntry) {
  await ensureRoster(rules);
  // Postgres rechecks the predicate on the current row under its update lock. That keeps the capacity,
  // wallet uniqueness and roster freeze atomic even when different app instances get parallel requests.
  const [row] = await db.update(tickerCups)
    .set({ entries: sql`${tickerCups.entries} || ${JSON.stringify([entry])}::jsonb` })
    .where(and(
      eq(tickerCups.id, rules.id), eq(tickerCups.rulesHash, cupRulesHash(rules)), eq(tickerCups.sealed, false),
      sql`jsonb_array_length(${tickerCups.entries}) < ${rules.capacity}`,
      sql`NOT (${tickerCups.entries} @> ${JSON.stringify([{ wallet: entry.wallet }])}::jsonb)`,
    )).returning();
  return row ?? readRoster(rules);
}

export async function sealRoster(rules: CupRules) {
  await ensureRoster(rules);
  const [row] = await db.update(tickerCups).set({ sealed: true }).where(and(
    eq(tickerCups.id, rules.id), eq(tickerCups.rulesHash, cupRulesHash(rules)), eq(tickerCups.sealed, false),
  )).returning();
  const sealed = row ?? await readRoster(rules);
  if (!sealed?.sealed) throw new Error("The Cup roster could not be sealed");
  return sealed;
}

export async function saveResult(rules: CupRules, result: CupResult) {
  const [row] = await db.update(tickerCups).set({ result }).where(and(
    eq(tickerCups.id, rules.id), eq(tickerCups.rulesHash, cupRulesHash(rules)),
    eq(tickerCups.sealed, true), isNull(tickerCups.result),
  )).returning();
  const saved = row?.result ?? (await readRoster(rules))?.result;
  if (!saved) throw new Error("The Cup result could not be saved");
  return saved;
}
