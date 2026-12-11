-- Apply once to the web app's Neon database before enabling Cups.
CREATE TABLE IF NOT EXISTS ticker_cups (
  id varchar(48) PRIMARY KEY,
  rules_hash varchar(66) NOT NULL,
  entries jsonb NOT NULL DEFAULT '[]'::jsonb,
  sealed boolean NOT NULL DEFAULT false,
  result jsonb,
  CHECK (jsonb_typeof(entries) = 'array'),
  CHECK (result IS NULL OR sealed)
);
