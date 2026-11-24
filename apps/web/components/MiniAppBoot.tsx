"use client";

import { useEffect } from "react";
import { useAccount, useConnect } from "wagmi";

/**
 * When the page runs inside a Farcaster client (a mini app), tell the client it is ready, so its splash screen
 * goes away, and connect the visitor's Farcaster wallet without asking. Outside a client it does nothing and the
 * SDK is never downloaded.
 */
export function MiniAppBoot() {
  const { isConnected } = useAccount();
  const { connect, connectors } = useConnect();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const embedded = window.self !== window.top || "ReactNativeWebView" in window;
    if (!embedded) return;
    let cancelled = false;
    void import("@farcaster/miniapp-sdk").then(async ({ sdk }) => {
      if (cancelled || !(await sdk.isInMiniApp())) return;
      document.documentElement.classList.add("in-miniapp");
      await sdk.actions.ready();
      const farcaster = connectors.find((c) => c.id === "farcaster" || c.id === "farcasterMiniApp" || /farcaster/i.test(c.name));
      if (farcaster && !isConnected) connect({ connector: farcaster });
    });
    return () => {
      cancelled = true;
    };
    // once per page: the connector list is fixed by the wagmi config
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
