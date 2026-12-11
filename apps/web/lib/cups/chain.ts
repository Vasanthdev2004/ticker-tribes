import { chainlinkAbi, tribeRegistryAbi } from "@ticker-tribes/shared";
import { createPublicClient, hexToString, http, type Address } from "viem";
import { base } from "viem/chains";
import { countSides, cupRulesHash, type CupEntry, type CupPoint, type CupResult, type CupRules } from "./rules";

export const CUP_PUBLIC_RPC = "https://base-rpc.publicnode.com";

export function cupClient(url: string) {
  return createPublicClient({ chain: base, transport: http(url, { timeout: 8000, retryCount: 0 }) });
}

export type CupClient = ReturnType<typeof cupClient>;
/** The part of a Cup's rules that names one stock in the registry; Drops (lib/drops) reuse these reads per group. */
export type StockRef = Pick<CupRules, "registry" | "tribeId" | "token" | "feed" | "ticker">;

export async function checkStockAt(client: CupClient, rules: StockRef, blockNumber: bigint, timestamp: bigint) {
  const [tribe, maxAge, round] = await Promise.all([
    client.readContract({ address: rules.registry, abi: tribeRegistryAbi, functionName: "tribe", args: [rules.tribeId], blockNumber }),
    client.readContract({ address: rules.registry, abi: tribeRegistryAbi, functionName: "maxPriceAge", blockNumber }),
    client.readContract({ address: rules.feed, abi: chainlinkAbi, functionName: "latestRoundData", blockNumber }),
  ]);
  if (tribe.token.toLowerCase() !== rules.token || tribe.feed.toLowerCase() !== rules.feed ||
      hexToString(tribe.ticker, { size: 8 }).replace(/\0+$/, "") !== rules.ticker) {
    throw new Error("The Base registry does not match the Cup stock and feed");
  }
  const [roundId, price, , updatedAt, answeredInRound] = round;
  if (price <= 0n || updatedAt === 0n || updatedAt > timestamp || timestamp - updatedAt > maxAge || answeredInRound < roundId) {
    throw new Error("The stock price feed was unavailable at the snapshot");
  }
}

export function holdingAt(client: CupClient, rules: StockRef, wallet: Address, blockNumber: bigint) {
  return client.readContract({
    address: rules.registry, abi: tribeRegistryAbi, functionName: "holdingOf",
    args: [wallet, rules.tribeId], blockNumber,
  });
}

export async function scoreCup(client: CupClient, rules: CupRules, entries: CupEntry[]): Promise<CupResult> {
  const blockNumber = BigInt(rules.closesAtBlock);
  const [finalized, block, chainId] = await Promise.all([
    client.getBlock({ blockTag: "finalized" }),
    client.getBlock({ blockNumber }),
    client.getChainId(),
  ]);
  if (chainId !== rules.chainId || finalized.number < blockNumber || !block.hash) {
    throw new Error("The closing block is not finalized on Base");
  }
  // This must run even if every wallet has zero tokens (holdingOf skips the feed in that case).
  await checkStockAt(client, rules, blockNumber, block.timestamp);
  const roster = [...entries].sort((a, b) => a.wallet.localeCompare(b.wallet));
  const points: CupPoint[] = [];
  for (let i = 0; i < roster.length; i += 8) {
    const batch = await Promise.all(roster.slice(i, i + 8).map(async (entry): Promise<CupPoint> => {
      const [rawBalance, valueUsdMicros] = await holdingAt(client, rules, entry.wallet, blockNumber);
      return {
        ...entry, rawBalance: rawBalance.toString(), valueUsdMicros: valueUsdMicros.toString(),
        point: valueUsdMicros >= BigInt(rules.minUsdMicros) ? 1 : 0,
      };
    }));
    points.push(...batch);
  }
  return {
    rulesHash: cupRulesHash(rules), blockHash: block.hash, blockTimestamp: Number(block.timestamp),
    counts: countSides(points.filter(({ point }) => point === 1)), points,
  };
}
