/**
 * Reads the indexer API for the site pages. An empty result is valid data.
 * Unavailable responses are kept separate so the UI can explain missing measurements.
 */
import { FOUNDING_STOCKS, tokenByAddress } from "@ticker-tribes/shared";

export interface Army {
  id: number;
  ticker: string;
  token: string;
  feed?: string;
  open: boolean;
  members: number;
  activeMembers: number;
  activeValueUsdMicros: string;
  snapshotAt: number | null;
}

export interface Member {
  account: string;
  tribeId: number | null;
  enlistedAt: number;
  firstEnlistedAt: number;
  referrer: string | null;
  active: boolean;
  valueUsdMicros: string;
  currentStreak: number;
  longestStreak: number;
  recruitCount: number;
  defections: number;
}

export interface WarArmy {
  tribeId: number;
  ticker: string;
  rank: number;
  score: number;
  gained: number;
  lost: number;
  startActive: number;
  active: number;
  priceMoveBps: number | null;
}

export interface War {
  id: number;
  label: string;
  startAt: number;
  endAt: number;
  status: "live" | "final";
  baselineAt: number;
  scoredAt: number;
  winnerTribeId: number | null;
  armies?: WarArmy[];
}

export interface WarWindow {
  id: number;
  startAt: number;
  endAt: number;
  label: string;
}

export interface CurrentWar {
  available?: boolean;
  now: number;
  war: (War & { armies: WarArmy[] }) | null;
  next: WarWindow | null;
}

export interface Stats {
  everEnlisted: number;
  enlisted: number;
  active: number;
  recruited: number;
  recruiters: number;
  defections: number;
}

export interface Activity {
  id: string;
  account: string;
  kind: "enlist" | "defect" | "leave";
  fromTribeId: number | null;
  toTribeId: number | null;
  valueUsdMicros: string | null;
  txHash: string;
  timestamp: number;
}

const BASE = (process.env.INDEXER_URL ?? "http://localhost:42069").replace(/\/$/, "");

async function read<T>(path: string): Promise<{ data: T | null; status: number }> {
  try {
    const res = await fetch(`${BASE}${path}`, { next: { revalidate: 30 }, signal: AbortSignal.timeout(4000) });
    return { data: res.ok ? (await res.json()) as T : null, status: res.status };
  } catch {
    return { data: null, status: 503 };
  }
}

async function get<T>(path: string): Promise<T | null> {
  return (await read<T>(path)).data;
}

/** Friday 21:00 UTC of the current or next weekend; mirrors apps/indexer/src/lib/war.ts. */
export function nextWarWindow(now: number): WarWindow {
  const WEEK = 7 * 86_400;
  let startAt = Math.floor(now / WEEK) * WEEK + 86_400 + 21 * 3600;
  if (now >= startAt + 51 * 3600) startAt += WEEK;
  return { id: startAt, startAt, endAt: startAt + 51 * 3600, label: new Date((startAt - 21 * 3600) * 1000).toISOString().slice(0, 10) };
}

/** The indexer orders by holders. New army IDs depend on registration order, never on catalog position. */
export async function getRegistryArmies(): Promise<Army[] | null> {
  const rows = await get<Army[]>("/armies");
  if (!Array.isArray(rows)) return null;
  const known = rows.filter((a) => a && Number.isInteger(a.id) && a.id > 0 && a.id <= 65535
    && typeof a.token === "string" && typeof a.ticker === "string" && typeof a.open === "boolean"
    && tokenByAddress(a.token)?.ticker === a.ticker
    && (a.feed === undefined || (typeof a.feed === "string" && tokenByAddress(a.token)?.chainlinkFeed === a.feed.toLowerCase())));
  // A conflicting mapping is unsafe to use for an enlistment.
  return known.filter((a) => !known.some((b) => a !== b && (a.id === b.id || a.ticker === b.ticker)))
    .sort((a, b) => a.id - b.id);
}

/** Preserve the original deployment's army pages during outages. These rows have no measured data. */
export async function getArmies() {
  const rows = await getRegistryArmies();
  const armies = rows ?? FOUNDING_STOCKS.map((t, i): Army => ({
    id: i + 1, ticker: t.ticker, token: t.address, open: true,
    members: 0, activeMembers: 0, activeValueUsdMicros: "0", snapshotAt: null,
  }));
  return { armies, live: !!rows?.length, available: rows !== null };
}

