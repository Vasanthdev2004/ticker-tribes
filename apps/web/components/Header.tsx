"use client";

import { ConnectButton } from "./ConnectButton";
import { ThemeToggle } from "./ThemeToggle";

/** Header of the wallet pages. Plain links: the site pages are server-rendered HTML, not React routes. */
export function Header() {
  return (
    <header className="border-b border-white/10 px-4 py-3">
      <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
        <a href="/" className="text-xl font-medium tracking-tight">
          Ticker Tribes
        </a>
        <nav className="hidden sm:flex items-center gap-6 text-sm text-gray-300" aria-label="Main">
          <a href="/#join" className="hover:text-white transition-colors">
            Armies
          </a>
          <a href="/war" className="hover:text-white transition-colors">
            War
          </a>
          <a href="/stats" className="hover:text-white transition-colors">
            Stats
          </a>
        </nav>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <ConnectButton />
        </div>
      </div>
    </header>
  );
}
