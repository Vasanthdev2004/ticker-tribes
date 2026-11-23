import { describe, expect, it } from "vitest";
import { ZERO_ADDRESS, enlistCalls, quoteRawOut, referrerFrom, usdcUnits, withSlippage } from "./enlist";
import { SWAP_ROUTER, USDC_BASE } from "./pools";

const ACCOUNT = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const REGISTRY = "0x5FbDB2315678afecb367f032d93F642f64180aa3";
const NVDA = "0xb20000000000000000000078ee7ce2fe4908108c";

describe("quoteRawOut", () => {
  // The live NVDAc/USDC pool on 2026-11-23: sqrtPriceX96 6.79e28, fee 700 pips, USDC token0, stock token1.
  const sqrtPriceX96 = 67908977257588753165185604524n;

  it("matches the pool's price for $5 (about 0.0367 raw NVDAc)", () => {
    const out = quoteRawOut(usdcUnits(5), sqrtPriceX96, 700, true);
    // price = (6.79e28 / 2^96)^2 = 0.7347 raw stock per raw USDC; 5e6 * 0.9993 * 0.7347 = 3.671e6
    expect(out).toBeGreaterThan(3_660_000n);
    expect(out).toBeLessThan(3_680_000n);
  });

  it("takes the fee off the input", () => {
    const noFee = quoteRawOut(1_000_000n, sqrtPriceX96, 0, true);
    const fee = quoteRawOut(1_000_000n, sqrtPriceX96, 700, true);
    expect(Number(noFee - fee) / Number(noFee)).toBeCloseTo(0.0007, 4);
  });

  it("inverts the price when the stock is token0", () => {
    const one = 2n ** 96n; // price 1
    expect(quoteRawOut(1_000_000n, one * 2n, 0, true)).toBe(4_000_000n);
    expect(quoteRawOut(1_000_000n, one * 2n, 0, false)).toBe(250_000n);
  });

  it("returns 0 for nothing in or no price", () => {
    expect(quoteRawOut(0n, sqrtPriceX96, 700, true)).toBe(0n);
    expect(quoteRawOut(1n, 0n, 700, true)).toBe(0n);
  });
});

describe("withSlippage", () => {
  it("defaults to 1% and rounds down", () => {
    expect(withSlippage(1_000_000n)).toBe(990_000n);
    expect(withSlippage(101n)).toBe(99n);
    expect(withSlippage(1_000n, 50)).toBe(995n);
  });
});

describe("referrerFrom", () => {
  it("accepts another wallet", () => expect(referrerFrom(REGISTRY, ACCOUNT)).toBe(REGISTRY));
  it("ignores self-referral, in any case", () => expect(referrerFrom(ACCOUNT.toLowerCase(), ACCOUNT)).toBe(ZERO_ADDRESS));
  it("ignores junk", () => {
    expect(referrerFrom("bob", ACCOUNT)).toBe(ZERO_ADDRESS);
    expect(referrerFrom(null, ACCOUNT)).toBe(ZERO_ADDRESS);
    expect(referrerFrom("0x123", ACCOUNT)).toBe(ZERO_ADDRESS);
  });
});

describe("enlistCalls", () => {
  const buy = { token: NVDA, tickSpacing: 10, usdcIn: usdcUnits(5), minRawOut: 3_600_000n, deadline: 2_000_000_000n } as const;
  const base = { registry: REGISTRY, account: ACCOUNT, tribeId: 1, referrer: ZERO_ADDRESS } as const;

  it("approves exactly the amount, swaps to the buyer, then enlists", () => {
    const calls = enlistCalls({ ...base, buy, enlist: true });
    expect(calls.map((c) => c.step)).toEqual(["approve", "swap", "enlist"]);
    expect(calls[0]).toMatchObject({ address: USDC_BASE, functionName: "approve", args: [SWAP_ROUTER, 5_000_000n] });
    const swap = calls[1]!.args[0] as { recipient: string; amountOutMinimum: bigint; tokenOut: string };
    expect(swap.recipient).toBe(ACCOUNT);
    expect(swap.amountOutMinimum).toBe(3_600_000n);
    expect(swap.tokenOut).toBe(NVDA);
    expect(calls[2]).toMatchObject({ address: REGISTRY, functionName: "enlist", args: [1, ZERO_ADDRESS] });
  });

  it("only enlists when the wallet already holds the stock", () => {
    expect(enlistCalls({ ...base, enlist: true }).map((c) => c.step)).toEqual(["enlist"]);
  });

  it("only buys when the wallet is already in the army", () => {
    expect(enlistCalls({ ...base, buy, enlist: false }).map((c) => c.step)).toEqual(["approve", "swap"]);
  });
});
