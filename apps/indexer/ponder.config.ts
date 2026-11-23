import { tribeRegistryAbi } from "@ticker-tribes/shared";
import { createConfig } from "ponder";

/**
 * Indexes the TribeRegistry and runs a clock for the daily snapshot and the Weekend War.
 *
 * It does not index the stock tokens' transfers: NVDAc alone moves about 240,000 times a day. Balances are read
 * with balanceOf for enlisted wallets only, at each snapshot (src/lib/valuation.ts).
 *
 * Environment:
 *   RPC_URL               Base mainnet RPC (defaults to publicnode; mainnet.base.org refuses eth_getLogs).
 *                         Use an archive RPC if the indexer may fall behind or backfill past snapshots.
 *   DATABASE_URL          Postgres connection string; without it Ponder uses PGlite in .ponder/
 *   REGISTRY_ADDRESS      deployed TribeRegistry (unset: the zero address, so nothing is indexed)
 *   REGISTRY_START_BLOCK  block the registry was deployed at; indexing and the clock start here
 *   CLOCK_INTERVAL_BLOCKS blocks between clock ticks (default 3000: 10 minutes at Base's 0.2-second blocks)
 */
const registryAddress = (process.env.REGISTRY_ADDRESS ?? "0x0000000000000000000000000000000000000000") as `0x${string}`;
const registryStartBlock = process.env.REGISTRY_START_BLOCK ? Number(process.env.REGISTRY_START_BLOCK) : "latest";

/**
 * Base makes a block every 0.2 seconds (measured 2026-11-23: 1,000 blocks in 200 s), so 3,000 blocks is about 10
 * minutes. The jobs themselves run on block time, not block counts, so a change in block rate only changes how soon
 * after its time a job runs.
 */
export const CLOCK_INTERVAL_BLOCKS = 3_000;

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
    TribeRegistry: {
      chain: "base",
      abi: tribeRegistryAbi,
      address: registryAddress,
      startBlock: registryStartBlock,
    },
  },
  blocks: {
    /** Clock for the daily snapshot and the Weekend War (src/clock.ts). */
    Clock: {
      chain: "base",
      startBlock: registryStartBlock,
      interval: Number(process.env.CLOCK_INTERVAL_BLOCKS ?? CLOCK_INTERVAL_BLOCKS),
    },
  },
});
