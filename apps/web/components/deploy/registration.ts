import {
  CHAINLINK_FEED_DECIMALS,
  EXPANSION_STOCKS,
  chainlinkAbi,
  tribeRegistryAbi,
  type StockToken,
} from "@ticker-tribes/shared";
import { createPublicClient, erc20Abi, http, isAddressEqual, parseAbi, stringToHex, type Address, type Hex } from "viem";
import { base } from "viem/chains";

import deployment from "../../../../deployments.base.json";

export const registry = deployment.registry as Address;
const contract = { address: registry, abi: tribeRegistryAbi } as const;
export const client = createPublicClient({
  chain: base,
  transport: http(process.env.NEXT_PUBLIC_DEPLOY_RPC_URL ?? "https://base-rpc.publicnode.com", { batch: true }),
});

const tickerBytes = (stock: StockToken) => stringToHex(stock.ticker, { size: 8 });

type Tribe = { id: number; token: Address; feed: Address; ticker: Hex; open: boolean };
type Evidence = {
  symbol: string; decimals: number; feedDecimals: number; feedName: string;
  answer: bigint; updatedAt: bigint; now: bigint; maxAge: bigint;
};

export type Registration =
  | { state: "registered"; id: number; open: boolean }
  | { state: "blocked"; reason: string }
  | { state: "ready" };

export function registrationState(
  stock: StockToken, id: number, tribes: Tribe[], proof: Evidence,
): Registration {
  const sameToken = tribes.find(t => isAddressEqual(t.token, stock.address));
  if ((sameToken?.id ?? 0) !== id)
    return { state: "blocked", reason: "Registry lookups disagree. Refresh the checks." };
  if (tribes.some(t => t.ticker === tickerBytes(stock) && t.id !== id))
    return { state: "blocked", reason: "This ticker is registered to a different token." };
  if (sameToken) {
    if (sameToken.ticker !== tickerBytes(stock) || !isAddressEqual(sameToken.feed, stock.chainlinkFeed))
      return { state: "blocked", reason: "Already registered with a different ticker or price feed." };
    return { state: "registered", id: sameToken.id, open: sameToken.open };
  }
  if (proof.symbol !== stock.symbol || proof.decimals !== 8)
    return { state: "blocked", reason: "Stock symbol or decimals differ from the expected token." };
  const feed = `Coinbase ${stock.ticker}`;
  if (proof.feedDecimals !== CHAINLINK_FEED_DECIMALS || (proof.feedName !== feed && proof.feedName !== feed + " / USD"))
    return { state: "blocked", reason: "Price feed description or decimals differ from the expected feed." };
  if (proof.answer <= 0n || proof.updatedAt <= 0n || proof.updatedAt > proof.now || proof.now - proof.updatedAt > proof.maxAge)
    return { state: "blocked", reason: "The latest price is invalid or stale. Wait for a fresh update." };
  return { state: "ready" };
}

/** One block for both lookups. addTribe prevents duplicate tokens but permits ticker collisions. */
export async function readRegistrations() {
  const configured = process.env.NEXT_PUBLIC_REGISTRY_ADDRESS;
  if (configured && configured.toLowerCase() !== registry.toLowerCase())
    throw new Error("The configured registry differs from deployments.base.json. Check the deployment before continuing.");
  const [chain, block] = await Promise.all([client.getChainId(), client.getBlock()]);
  if (chain !== base.id || chain !== deployment.chainId) throw new Error("The RPC must point to Base mainnet.");
  const blockNumber = block.number;
  const [owner, count, maxAge] = await Promise.all([
    client.readContract({ ...contract, blockNumber, functionName: "owner" }),
    client.readContract({ ...contract, blockNumber, functionName: "tribeCount" }),
    client.readContract({ ...contract, blockNumber, functionName: "maxPriceAge" }),
  ]);
  const tribes = await Promise.all(Array.from({ length: count }, async (_, index) => {
    const id = index + 1;
    return { id, ...await client.readContract({ ...contract, blockNumber, functionName: "tribe", args: [id] }) };
  }));
  const rows = await Promise.all(EXPANSION_STOCKS.map(async stock => {
    const token = { address: stock.address, abi: erc20Abi, blockNumber };
    const feed = { address: stock.chainlinkFeed, abi: chainlinkAbi, blockNumber };
    const [id, symbol, decimals, feedDecimals, feedName, round] = await Promise.all([
      client.readContract({ ...contract, blockNumber, functionName: "tribeOfToken", args: [stock.address] }),
      client.readContract({ ...token, functionName: "symbol" }),
      client.readContract({ ...token, functionName: "decimals" }),
      client.readContract({ ...feed, functionName: "decimals" }),
      client.readContract({ ...feed, abi: parseAbi(["function description() view returns (string)"]), functionName: "description" }),
      client.readContract({ ...feed, functionName: "latestRoundData" }),
    ]);
    const status = registrationState(stock, id, tribes, {
      symbol, decimals, feedDecimals, feedName, answer: round[1], updatedAt: round[3], now: block.timestamp, maxAge,
    });
    return { stock, status };
  }));
  return { blockNumber, owner, count, rows };
}

export type RegistrySnapshot = Awaited<ReturnType<typeof readRegistrations>>;

/** Accept only a ticker selected from the fixed expansion list. Never accept arbitrary calldata or addresses. */
export function registrationCall(snapshot: RegistrySnapshot, account: Address, ticker: string) {
  if (!isAddressEqual(snapshot.owner, account)) throw new Error("Connect the registry owner wallet.");
  const stock = EXPANSION_STOCKS.find(t => t.ticker === ticker);
  const row = snapshot.rows.find(r => r.stock.ticker === ticker);
  if (!stock || row?.status.state !== "ready") throw new Error(`${ticker} cannot be added. Refresh the registry checks.`);
  return { ...contract, account, functionName: "addTribe", args: [tickerBytes(stock), stock.address, stock.chainlinkFeed] } as const;
}
