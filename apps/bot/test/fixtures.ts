import type { Activity, Army, CurrentWar, Indexer, Member, Stats, War } from "../src/indexer";

export const WAR1 = 1795813200; // Fri 2026-11-27 21:00 UTC
export const WAR1_END = WAR1 + 51 * 3600;

export const armies: Army[] = [
  { id: 1, ticker: "NVDA", token: "0xb2", open: true, members: 4, activeMembers: 2, activeValueUsdMicros: "408000000", snapshotAt: 1 },
  { id: 2, ticker: "TSLA", token: "0xb2", open: true, members: 1, activeMembers: 2, activeValueUsdMicros: "250000000", snapshotAt: 1 },
  { id: 3, ticker: "META", token: "0xb2", open: false, members: 0, activeMembers: 0, activeValueUsdMicros: "0", snapshotAt: 1 },
];

export const A1 = "0x70997970c51812dc3a010c7d01b50e0d17dc79c8";

export const member: Member = {
  account: A1,
  tribeId: 1,
  active: true,
  valueUsdMicros: "136000000",
  currentStreak: 4,
  longestStreak: 4,
  recruitCount: 1,
  defections: 0,
  firstEnlistedAt: 1,
  soldierNumber: 1,
};

export const finalWar: War = {
  id: WAR1,
  label: "2026-11-27",
  startAt: WAR1,
  endAt: WAR1_END,
  status: "final",
  scoredAt: WAR1_END + 600,
  winnerTribeId: 2,
  armies: [
    { tribeId: 2, ticker: "TSLA", rank: 1, score: 100, gained: 1, lost: 0, startActive: 0, active: 1, priceMoveBps: 0 },
    { tribeId: 1, ticker: "NVDA", rank: 2, score: -50, gained: 0, lost: 1, startActive: 3, active: 2, priceMoveBps: 500 },
  ],
};

export const liveWar: War = { ...finalWar, status: "live", winnerTribeId: null };

export const stats: Stats = { everEnlisted: 6, enlisted: 5, active: 3, recruited: 1, recruiters: 1, defections: 1 };

export const activity: Activity[] = [
  { id: "a", account: A1, kind: "enlist", fromTribeId: null, toTribeId: 1, txHash: "0x01", timestamp: 1000 },
  { id: "b", account: "0x15d34aaf54267db7d7c367839aaf71a00a2c6a65", kind: "defect", fromTribeId: 2, toTribeId: 1, txHash: "0x02", timestamp: 2000 },
  { id: "c", account: A1, kind: "enlist", fromTribeId: null, toTribeId: 2, txHash: "0x03", timestamp: 10 },
];

export function fakeIndexer(war: CurrentWar, overrides: Partial<Indexer> = {}): Indexer {
  return {
    armies: async () => armies,
    member: async (a) => (a.toLowerCase() === A1 ? member : null),
    currentWar: async () => war,
    stats: async () => stats,
    activity: async () => activity,
    ...overrides,
  };
}
