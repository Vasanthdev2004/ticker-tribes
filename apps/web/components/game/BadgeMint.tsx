"use client";

import { useState } from "react";
import { useAccount, useWriteContract, usePublicClient } from "wagmi";
import { CONTRACT_ADDRESSES, WhoCastedBadgesAbi, Erc20Abi } from "@/lib/contracts/abis";
import { getDayId } from "@/lib/utils";

type BadgeLevel = 1 | 2 | 3 | 4;

const BADGE_LABELS: Record<BadgeLevel, string> = {
  1: "Bronze",
  2: "Silver",
  3: "Gold",
  4: "Perfect",
};

const BADGE_ICONS: Record<BadgeLevel, string> = {
  1: "🥉",
  2: "🥈",
  3: "🥇",
  4: "⭐",
};

type MintStatus =
  | "idle"
  | "signing"    // fetching backend signature
  | "approving"  // approving USDC mint fee
  | "minting"    // submitting claimBadge tx
  | "recording"  // posting tx hash to /api/badges/mint
  | "success"
  | "error";

interface BadgeMintProps {
  level: BadgeLevel;
  onSuccess?: () => void;
}

/**
 * BadgeMint renders a button that walks through the full onchain badge claim:
 *  1. POST /api/badges/sign  → get ECDSA signature from backend
 *  2. (If mintFee > 0) approve USDC spend for the badges contract
 *  3. writeContract badges.claimBadge(level, dayId, signature)
 *  4. POST /api/badges/mint with the tx hash to record the badge in DB
 */
export function BadgeMint({ level, onSuccess }: BadgeMintProps) {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();

  const [status, setStatus] = useState<MintStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);

  const badgesAddress = CONTRACT_ADDRESSES.badges;

  const handleMint = async () => {
    if (!address) {
      setError("Wallet not connected");
      return;
    }
    if (!badgesAddress) {
      setError("Badges contract not configured yet");
      return;
    }

    setError(null);
    setStatus("signing");

    try {
      const dayId = getDayId();

      // Step 1: Get backend signature
      const signRes = await fetch("/api/badges/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet: address, level, dayId }),
      });
      const signData = await signRes.json();
      if (!signRes.ok) {
        throw new Error(signData.error || "Failed to get badge signature");
      }
      const { signature } = signData as { signature: `0x${string}`; level: number; dayId: number };

      // Step 2: Check if USDC approval is needed for mint fee
      if (publicClient) {
        let mintFee = BigInt(0);
        try {
          mintFee = (await publicClient.readContract({
            address: badgesAddress,
            abi: WhoCastedBadgesAbi,
            functionName: "mintFee",
          })) as bigint;
        } catch {
          // mintFee read failed — assume 0 and proceed
        }

        if (mintFee > BigInt(0)) {
          const usdcAddress = CONTRACT_ADDRESSES.usdc;
          let allowance = BigInt(0);
          try {
            allowance = (await publicClient.readContract({
              address: usdcAddress,
              abi: Erc20Abi,
              functionName: "allowance",
              args: [address, badgesAddress],
            })) as bigint;
          } catch {
            // allowance read failed — attempt approval anyway
          }

          if (allowance < mintFee) {
            setStatus("approving");
            await writeContractAsync({
              address: usdcAddress,
              abi: Erc20Abi,
              functionName: "approve",
              args: [badgesAddress, mintFee],
            });
          }
        }
      }

      // Step 3: Call claimBadge onchain
      setStatus("minting");
      const hash = await writeContractAsync({
        address: badgesAddress,
        abi: WhoCastedBadgesAbi,
        functionName: "claimBadge",
        args: [level as unknown as number, BigInt(dayId), signature],
      });
      setTxHash(hash);

      // Step 4: Record badge in DB
      setStatus("recording");
      const recordRes = await fetch("/api/badges/mint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txHash: hash, level, dayId }),
      });
      const recordData = await recordRes.json();
      if (!recordRes.ok) {
        // Don't block success — badge is onchain; DB recording is best-effort
        console.warn("Badge DB recording failed:", recordData.error);
      }

      setStatus("success");
      onSuccess?.();
    } catch (err: any) {
      setError(err?.shortMessage ?? err?.message ?? "Unknown error");
      setStatus("error");
    }
  };

  const icon = BADGE_ICONS[level];
  const label = BADGE_LABELS[level];

  if (status === "success") {
    return (
      <div className="bg-green-900/30 border border-green-700 rounded-xl p-4 text-center">
        <div className="text-2xl mb-1">{icon}</div>
        <p className="text-green-400 font-semibold">{label} badge minted!</p>
        {txHash && (
          <a
            href={`https://basescan.org/tx/${txHash}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-gray-400 underline mt-1 block"
          >
            View tx
          </a>
        )}
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="space-y-2">
        <div className="bg-red-900/30 border border-red-700 rounded-xl p-3 text-center">
          <p className="text-red-400 text-sm">{error}</p>
        </div>
        <button
          onClick={() => {
            setStatus("idle");
            setError(null);
          }}
          className="w-full bg-base-gray hover:bg-gray-700 text-white font-semibold py-2 rounded-xl transition-colors text-sm"
        >
          Try Again
        </button>
      </div>
    );
  }

  const isLoading = status !== "idle";
  const statusText: Record<MintStatus, string> = {
    idle: `Claim ${icon} ${label} Badge`,
    signing: "Requesting signature...",
    approving: "Approve USDC in wallet...",
    minting: "Confirm mint in wallet...",
    recording: "Recording badge...",
    success: "Minted!",
    error: "Error",
  };

  return (
    <button
      onClick={handleMint}
      disabled={isLoading || !badgesAddress}
      className="w-full bg-base-blue hover:bg-blue-700 text-on-accent font-semibold px-6 py-3 rounded-xl transition-colors disabled:opacity-50 text-sm"
      title={!badgesAddress ? "Badges contract not deployed yet" : undefined}
    >
      {isLoading ? (
        <span className="flex items-center justify-center gap-2">
          <span className="animate-spin">⏳</span>
          {statusText[status]}
        </span>
      ) : (
        statusText.idle
      )}
    </button>
  );
}
