-- Cache table for user's Farcaster following list (refreshed every hour from Neynar)
CREATE TABLE IF NOT EXISTS "user_follows" (
  "wallet_address" varchar(42) NOT NULL,
  "followed_fid" integer NOT NULL,
  "cached_at" timestamp DEFAULT now() NOT NULL,
  PRIMARY KEY ("wallet_address", "followed_fid")
);
