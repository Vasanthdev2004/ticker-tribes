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
  totalCorrect: integer("total_correct").default(0).notNull(),
  totalPlayed: integer("total_played").default(0).notNull(),
  // Tracks the dayId of the last paid round so we can detect missed days
  lastPaidDayId: integer("last_paid_day_id"),
  // Notification preferences
  timezone: varchar("timezone", { length: 40 }).default("UTC").notNull(),
  notificationsEnabled: boolean("notifications_enabled").default(true).notNull(),
  lastNotifiedDayId: integer("last_notified_day_id"),
  // Referral tracking
  referredBy: varchar("referred_by", { length: 42 }),
  referralCount: integer("referral_count").default(0).notNull(),
});

export const rounds = pgTable("rounds", {
  id: uuid("id").defaultRandom().primaryKey(),
  dayId: integer("day_id").notNull(),
  walletAddress: varchar("wallet_address", { length: 42 })
    .notNull()
    .references(() => users.walletAddress),
  score: integer("score").notNull().default(0),
  usdcPaid: numeric("usdc_paid", { precision: 10, scale: 6 })
    .default("0")
    .notNull(),
  startedAt: timestamp("started_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
  txHash: varchar("tx_hash", { length: 66 }),
  attestationId: varchar("attestation_id", { length: 66 }),
  // 'follow' = content from user's follow graph; 'channel' = popular channel fallback
  roundType: varchar("round_type", { length: 10 }).default("follow").notNull(),
});

export const castQuestions = pgTable("cast_questions", {
  id: uuid("id").defaultRandom().primaryKey(),
  roundId: uuid("round_id")
    .notNull()
    .references(() => rounds.id),
  questionIndex: integer("question_index").notNull(),
  castHash: varchar("cast_hash", { length: 66 }).notNull(),
  castText: text("cast_text").notNull(),
  correctFid: integer("correct_fid").notNull(),
  correctUsername: varchar("correct_username").notNull(),
  decoyFids: jsonb("decoy_fids").$type<number[]>().notNull(),
  decoyUsernames: jsonb("decoy_usernames").$type<string[]>().notNull(),
  answerFid: integer("answer_fid"),
  isCorrect: boolean("is_correct"),
  responseTimeMs: integer("response_time_ms"),
});

export const dailyPots = pgTable("daily_pots", {
  dayId: integer("day_id").primaryKey(),
  totalUsdc: numeric("total_usdc", { precision: 10, scale: 6 })
    .default("0")
    .notNull(),
  entrantsCount: integer("entrants_count").default(0).notNull(),
  distributed: boolean("distributed").default(false).notNull(),
  merkleRoot: varchar("merkle_root", { length: 66 }),
  distributionTxHash: varchar("distribution_tx_hash", { length: 66 }),
  merkleLeaves: jsonb("merkle_leaves").$type<
    Array<{ wallet: string; amount: string }>
  >(),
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
