import { getDayId } from "./utils";

export interface X402PaymentRequest {
  version: string;
  price: string;
  token: string;
  chain: string;
  /** The pot contract address (or legacy multisig) that receives USDC. */
  recipient: string;
  nonce: string;
  expiresAt: number;
  /** Numeric day ID used as the `enterRound` parameter. */
  dayId: number;
  /** Whether to use the WhoCastedPot contract flow vs. legacy transfer. */
  useContract: boolean;
}

/**
 * Build a 402 payment-required descriptor for the round entry endpoint.
 *
 * @param potAddress   The WhoCastedPot contract address (or legacy EOA/multisig).
 * @param usdcAddress  USDC token address appropriate for the active chain.
 */
export function createPaymentRequest(
  potAddress: string,
  usdcAddress: string
): X402PaymentRequest {
  const chainId =
    process.env.NEXT_PUBLIC_CHAIN_ID ?? "8453"; // default Base mainnet

  return {
    version: "x402",
    price: "1000000", // 1 USDC (6 decimals)
    token: usdcAddress,
    chain: chainId,
    recipient: potAddress,
    nonce: generateNonce(),
    expiresAt: Date.now() + 300_000, // 5-minute window
    dayId: getDayId(),
    useContract: !!process.env.NEXT_PUBLIC_POT_CONTRACT,
  };
}

/**
 * Lightweight client-side validation of a payment proof (tx hash).
 * Full receipt verification happens server-side in /api/round/verify.
 *
 * The `X-Payment-Proof` header the client sends is the tx hash of:
 *   - `enterRound(dayId)` when the pot contract is deployed, OR
 *   - a raw USDC `transfer` in legacy mode.
 */
export function validatePaymentProof(
  txHash: string,
  _expectedRecipient: string,
  _expectedAmount: string
): { valid: boolean; error?: string } {
  if (!txHash || !txHash.startsWith("0x")) {
    return { valid: false, error: "Invalid transaction hash" };
  }
  if (txHash.length !== 66) {
    return { valid: false, error: "Invalid transaction hash length" };
  }
  return { valid: true };
}

function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
