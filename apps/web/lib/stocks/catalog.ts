import { EXPANSION_STOCKS, FOUNDING_STOCKS, STOCK_TOKENS } from "@ticker-tribes/shared";
import { unstable_cache } from "next/cache";
import { COMPANY, getRegistryArmies, type Army } from "../site/data";
import { stockLogo } from "../stock-logos";
import type { Listing, Stock } from "./directory";

const endpoint = "https://api.coinbase.com/v1/tokenized-stocks";
const tokenAddress = /^0xb2[0-9a-f]{38}$/i;
const coinbaseIcon = /^https:\/\/metadata\.coinbase\.com\/equity_icons\/[a-f0-9]{64}\.png$/i;

function listing(input: unknown): Listing | null {
  if (!input || typeof input !== "object") return null;
  const { contract_address, name, symbol, icon_url, total_supply } = input as Record<string, unknown>;
  if (typeof contract_address !== "string" || !tokenAddress.test(contract_address)
    || typeof symbol !== "string" || !/^[A-Z0-9.-]{1,15}c$/.test(symbol)
    || typeof name !== "string" || !name.trim() || name.length > 250) return null;
  return {
    address: contract_address.toLowerCase(), name: name.trim(), symbol,
    icon: typeof icon_url === "string" && coinbaseIcon.test(icon_url) ? icon_url : null,
    hasSupply: Number(total_supply) > 0,
  };
}

/** Cache a complete, validated snapshot only. Never replace good data with a partial pagination result. */
export async function fetchListings(request: typeof fetch = fetch): Promise<Listing[]> {
  const stocks = new Map<string, Listing>();
  const cursors = new Set<string>();
  const signal = AbortSignal.timeout(6500);
  let cursor = "";
  do {
    if (cursors.has(cursor) || cursors.size >= 20) throw new Error("Invalid catalog pagination");
    cursors.add(cursor);
    const url = new URL(endpoint);
    url.searchParams.set("page_size", "500");
    if (cursor) url.searchParams.set("page_token", cursor);
    const response = await request(url, { cache: "no-store", signal, redirect: "error" });
    if (!response.ok) throw new Error("Stock catalog unavailable");
    const { tokens, next_page_token: next } = await response.json();
    if (!Array.isArray(tokens) || (next != null && typeof next !== "string")) throw new Error("Invalid stock catalog");
    for (const raw of tokens) {
      const stock = listing(raw);
      if (stock) stocks.set(stock.address, stock);
    }
    cursor = next ?? "";
  } while (cursor);
  if (!stocks.size) throw new Error("Empty stock catalog");
  return [...stocks.values()];
}

// Revalidation happens on the first visit after 15 minutes. No build-time fetch or cron job.
const listedStocks = unstable_cache(() => fetchListings(), ["coinbase-stock-directory-v1"], { revalidate: 900 });

/** Discovery never grants permissions. Only reviewed contracts can be linked to registry armies. */
export function buildDirectory(listings: Listing[] | null, armies: Army[] | null) {
  const byContract = new Map(listings?.map(s => [s.address, s]));
  const registry = new Map(armies?.map(a => [a.token.toLowerCase(), a]));
  const stocks: Stock[] = [];
  for (const t of STOCK_TOKENS) {
    const record = byContract.get(t.address);
    byContract.delete(t.address);
    const army = registry.get(t.address);
    const isRegistered = army?.ticker === t.ticker;
    // A missing founding row means the indexer is behind, not that a new vote is needed.
    const status = isRegistered ? (army.open ? "active" : "closed")
      : !armies || FOUNDING_STOCKS.includes(t) ? "unavailable" : "upcoming";
    stocks.push({
      address: t.address, symbol: t.symbol, name: COMPANY[t.ticker] ?? record?.name ?? t.ticker,
      icon: stockLogo(t.ticker).src ?? record?.icon ?? null, hasSupply: record?.hasSupply ?? null,
      status, shortlisted: status === "upcoming" && EXPANSION_STOCKS.includes(t),
      army: isRegistered ? t.ticker : null,
      holders: isRegistered && army.snapshotAt != null ? army.activeMembers : null,
    });
  }
  for (const s of byContract.values()) {
    stocks.push({ ...s, status: "upcoming", shortlisted: false, army: null, holders: null });
  }
  const priority = (s: Stock) => s.shortlisted ? 0 : s.army ? 1
    : s.status === "unavailable" ? 2 : s.hasSupply ? 3 : 4;
  stocks.sort((a, b) => priority(a) - priority(b) || (priority(a) >= 3 ? a.symbol.localeCompare(b.symbol, "en") : 0));
  return { stocks, catalogAvailable: listings !== null, registryAvailable: armies !== null };
}

export async function getDirectory() {
  const [listings, armies] = await Promise.all([listedStocks().catch(() => null), getRegistryArmies()]);
  return buildDirectory(listings, armies);
}

export async function getVoteEligibility(address: string): Promise<"eligible" | "ineligible" | "unavailable"> {
  if (!tokenAddress.test(address)) return "ineligible";
  const { stocks, catalogAvailable } = await getDirectory();
  const stock = stocks.find(s => s.address === address.toLowerCase());
  if ((!stock && !catalogAvailable) || stock?.status === "unavailable") return "unavailable";
  return stock?.status === "upcoming" ? "eligible" : "ineligible";
}
