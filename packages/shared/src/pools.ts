/**
 * Onchain price sources for the Weekend War. Chainlink stock feeds do not move on weekends, so the weekend price
 * move comes from each stock's deepest USDC pool: Aerodrome concentrated-liquidity (Slipstream) pools with
 * Uniswap-v3-style `observe()` for time-weighted average ticks.
 *
 * Chosen 2026-11-23 by USD liquidity (DexScreener), then checked on chain: token0 is USDC, token1 is the stock,
 * the factory is 0x9cb2…7a76 and `factory.getPool(USDC, stock, tickSpacing)` returns the pool, and `observe` works
 * with 1801 observation slots. Re-check before each war: `pnpm --filter kill-checks pools`.
 */

export const USDC_BASE = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
export const WAR_POOL_FACTORY = "0x9cb220581b91b0c83223012fe69688b92ad07a76";

export interface WarPricePool {
  ticker: string;
  pool: `0x${string}`;
  /** true: price of the stock in USDC is proportional to 1.0001^-tick. */
  stockIsToken1: boolean;
}

export const WAR_PRICE_POOLS: readonly WarPricePool[] = [
  { ticker: "NVDA", pool: "0xf668e21993f0acd7ab00bb1cfbaed0df28a3c8ec", stockIsToken1: true },
  { ticker: "META", pool: "0xd072410fa13d242e1d53721bcf7af02e3455dc96", stockIsToken1: true },
  { ticker: "AAPL", pool: "0xf5fcb9cdafce67d50afef298f88e709d2b946ba6", stockIsToken1: true },
  { ticker: "GOOGL", pool: "0x16c70f04c3080a127486cdf5a4c33c066bbf47c3", stockIsToken1: true },
  { ticker: "AMZN", pool: "0x532e0f46d1e528507fc9454d5847c231f23bddf6", stockIsToken1: true },
  { ticker: "MSFT", pool: "0x2740c0faab738f6e346e545fde02aef9b1a01ee7", stockIsToken1: true },
  { ticker: "MSTR", pool: "0x66dcd42e6314b287110922ae36cb2a8bdeecc153", stockIsToken1: true },
  { ticker: "SNDK", pool: "0x2836e062a3fe75943a7f4a552e2365b98e414e75", stockIsToken1: true },
  { ticker: "SPCX", pool: "0x880db7dda4407d99508574e680d067d1164b3cfe", stockIsToken1: true },
  { ticker: "TSLA", pool: "0x7a33000372f3f028f074182ccb9d16cbeefbf920", stockIsToken1: true },
  // Verified 2026-12-12 using the factory and 30-minute observations. All three use tick spacing 10.
  { ticker: "ANT", pool: "0x599c4225fe90214795a0be228d20d7680f8ced15", stockIsToken1: true },
  { ticker: "CRCL", pool: "0x294666ad6a415e8c33af801225c04079bb4f1133", stockIsToken1: true },
  { ticker: "INTC", pool: "0x3d384288fa79b51de882b06b617ab7989ccad4f3", stockIsToken1: true },
];

export function warPoolByTicker(ticker: string): WarPricePool | undefined {
  return WAR_PRICE_POOLS.find((p) => p.ticker === ticker);
}

export const clPoolAbi = [
  {
    type: "function",
    name: "observe",
    stateMutability: "view",
    inputs: [{ name: "secondsAgos", type: "uint32[]" }],
    outputs: [
      { name: "tickCumulatives", type: "int56[]" },
      { name: "secondsPerLiquidityCumulativeX128s", type: "uint160[]" },
    ],
  },
  { type: "function", name: "token0", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "address" }] },
  { type: "function", name: "token1", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "address" }] },
  { type: "function", name: "tickSpacing", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "int24" }] },
  { type: "function", name: "factory", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "address" }] },
] as const;

export const clFactoryAbi = [
  {
    type: "function",
    name: "getPool",
    stateMutability: "view",
    inputs: [
      { name: "tokenA", type: "address" },
      { name: "tokenB", type: "address" },
      { name: "tickSpacing", type: "int24" },
    ],
    outputs: [{ name: "", type: "address" }],
  },
] as const;

/**
 * Swap router for the pools above. Found 2026-11-23 from the pools' own swaps and checked on chain:
 * `factory()` is WAR_POOL_FACTORY and `WETH9()` is Base's WETH. `pnpm --filter kill-checks buy` simulates a buy
 * of every stock through it. Its `exactInputSingle` takes the pool's tick spacing, not a fee.
 */
export const SWAP_ROUTER = "0x9ee35bf1bd69a03c6f0393582030fce8bb93d418";

export const swapRouterAbi = [
  {
    type: "function",
    name: "exactInputSingle",
    stateMutability: "payable",
    inputs: [
      {
        name: "params",
        type: "tuple",
        components: [
          { name: "tokenIn", type: "address" },
          { name: "tokenOut", type: "address" },
          { name: "tickSpacing", type: "int24" },
          { name: "recipient", type: "address" },
          { name: "deadline", type: "uint256" },
          { name: "amountIn", type: "uint256" },
          { name: "amountOutMinimum", type: "uint256" },
          { name: "sqrtPriceLimitX96", type: "uint160" },
        ],
      },
    ],
    outputs: [{ name: "amountOut", type: "uint256" }],
  },
] as const;
