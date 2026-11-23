/**
 * Buy-and-enlist: the maths and the exact calls. Used by the web app (wallet batch or one transaction at a time)
 * and by `pnpm --filter kill-checks enlist`, which simulates the same calls against real Base.
 *
 * The buy is USDC -> the army's stock through its Aerodrome pool (pools.ts). The stock lands in the buyer's own
 * wallet; nothing is held by Ticker Tribes.
 */
import { SWAP_ROUTER, USDC_BASE, swapRouterAbi } from "./pools";
import { tribeRegistryAbi } from "./tribeRegistryAbi";

type Address = `0x${string}`;

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as const;
export const USDC_DECIMALS = 6;
/** Default slippage allowance on the buy: 1%. */
export const DEFAULT_SLIPPAGE_BPS = 100;
/** Buy amounts offered, in dollars. */
export const BUY_AMOUNTS_USD = [5, 10, 25] as const;

export const erc20Abi = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ name: "", type: "uint256" }] },
  {
    type: "function",
    name: "allowance",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
] as const;

/** The pool reads the quote needs: the current price and the fee. */
export const poolQuoteAbi = [
  {
    type: "function",
    name: "slot0",
    stateMutability: "view",
    inputs: [],
    outputs: [
      { name: "sqrtPriceX96", type: "uint160" },
      { name: "tick", type: "int24" },
      { name: "observationIndex", type: "uint16" },
      { name: "observationCardinality", type: "uint16" },
      { name: "observationCardinalityNext", type: "uint16" },
      { name: "unlocked", type: "bool" },
    ],
  },
  { type: "function", name: "fee", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "uint24" }] },
  { type: "function", name: "tickSpacing", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "int24" }] },
] as const;

const Q192 = 2n ** 192n;
const PIPS = 1_000_000n;

/** Dollars to USDC units. */
export const usdcUnits = (usd: number): bigint => BigInt(Math.round(usd * 10 ** USDC_DECIMALS));

/**
 * Raw stock tokens expected for `usdcIn` at the pool's current price, after the pool fee (in pips: 700 = 0.07%).
 * A pool prices token1 in token0 as (sqrtPriceX96 / 2^96)^2 in raw units. It ignores price impact, which is far
 * below the slippage allowance for these amounts ($5 to $25 against pools holding $400k or more).
 */
export function quoteRawOut(usdcIn: bigint, sqrtPriceX96: bigint, feePips: number, stockIsToken1: boolean): bigint {
  if (usdcIn <= 0n || sqrtPriceX96 <= 0n) return 0n;
  const afterFee = (usdcIn * (PIPS - BigInt(feePips))) / PIPS;
  const priceX192 = sqrtPriceX96 * sqrtPriceX96;
  return stockIsToken1 ? (afterFee * priceX192) / Q192 : (afterFee * Q192) / priceX192;
}

/** The least to accept: `amount` less `bps` basis points, rounded down. */
export function withSlippage(amount: bigint, bps: number = DEFAULT_SLIPPAGE_BPS): bigint {
  return (amount * BigInt(10_000 - bps)) / 10_000n;
}

/** A recruiter's address from a `?ref=` value, or the zero address: never the buyer, never malformed. */
export function referrerFrom(ref: string | null | undefined, account: string): Address {
  if (!ref || !/^0x[0-9a-fA-F]{40}$/.test(ref)) return ZERO_ADDRESS;
  if (ref.toLowerCase() === account.toLowerCase()) return ZERO_ADDRESS;
  return ref as Address;
}

export interface EnlistPlan {
  registry: Address;
  account: Address;
  tribeId: number;
  referrer: Address;
  /** Leave out to enlist with the stock already held. */
  buy?: {
    token: Address;
    tickSpacing: number;
    usdcIn: bigint;
    minRawOut: bigint;
    /** Unix seconds after which the swap reverts. */
    deadline: bigint;
  };
  /** False when the wallet is already in this army and is only buying more. */
  enlist: boolean;
}

export type EnlistStep = "approve" | "swap" | "enlist";

/**
 * The calls, in order: approve exactly `usdcIn` (never more) to the router, swap to the buyer's own wallet,
 * then enlist. Each is a `{ address, abi, functionName, args }` contract call for viem or wagmi.
 */
export function enlistCalls(p: EnlistPlan) {
  const calls = [];
  if (p.buy) {
    calls.push({ step: "approve" as const, address: USDC_BASE as Address, abi: erc20Abi, functionName: "approve" as const, args: [SWAP_ROUTER as Address, p.buy.usdcIn] as const });
    calls.push({
      step: "swap" as const,
      address: SWAP_ROUTER as Address,
      abi: swapRouterAbi,
      functionName: "exactInputSingle" as const,
      args: [
        {
          tokenIn: USDC_BASE as Address,
          tokenOut: p.buy.token,
          tickSpacing: p.buy.tickSpacing,
          recipient: p.account,
          deadline: p.buy.deadline,
          amountIn: p.buy.usdcIn,
          amountOutMinimum: p.buy.minRawOut,
          sqrtPriceLimitX96: 0n,
        },
      ] as const,
    });
  }
  if (p.enlist) {
    calls.push({ step: "enlist" as const, address: p.registry, abi: tribeRegistryAbi, functionName: "enlist" as const, args: [p.tribeId, p.referrer] as const });
  }
  return calls;
}
