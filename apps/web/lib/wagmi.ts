import { http, createConfig } from "wagmi";
import { farcasterMiniApp } from "@farcaster/miniapp-wagmi-connector";
import { base, baseSepolia } from "wagmi/chains";
import {
  coinbaseWallet,
  injected,
  metaMask,
  walletConnect,
} from "wagmi/connectors";

const walletConnectProjectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;

export const config = createConfig({
  chains: [base, baseSepolia],
  connectors: [
    // inside a Farcaster client the visitor's own wallet is this connector (components/MiniAppBoot.tsx connects it)
    farcasterMiniApp(),
    coinbaseWallet({
      appName: "Ticker Tribes",
      preference: "smartWalletOnly",
    }),
    metaMask(),
    // WalletConnect opens IndexedDB as soon as it is created, so it exists in the browser only (on the server it
    // threw "indexedDB is not defined"), and only with a real project id: without one its API refuses every call.
    ...(typeof window !== "undefined" && walletConnectProjectId ? [walletConnect({ projectId: walletConnectProjectId })] : []),
    injected(),
  ],
  transports: {
    [base.id]: http(),
    [baseSepolia.id]: http(),
  },
});

declare module "wagmi" {
  interface Register {
    config: typeof config;
  }
}
