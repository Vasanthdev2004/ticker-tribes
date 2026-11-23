"use client";

/**
 * ClaimWinnings
 *
 * Shown on the home page when a connected wallet has unclaimed winnings.
 *
 * Flow:
 *  1. On mount (or when wallet connects), fetch /api/winnings/proof?dayId=<yesterday>&wallet=<address>
 *  2. If 200 → show the winning amount and a "Claim" button
 *  3. On click → writeContract(pot.claimWinnings(dayId, amount, proof))
 *  4. Show pending / success / error state
 */

import { useState, useEffect } from "react";
import { useAccount, useWriteContract } from "wagmi";
import { CONTRACT_ADDRESSES, WhoCastedPotAbi } from "@/lib/contracts/abis";

// ─── Types ────────────────────────────────────────────────────────────────────

interface WinningsData {
  dayId: number;
  wallet: string;
  amount: string;   // decimal string (6-decimal USDC, e.g. "700000" = 0.70 USDC)
  proof: `0x${string}`[];
  merkleRoot: string;
}

type ClaimStatus =
  | "idle"       // not yet checked
  | "loading"    // fetching proof
  | "none"       // no winnings for this wallet/day
  | "ready"      // winnings found, not yet claimed
  | "pending"    // tx submitted, awaiting confirmation
  | "claimed"    // tx confirmed
  | "error";

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Returns dayId for yesterday UTC (to match the cron that runs at 00:05 UTC). */
function yesterdayDayId(): number {
  const nowMs = Date.now();
  const yesterdayMs = nowMs - (nowMs % 86_400_000) - 86_400_000;
  return Math.floor(yesterdayMs / 86_400_000);
}

/** Format USDC amount (6 decimals) as human-readable string, e.g. "0.70 USDC" */
function formatUsdc(raw: string): string {
  const n = Number(raw) / 1_000_000;
  return `${n.toFixed(2)} USDC`;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function ClaimWinnings() {
  const { address, isConnected } = useAccount();
  const { writeContractAsync } = useWriteContract();

  const [status, setStatus] = useState<ClaimStatus>("idle");
  const [winnings, setWinnings] = useState<WinningsData | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const potAddress = CONTRACT_ADDRESSES.pot;

  // ── Fetch proof when wallet connects ──────────────────────────────────────
  useEffect(() => {
    if (!isConnected || !address) {
      setStatus("idle");
      setWinnings(null);
      return;
    }

    let cancelled = false;
    setStatus("loading");

    const dayId = yesterdayDayId();
    fetch(`/api/winnings/proof?dayId=${dayId}&wallet=${address}`)
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 404) {
          setStatus("none");
          return;
        }
        if (!res.ok) {
          throw new Error(`Failed to fetch winnings: ${res.status}`);
        }
        const data: WinningsData = await res.json();
        setWinnings(data);
        setStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("[ClaimWinnings] fetch error:", err);
        setStatus("none"); // treat fetch errors as "no winnings" to avoid blocking UI
      });

    return () => {
      cancelled = true;
    };
  }, [address, isConnected]);

  // ── Claim handler ──────────────────────────────────────────────────────────
  const handleClaim = async () => {
    if (!winnings || !address) return;
    if (!potAddress) {
      setError("Contract not deployed yet");
      setStatus("error");
      return;
    }

    setError(null);
    setStatus("pending");

    try {
      const hash = await writeContractAsync({
        address: potAddress,
        abi: WhoCastedPotAbi,
        functionName: "claimWinnings",
        args: [
          BigInt(winnings.dayId),
          BigInt(winnings.amount),
          winnings.proof,
        ],
      });
      setTxHash(hash);
      setStatus("claimed");
    } catch (err: any) {
      setError(err?.shortMessage ?? err?.message ?? "Transaction failed");
      setStatus("error");
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  // Don't render anything if not connected or no winnings found
  if (!isConnected || status === "idle" || status === "loading" || status === "none") {
    return null;
  }

  if (status === "claimed") {
    return (
      <div className="bg-green-900/30 border border-green-700 rounded-xl p-5 text-center space-y-2">
        <p className="text-2xl font-bold text-green-400">
          Claimed!
        </p>
        {winnings && (
          <p className="text-gray-300 text-sm">
            {formatUsdc(winnings.amount)} sent to your wallet.
          </p>
        )}
        {txHash && (
          <a
            href={`https://basescan.org/tx/${txHash}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-gray-400 underline block"
          >
            View transaction
          </a>
        )}
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="bg-red-900/30 border border-red-700 rounded-xl p-5 text-center space-y-3">
        <p className="text-red-400 font-semibold">Claim failed</p>
        <p className="text-sm text-gray-400">{error}</p>
        <button
          onClick={() => {
            setStatus("ready");
            setError(null);
          }}
          className="bg-base-gray hover:bg-gray-700 text-white text-sm font-semibold px-4 py-2 rounded-lg transition-colors"
        >
          Try Again
        </button>
      </div>
    );
  }

  // status === "ready" or "pending"
  if (!winnings) return null;

  return (
    <div className="bg-yellow-900/20 border border-yellow-600 rounded-xl p-5 text-center space-y-3">
      <p className="text-sm text-yellow-400 uppercase tracking-wide font-semibold">
        Yesterday&apos;s Winnings
      </p>
      <p className="text-3xl font-bold text-white">
        {formatUsdc(winnings.amount)}
      </p>
      <p className="text-sm text-gray-400">
        Day #{winnings.dayId} prize pool
      </p>
      <button
        onClick={handleClaim}
        disabled={status === "pending" || !potAddress}
        className="w-full bg-yellow-600 hover:bg-yellow-500 text-white font-semibold px-6 py-3 rounded-xl transition-colors disabled:opacity-50 text-sm"
        title={!potAddress ? "Contract not deployed yet" : undefined}
      >
        {status === "pending" ? (
          <span className="flex items-center justify-center gap-2">
            <span className="animate-spin inline-block">&#8987;</span>
            Claiming...
          </span>
        ) : (
          "Claim Winnings"
        )}
      </button>
      {!potAddress && (
        <p className="text-xs text-gray-500">
          Contract not yet deployed — claiming disabled
        </p>
      )}
    </div>
  );
}
