-- Apply once to the web app's Postgres database before enabling Drops.
CREATE TABLE IF NOT EXISTS ticker_drops (
  id varchar(48) PRIMARY KEY,
  rules_hash varchar(66) NOT NULL,
  entries jsonb NOT NULL DEFAULT '[]'::jsonb,
  CHECK (jsonb_typeof(entries) = 'array')
);
