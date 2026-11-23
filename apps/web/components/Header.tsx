"use client";

import Link from "next/link";
import { ConnectButton } from "./ConnectButton";

export function Header() {
  return (
    <header className="border-b border-gray-800 px-4 py-3">
      <div className="max-w-4xl mx-auto flex items-center justify-between">
        <Link href="/" className="text-xl font-bold tracking-tight">
          Who<span className="text-base-blue">Casted</span>?
        </Link>
        <nav className="hidden sm:flex items-center gap-6 text-sm text-gray-400">
          <Link href="/play" className="hover:text-white transition-colors">
            Play
          </Link>
          <Link
            href="/leaderboard"
            className="hover:text-white transition-colors"
          >
            Leaderboard
          </Link>
        </nav>
        <ConnectButton />
      </div>
    </header>
  );
}
