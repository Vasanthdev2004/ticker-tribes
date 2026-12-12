"use client";

import { usePathname } from "next/navigation";

export default function NotFound() {
  const section = usePathname().split("/")[1];
  const event = section === "drops" ? "Drop" : section === "cups" ? "Cup" : null;
  return (
    <section className="wallet-wrap wallet-missing">
      <p className="font-mono text-sm text-gray-400">404</p>
      <h1>{event ?? "Page"} not found</h1>
      <p className="wallet-lead">
        {event ? "This link doesn’t match a listed event. Check the listing for the latest schedule." : "Check the address or return to Ticker Tribes."}
      </p>
      <a className="tt-nav-action tt-wallet-action" href={event ? "/" + section : "/"}>
        {event ? "Browse " + event + "s" : "Return home"}
      </a>
    </section>
  );
}
