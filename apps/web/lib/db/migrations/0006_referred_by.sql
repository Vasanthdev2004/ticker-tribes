-- Referral tracking: who invited this user, and how many users this user has invited
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "referred_by" varchar(42);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "referral_count" integer DEFAULT 0 NOT NULL;
