-- Independent of race times. Each immutable record is addressed by (kind, id).
CREATE TABLE IF NOT EXISTS ticker_race_relay (
  kind text NOT NULL CHECK (kind IN ('tickets', 'passes', 'results')),
  id text NOT NULL CHECK (id ~ '^[0-9a-f]{24}$'),
  data jsonb NOT NULL,
  PRIMARY KEY (kind, id)
);

-- Only unsigned tickets can be deleted. Shared links remain replayable after Friday.
CREATE INDEX IF NOT EXISTS race_relay_expiry
  ON ticker_race_relay (((data->>'expires')::bigint)) WHERE kind = 'tickets';
CREATE INDEX IF NOT EXISTS race_relay_active
  ON ticker_race_relay ((data#>>'{proof,origin}'), (data#>>'{proof,version}'), ((data->>'until')::bigint))
  WHERE kind = 'passes';
CREATE INDEX IF NOT EXISTS race_relay_splits
  ON ticker_race_relay ((data->>'pass'), ((data->>'ms')::integer), id)
  WHERE kind = 'results';
