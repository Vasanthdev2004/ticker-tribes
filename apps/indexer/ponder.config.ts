import { STOCK_TOKENS } from "@ticker-tribes/shared";
import { createConfig } from "ponder";
import { erc20Abi } from "viem";

/**
 * Indexes Transfer logs of the ten Coinbase tokenized stocks (B20 precompiles) on Base.
 *
 * Environment:
 *   RPC_URL       Base mainnet RPC (defaults to publicnode; mainnet.base.org refuses eth_getLogs)
 *   START_BLOCK   first block to index (needed for a full holder history)
 *   DATABASE_URL  Postgres connection string; without it Ponder uses PGlite in .ponder/
 *
 * B20 tokens emit standard ERC-20 Transfer events (confirmed by kill check 3, docs/kill-checks-2026-11-23.md).
 */
const startBlock = Number(process.env.START_BLOCK ?? 0);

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
  },
});
