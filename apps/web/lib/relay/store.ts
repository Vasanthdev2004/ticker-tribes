import { link, mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "../db";
import { RaceError } from "../race/rules";
import { VERSION } from "../../public/race/relay-core.js";
import { relayEnabled } from "./config";
import { code, type Pass, type Result, type Ticket } from "./rules";

type Records = { tickets: Ticket; passes: Pass; results: Result };
type Kind = keyof Records;

function relayRoot() {
  if (!relayEnabled()) throw new RaceError("Relay storage is unavailable. Try again later.", 503);
  return process.env.RELAY_DATA_DIR || join(process.cwd(), ".relay-data");
}
export async function read<K extends Kind>(kind: K, id: string): Promise<Records[K] | null> {
  code(id);
  if (process.env.DATABASE_URL) {
    const { rows } = await db.execute(sql`
      SELECT data FROM ticker_race_relay WHERE kind = ${kind} AND id = ${id}`);
    return (rows[0]?.data as Records[K] | undefined) ?? null;
  }
  try {
    return JSON.parse(await readFile(join(relayRoot(), kind, id + ".json"), "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

/** First writer wins across workers, including simultaneous publish/finish retries. */
export async function put<K extends Kind>(kind: K, id: string, record: Records[K]) {
  code(id);
  if (process.env.DATABASE_URL) {
    const cleanup = kind === "tickets" ? sql`
      WITH cleanup AS (
        DELETE FROM ticker_race_relay WHERE kind = 'tickets'
          AND (data->>'expires')::bigint <= ${Date.now()}
      )` : sql``;
    const { rows } = await db.execute(sql`${cleanup}
      INSERT INTO ticker_race_relay (kind, id, data)
      VALUES (${kind}, ${id}, ${JSON.stringify(record)}::jsonb)
      ON CONFLICT (kind, id) DO NOTHING RETURNING id`);
    if (rows.length) return record;
    // A separate query sees a concurrent winner even if our INSERT had to wait for it.
    const saved = await read(kind, id);
    if (!saved) throw new RaceError("Unable to save the relay. Please retry.", 503);
    return saved;
  }
  const dir = join(relayRoot(), kind);
  const path = join(dir, id + ".json");
  const tmp = join(dir, randomUUID() + ".tmp");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await writeFile(tmp, JSON.stringify(record), { flag: "wx", mode: 0o600 });
  try {
    await link(tmp, path);
    return record;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    const saved = await read(kind, id);
    if (!saved) throw e;
    return saved;
  } finally {
    await unlink(tmp);
  }
}

export async function invitation(id: string, origin: string) {
  const pass = await read("passes", id);
  if (!pass || pass.proof.origin !== origin) throw new RaceError("No invitation here. Check the link with your captain.", 404);
  if (pass.proof.version !== VERSION) throw new RaceError("This course version has retired.", 410);
  return pass;
}

export async function fastest(origin: string, now = Date.now()) {
  if (process.env.DATABASE_URL) {
    const { rows } = await db.execute(sql`
      SELECT p.id, p.data#>>'{proof,name}' AS captain, r.id AS result,
             r.data->>'name' AS guest, (r.data->>'ms')::integer AS ms
      FROM ticker_race_relay p
      JOIN ticker_race_relay r ON r.kind = 'results' AND r.data->>'pass' = p.id
      WHERE p.kind = 'passes' AND p.data#>>'{proof,origin}' = ${origin}
        AND p.data#>>'{proof,version}' = ${VERSION} AND r.data->>'version' = ${VERSION}
        AND (p.data->>'until')::bigint > ${now}
      ORDER BY ms, r.id LIMIT 1`);
    const best = rows[0];
    return best ? { id: String(best.id), result: String(best.result), captain: String(best.captain),
      guest: String(best.guest), ms: Number(best.ms) } : null;
  }
  const files = await readdir(join(relayRoot(), "results")).catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return [];
    throw e;
  });
  let best: { pass: Pass; result: Result } | null = null;
  for (const file of files.sort()) {
    if (!file.endsWith(".json")) continue;
    const result = await read("results", file.slice(0, -5));
    if (!result || result.version !== VERSION || (best && best.result.ms <= result.ms)) continue;
    const pass = await read("passes", result.pass);
    if (pass && pass.proof.origin === origin && pass.proof.version === VERSION && pass.until > now) best = { pass, result };
  }
  return best && { captain: best.pass.proof.name, guest: best.result.name, ms: best.result.ms, id: best.pass.id, result: best.result.id };
}
