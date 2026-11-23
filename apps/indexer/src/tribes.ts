import { type Context, ponder } from "ponder:registry";
import { activity, member, registryConfig, tribe } from "ponder:schema";

import { DEFAULT_MAX_PRICE_AGE, DEFAULT_MIN_USD_MICROS, tickerFromBytes8 } from "./lib/armies";

type Hex = `0x${string}`;
const ZERO = "0x0000000000000000000000000000000000000000";
const lower = (a: string) => a.toLowerCase() as Hex;

ponder.on("TribeRegistry:TribeAdded", async ({ event, context }) => {
  await context.db.insert(tribe).values({
    id: event.args.tribeId,
    ticker: tickerFromBytes8(event.args.ticker),
    token: lower(event.args.token),
    feed: lower(event.args.feed),
    open: true,
    members: 0,
    activeMembers: 0,
    activeValueUsdMicros: 0n,
  });
});

ponder.on("TribeRegistry:TribeUpdated", async ({ event, context }) => {
  await context.db
    .update(tribe, { id: event.args.tribeId })
    .set({ feed: lower(event.args.feed), open: event.args.open });
});

ponder.on("TribeRegistry:MinUsdUpdated", async ({ event, context }) => {
  await upsertConfig(context, { minUsdMicros: event.args.newValue });
});

ponder.on("TribeRegistry:MaxPriceAgeUpdated", async ({ event, context }) => {
  await upsertConfig(context, { maxPriceAge: Number(event.args.newValue) });
});

ponder.on("TribeRegistry:Enlisted", async ({ event, context }) => {
  const account = lower(event.args.account);
  const timestamp = Number(event.block.timestamp);
  const referrer = event.args.referrer === ZERO ? null : lower(event.args.referrer);

  // First enlistment creates the row. Re-enlisting after leave() keeps history and the original referrer.
  await context.db
    .insert(member)
    .values({
      account,
      tribeId: event.args.tribeId,
      enlistedAt: timestamp,
      firstEnlistedAt: timestamp,
      referrer,
      active: false,
      valueUsdMicros: event.args.valueUsdMicros,
      currentStreak: 0,
      longestStreak: 0,
      recruitCredited: false,
      recruitCount: 0,
      defections: 0,
    })
    .onConflictDoUpdate({ tribeId: event.args.tribeId, enlistedAt: timestamp, valueUsdMicros: event.args.valueUsdMicros });

  await bumpMembers(context, event.args.tribeId, 1);
  await context.db.insert(activity).values({
    id: `${event.transaction.hash}-${event.log.logIndex}`,
    account,
    kind: "enlist",
    toTribeId: event.args.tribeId,
    raw: event.args.rawBalance,
    valueUsdMicros: event.args.valueUsdMicros,
    txHash: event.transaction.hash,
    timestamp,
  });
});

ponder.on("TribeRegistry:Defected", async ({ event, context }) => {
  const account = lower(event.args.account);
  const timestamp = Number(event.block.timestamp);

  // A new army starts a new hold streak; the longest streak is kept.
  await context.db.update(member, { account }).set((row) => ({
    tribeId: event.args.toTribeId,
    enlistedAt: timestamp,
    valueUsdMicros: event.args.valueUsdMicros,
    active: false,
    currentStreak: 0,
    defections: row.defections + 1,
  }));

  await bumpMembers(context, event.args.fromTribeId, -1);
  await bumpMembers(context, event.args.toTribeId, 1);
  await context.db.insert(activity).values({
    id: `${event.transaction.hash}-${event.log.logIndex}`,
    account,
    kind: "defect",
    fromTribeId: event.args.fromTribeId,
    toTribeId: event.args.toTribeId,
    raw: event.args.rawBalance,
    valueUsdMicros: event.args.valueUsdMicros,
    txHash: event.transaction.hash,
    timestamp,
  });
});

ponder.on("TribeRegistry:Left", async ({ event, context }) => {
  const account = lower(event.args.account);
  await context.db
    .update(member, { account })
    .set({ tribeId: null, active: false, valueUsdMicros: 0n, currentStreak: 0 });
  await bumpMembers(context, event.args.tribeId, -1);
  await context.db.insert(activity).values({
    id: `${event.transaction.hash}-${event.log.logIndex}`,
    account,
    kind: "leave",
    fromTribeId: event.args.tribeId,
    txHash: event.transaction.hash,
    timestamp: Number(event.block.timestamp),
  });
});

async function bumpMembers(context: Context, tribeId: number, by: number) {
  await context.db.update(tribe, { id: tribeId }).set((row) => ({ members: row.members + by }));
}

async function upsertConfig(context: Context, patch: { minUsdMicros?: bigint; maxPriceAge?: number }) {
  await context.db
    .insert(registryConfig)
    .values({
      id: 1,
      minUsdMicros: patch.minUsdMicros ?? DEFAULT_MIN_USD_MICROS,
      maxPriceAge: patch.maxPriceAge ?? DEFAULT_MAX_PRICE_AGE,
    })
    .onConflictDoUpdate(patch);
}
