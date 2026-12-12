"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Script from "next/script";
import { useAccount } from "wagmi";

import { navigation, type NavigationLink } from "@/lib/site/navigation";
import { ConnectButton } from "./ConnectButton";
import { ThemeToggle } from "./ThemeToggle";

function link({ label, href, current }: NavigationLink) {
  return <a key={href} href={href} aria-current={current ? "page" : undefined}>{label}</a>;
}

/** Plain links also reach the HTML route handlers. The server passes the same relay flag as shell2. */
export function Header({ relayEnabled }: { relayEnabled: boolean }) {
  const { address } = useAccount();
  const { primary, more } = navigation(usePathname(), relayEnabled);
  const [mounted, setMounted] = useState(false);
  const [scrollReady, setScrollReady] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <header className="v2-nav">
      {/* Error boundaries can mount the layout entirely on the client. Initialise there too. */}
      <Script src="/vendor/lenis.min.js" onReady={() => setScrollReady(true)} onError={() => setScrollReady(true)} />
      {scrollReady && <Script src="/v2.js" />}
      <div className="v2-nav__in">
        <a href="/" className="v2-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/tribes/favicon.svg" alt="" width="26" height="26" />
          <span>Ticker Tribes</span>
        </a>
        <nav className="tt-navigation" aria-label="Main">
          <div className="v2-nav__links">{primary.map(link)}</div>
          <details className="tt-directory">
            <summary aria-label="More links"><span>More</span><i aria-hidden="true" /></summary>
            <div className="tt-directory__panel" data-scroll-own="" data-lenis-prevent="">
              {mounted && address && <a href="/me">My army</a>}
              <div className="tt-directory__primary">{primary.map(link)}</div>
              {more.map(link)}
            </div>
          </details>
        </nav>
        <div className="v2-nav__end">
          <ThemeToggle />
          <ConnectButton compact />
        </div>
      </div>
    </header>
  );
}
