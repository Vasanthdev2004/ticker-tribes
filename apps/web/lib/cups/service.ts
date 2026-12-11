import { isAddress, type Address, type Hex } from "viem";
import { checkStockAt, cupClient, CUP_PUBLIC_RPC, holdingAt, scoreCup } from "./chain";
import { checkInMessage, countSides, isCupSide, type CupRules, type CupSide, type CupState } from "./rules";
import { addEntry, ensureRoster, readRoster, saveResult, sealRoster } from "./store";

class CheckInError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function checkInInput(input: unknown) {
  const entry = input as { wallet?: unknown; side?: unknown; signature?: unknown } | null;
  if (!entry || typeof entry.wallet !== "string" || !isAddress(entry.wallet, { strict: false }) ||
      !isCupSide(entry.side) || typeof entry.signature !== "string" ||
      !/^0x(?:[a-f0-9]{2}){1,4096}$/i.test(entry.signature)) {
    throw new CheckInError(400, "Send a valid Base wallet, team and signature.");
  }
  return { wallet: entry.wallet.toLowerCase() as Address, side: entry.side, signature: entry.signature.toLowerCase() as Hex };
}

const client = () => cupClient(process.env.CUP_BASE_RPC_URL || CUP_PUBLIC_RPC);

export async function getCupState(rules: CupRules): Promise<CupState> {
  let roster = await readRoster(rules);
  if (!roster) {
    await ensureRoster(rules);
    roster = await readRoster(rules);
  }
  const checkedIn = countSides(roster?.entries ?? []);
  if (roster?.result) return { phase: "final", checkedIn, result: roster.result };

  const rpc = client();
  const head = Number(await rpc.getBlockNumber({ cacheTime: 0 }));
  if (head < rules.opensAtBlock) return { phase: "scheduled", checkedIn, head };
  if (head < rules.closesAtBlock && !roster?.sealed) return { phase: "open", checkedIn, head };

  const finalized = await rpc.getBlock({ blockTag: "finalized" });
  if (finalized.number < BigInt(rules.closesAtBlock)) return { phase: "settling", checkedIn, head };

  const sealed = await sealRoster(rules);
  const result = sealed.result ?? await saveResult(rules, await scoreCup(rpc, rules, sealed.entries));
  return { phase: "final", checkedIn: countSides(sealed.entries), result };
}

export async function checkIn(rules: CupRules, input: ReturnType<typeof checkInInput>): Promise<CupSide> {
  const { wallet, side, signature } = input;
  const roster = await readRoster(rules);
  const prior = roster?.entries.find((entry) => entry.wallet === wallet);
  if (prior?.signature === signature && prior.side === side) return side;
  if (roster?.sealed) throw new CheckInError(409, "This Cup has closed.");
  if ((roster?.entries.length ?? 0) >= rules.capacity) throw new CheckInError(409, "This Cup is full.");

  const rpc = client();
  const [block, chainId] = await Promise.all([rpc.getBlock(), rpc.getChainId()]);
  if (chainId !== rules.chainId || !block.hash) throw new Error("Could not read the Base head");
  if (block.number < rules.opensAtBlock) throw new CheckInError(409, "This Cup has not opened.");
  if (block.number >= rules.closesAtBlock) throw new CheckInError(409, "This Cup has closed.");

  const valid = await rpc.verifyMessage({
    address: wallet, message: checkInMessage(rules, wallet, side), signature, blockNumber: block.number,
  });
  if (!valid) throw new CheckInError(400, "This signature doesn't match the wallet and team.");
  if (prior) throw new CheckInError(409, "This wallet has already checked in for a team.");

  await checkStockAt(rpc, rules, block.number, block.timestamp);
  const [, value] = await holdingAt(rpc, rules, wallet, block.number);
  if (value < BigInt(rules.minUsdMicros)) {
    throw new CheckInError(422, "Your wallet needs at least $1 of " + rules.symbol + " to check in.");
  }
  if (await rpc.getBlockNumber({ cacheTime: 0 }) >= BigInt(rules.closesAtBlock)) {
    throw new CheckInError(409, "The Cup closed while your check-in was being checked.");
  }
  const updated = await addEntry(rules, {
    ...input, admittedAtBlock: Number(block.number), admittedAtHash: block.hash,
  });
  const saved = updated?.entries.find((entry) => entry.wallet === wallet);
  if (saved?.side === side) return side;
  if (saved) throw new CheckInError(409, "This wallet has already checked in for a team.");
  if (updated?.sealed) throw new CheckInError(409, "This Cup has closed.");
  if ((updated?.entries.length ?? 0) >= rules.capacity) throw new CheckInError(409, "This Cup is full.");
  throw new Error("The check-in could not be saved");
}

export function cupApiError(error: unknown) {
  if (error instanceof CheckInError) return { status: error.status, message: error.message };
  console.error("[cups]", error instanceof Error ? error.name : "UnknownError");
  return { status: 503, message: "Cup checks are temporarily unavailable. Try again shortly." };
}
