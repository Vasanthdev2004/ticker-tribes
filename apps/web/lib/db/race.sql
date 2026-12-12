-- Additive migration. No changes to the holder, Cup or Drop tables.
CREATE TABLE IF NOT EXISTS ticker_race_rooms (
  code varchar(8) PRIMARY KEY,
  creator varchar(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revision integer NOT NULL DEFAULT 0,
  state jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS race_room_age ON ticker_race_rooms (created_at);
CREATE INDEX IF NOT EXISTS race_room_creator ON ticker_race_rooms (creator, created_at);

CREATE TABLE IF NOT EXISTS ticker_race_times (
  course varchar(8) NOT NULL,
  driver varchar(64) NOT NULL,
  name varchar(14) NOT NULL,
  ms integer NOT NULL CHECK (ms BETWEEN 40000 AND 300000),
  posted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (course, driver)
);
CREATE INDEX IF NOT EXISTS race_times_order ON ticker_race_times (course, ms, posted_at, driver);
