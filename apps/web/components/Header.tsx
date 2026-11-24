"use client";

import { ConnectButton } from "./ConnectButton";
import { ThemeToggle } from "./ThemeToggle";

const LINKS = [
  ["Armies", "/#armies"],
  ["War", "/war"],
  ["Ranks", "/ranks"],
  ["Stats", "/stats"],
  ["Questions", "/#questions"],
] as const;

/**
 * Header of the wallet pages, drawn to match the site pages' centred nav (lib/site/shell.ts): the ring mark and
 * name on the left, five words in the middle, the theme button and the wallet on the right. Plain links: the
 * site pages are server-rendered HTML, not React routes.
 */
export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-base-dark/75 backdrop-blur-md">
      <div className="mx-auto grid h-16 w-full max-w-[1440px] grid-cols-[1fr_auto] items-center gap-4 px-6 lg:h-[72px] lg:grid-cols-[1fr_auto_1fr] lg:px-20">
        <a href="/" className="flex items-center gap-2 whitespace-nowrap text-[19px] font-medium tracking-[-0.02em]">
          <svg viewBox="0 0 24 24" className="h-[22px] w-[22px] text-base-blue" aria-hidden="true">
            <path fill="currentColor" fillRule="evenodd" d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 5.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z" />
          </svg>
          Ticker Tribes
        </a>
        <nav className="hidden items-center gap-1 text-[15px] lg:flex" aria-label="Main">
          {LINKS.map(([label, href]) => (
            <a key={href} href={href} className="rounded-lg px-3 py-2 text-gray-300 transition-colors hover:bg-white/5 hover:text-white">
              {label}
            </a>
          ))}
        </nav>
        <div className="flex items-center justify-end gap-3">
          <span className="hidden sm:inline-flex">
            <ThemeToggle />
          </span>
          <ConnectButton />
        </div>
      </div>
    </header>
  );
}
