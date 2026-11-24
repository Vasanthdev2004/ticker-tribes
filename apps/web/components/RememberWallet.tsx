"use client";

import { useEffect } from "react";
import { useAccount } from "wagmi";

import { WALLET_KEY } from "@/lib/site/theme";

/**
 * Remembers the connected wallet's address in this browser, so "My army" (/me) on the site pages, which know no
 * wallet, can open its soldier page. An address is public; nothing else is stored.
 */
export function RememberWallet() {
  const { address } = useAccount();
  useEffect(() => {
    if (!address) return;
    try {
      localStorage.setItem(WALLET_KEY, address.toLowerCase());
    } catch {
      // private mode: "My army" then leads to the join page
    }
  }, [address]);
  return null;
}
