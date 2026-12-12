import type { CupEntry, CupResult } from "../cups/rules";
import type { DropEntry } from "../drops/rules";
import {
  pgTable,
  primaryKey,
  varchar,
  integer,
  timestamp,
  boolean,
  uuid,
  numeric,
  text,
  jsonb,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  walletAddress: varchar("wallet_address", { length: 42 }).primaryKey(),
  fid: integer("fid"),
  username: varchar("username"),
  displayName: varchar("display_name"),
  pfpUrl: text("pfp_url"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  lastSeenAt: timestamp("last_seen_at").defaultNow().notNull(),
  currentStreak: integer("current_streak").default(0).notNull(),
  longestStreak: integer("longest_streak").default(0).notNull(),
  // Notification preferences
  timezone: varchar("timezone", { length: 40 }).default("UTC").notNull(),
  notificationsEnabled: boolean("notifications_enabled").default(true).notNull(),
  lastNotifiedDayId: integer("last_notified_day_id"),
  // Referral tracking
  referredBy: varchar("referred_by", { length: 42 }),
  referralCount: integer("referral_count").default(0).notNull(),
});

export const userFollows = pgTable("user_follows", {
  walletAddress: varchar("wallet_address", { length: 42 }).notNull(),
  followedFid: integer("followed_fid").notNull(),
  cachedAt: timestamp("cached_at").defaultNow().notNull(),
});

export const badges = pgTable("badges", {
  id: uuid("id").defaultRandom().primaryKey(),
  walletAddress: varchar("wallet_address", { length: 42 })
    .notNull()
    .references(() => users.walletAddress),
  badgeType: varchar("badge_type", {
    enum: ["bronze", "silver", "gold", "perfect"],
  }).notNull(),
  tokenId: integer("token_id"),
  txHash: varchar("tx_hash", { length: 66 }),
  mintedAt: timestamp("minted_at").defaultNow().notNull(),
});

export const tickerCups = pgTable("ticker_cups", {
  id: varchar("id", { length: 48 }).primaryKey(),
  rulesHash: varchar("rules_hash", { length: 66 }).notNull(),
  entries: jsonb("entries").$type<CupEntry[]>().default([]).notNull(),
  sealed: boolean("sealed").default(false).notNull(),
  result: jsonb("result").$type<CupResult>(),
});

/** One row per Drop: the pinned rules fingerprint and the accepted, signed entries (lib/drops). */
export const tickerDrops = pgTable("ticker_drops", {
  id: varchar("id", { length: 48 }).primaryKey(),
  rulesHash: varchar("rules_hash", { length: 66 }).notNull(),
  entries: jsonb("entries").$type<DropEntry[]>().default([]).notNull(),
});

export const raceRooms = pgTable("ticker_race_rooms", {
  code: varchar("code", { length: 8 }).primaryKey(),
  creator: varchar("creator", { length: 64 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  revision: integer("revision").default(0).notNull(),
  state: jsonb("state").notNull(),
});

export const raceTimes = pgTable("ticker_race_times", {
  course: varchar("course", { length: 8 }).notNull(),
  driver: varchar("driver", { length: 64 }).notNull(),
  name: varchar("name", { length: 14 }).notNull(),
  ms: integer("ms").notNull(),
  postedAt: timestamp("posted_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({ pk: primaryKey({ columns: [t.course, t.driver] }) }));

/** A browser can back one upcoming army at a time. Only the browser key's hash is stored. */
export const stockVotes = pgTable("ticker_stock_votes", {
  voter: varchar("voter", { length: 64 }).primaryKey(),
  token: varchar("token", { length: 42 }).notNull(),
});

export const stockVoteLimits = pgTable("ticker_stock_vote_limits", {
  bucket: varchar("bucket", { length: 64 }).primaryKey(),
  hits: integer("hits").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
