CREATE TABLE IF NOT EXISTS "cast_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"round_id" uuid NOT NULL,
	"question_index" integer NOT NULL,
	"cast_hash" varchar(66) NOT NULL,
	"cast_text" text NOT NULL,
	"correct_fid" integer NOT NULL,
	"correct_username" varchar NOT NULL,
	"decoy_fids" jsonb NOT NULL,
	"decoy_usernames" jsonb NOT NULL,
	"answer_fid" integer,
	"is_correct" boolean,
	"response_time_ms" integer
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "daily_pots" (
	"day_id" integer PRIMARY KEY NOT NULL,
	"total_usdc" numeric(10, 6) DEFAULT '0' NOT NULL,
	"entrants_count" integer DEFAULT 0 NOT NULL,
	"distributed" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"day_id" integer NOT NULL,
	"wallet_address" varchar(42) NOT NULL,
	"score" integer DEFAULT 0 NOT NULL,
	"usdc_paid" numeric(10, 6) DEFAULT '0' NOT NULL,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp,
	"tx_hash" varchar(66)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
	"wallet_address" varchar(42) PRIMARY KEY NOT NULL,
	"fid" integer,
	"username" varchar,
	"display_name" varchar,
	"pfp_url" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"last_seen_at" timestamp DEFAULT now() NOT NULL,
	"current_streak" integer DEFAULT 0 NOT NULL,
	"longest_streak" integer DEFAULT 0 NOT NULL,
	"total_correct" integer DEFAULT 0 NOT NULL,
	"total_played" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cast_questions" ADD CONSTRAINT "cast_questions_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "rounds" ADD CONSTRAINT "rounds_wallet_address_users_wallet_address_fk" FOREIGN KEY ("wallet_address") REFERENCES "public"."users"("wallet_address") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
