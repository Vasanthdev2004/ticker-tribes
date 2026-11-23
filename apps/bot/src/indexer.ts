/** Typed client for the indexer API (apps/indexer/src/api/index.ts). Dollar values are 1e-6 USD decimal strings. */

export interface Army {
  id: number;
  ticker: string;
  token: string;
  open: boolean;
  members: number;
  activeMembers: number;
  activeValueUsdMicros: string;
  snapshotAt: number | null;
}

export interface Member {
  account: string;
  tribeId: number | null;
  active: boolean;
  valueUsdMicros: string;
  currentStreak: number;
  longestStreak: number;
  recruitCount: number;
  defections: number;
  firstEnlistedAt: number;
  soldierNumber: number;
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
  scoredAt: number;
  winnerTribeId: number | null;
  armies: WarArmy[];
}

export interface WarWindow {
  id: number;
  startAt: number;
  endAt: number;
  label: string;
}

export interface CurrentWar {
  now: number;
  war: War | null;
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
  txHash: string;
  timestamp: number;
}

export interface Indexer {
  armies(): Promise<Army[]>;
  member(address: string): Promise<Member | null>;
  currentWar(): Promise<CurrentWar>;
  stats(): Promise<Stats>;
  activity(limit?: number): Promise<Activity[]>;
}

export function httpIndexer(baseUrl: string, fetchImpl: typeof fetch = fetch): Indexer {
  const base = baseUrl.replace(/\/$/, "");
  async function get<T>(path: string, allow404 = false): Promise<T | null> {
    const res = await fetchImpl(`${base}${path}`, { signal: AbortSignal.timeout(10_000) });
    if (allow404 && res.status === 404) return null;
    if (!res.ok) throw new Error(`indexer ${path}: HTTP ${res.status}`);
    return (await res.json()) as T;
  }
  return {
    armies: async () => (await get<Army[]>("/armies"))!,
    member: (address) => get<Member>(`/members/${address}`, true),
    currentWar: async () => (await get<CurrentWar>("/wars/current"))!,
    stats: async () => (await get<Stats>("/stats"))!,
    activity: async (limit = 50) => (await get<Activity[]>(`/activity?limit=${limit}`))!,
  };
}
