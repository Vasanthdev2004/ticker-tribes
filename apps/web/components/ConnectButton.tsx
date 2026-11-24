"use client";

import { useAccount, useConnect, useDisconnect } from "wagmi";
import { useState } from "react";

const WALLET_LABELS: Record<string, string> = {
  "Coinbase Wallet": "Coinbase Wallet",
  "MetaMask": "MetaMask",
  "WalletConnect": "WalletConnect",
  "Injected": "Browser Wallet",
};

const WALLET_ICONS: Record<string, string> = {
  "Coinbase Wallet": "🔵",
  "MetaMask": "🦊",
  "WalletConnect": "🔗",
  "Injected": "🌐",
};

export function ConnectButton() {
  const { address, isConnected } = useAccount();
  const { connect, connectors, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const [showDropdown, setShowDropdown] = useState(false);
  const [showModal, setShowModal] = useState(false);

  if (isConnected && address) {
    return (
      <div className="relative">
        <button
          onClick={() => setShowDropdown(!showDropdown)}
          className="flex h-11 items-center gap-2 rounded-lg border border-white/15 px-4 transition-colors hover:bg-white/5"
        >
          <div className="w-2 h-2 bg-green-400 rounded-full" />
          <span className="text-sm font-mono">
            {address.slice(0, 6)}...{address.slice(-4)}
          </span>
        </button>
        {showDropdown && (
          <div className="absolute right-0 mt-2 w-48 bg-base-gray rounded-lg shadow-lg py-1 z-50 border border-gray-700">
            <button
              onClick={() => {
                disconnect();
                setShowDropdown(false);
              }}
              className="w-full text-left px-4 py-2 text-sm text-red-400 hover:bg-gray-700"
            >
              Disconnect
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <button
        onClick={() => setShowModal(true)}
        disabled={isPending}
        className="h-11 rounded-lg bg-[linear-gradient(180deg,#2a72ff_0%,#0052ff_55%,#0047e0_100%)] px-5 text-[15px] font-medium text-on-accent shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_10px_28px_-12px_rgba(0,82,255,0.9)] transition-[box-shadow,transform] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_14px_34px_-12px_rgba(0,82,255,1)] active:scale-[0.97] disabled:opacity-50"
      >
        {isPending ? "Connecting…" : "Connect wallet"}
      </button>

      {showModal && (
        <div
          className="fixed inset-0 bg-[rgba(0,0,0,0.6)] flex items-center justify-center z-50"
          onClick={() => setShowModal(false)}
        >
          <div
            className="bg-base-gray rounded-2xl p-6 w-80 space-y-4 border border-gray-700"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Connect Wallet</h3>
              <button
                onClick={() => setShowModal(false)}
                className="text-gray-400 hover:text-white text-xl"
              >
                ×
              </button>
            </div>

            <div className="space-y-2">
              {connectors.map((connector) => {
                const label =
                  WALLET_LABELS[connector.name] || connector.name;
                const icon =
                  WALLET_ICONS[connector.name] || "💳";

                return (
                  <button
                    key={connector.uid}
                    onClick={() => {
                      connect({ connector });
                      setShowModal(false);
                    }}
                    disabled={isPending}
                    className="w-full flex items-center gap-3 px-4 py-3 bg-base-dark hover:bg-gray-800 rounded-xl transition-colors border border-gray-700 disabled:opacity-50"
                  >
                    <span className="text-2xl">{icon}</span>
                    <span className="font-medium text-white">{label}</span>
                  </button>
                );
              })}
            </div>

            <p className="text-xs text-gray-500 text-center">
              Supports MetaMask, Rabby, Coinbase Wallet, and more
            </p>
          </div>
        </div>
      )}
    </>
  );
}
