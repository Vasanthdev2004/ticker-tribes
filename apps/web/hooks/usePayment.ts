"use client";

import { useState, useCallback } from "react";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { BUILDER_CODE_SUFFIX } from "@/lib/builder-code";
import { CONTRACT_ADDRESSES, WhoCastedPotAbi, Erc20Abi } from "@/lib/contracts/abis";
import { getDayId } from "@/lib/utils";

// 1 USDC (6 decimals)
const ENTRY_FEE = BigInt(1_000_000);

interface PaymentState {
  status:
    | "idle"
    | "requesting"
    | "approving"
    | "signing"
    | "confirming"
    | "verified"
    | "error";
  paymentRequest: any | null;
  txHash: string | null;
  error: string | null;
}

export function usePayment() {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();

  const [state, setState] = useState<PaymentState>({
    status: "idle",
    paymentRequest: null,
    txHash: null,
    error: null,
  });

  const requestPayment = useCallback(async () => {
    setState((prev) => ({ ...prev, status: "requesting", error: null }));

    try {
      const res = await fetch("/api/round/entry");
      const data = await res.json();

      if (res.status === 402) {
        setState((prev) => ({
          ...prev,
          paymentRequest: data,
          status: "signing",
        }));
        return data;
      }

      if (data.status === "already_entered") {
        setState((prev) => ({
          ...prev,
          status: "verified",
          error: null,
        }));
        return null;
      }

      throw new Error(data.error || "Payment request failed");
    } catch (error: any) {
      setState((prev) => ({
        ...prev,
        status: "error",
        error: error.message,
      }));
      return null;
    }
  }, []);

  const executePayment = useCallback(
    async (paymentRequest: any, roundId: string) => {
      if (!address) return;

      const potAddress = CONTRACT_ADDRESSES.pot;
      const usdcAddress = CONTRACT_ADDRESSES.usdc;
      const dayId = BigInt(paymentRequest?.dayId ?? getDayId());

      // ─── Contract path (env vars set) ────────────────────────────────────
      if (potAddress) {
        try {
          // Step 1: check allowance
          setState((prev) => ({ ...prev, status: "approving" }));

          let currentAllowance = BigInt(0);
          if (publicClient) {
            currentAllowance = (await publicClient.readContract({
              address: usdcAddress,
              abi: Erc20Abi,
              functionName: "allowance",
              args: [address, potAddress],
            })) as bigint;
          }

          if (currentAllowance < ENTRY_FEE) {
            // Prompt approve
            await writeContractAsync({
              address: usdcAddress,
              abi: Erc20Abi,
              functionName: "approve",
              args: [potAddress, ENTRY_FEE],
            });
          }

          // Step 2: call enterRound with Builder Code suffix
          setState((prev) => ({ ...prev, status: "signing" }));

          const txHash = await writeContractAsync({
            address: potAddress,
            abi: WhoCastedPotAbi,
            functionName: "enterRound",
            args: [dayId],
            dataSuffix: BUILDER_CODE_SUFFIX,
          });

          setState((prev) => ({ ...prev, txHash, status: "confirming" }));

          const verifyRes = await fetch("/api/round/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ txHash, roundId }),
          });

          const verifyData = await verifyRes.json();

          if (!verifyRes.ok) {
            throw new Error(verifyData.error || "Payment verification failed");
          }

          setState((prev) => ({ ...prev, status: "verified", error: null }));
          return { txHash, verified: true };
        } catch (error: any) {
          setState((prev) => ({
            ...prev,
            status: "error",
            error: error.message,
          }));
          return null;
        }
      }

      // ─── Legacy path (no contract deployed yet) ───────────────────────────
      // Falls back to a direct USDC transfer so the app stays playable pre-deploy.
      setState((prev) => ({ ...prev, status: "signing" }));
      try {
        const { ERC20_ABI, POT_ADDRESS, ENTRY_FEE: LEGACY_FEE } = await import(
          "@/lib/usdc"
        );
        const txHash = await writeContractAsync({
          address: usdcAddress,
          abi: ERC20_ABI,
          functionName: "transfer",
          args: [POT_ADDRESS, LEGACY_FEE],
          dataSuffix: BUILDER_CODE_SUFFIX,
        });

        setState((prev) => ({ ...prev, txHash, status: "confirming" }));

        const verifyRes = await fetch("/api/round/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ txHash, roundId }),
        });

        const verifyData = await verifyRes.json();
        if (!verifyRes.ok) {
          throw new Error(verifyData.error || "Payment verification failed");
        }

        setState((prev) => ({ ...prev, status: "verified", error: null }));
        return { txHash, verified: true };
      } catch (error: any) {
        setState((prev) => ({
          ...prev,
          status: "error",
          error: error.message,
        }));
        return null;
      }
    },
    [address, publicClient, writeContractAsync]
  );

  const reset = useCallback(() => {
    setState({
      status: "idle",
      paymentRequest: null,
      txHash: null,
      error: null,
    });
  }, []);

  return {
    ...state,
    requestPayment,
    executePayment,
    reset,
  };
}
