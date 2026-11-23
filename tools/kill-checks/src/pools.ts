// Read-only check of the Weekend War price pools (packages/shared/src/pools.ts) against Base mainnet.
//   pnpm --filter kill-checks pools
// For each stock: token0 is USDC, token1 is the stock, the pool comes from the expected factory and the factory
// returns it for (USDC, stock, tickSpacing), and a 30-minute TWAP can be read. Prints the TWAP price.
import {
  STOCK_TOKENS,
  USDC_BASE,
  WAR_POOL_FACTORY,
  WAR_PRICE_POOLS,
  clFactoryAbi,
  clPoolAbi,
} from "@ticker-tribes/shared";
import { createPublicClient, http } from "viem";
import { base } from "viem/chains";

const client = createPublicClient({ chain: base, transport: http(process.env.RPC_URL ?? "https://base-rpc.publicnode.com") });
const eq = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

let failed = 0;
for (const p of WAR_PRICE_POOLS) {
  const token = STOCK_TOKENS.find((t) => t.ticker === p.ticker);
  const problems: string[] = [];
  try {
    if (!token) throw new Error(`unknown ticker ${p.ticker}`);
    const [t0, t1, spacing, factory, obs] = await Promise.all([
      client.readContract({ abi: clPoolAbi, address: p.pool, functionName: "token0" }),
      client.readContract({ abi: clPoolAbi, address: p.pool, functionName: "token1" }),
      client.readContract({ abi: clPoolAbi, address: p.pool, functionName: "tickSpacing" }),
      client.readContract({ abi: clPoolAbi, address: p.pool, functionName: "factory" }),
      client.readContract({ abi: clPoolAbi, address: p.pool, functionName: "observe", args: [[1800, 0]] }),
    ]);
    const registered = await client.readContract({
      abi: clFactoryAbi,
      address: WAR_POOL_FACTORY,
      functionName: "getPool",
      args: [USDC_BASE, token.address as `0x${string}`, spacing],
    });
    if (!eq(t0, USDC_BASE)) problems.push(`token0 ${t0} is not USDC`);
    if (!eq(t1, token.address)) problems.push(`token1 ${t1} is not ${p.ticker}`);
    if (!p.stockIsToken1) problems.push("stockIsToken1 should be true");
    if (!eq(factory, WAR_POOL_FACTORY)) problems.push(`factory ${factory}`);
    if (!eq(registered, p.pool)) problems.push(`factory.getPool returned ${registered}`);
    const [c0, c1] = obs[0];
    const tick = Number((c1! - c0!) / 1800n);
    // Raw price: USDC (6 decimals) per raw stock unit (8 decimals); not adjusted for the UI multiplier.
    const rawPrice = 100 / 1.0001 ** tick;
    console.log(`${problems.length ? "FAIL" : "ok  "} ${p.ticker.padEnd(5)} ${p.pool} twapTick=${tick} rawPrice=$${rawPrice.toFixed(2)}`);
  } catch (e) {
    problems.push(String(e).split("\n")[0]!);
  }
  if (problems.length) {
    failed++;
    for (const x of problems) console.log(`     ${x}`);
  }
}
process.exit(failed ? 1 : 0);
