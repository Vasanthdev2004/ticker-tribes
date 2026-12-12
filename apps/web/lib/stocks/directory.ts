export interface Listing {
  address: string;
  symbol: string;
  name: string;
  icon: string | null;
  // The API omits total_supply at zero. Local fallback entries have no supply observation.
  hasSupply: boolean | null;
}

export interface Stock extends Listing {
  status: "active" | "upcoming" | "closed" | "unavailable";
  shortlisted: boolean;
  army: string | null;
  holders: number | null;
}

export type View = "all" | "active" | "upcoming";
export type Order = "featured" | "name" | "votes";
export type Ballot = { counts: Record<string, number>; choice: string | null };

export const asView = (v: unknown): View => v === "active" || v === "upcoming" ? v : "all";
export const asOrder = (v: unknown): Order => v === "name" || v === "votes" ? v : "featured";

export function searchStocks(stocks: Stock[], query: string, view: View, order: Order, ballot: Ballot | null) {
  const q = query.trim().toLowerCase().replace(/^\$/, "");
  const exact = (s: Stock) => s.symbol.toLowerCase() === q || s.symbol.slice(0, -1).toLowerCase() === q;
  const count = (s: Stock) => s.status === "upcoming" ? (ballot?.counts[s.address] ?? 0) : -1;
  const results = stocks.filter(s => (view === "all" || s.status === view)
    && (!q || s.symbol.toLowerCase().includes(q) || s.name.toLowerCase().includes(q) || s.address === q));
  // Stable sort preserves registry order and the shortlist when votes tie.
  return results.sort((a, b) => {
    if (q && exact(a) !== exact(b)) return exact(a) ? -1 : 1;
    if (order === "votes") return count(b) - count(a);
    if (order === "name") return a.name.localeCompare(b.name, "en");
    return 0;
  });
}
