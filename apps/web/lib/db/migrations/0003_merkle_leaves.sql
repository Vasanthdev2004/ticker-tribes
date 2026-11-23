-- Add Merkle distribution columns to daily_pots
-- merkle_root:           bytes32 hex string set after distributePot() is called onchain
-- distribution_tx_hash:  onchain tx hash of the distributePot() transaction
-- merkle_leaves:         JSONB array of { wallet, amount } used to rebuild the tree for proof generation
ALTER TABLE "daily_pots" ADD COLUMN IF NOT EXISTS "merkle_root" varchar(66);
--> statement-breakpoint
ALTER TABLE "daily_pots" ADD COLUMN IF NOT EXISTS "distribution_tx_hash" varchar(66);
--> statement-breakpoint
ALTER TABLE "daily_pots" ADD COLUMN IF NOT EXISTS "merkle_leaves" jsonb;
