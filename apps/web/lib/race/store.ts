import { randomInt } from "node:crypto";
import { sql } from "drizzle-orm";

import { db } from "../db";
import { apply, courses, create, RaceError, ROOM_TTL, snapshot, type Command, type Room } from "./rules";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ttl = sql`${ROOM_TTL} * interval '1 millisecond'`;

export async function openRace(course: string, id: string, cmd: Command) {
  const room = create(course, id, cmd, Date.now());
  const code = Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join("");
  const result = await db.execute(sql`
    WITH cleanup AS (DELETE FROM ticker_race_rooms WHERE created_at < now() - ${ttl})
    INSERT INTO ticker_race_rooms (code, creator, state)
    SELECT ${code}, ${id}, ${JSON.stringify(room)}::jsonb
    WHERE NOT EXISTS (SELECT FROM ticker_race_rooms
      WHERE creator = ${id} AND created_at > now() - interval '3 seconds')
    RETURNING code`);
  if (!result.rows.length) throw new RaceError("Wait a few seconds before opening another race.", 429);
  return snapshot(room, code, id, Date.now());
}

export async function updateRace(code: string, id: string, cmd: Command) {
  if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code)) throw new RaceError("Enter the eight-character room code.");
  for (let attempt = 0; attempt < 5; attempt++) {
    const { rows } = await db.execute(sql`
      SELECT state, revision FROM ticker_race_rooms
      WHERE code = ${code} AND created_at > now() - ${ttl}`);
    if (!rows.length) throw new RaceError("Room expired or not found.", 404);
    const room = rows[0].state as Room;
    const before = room.drivers.find((p) => p.id === id);
    const slot = before ? room.drivers.indexOf(before) : -1;
    const old = JSON.stringify(before);
    const finished = apply(room, id, cmd, Date.now());
    // Once the grid locks, each driver changes only their own slot. Concurrent
    // inputs from other drivers can commit without waiting on a round-trip retry.
    const perDriver = room.start && before && cmd.action === "sync";
    if (perDriver && before.ms && !finished) return snapshot(room, code, id, Date.now());
    const update = perDriver
      ? sql`jsonb_set(state, ARRAY['drivers', ${String(slot)}]::text[], ${JSON.stringify(before)}::jsonb)`
      : sql`${JSON.stringify(room)}::jsonb`;
    const guard = perDriver
      ? sql`state->'drivers'->${slot}::int = ${old}::jsonb`
      : sql`revision = ${rows[0].revision}`;
    // Publish exactly the finishing transition, in the same statement as its room update.
    const score = finished ? sql`, posted AS (
      INSERT INTO ticker_race_times (course, driver, name, ms)
      SELECT ${room.course}, ${id}, ${finished.name}, ${finished.ms} FROM changed
      ON CONFLICT (course, driver) DO UPDATE
      SET name = excluded.name, ms = excluded.ms, posted_at = now()
      WHERE excluded.ms < ticker_race_times.ms
    )` : sql``;
    const changed = await db.execute(sql`
      WITH changed AS (
        UPDATE ticker_race_rooms SET state = ${update}, revision = revision + 1
        WHERE code = ${code} AND ${guard} RETURNING state
      )${score} SELECT state FROM changed`);
    if (changed.rows.length) return snapshot(changed.rows[0].state as Room, code, id, Date.now());
  }
  throw new RaceError("Syncing the room again…", 503);
}

export async function leaderboard(course: string, id: string) {
  if (!courses.includes(course)) throw new RaceError("Choose a valid track.");
  const { rows } = await db.execute(sql`
    WITH ranked AS (
      SELECT name, ms, left(driver, 5) AS tag, driver = ${id} AS you,
        rank() OVER (ORDER BY ms)::int AS place,
        row_number() OVER (ORDER BY ms, posted_at, driver) AS position
      FROM ticker_race_times WHERE course = ${course}
    )
    SELECT name, ms, tag, you, place FROM ranked WHERE position <= 20 OR you ORDER BY position`);
  return { course, rows };
}
