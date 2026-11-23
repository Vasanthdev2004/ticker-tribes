import { tokenByAddress } from "@ticker-tribes/shared";
import { type Context, ponder } from "ponder:registry";
import { balance, tokenStat, transfer } from "ponder:schema";

import { ZERO_ADDRESS, holderDelta } from "./lib/holders";

type Hex = `0x${string}`;
type Ctx = Context<"StockToken:Transfer">;

const lower = (a: string) => a.toLowerCase() as Hex;

ponder.on("StockToken:Transfer", async ({ event, context }) => {
  const token = lower(event.log.address);
  const from = lower(event.args.from);
  const to = lower(event.args.to);
  const raw = event.args.value;
  const timestamp = Number(event.block.timestamp);

  await context.db.insert(transfer).values({
    id: `${event.transaction.hash}-${event.log.logIndex}`,
    token,
    from,
    to,
    raw,
    txHash: event.transaction.hash,
    blockNumber: event.block.number,
    timestamp,
  });

  let delta = 0;
  if (raw !== 0n && from !== to) {
    if (from !== ZERO_ADDRESS) {
      const { before, after } = await addBalance(context, token, from, -raw, timestamp);
      delta += holderDelta(before, after);
    }
    if (to !== ZERO_ADDRESS) {
      const { before, after } = await addBalance(context, token, to, raw, timestamp);
      delta += holderDelta(before, after);
    }
  }

  await context.db
    .insert(tokenStat)
    .values({ token, ticker: tokenByAddress(token)?.ticker ?? "?", holderCount: delta, transferCount: 1 })
    .onConflictDoUpdate((row) => ({
      holderCount: row.holderCount + delta,
      transferCount: row.transferCount + 1,
    }));
});

async function addBalance(context: Ctx, token: Hex, account: Hex, delta: bigint, timestamp: number) {
  const key = { token, account };
  const row = await context.db.find(balance, key);
  const before = row?.raw ?? 0n;
  const after = before + delta;
  if (row) await context.db.update(balance, key).set({ raw: after, updatedAt: timestamp });
  else await context.db.insert(balance).values({ ...key, raw: after, updatedAt: timestamp });
  return { before, after };
}
