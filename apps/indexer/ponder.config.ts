import { STOCK_TOKENS, tribeRegistryAbi } from "@ticker-tribes/shared";
import { createConfig } from "ponder";
import { erc20Abi } from "viem";

/**
 * Indexes Transfer logs of the ten Coinbase tokenized stocks (B20 precompiles) on Base.
 *
 * Environment:
 *   RPC_URL       Base mainnet RPC (defaults to publicnode; mainnet.base.org refuses eth_getLogs)
 *   START_BLOCK   first block to index (needed for a full holder history)
 *   DATABASE_URL  Postgres connection string; without it Ponder uses PGlite in .ponder/
 *   REGISTRY_ADDRESS      deployed TribeRegistry (unset: the zero address, so nothing is indexed for it)
 *   REGISTRY_START_BLOCK  block the registry was deployed at; daily snapshots count from here
 *   SNAPSHOT_INTERVAL_BLOCKS  blocks between snapshots (default one day; the local end-to-end run uses fewer)
 *
 * B20 tokens emit standard ERC-20 Transfer events (confirmed by kill check 3, docs/kill-checks-2026-11-23.md).
 */
const startBlock = Number(process.env.START_BLOCK ?? 0);
const registryAddress = (process.env.REGISTRY_ADDRESS ?? "0x0000000000000000000000000000000000000000") as `0x${string}`;
const registryStartBlock = process.env.REGISTRY_START_BLOCK ? Number(process.env.REGISTRY_START_BLOCK) : "latest";

/** Base makes a block every 2 seconds, so 43,200 blocks is one day. */
export const BLOCKS_PER_DAY = 43_200;

export default createConfig({
  database: process.env.DATABASE_URL
    ? { kind: "postgres", connectionString: process.env.DATABASE_URL }
    : { kind: "pglite", directory: process.env.PGLITE_DIR },
  chains: {
    base: {
      id: 8453,
      rpc: process.env.RPC_URL ?? "https://base-rpc.publicnode.com",
    },
  },
  contracts: {
    StockToken: {
      chain: "base",
      abi: erc20Abi,
      address: STOCK_TOKENS.map((t) => t.address),
      startBlock,
      filter: { event: "Transfer", args: {} },
    },
    TribeRegistry: {
      chain: "base",
      abi: tribeRegistryAbi,
      address: registryAddress,
      startBlock: registryStartBlock,
    },
  },
  blocks: {
    /** Daily snapshot: who is active ($1+ at a fresh price), hold streaks, recruit credit. */
    DailySnapshot: {
      chain: "base",
      startBlock: registryStartBlock,
      interval: Number(process.env.SNAPSHOT_INTERVAL_BLOCKS ?? BLOCKS_PER_DAY),
    },
  },
});
