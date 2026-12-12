// The whole buy-and-enlist flow, simulated against real Base. Read-only (eth_simulateV1): nothing is sent.
//   pnpm --filter kill-checks enlist [usd]        (needs `forge build` in contracts/ first)
// For every stock, inside one simulated block on current Base state:
//   1. a made-up deployer creates TribeRegistry and adds the army
//   2. a made-up buyer, holding USDC only inside the simulation, runs exactly the calls the web app builds
//      (packages/shared/src/enlist.ts): approve, swap through the Aerodrome router, enlist
//   3. the registry is asked whether the buyer is now an active member
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  STOCK_TOKENS,
  USDC_BASE,
  WAR_PRICE_POOLS,
  ZERO_ADDRESS,
  enlistCalls,
  poolQuoteAbi,
  quoteRawOut,
  tribeRegistryAbi,
  usdcUnits,
  withSlippage,
} from "@ticker-tribes/shared";
import { createPublicClient, encodeAbiParameters, encodeDeployData, getContractAddress, http, keccak256, numberToHex, parseEther, stringToHex } from "viem";
import { base } from "viem/chains";

const usd = Number(process.argv[2] ?? 5);
const usdcIn = usdcUnits(usd);
const client = createPublicClient({ chain: base, transport: http(process.env.RPC_URL ?? "https://base-rpc.publicnode.com") });

const here = dirname(fileURLToPath(import.meta.url));
const artifact = JSON.parse(readFileSync(join(here, "..", "..", "..", "contracts", "out", "TribeRegistry.sol", "TribeRegistry.json"), "utf8"));

// Wallets nobody controls. Their funds exist only inside each simulation.
const DEPLOYER = "0x00000000000000000000000000000000000D3910" as const;
const BUYER = "0x00000000000000000000000000000000000B0b01" as const;
const REFERRER = "0x00000000000000000000000000000000000B0b02" as const;

// USDC on Base (FiatToken): balances at slot 9.
const usdcBalanceSlot = keccak256(encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [BUYER, 9n]));
const [deployerNonce] = await Promise.all([client.getTransactionCount({ address: DEPLOYER })]);
const registry = getContractAddress({ from: DEPLOYER, nonce: BigInt(deployerNonce) });

let failed = 0;
console.log(`Simulated buy of $${usd} and enlist, ${STOCK_TOKENS.length} configured stocks (read-only, eth_simulateV1)\n`);
for (const token of STOCK_TOKENS) {
  const pool = WAR_PRICE_POOLS.find((p) => p.ticker === token.ticker)!;
  try {
    const [slot0, fee, tickSpacing] = await Promise.all([
      client.readContract({ abi: poolQuoteAbi, address: pool.pool, functionName: "slot0" }),
      client.readContract({ abi: poolQuoteAbi, address: pool.pool, functionName: "fee" }),
      client.readContract({ abi: poolQuoteAbi, address: pool.pool, functionName: "tickSpacing" }),
    ]);
    const expected = quoteRawOut(usdcIn, slot0[0], fee, pool.stockIsToken1);
    const minRawOut = withSlippage(expected);
    const calls = enlistCalls({
      registry,
      account: BUYER,
      tribeId: 1,
      referrer: ZERO_ADDRESS,
      buy: { token: token.address as `0x${string}`, tickSpacing, usdcIn, minRawOut, deadline: BigInt(Math.floor(Date.now() / 1000) + 600) },
      enlist: true,
    });

    const blocks = await client.simulateBlocks({
        blocks: [
          {
            stateOverrides: [
              { address: DEPLOYER, balance: parseEther("1") },
              { address: BUYER, balance: parseEther("1") },
              { address: USDC_BASE as `0x${string}`, stateDiff: [{ slot: usdcBalanceSlot, value: numberToHex(usdcIn, { size: 32 }) }] },
            ],
            calls: [
              { from: DEPLOYER, data: encodeDeployData({ abi: tribeRegistryAbi, bytecode: artifact.bytecode.object, args: [DEPLOYER] }) },
              {
                from: DEPLOYER,
                to: registry,
                abi: tribeRegistryAbi,
                functionName: "addTribe",
                args: [stringToHex(token.ticker, { size: 8 }), token.address as `0x${string}`, token.chainlinkFeed as `0x${string}`],
              },
              ...calls.map(({ step: _step, address, ...call }) => ({ from: BUYER, to: address, ...call })),
              { from: BUYER, to: registry, abi: tribeRegistryAbi, functionName: "holdingOf", args: [BUYER, 1] },
              { from: BUYER, to: registry, abi: tribeRegistryAbi, functionName: "isActive", args: [BUYER] },
              { from: BUYER, to: registry, abi: tribeRegistryAbi, functionName: "memberOf", args: [BUYER] },
            ] as never,
          },
        ],
    });
    type Result = { status: string; result?: unknown; gasUsed: bigint; error?: { message?: string } };
    const results = (blocks[0] as unknown as { calls: Result[] }).calls;

    const names = ["deploy", "addTribe", ...calls.map((c) => c.step), "holdingOf", "isActive", "memberOf"];
    const bad = results.findIndex((r) => r.status !== "success");
    if (bad >= 0) throw new Error(`${names[bad]} failed: ${String(results[bad]!.error?.message ?? "reverted").split("\n")[0]}`);

    const [raw, value] = results[5]!.result as readonly [bigint, bigint];
    const active = results[6]!.result as boolean;
    const member = results[7]!.result as { tribeId: number };
    const gas = results.slice(2, 5).reduce((a, r) => a + r.gasUsed, 0n);
    if (!active || member.tribeId !== 1) throw new Error(`enlisted but not active (tribe ${member.tribeId}, active ${active})`);
    if (raw < minRawOut) throw new Error(`received ${raw}, less than the minimum ${minRawOut}`);
    const slip = (Number(expected - raw) / Number(expected)) * 100;
    console.log(
      `ok   ${token.ticker.padEnd(5)} quoted ${expected} raw, received ${raw} (${slip.toFixed(3)}% under the quote)  registry value $${(Number(value) / 1e6).toFixed(4)}  active  gas ${gas}`,
    );
  } catch (e) {
    failed++;
    console.log(`FAIL ${token.ticker.padEnd(5)} ${String(e).split("\n")[0]}`);
  }
}
void REFERRER;
process.exit(failed ? 1 : 0);
