import {
  pgTable,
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
