"use client";

import { useAccount, useSignMessage } from "wagmi";
import { useState, useCallback, useEffect } from "react";
import { createSiweMessage } from "@/lib/siwe";

interface AuthState {
  isAuthenticated: boolean;
  isLoading: boolean;
  user: {
    walletAddress: string;
    fid: number | null;
    username: string | null;
    displayName: string | null;
    currentStreak: number;
    totalCorrect: number;
    totalPlayed: number;
  } | null;
}

export function useAuth() {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [authState, setAuthState] = useState<AuthState>({
    isAuthenticated: false,
    isLoading: false,
    user: null,
  });

  const signIn = useCallback(async () => {
    if (!address) return;

    setAuthState((prev) => ({ ...prev, isLoading: true }));

    try {
      const nonceRes = await fetch("/api/auth/nonce");
      const { nonce } = await nonceRes.json();

      const message = createSiweMessage(
        address,
        nonce,
        window.location.origin
      );

      const signature = await signMessageAsync({ message });

      // Read referral from localStorage — set by ReferralCapture component
      const refWallet =
        typeof window !== "undefined"
          ? localStorage.getItem("tickertribes:ref") ?? undefined
          : undefined;

      const verifyHeaders: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (refWallet) verifyHeaders["x-tickertribes-ref"] = refWallet;

      const verifyRes = await fetch("/api/auth/verify", {
        method: "POST",
        headers: verifyHeaders,
        body: JSON.stringify({ message, signature }),
      });

      if (!verifyRes.ok) throw new Error("Verification failed");

      const meRes = await fetch("/api/user/me");
      const user = await meRes.json();

      setAuthState({
        isAuthenticated: true,
        isLoading: false,
        user,
      });
    } catch (error) {
      console.error("Sign in error:", error);
      setAuthState({
        isAuthenticated: false,
        isLoading: false,
        user: null,
      });
    }
  }, [address, signMessageAsync]);

  const checkSession = useCallback(async () => {
    if (!isConnected) return;

    setAuthState((prev) => ({ ...prev, isLoading: true }));
    try {
      const res = await fetch("/api/user/me");
      if (res.ok) {
        const user = await res.json();
        setAuthState({
          isAuthenticated: true,
          isLoading: false,
          user,
        });
      } else {
        setAuthState({
          isAuthenticated: false,
          isLoading: false,
          user: null,
        });
      }
    } catch {
      setAuthState({
        isAuthenticated: false,
        isLoading: false,
        user: null,
      });
    }
  }, [isConnected]);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  return {
    ...authState,
    signIn,
    isConnected,
    address,
  };
}
