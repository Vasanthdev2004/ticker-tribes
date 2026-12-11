import { describe, expect, it } from "vitest";
import { ZERO_ADDRESS, type EnlistPlan } from "@ticker-tribes/shared";
import { type EnlistProgress, parseProgress, progressKey, purchaseRecovery, remainingEnlistCalls } from "./progress";

const registry = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const account = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const token = "0xcccccccccccccccccccccccccccccccccccccccc";
const approvalHash = `0x${"1".repeat(64)}` as const;
const swapHash = `0x${"2".repeat(64)}` as const;
const enlistHash = `0x${"3".repeat(64)}` as const;
const plan: EnlistPlan = {
  registry, account, tribeId: 1, referrer: ZERO_ADDRESS, enlist: true,
  buy: { token, tickSpacing: 100, usdcIn: 5_000_000n, minRawOut: 36_000n, deadline: 1_800_000_000n },
};
const progress: EnlistProgress = { steps: ["approve", "swap", "enlist"], referrer: ZERO_ADDRESS, usdcIn: "5000000", transactions: {} };
const approved: EnlistProgress = { ...progress, transactions: { approve: { hash: approvalHash, status: "confirmed" } } };
const bought: EnlistProgress = { ...approved, transactions: { ...approved.transactions, swap: { hash: swapHash, status: "confirmed" } } };
const steps = (result: ReturnType<typeof remainingEnlistCalls>) => result.map(({ step }) => step);

describe("wallet transaction recovery", () => {
  it("sends only enlist after the original purchase and a rejected enlistment, including after reload", () => {
    const restored = parseProgress(JSON.stringify(bought));
    expect(restored).toEqual(bought);
    expect(purchaseRecovery(restored, false)).toBe("finish");
    const retry = remainingEnlistCalls(plan, restored, 0n);
    expect(steps(retry)).toEqual(["enlist"]);
    expect(retry[0]).toMatchObject({ address: registry, functionName: "enlist", args: [1, ZERO_ADDRESS] });
    expect(purchaseRecovery(restored, true)).toBe("complete");
  });

  it("suppresses new transactions while a previous submission or wallet prompt is unresolved", () => {
    const pending: EnlistProgress = { ...bought, transactions: { ...bought.transactions, enlist: { hash: enlistHash, status: "submitted" } } };
    expect(remainingEnlistCalls(plan, pending)).toEqual([]);
    expect(remainingEnlistCalls(plan, { ...bought, awaitingWallet: "enlist" })).toEqual([]);
    expect(remainingEnlistCalls(plan, { ...progress, batch: { id: "wallet-id", status: "submitted", hashes: [] } })).toEqual([]);
  });

  it("reuses a confirmed approval only when the wallet still has enough allowance for the same purchase", () => {
    expect(steps(remainingEnlistCalls(plan, approved, 5_000_000n))).toEqual(["swap", "enlist"]);
    expect(steps(remainingEnlistCalls(plan, approved, 4_999_999n))).toEqual(["approve", "swap", "enlist"]);
    expect(steps(remainingEnlistCalls(plan, { ...approved, usdcIn: "10000000" }, 10_000_000n))).toEqual(["approve", "swap", "enlist"]);
  });

  it("treats a confirmed top-up as a purchase without an enlistment", () => {
    const topUp: EnlistProgress = { ...bought, steps: ["approve", "swap"] };
    expect(purchaseRecovery(topUp, true)).toBe("complete");
    expect(remainingEnlistCalls({ ...plan, enlist: false }, topUp)).toEqual([]);
  });

  it("scopes persisted activity to the chain, registry, wallet and ticker", () => {
    const key = progressKey(8453, registry, account, "NVDA");
    expect(progressKey(8453, registry, account.toUpperCase().replace("0X", "0x") as `0x${string}`, "NVDA")).toBe(key);
    expect(progressKey(84532, registry, account, "NVDA")).not.toBe(key);
    expect(progressKey(8453, token, account, "NVDA")).not.toBe(key);
    expect(progressKey(8453, registry, token, "NVDA")).not.toBe(key);
    expect(progressKey(8453, registry, account, "TSLA")).not.toBe(key);
    expect(parseProgress('{"transactions":{"swap":{"status":"confirmed","hash":"invalid"}}}')).toBeNull();
  });
});

describe("holder-only enlistment", () => {
  const holderPlan: EnlistPlan = { ...plan, buy: undefined };

  it("builds the enlistment alone when no buy is planned, whatever an earlier build saved", () => {
    for (const saved of [null, progress, approved, bought]) {
      expect(steps(remainingEnlistCalls(holderPlan, saved, 10_000_000n))).toEqual(["enlist"]);
    }
  });

  it("sends nothing while an earlier approval or swap is still unconfirmed", () => {
    const pendingSwap: EnlistProgress = { ...approved, transactions: { ...approved.transactions, swap: { hash: swapHash, status: "submitted" } } };
    expect(remainingEnlistCalls(holderPlan, pendingSwap, 0n)).toEqual([]);
    expect(remainingEnlistCalls(holderPlan, { ...progress, awaitingWallet: "swap" }, 0n)).toEqual([]);
  });
});
