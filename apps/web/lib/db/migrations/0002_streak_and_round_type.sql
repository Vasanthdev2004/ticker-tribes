-- Add last_paid_day_id to users for streak gap detection
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "last_paid_day_id" integer;
--> statement-breakpoint
-- Add round_type to rounds for channel fallback tracking
ALTER TABLE "rounds" ADD COLUMN IF NOT EXISTS "round_type" varchar(10) DEFAULT 'follow' NOT NULL;
