"use client";

import { useEffect, useState } from "react";
import { useAccount } from "wagmi";

import { ConnectButton } from "./ConnectButton";
import { ThemeToggle } from "./ThemeToggle";

const LINKS = [
  ["Armies", "/#armies"],
  ["War", "/war"],
  ["Race", "/race"],
  ["Drops", "/drops"],
  ["Ranks", "/ranks"],
  ["Stats", "/stats"],
  ["Questions", "/#questions"],
] as const;

/**
 * Header of the wallet pages, drawn to match the site pages' centred nav (lib/site/shell.ts): the ring mark and
 * name on the left, page links in the middle, the theme button and the wallet on the right. Plain links: the
 * site pages are server-rendered HTML, not React routes.
 */
export function Header() {
  const { address } = useAccount();
  // The server never knows the wallet, so the "My army" link waits for the first client render; drawing it from a
  // remembered connection straight away makes the client's first HTML differ from the server's (hydration error).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <header className="sticky top-0 z-40 bg-base-dark">
      <div className="mx-auto grid h-[68px] w-full max-w-[1264px] grid-cols-[1fr_auto] items-center gap-4 px-5 sm:px-8 lg:grid-cols-[1fr_auto_1fr]">
        <a href="/" className="flex items-center gap-2 whitespace-nowrap text-[18px] font-bold tracking-[-0.03em]">
          <svg viewBox="0 0 24 24" className="h-[22px] w-[22px] text-base-blue" aria-hidden="true">
            <path fill="currentColor" fillRule="evenodd" d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 5.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z" />
          </svg>
          Ticker Tribes
        </a>
        <nav className="hidden items-center gap-5 xl:gap-7 text-sm font-medium lg:flex" aria-label="Main">
          {LINKS.map(([label, href]) => (
            <a key={href} href={href} className="text-gray-400 transition-colors hover:text-white">
              {label}
            </a>
          ))}
          {mounted && address && (
            <a href={`/soldier/${address.toLowerCase()}`} className="text-gray-400 transition-colors hover:text-white">
              My army
            </a>
          )}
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
