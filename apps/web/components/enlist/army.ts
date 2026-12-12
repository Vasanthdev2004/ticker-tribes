import type { StockToken } from "@ticker-tribes/shared";

/** Keep the registry ID with the ticker throughout the wallet flow, including for closed memberships. */
export type EnlistArmy = { id: number; ticker: string; open: boolean };

export function initialArmy(armies: EnlistArmy[], requested?: string | string[]) {
  if (requested === undefined) return armies.find((army) => army.open);
  if (typeof requested !== "string") return undefined;
  return armies.find((army) => army.open && army.ticker === requested.toUpperCase());
}

export function armyUrl(url: string, ticker: string) {
  const next = new URL(url);
  next.searchParams.set("army", ticker);
  return next;
}

export function directoryLink(ticker?: string | string[], ref?: string | string[] | null) {
  const query = new URLSearchParams();
  if (typeof ticker === "string" && ticker.trim()) query.set("q", ticker.trim().slice(0, 64));
  if (typeof ref === "string" && /^0x[\da-f]{40}$/i.test(ref)) query.set("ref", ref);
  return query.size ? `/stocks?${query}` : "/stocks";
}

/** The indexer's cached roster can lag a registry change. Check the actual tribe before a wallet action. */
export function isOpenRegistration(value: unknown, token: StockToken) {
  const tribe = value as { token?: unknown; feed?: unknown; open?: unknown } | undefined;
  return tribe?.open === true && typeof tribe.token === "string" && tribe.token.toLowerCase() === token.address
    && typeof tribe.feed === "string" && tribe.feed.toLowerCase() === token.chainlinkFeed;
}
