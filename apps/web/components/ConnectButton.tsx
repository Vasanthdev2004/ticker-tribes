"use client";

import { useAccount, useConnect, useDisconnect } from "wagmi";
import { useEffect, useId, useRef, useState } from "react";

function WalletIcon() {
  return (
    <svg width="20" height="20" className="tt-wallet-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h15a2 2 0 0 1 2 2v10H5a2 2 0 0 1-2-2V6a2 2 0 0 1 1.6-2L17 2v5" />
      <path d="M21 11h-5a2 2 0 0 0 0 4h5" />
    </svg>
  );
}

export function ConnectButton({ compact = false }: { compact?: boolean }) {
  const { address, isConnected } = useAccount();
  const { connect, connectors, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  // Injected connectors and the mini app flag are only known after the client mounts.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const wallet = mounted && isConnected && address ? address : null;
  const short = wallet && wallet.slice(0, 6) + "…" + wallet.slice(-4);
  const label = short || (isPending ? "Connecting…" : "Connect wallet");

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        disabled={isPending}
        className={`${wallet ? "tt-connected" : "tt-nav-action"}${compact ? "" : " tt-wallet-action"}`}
        aria-label={wallet ? "Wallet options for " + short : label}
        aria-haspopup="dialog"
      >
        {wallet && <i aria-hidden="true" />}
        {compact && <WalletIcon />}
        <span>{label}</span>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={title}
        className="tt-wallet-dialog"
        data-lenis-prevent=""
        onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
      >
        <div className="tt-wallet-body">
          <div className="tt-wallet-heading">
            <h2 id={title}>{wallet ? "Your wallet" : "Connect wallet"}</h2>
            <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}>
              <svg width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg>
            </button>
          </div>
          {wallet ? (
            <>
              <p className="font-mono">{wallet}</p>
              <a className="tt-wallet-row" href={`/soldier/${wallet.toLowerCase()}`}>My army</a>
              <button type="button" className="tt-wallet-row text-red-400" onClick={() => {
                dialog.current?.close();
                disconnect();
              }}>Disconnect</button>
            </>
          ) : mounted && connectors
            .filter(connector => !/farcaster/i.test(connector.id + connector.name) || document.documentElement.classList.contains("in-miniapp"))
            .map(connector => (
              <button
                key={connector.uid}
                type="button"
                onClick={() => {
                  dialog.current?.close();
                  connect({ connector });
                }}
                disabled={isPending}
                className="tt-wallet-row"
              >
                {connector.name === "Injected" ? "Browser wallet" : connector.name}
                <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 8h12m-5-5 5 5-5 5"/></svg>
              </button>
            ))}
        </div>
      </dialog>
    </>
  );
}
