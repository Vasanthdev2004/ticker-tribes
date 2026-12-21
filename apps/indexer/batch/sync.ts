import type { Pool } from "pg";
import type { ReadContractParameters } from "viem";
import type { Chain, RegistryEvent } from "./base";
import { cursor, transaction, type Header } from "./bootstrap";
import { handler } from "./handlers";
import type { Settings } from "./settings";
import { eventStore } from "./store";

const MAX_BLOCKS = 3_000;

/** At most one normal clock interval. Only log and clock blocks need headers. */
export function workForRange(from: number, to: number, events: RegistryEvent[], s: Pick<Settings, "start" | "interval">) {
  const blocks = new Map<number, { logs: RegistryEvent[]; tick: boolean }>();
  if (from < s.start || from > to || to - from >= MAX_BLOCKS) throw new Error("Invalid block range");
  const first = s.start + Math.ceil((from - s.start) / s.interval) * s.interval;
  for (let i = first; i <= to; i += s.interval) blocks.set(i, { logs: [], tick: true });
  for (const log of events) {
    if (!Number.isSafeInteger(log.blockNumber) || log.blockNumber < from || log.blockNumber > to ||
        !Number.isSafeInteger(log.logIndex) || log.logIndex < 0) throw new Error("Log outside requested range");
    const group = blocks.get(log.blockNumber) ?? { logs: [], tick: false };
    group.logs.push(log);
    blocks.set(log.blockNumber, group);
  }
  for (const { logs } of blocks.values()) {
    logs.sort((a, b) => a.logIndex - b.logIndex);
    if (logs.some((log, i) => log.logIndex === logs[i - 1]?.logIndex)) throw new Error("Duplicate registry log");
  }
  return [...blocks.entries()].sort(([a], [b]) => a - b);
}

export async function advance(pool: Pool, s: Settings, rpc: Chain, head: Header) {
  return transaction(pool, async (client) => {
    // Serializes writers even while Railway overlaps two versions during a deploy.
    const previous = await cursor(client, s, true);
    if (head.number < previous.number) return { cursor: previous, caughtUp: false, waiting: true };
    const anchor = previous.number === head.number ? head : await rpc.block(previous.number);
    if (anchor.hash !== previous.hash) throw new Error("Base checkpoint hash mismatch");
    if (previous.number === head.number) return { cursor: previous, caughtUp: true, waiting: false };

    const from = previous.number + 1;
    const to = Math.min(head.number, previous.number + MAX_BLOCKS);
    const end = to === head.number ? head : await rpc.block(to);
    const events = await rpc.logs(from, to);
    const db = eventStore(client);
    const work = workForRange(from, to, events, s);
    for (const [height, group] of work) {
      const header = height === to ? end : await rpc.block(height);
      const block = { number: BigInt(height), timestamp: BigInt(header.timestamp) };
      const context = { db, client: { readContract: (args: ReadContractParameters) => rpc.readAt(height, args) } };
      // The original Ponder block callback runs after every log in the block.
      for (const log of group.logs) {
        if (log.blockHash !== header.hash) throw new Error("Registry log from a different block");
        const event = { args: log.args, block, transaction: { hash: log.transactionHash }, log: { logIndex: log.logIndex } };
        await handler(log.name)({ event, context });
      }
      if (group.tick) await handler("Clock:block")({ event: { block }, context });
    }
    // Revalidate a range that changed application state before committing it.
    if (work.length) {
      if ((await rpc.block(to)).hash !== end.hash) throw new Error("Base range changed during sync");
    }
    await client.query("UPDATE batch_cursor SET number=$1, timestamp=$2, hash=$3 WHERE id=1",
      [end.number, end.timestamp, end.hash]);
    return { cursor: end, caughtUp: end.number === head.number, waiting: false };
  });
}
