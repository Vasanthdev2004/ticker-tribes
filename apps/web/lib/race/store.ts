import { createHash, randomInt } from "node:crypto";
import { sql } from "drizzle-orm";

import { db } from "../db";
import {
  apply, boardKey, courses, create, RaceError, retired, ROOM_TTL, snapshot, startGrid, verifyGrid,
  type Command, type GridAttempt, type Room,
} from "./rules";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ttl = sql`${ROOM_TTL} * interval '1 millisecond'`;
const randomCode = () => Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join("");
// Reserved database key outside the room-code alphabet. The public grid moves
// to its permanent code in the same atomic update that starts the countdown.
const queue = "_queue";

// Both game modes publish only from an accepted room update, in the same statement.
function publish(key: string, id: string, name: string, ms: number) {
  return sql`, posted AS (
    INSERT INTO ticker_race_times (course, driver, name, ms)
    SELECT ${key}, ${id}, ${name}, ${ms} FROM changed
    ON CONFLICT (course, driver) DO UPDATE
    SET name = excluded.name, ms = excluded.ms, posted_at = now()
    WHERE excluded.ms < ticker_race_times.ms
  )`;
}

export async function openGrid(course: string, difficulty: string, id: string, cmd: Command) {
  const attempt = startGrid(course, difficulty, id, cmd, Date.now());
  // A Grid ticket can never be joined, synced or mistaken for the matchmaking queue.
  const code = "_" + randomCode().slice(1);
  const result = await db.execute(sql`
    WITH cleanup AS (DELETE FROM ticker_race_rooms WHERE created_at < now() - ${ttl})
    INSERT INTO ticker_race_rooms (code, creator, state)
    SELECT ${code}, ${id}, ${JSON.stringify(attempt)}::jsonb
    WHERE NOT EXISTS (SELECT FROM ticker_race_rooms
      WHERE creator = ${id} AND created_at > now() - interval '1 second')
    RETURNING code`);
  if (!result.rows.length) throw new RaceError("Wait a second before restarting.", 429);
  return { code };
}

export async function finishGrid(code: string, id: string, inputs: string) {
  if (typeof code !== "string" || !/^_[A-HJ-NP-Z2-9]{7}$/.test(code) || typeof inputs !== "string")
    throw new RaceError("Invalid grid finish.");
  const target = sql`code = ${code} AND creator = ${id} AND created_at > now() - ${ttl}`;
  const read = async () => {
    const { rows } = await db.execute(sql`SELECT state FROM ticker_race_rooms WHERE ${target}`);
    if (!rows.length) throw new RaceError("Grid entry expired. Start a new race.", 410);
    return rows[0].state as GridAttempt & { digest?: string; ms?: number };
  };
  let attempt = await read();
  const { course, difficulty, name } = attempt;
  const key = boardKey(course, difficulty);
  const digest = createHash("sha256").update(inputs).digest("hex");
  if (!attempt.ms) {
    const ms = verifyGrid(attempt, inputs, Date.now());
    const result = await db.execute(sql`
      WITH changed AS (
        UPDATE ticker_race_rooms SET revision = revision + 1,
          state = state || ${JSON.stringify({ ms, digest })}::jsonb
        WHERE ${target} AND revision = 0 RETURNING code
      )${publish(key, id, name, ms)} SELECT code FROM changed`);
    // A lost response or concurrent retry must return the same verified finish.
    attempt = result.rows.length ? { ...attempt, digest, ms } : await read();
  }
  if (attempt.digest !== digest) throw new RaceError("This race has already finished.", 409);
  const { rows } = await db.execute(sql`
    SELECT mine.ms AS "bestMs", (1 + (SELECT count(*) FROM ticker_race_times AS rival
      WHERE rival.course = mine.course AND rival.ms < mine.ms))::int AS place
    FROM ticker_race_times AS mine WHERE mine.course = ${key} AND mine.driver = ${id}`);
  if (!rows.length) throw new RaceError("Rank unavailable. Try again.", 503);
  return { course, difficulty, ms: attempt.ms, bestMs: rows[0].bestMs, place: rows[0].place };
}

export async function openRace(course: string, id: string, cmd: Command) {
  const room = create(course, id, cmd, Date.now());
  const code = randomCode();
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
  const finding = cmd.action === "find";
  if (!finding && !/^[A-HJ-NP-Z2-9]{8}$/.test(code)) throw new RaceError("Enter the eight-character room code.");
  const target = finding
    ? sql`code = ${queue}`
    : sql`(code = ${code} OR (code = ${queue} AND state->'match'->>'code' = ${code}))
          AND created_at > now() - ${ttl}`;
  for (let attempt = 0; attempt < 8; attempt++) {
    const { rows } = await db.execute(sql`
      SELECT code, state, revision FROM ticker_race_rooms WHERE ${target}`);
    if (finding || rows[0]?.code === queue) {
      const now = Date.now();
      let room = rows[0]?.state as Room | undefined;
      if (!room || (finding && room.drivers.every((p) => retired(p, room!, now)))) {
        room = { course: courses[randomInt(courses.length)], start: 0, drivers: [],
          match: { code: randomCode(), closes: 0 } };
      }
      apply(room, id, cmd, now);
      const assigned = room.match!.code;
      const state = JSON.stringify(room);
      // The primary key serializes simultaneous first arrivals. Revision and
      // ticket checks keep a late heartbeat from modifying the next grid.
      const write = rows.length
        ? sql`UPDATE ticker_race_rooms SET state = ${state}::jsonb, created_at = now(),
                code = ${room.start ? assigned : queue}, revision = revision + 1
              WHERE code = ${queue} AND revision = ${rows[0].revision}
                AND state->'match'->>'code' = ${(rows[0].state as Room).match!.code}
              RETURNING code`
        : sql`WITH cleanup AS (DELETE FROM ticker_race_rooms WHERE created_at < now() - ${ttl})
              INSERT INTO ticker_race_rooms (code, creator, state)
              VALUES (${queue}, ${queue}, ${state}::jsonb)
              ON CONFLICT (code) DO NOTHING RETURNING code`;
      const committed = await db.execute(write);
      if (!committed.rows.length) continue;
      return snapshot(room, assigned, id, Date.now());
    }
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
    const score = finished?.ms ? publish(room.course, id, finished.name, finished.ms) : sql``;
    const changed = await db.execute(sql`
      WITH changed AS (
        UPDATE ticker_race_rooms SET state = ${update}, revision = revision + 1
        WHERE code = ${code} AND ${guard} RETURNING state
      )${score} SELECT state FROM changed`);
    if (changed.rows.length) return snapshot(changed.rows[0].state as Room, code, id, Date.now());
  }
  throw new RaceError("Syncing the room again…", 503);
}

export async function leaderboard(course: string, id: string, difficulty: string | null = null) {
  const key = boardKey(course, difficulty);
  const { rows } = await db.execute(sql`
    WITH ranked AS (
      SELECT name, ms, left(driver, 5) AS tag, driver = ${id} AS you,
        rank() OVER (ORDER BY ms)::int AS place,
        row_number() OVER (ORDER BY ms, posted_at, driver) AS position
      FROM ticker_race_times WHERE course = ${key}
    )
    SELECT name, ms, tag, you, place FROM ranked WHERE position <= 20 OR you ORDER BY position`);
  return { course, ...(difficulty && { difficulty }), rows };
}
