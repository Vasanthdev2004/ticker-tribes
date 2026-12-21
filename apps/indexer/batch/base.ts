import { tribeRegistryAbi } from "@ticker-tribes/shared";
import { createPublicClient, decodeEventLog, http, type Hex, type ReadContractParameters } from "viem";
import type { Header } from "./bootstrap";
import type { Settings } from "./settings";

export type RegistryEvent = {
  name: string; args: unknown; blockNumber: number; blockHash: Hex; logIndex: number; transactionHash: Hex;
};
export interface Chain {
  head(): Promise<Header>;
  block(number: number): Promise<Header>;
  logs(from: number, to: number): Promise<RegistryEvent[]>;
  readAt(number: number, args: ReadContractParameters): Promise<unknown>;
}

export function baseRpc(settings: Settings) {
  const rpc = createPublicClient({
    transport: http(settings.rpc, { timeout: 10_000, retryCount: 1, batch: { batchSize: 10 } }),
    cacheTime: 0,
  });
  async function header(number?: number): Promise<Header> {
    const block = await rpc.getBlock(number === undefined
      ? { blockTag: settings.tag }
      : { blockNumber: BigInt(number) });
    if (!block?.hash || block.number == null || (number != null && Number(block.number) !== number)) {
      throw new Error("Unexpected RPC block");
    }
    return { number: Number(block.number), timestamp: Number(block.timestamp), hash: block.hash };
  }
  return {
    async check() {
      if (await rpc.getChainId() !== 8453) throw new Error("Expected Base chain 8453");
    },
    head: () => header(),
    block: header,
    async logs(from: number, to: number): Promise<RegistryEvent[]> {
      const raw = await rpc.getLogs({ address: settings.registry, fromBlock: BigInt(from), toBlock: BigInt(to) });
      const events: RegistryEvent[] = [];
      for (const log of raw) {
        if (log.removed || log.blockNumber == null || !log.blockHash || !log.transactionHash ||
            log.logIndex == null || log.address.toLowerCase() !== settings.registry.toLowerCase()) {
          throw new Error("Invalid or removed registry log");
        }
        // Decode strictly. A malformed indexed event must never be skipped by advancing the cursor.
        const { eventName, args } = decodeEventLog({ abi: tribeRegistryAbi, data: log.data, topics: log.topics });
        if (eventName === "OwnershipTransferred" || eventName === "OwnershipTransferStarted") continue;
        events.push({
          name: "TribeRegistry:" + eventName, args, blockNumber: Number(log.blockNumber),
          blockHash: log.blockHash, logIndex: log.logIndex, transactionHash: log.transactionHash,
        });
      }
      return events;
    },
    async readAt(number: number, args: ReadContractParameters) {
      return rpc.readContract({ ...args, blockNumber: BigInt(number) });
    },
  } satisfies Chain & { check(): Promise<void> };
}
