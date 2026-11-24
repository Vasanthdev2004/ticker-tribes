import { enlistCalls, type EnlistPlan, type EnlistStep } from "@ticker-tribes/shared";

type Hash = `0x${string}`;
type Status = "submitted" | "confirmed" | "reverted";

export type Transaction = { hash: Hash; status: Status };

export type EnlistProgress = {
  steps: EnlistStep[];
  referrer: Hash;
  usdcIn?: string;
  transactions: Partial<Record<EnlistStep, Transaction>>;
  awaitingWallet?: EnlistStep | "batch";
  batch?: { id: string; status: Status; hashes: Hash[] };
};

export function progressKey(chainId: number, registry: Hash, account: Hash, ticker: string) {
  return `tickertribes:enlist:v1:${chainId}:${registry.toLowerCase()}:${account.toLowerCase()}:${ticker}`;
}

const STEPS: EnlistStep[] = ["approve", "swap", "enlist"];
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object";
const isHash = (value: unknown): value is Hash => typeof value === "string" && /^0x[\da-f]{64}$/i.test(value);
const isAddress = (value: unknown): value is Hash => typeof value === "string" && /^0x[\da-f]{40}$/i.test(value);
const isStatus = (value: unknown): value is Status => value === "submitted" || value === "confirmed" || value === "reverted";

export function parseProgress(raw: string | null): EnlistProgress | null {
  try {
    if (!raw) return null;
    const data: unknown = JSON.parse(raw);
    if (!isObject(data) || !isAddress(data.referrer) || !isObject(data.transactions)) return null;
    if (!Array.isArray(data.steps) || data.steps.length === 0 || !data.steps.every((step) => STEPS.includes(step))) return null;
    if (data.usdcIn !== undefined && (typeof data.usdcIn !== "string" || !/^\d+$/.test(data.usdcIn))) return null;
    if (data.awaitingWallet !== undefined && data.awaitingWallet !== "batch" && !STEPS.includes(data.awaitingWallet as EnlistStep)) return null;
    for (const step of STEPS) {
      const tx = data.transactions[step];
      if (tx !== undefined && (!isObject(tx) || !isHash(tx.hash) || !isStatus(tx.status))) return null;
    }
    const { batch } = data;
    if (batch !== undefined && (!isObject(batch) || typeof batch.id !== "string" || !batch.id || !isStatus(batch.status) || !Array.isArray(batch.hashes) || !batch.hashes.every(isHash))) return null;
    return data as EnlistProgress;
  } catch {
    return null;
  }
}

export function transactionStatus(progress: EnlistProgress | null, step: EnlistStep) {
  if (!progress?.steps.includes(step)) return undefined;
  return progress.transactions[step]?.status ?? progress.batch?.status;
}

export function hasUnconfirmedTransaction(progress: EnlistProgress | null) {
  return progress?.batch?.status === "submitted" || STEPS.some((step) => transactionStatus(progress, step) === "submitted");
}

export function purchaseRecovery(progress: EnlistProgress | null, member: boolean) {
  const bought = transactionStatus(progress, "swap") === "confirmed";
  const enlisted = transactionStatus(progress, "enlist") === "confirmed";
  if (enlisted || (bought && (member || !progress?.steps.includes("enlist")))) return "complete";
  if (bought) return "finish";
  return null;
}

/** Retry the unfinished calls; a confirmed swap must never make it back into a plan. */
export function remainingEnlistCalls(plan: EnlistPlan, progress: EnlistProgress | null, allowance?: bigint) {
  if (progress?.awaitingWallet || hasUnconfirmedTransaction(progress)) return [];
  const buy = transactionStatus(progress, "swap") === "confirmed" ? undefined : plan.buy;
  const enlist = plan.enlist && transactionStatus(progress, "enlist") !== "confirmed";
  const reuseApproval = buy && progress?.usdcIn === buy.usdcIn.toString() &&
    transactionStatus(progress, "approve") === "confirmed" && allowance !== undefined && allowance >= buy.usdcIn;
  return enlistCalls({ ...plan, buy, enlist }).filter(({ step }) => step !== "approve" || !reuseApproval);
}