export const rankArmies = (armies: Army[]) =>
  [...armies].sort(
    (a, b) =>
      b.activeMembers - a.activeMembers ||
      (BigInt(b.activeValueUsdMicros) > BigInt(a.activeValueUsdMicros) ? 1 : BigInt(b.activeValueUsdMicros) < BigInt(a.activeValueUsdMicros) ? -1 : 0) ||
      a.id - b.id,
  );

export async function getCurrentWar(): Promise<CurrentWar> {
  const now = Math.floor(Date.now() / 1000);
  const current = await get<CurrentWar>("/wars/current");
  return current ? { ...current, available: true } : { now, war: null, next: nextWarWindow(now), available: false };
}

export const getStats = () => get<Stats>("/stats");

export const getWars = () => get<War[]>("/wars");
/** One war by id. A 404 is an answer ("no such war yet"), kept apart from an indexer that cannot be read. */
export async function getWar(id: number): Promise<{ war: (War & { armies: WarArmy[] }) | null; available: boolean }> {
  const { data, status } = await read<War & { armies: WarArmy[] }>(`/wars/${id}`);
  return { war: data && Array.isArray(data.armies) ? data : null, available: data !== null || status === 404 };
}
export const getActivity = (armyId?: number, limit = 12) =>
  get<Activity[]>(`/activity?limit=${limit}${armyId ? `&army=${armyId}` : ""}`);
export const getMembers = (armyId: number, sort: "streak" | "value" | "recent", limit = 10) =>
  get<Member[]>(`/armies/${armyId}/members?sort=${sort}&limit=${limit}`);
export const getGenerals = (armyId: number) =>
  get<{ account: string; recruitCount: number; currentStreak: number }[]>(`/armies/${armyId}/generals?limit=5`);

/** One enlisted soldier, for the ranks board (indexer /soldiers). */
export interface SoldierRow {
  account: string;
  tribeId: number;
  active: boolean;
  currentStreak: number;
  longestStreak: number;
  recruitCount: number;
  firstEnlistedAt: number;
}
export const getSoldiers = (limit = 100) => get<SoldierRow[]>(`/soldiers?limit=${limit}`);

/** One army's score at one scoring of a war (indexer /wars/:id/timeline). */
export interface ScorePoint {
  at: number;
  tribeId: number;
  score: number;
  rank: number;
  active: number;
}
export const getTimeline = (warId: number) => get<ScorePoint[]>(`/wars/${warId}/timeline`);

export interface Snapshot {
  day: number;
  tribeId: number;
  active: boolean;
  valueUsdMicros: string;
}
export type Soldier = Member & { soldierNumber: number; history: Snapshot[] };
export interface Recruit {
  account: string;
  tribeId: number | null;
  active: boolean;
  credited: boolean;
}
export async function getMember(address: string) {
  const { data, status } = await read<Soldier>(`/members/${address.toLowerCase()}`);
  return { member: data, available: data !== null || status === 404 };
}
export const getRecruits = (address: string) => get<Recruit[]>(`/members/${address.toLowerCase()}/recruits?limit=20`);

/** Company names shown beside army tickers. */
export const COMPANY: Record<string, string> = {
  NVDA: "Nvidia",
  META: "Meta",
  AAPL: "Apple",
  GOOGL: "Alphabet",
  AMZN: "Amazon",
  MSFT: "Microsoft",
  MSTR: "Strategy",
  SNDK: "Sandisk",
  SPCX: "SpaceX",
  TSLA: "Tesla",
  ANT: "Anthropic",
  CRCL: "Circle",
  INTC: "Intel",
};

export function usd(micros: string | bigint | null): string {
  const cents = BigInt(micros ?? 0) / 10_000n;
  return `$${(cents / 100n).toLocaleString("en-US")}.${(cents % 100n).toString().padStart(2, "0")}`;
}
export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
export function pct(bps: number | null): string {
  if (bps === null) return "n/a";
  return `${bps > 0 ? "+" : bps < 0 ? "−" : ""}${(Math.abs(bps) / 100).toFixed(2)}%`;
}
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Fri 27 Nov, 21:00 UTC" */
export function utc(ts: number): string {
  const d = new Date(ts * 1000);
  const hm = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${hm} UTC`;
}
export const utcDate = (ts: number) => {
  const d = new Date(ts * 1000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};
