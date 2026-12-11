import { isAddress, type Address, type Hex } from "viem";
import { checkStockAt, cupClient, CUP_PUBLIC_RPC, holdingAt } from "../cups/chain";
import { secondsPerBlock } from "../cups/service";
import { aaveHoldingAt, checkAaveReserveAt } from "./aave";
import type { ConfiguredDrop } from "./config";
import {
  countLanes, dropCheckInMessage, dropCleared, dropManifestMessage, dropRulesHash, isDropLane,
  type DropLaneKey, type DropRules, type DropState,
} from "./rules";
import { addDropEntry, ensureDrop, readDrop } from "./store";
import { laneStock } from "./verify";

class DropError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function dropCheckInInput(input: unknown) {
  const entry = input as { wallet?: unknown; lane?: unknown; signature?: unknown } | null;
  if (!entry || typeof entry.wallet !== "string" || !isAddress(entry.wallet, { strict: false }) ||
      !isDropLane(entry.lane) || typeof entry.signature !== "string" || !/^0x(?:[a-f0-9]{2}){1,4096}$/i.test(entry.signature)) {
    throw new DropError(400, "Send a valid Base wallet, group and signature.");
  }
  return { wallet: entry.wallet.toLowerCase() as Address, lane: entry.lane, signature: entry.signature.toLowerCase() as Hex };
}

const client = () => cupClient(process.env.CUP_BASE_RPC_URL || CUP_PUBLIC_RPC);
type Rpc = ReturnType<typeof client>;

/** Snapshots already checked against Base in this process, by rules fingerprint, with the block's timestamp. */
const snapshots = new Map<string, bigint>();
const hostChecks = new Map<string, boolean>();

/** The snapshot must be the finalized Base block the rules name. Entries are never accepted against anything else. */
async function snapshotTime(rpc: Rpc, rules: DropRules): Promise<bigint> {
  const key = dropRulesHash(rules);
  const known = snapshots.get(key);
  if (known !== undefined) return known;
  const [block, finalized, chainId] = await Promise.all([
    rpc.getBlock({ blockNumber: BigInt(rules.snapshotBlock) }), rpc.getBlock({ blockTag: "finalized" }), rpc.getChainId(),
  ]);
  if (chainId !== rules.chainId) throw new Error("Not Base");
  if (finalized.number < block.number) throw new DropError(409, "This Drop's snapshot block is not finalized on Base yet.");
  if (block.hash?.toLowerCase() !== rules.snapshotHash) throw new DropError(409, "This Drop's snapshot block does not match Base. It cannot accept entries.");
  snapshots.set(key, block.timestamp);
  return block.timestamp;
}

async function hostSigned(rpc: Rpc, drop: ConfiguredDrop): Promise<boolean | null> {
  const { rules, hostSignature } = drop;
  if (!rules.host.wallet || !hostSignature) return null;
  const key = dropRulesHash(rules) + hostSignature;
  const known = hostChecks.get(key);
  if (known !== undefined) return known;
  const ok = await rpc.verifyMessage({ address: rules.host.wallet, message: dropManifestMessage(rules), signature: hostSignature });
  hostChecks.set(key, ok);
  return ok;
}

export async function getDropState(drop: ConfiguredDrop): Promise<DropState> {
  const { rules } = drop;
  let row = await readDrop(rules);
  if (!row) {
    await ensureDrop(rules);
    row = await readDrop(rules);
  }
  const entries = row?.entries ?? [];
  const counts = countLanes(entries);
  const rpc = client();
  const [head, signed] = await Promise.all([rpc.getBlock(), hostSigned(rpc, drop), snapshotTime(rpc, rules)]);
  const cleared = dropCleared(rules, counts);
  return {
    rules, rulesHash: dropRulesHash(rules), hostSignature: drop.hostSignature, entries,
    phase: cleared ? "released" : head.number >= BigInt(rules.expiresAtBlock) ? "expired" : "open",
    counts, hostSigned: signed,
    head: Number(head.number), headAt: Number(head.timestamp), secondsPerBlock: await secondsPerBlock(rpc, head),
  };
}

export async function checkInDrop(drop: ConfiguredDrop, input: ReturnType<typeof dropCheckInInput>): Promise<DropLaneKey> {
  const { rules } = drop;
  const { wallet, lane, signature } = input;
  const row = await readDrop(rules);
  const prior = row?.entries.find((entry) => entry.wallet === wallet);
  if (prior?.signature === signature && prior.lane === lane) return lane;
  if (prior) throw new DropError(409, "This wallet has already joined a group in this Drop.");
  if ((row?.entries.length ?? 0) >= rules.capacity) throw new DropError(409, "This Drop is full.");

  const rpc = client();
  const [head, timestamp] = await Promise.all([rpc.getBlock(), snapshotTime(rpc, rules)]);
  if (head.number >= BigInt(rules.expiresAtBlock)) throw new DropError(409, "This Drop has expired.");

  const valid = await rpc.verifyMessage({ address: wallet, message: dropCheckInMessage(rules, wallet, lane), signature, blockNumber: head.number });
  if (!valid) throw new DropError(400, "This signature doesn't match the wallet and group.");

  const stock = laneStock(rules, lane);
  const snapshot = BigInt(rules.snapshotBlock);
  await checkStockAt(rpc, stock, snapshot, timestamp);
  const [raw, value] = await holdingAt(rpc, stock, wallet, snapshot);
  let aave: readonly [bigint, bigint] = [0n, 0n];
  if (rules.aave) {
    await checkAaveReserveAt(rpc, rules, lane, snapshot);
    aave = await aaveHoldingAt(rpc, rules, lane, wallet, snapshot);
  }
  if (value + aave[1] < BigInt(rules.minUsdMicros)) {
    throw new DropError(422, "This wallet held less than $1 of " + rules.lanes[lane].symbol + (rules.aave ? ", in the wallet and on Aave together," : "") + " at the snapshot block, so it cannot join this group.");
  }
  const updated = await addDropEntry(rules, {
    wallet, lane, signature, acceptedAt: Math.floor(Date.now() / 1000), acceptedAtBlock: Number(head.number),
    rawBalance: raw.toString(), valueUsdMicros: value.toString(),
    ...(rules.aave ? { aaveRaw: aave[0].toString(), aaveValueUsdMicros: aave[1].toString() } : {}),
  });
  const saved = updated?.entries.find((entry) => entry.wallet === wallet);
  if (saved?.lane === lane) return lane;
  if (saved) throw new DropError(409, "This wallet has already joined a group in this Drop.");
  if ((updated?.entries.length ?? 0) >= rules.capacity) throw new DropError(409, "This Drop is full.");
  throw new Error("The entry could not be saved");
}

export function dropApiError(error: unknown) {
  if (error instanceof DropError) return { status: error.status, message: error.message };
  console.error("[drops]", error instanceof Error ? error.name : "UnknownError");
  return { status: 503, message: "Drop checks are temporarily unavailable. Try again shortly." };
}
