import { index, onchainTable, primaryKey } from "ponder";

/** One army per stock, from TribeRegistry `TribeAdded` / `TribeUpdated`. */
export const tribe = onchainTable("tribe", (t) => ({
  id: t.integer().primaryKey(),
  ticker: t.text().notNull(),
  token: t.hex().notNull(),
  feed: t.hex().notNull(),
  open: t.boolean().notNull(),
  /** Enlisted members, as the contract counts them. */
  members: t.integer().notNull(),
  /** Members active at the latest snapshot. */
  activeMembers: t.integer().notNull(),
  /** Total dollar value (1e-6 USD) of active members at the latest snapshot. */
  activeValueUsdMicros: t.bigint().notNull(),
  snapshotAt: t.integer(),
}));

/** Registry settings. Single row, id 1. */
export const registryConfig = onchainTable("registry_config", (t) => ({
  id: t.integer().primaryKey(),
  minUsdMicros: t.bigint().notNull(),
  maxPriceAge: t.integer().notNull(),
}));

/** One row per wallet that has ever enlisted. `tribeId` is null after `leave()`. */
export const member = onchainTable(
  "member",
  (t) => ({
    account: t.hex().primaryKey(),
    tribeId: t.integer(),
    enlistedAt: t.integer().notNull(),
    firstEnlistedAt: t.integer().notNull(),
    referrer: t.hex(),
    active: t.boolean().notNull(),
    valueUsdMicros: t.bigint().notNull(),
    currentStreak: t.integer().notNull(),
    longestStreak: t.integer().notNull(),
    lastActiveDay: t.integer(),
    recruitCredited: t.boolean().notNull(),
    /** Recruits of this wallet that stayed active for 24 hours. */
    recruitCount: t.integer().notNull(),
    defections: t.integer().notNull(),
  }),
  (table) => ({
    tribeIdx: index().on(table.tribeId),
    referrerIdx: index().on(table.referrer),
    streakIdx: index().on(table.currentStreak),
  }),
);

/** Public feed of enlistments, defections and departures. */
export const activity = onchainTable(
  "activity",
  (t) => ({
    /** `${txHash}-${logIndex}` */
    id: t.text().primaryKey(),
    account: t.hex().notNull(),
    kind: t.text().notNull(), // enlist | defect | leave
    fromTribeId: t.integer(),
    toTribeId: t.integer(),
    raw: t.bigint(),
    valueUsdMicros: t.bigint(),
    txHash: t.hex().notNull(),
    timestamp: t.integer().notNull(),
  }),
  (table) => ({
    timeIdx: index().on(table.timestamp),
    accountIdx: index().on(table.account),
  }),
);

/** Daily state of each army member, for streak history and the Weekend War. */
export const snapshot = onchainTable(
  "snapshot",
  (t) => ({
    day: t.integer().notNull(),
    account: t.hex().notNull(),
    tribeId: t.integer().notNull(),
    valueUsdMicros: t.bigint().notNull(),
    active: t.boolean().notNull(),
  }),
  (table) => ({
    pk: primaryKey({ columns: [table.day, table.account] }),
    dayTribeIdx: index().on(table.day, table.tribeId),
  }),
);

/** Clock state for the time-based jobs. Single row, id 1. */
export const clockState = onchainTable("clock_state", (t) => ({
  id: t.integer().primaryKey(),
  /** UTC day of the last daily snapshot. */
  lastSnapshotDay: t.integer(),
}));

/** One row per Weekend War. `id` is the unix time of its Friday 21:00 UTC start. */
export const war = onchainTable("war", (t) => ({
  id: t.integer().primaryKey(),
  label: t.text().notNull(),
  startAt: t.integer().notNull(),
  endAt: t.integer().notNull(),
  status: t.text().notNull(), // live | final
  /** Block time the start baseline was actually taken (first clock tick after startAt). */
  baselineAt: t.integer().notNull(),
  scoredAt: t.integer().notNull(),
  winnerTribeId: t.integer(),
}));

/** Score of one army in one war. */
export const warArmy = onchainTable(
  "war_army",
  (t) => ({
    warId: t.integer().notNull(),
    tribeId: t.integer().notNull(),
    startActive: t.integer().notNull(),
    active: t.integer().notNull(),
    gained: t.integer().notNull(),
    lost: t.integer().notNull(),
    /** 30-minute average pool tick at the start and at the latest score; null if the pool could not be read. */
    startTick: t.integer(),
    lastTick: t.integer(),
    priceMoveBps: t.integer(),
    score: t.integer().notNull(),
    rank: t.integer().notNull(),
  }),
  (table) => ({ pk: primaryKey({ columns: [table.warId, table.tribeId] }) }),
);

/** Who was an active member of which army when a war started. */
export const warEntry = onchainTable(
  "war_entry",
  (t) => ({
    warId: t.integer().notNull(),
    account: t.hex().notNull(),
    tribeId: t.integer().notNull(),
  }),
  (table) => ({ pk: primaryKey({ columns: [table.warId, table.account] }) }),
);

/** Every score of every army in a war, one row per scoring (the baseline, then hourly, then final), for the chart. */
export const warScore = onchainTable(
  "war_score",
  (t) => ({
    warId: t.integer().notNull(),
    at: t.integer().notNull(),
    tribeId: t.integer().notNull(),
    score: t.integer().notNull(),
    rank: t.integer().notNull(),
    active: t.integer().notNull(),
  }),
  (table) => ({ pk: primaryKey({ columns: [table.warId, table.at, table.tribeId] }) }),
);
