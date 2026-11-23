// Kill check 1 by simulation: what does a small buy of each stock cost through the Aerodrome pool?
//   pnpm --filter kill-checks buy [usd]
// Read-only. It eth_calls the swap router from a made-up wallet whose USDC balance and allowance exist only in
// the call's state override, so nothing is sent and no funds are needed. For each stock it prints the shares
// received for the USDC spent, the price paid against the Chainlink price, and the cost in percent.
import {
  CHAINLINK_FEED_DECIMALS,
  STOCK_TOKENS,
  SWAP_ROUTER,
  USDC_BASE,
  WAR_PRICE_POOLS,
  chainlinkAbi,
  clPoolAbi,
  swapRouterAbi,
  uiMultiplierAbi,
} from "@ticker-tribes/shared";
import { createPublicClient, encodeAbiParameters, encodeFunctionData, http, keccak256, numberToHex, parseAbi } from "viem";
import { base } from "viem/chains";

const usd = Number(process.argv[2] ?? 5);
const amountIn = BigInt(Math.round(usd * 1e6));
const client = createPublicClient({ chain: base, transport: http(process.env.RPC_URL ?? "https://base-rpc.publicnode.com") });

// A wallet nobody controls; its USDC exists only inside each eth_call.
const BUYER = "0x00000000000000000000000000000000000B0b01" as const;
// USDC on Base (FiatToken): balances at slot 9, allowances at slot 10.
const slot = (key: `0x${string}`, index: bigint | `0x${string}`) =>
  keccak256(encodeAbiParameters([{ type: "address" }, { type: typeof index === "bigint" ? "uint256" : "bytes32" }], [key, index as never]));
const balanceSlot = slot(BUYER, 9n);
const allowanceSlot = slot(SWAP_ROUTER, slot(BUYER, 10n));
const stateOverride = [
  {
    address: USDC_BASE as `0x${string}`,
    stateDiff: [
      { slot: balanceSlot, value: numberToHex(amountIn, { size: 32 }) },
      { slot: allowanceSlot, value: numberToHex(amountIn, { size: 32 }) },
    ],
  },
];

// Confirm the override really is what USDC reads, so a wrong slot cannot pass as a result.
const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)", "function allowance(address,address) view returns (uint256)"]);
const seen = await client.readContract({ abi: erc20, address: USDC_BASE as `0x${string}`, functionName: "balanceOf", args: [BUYER], stateOverride });
if (seen !== amountIn) throw new Error(`USDC balance override did not take (read ${seen}); the storage slots have changed`);

let failed = 0;
const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
console.log(`Simulated buy of $${usd} of each stock through ${SWAP_ROUTER} (read-only)\n`);
for (const token of STOCK_TOKENS) {
  const pool = WAR_PRICE_POOLS.find((p) => p.ticker === token.ticker)!;
  try {
    const [tickSpacing, multiplier, round] = await Promise.all([
      client.readContract({ abi: clPoolAbi, address: pool.pool, functionName: "tickSpacing" }),
      client.readContract({ abi: uiMultiplierAbi, address: token.address as `0x${string}`, functionName: "uiMultiplier" }),
      client.readContract({ abi: chainlinkAbi, address: token.chainlinkFeed as `0x${string}`, functionName: "latestRoundData" }),
    ]);
    const { data } = await client.call({
      account: BUYER,
      to: SWAP_ROUTER,
      data: encodeFunctionData({
        abi: swapRouterAbi,
        functionName: "exactInputSingle",
        args: [
          { tokenIn: USDC_BASE as `0x${string}`, tokenOut: token.address as `0x${string}`, tickSpacing, recipient: BUYER, deadline, amountIn, amountOutMinimum: 0n, sqrtPriceLimitX96: 0n },
        ],
      }),
      stateOverride,
    });
    const rawOut = BigInt(data ?? "0x0");
    if (rawOut === 0n) throw new Error("the swap returned nothing");
    // The feed prices one raw token, so worth = raw x feed. A wallet shows raw x multiplier shares, each worth
    // feed / multiplier (SNDK: 8 shares per raw token after its split).
    const raw = Number(rawOut) / 1e8;
    const m = Number(multiplier) / 1e18;
    const feed = Number(round[1]) / 10 ** CHAINLINK_FEED_DECIMALS;
    const worth = raw * feed;
    const cost = ((usd - worth) / usd) * 100;
    console.log(
      `ok   ${token.ticker.padEnd(5)} ${(raw * m).toFixed(6)} shares  paid $${(usd / (raw * m)).toFixed(2)} a share  feed $${(feed / m).toFixed(2)} a share  worth $${worth.toFixed(4)}  cost ${cost.toFixed(2)}%`,
    );
  } catch (e) {
    failed++;
    console.log(`FAIL ${token.ticker.padEnd(5)} ${String(e).split("\n")[0]}`);
  }
}
process.exit(failed ? 1 : 0);
