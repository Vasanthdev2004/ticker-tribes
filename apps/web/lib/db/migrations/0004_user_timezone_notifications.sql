-- Add timezone + notification preference columns to users
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "timezone" varchar(40) DEFAULT 'UTC' NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "notifications_enabled" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "last_notified_day_id" integer;
