-- Additive, repeatable migration for the web app's Postgres database.
CREATE TABLE IF NOT EXISTS ticker_stock_votes (
  voter varchar(64) PRIMARY KEY CHECK (voter ~ '^[a-f0-9]{64}$'),
  token varchar(42) NOT NULL CHECK (token ~ '^0x[a-f0-9]{40}$')
);
CREATE TABLE IF NOT EXISTS ticker_stock_vote_limits (
  bucket varchar(64) PRIMARY KEY,
  hits integer NOT NULL CHECK (hits > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stock_vote_limit_age ON ticker_stock_vote_limits (created_at);
