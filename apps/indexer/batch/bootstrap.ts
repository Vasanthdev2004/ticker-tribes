import { getTableName } from "drizzle-orm";
import type { Pool, PoolClient } from "pg";
import type { Hex } from "viem";
import * as schema from "../ponder.schema";
import type { Settings } from "./settings";

export type Header = { number: number; timestamp: number; hash: Hex };
export type Cursor = Header & { identity: string };
export type ReadBlock = (number: number) => Promise<Header>;

export const tables = Object.values(schema).map(getTableName);
export const identity = (s: Settings) => [8453, s.registry.toLowerCase(), s.start, s.interval].join(":");

// Ponder 0.17 encodes time, chain id, block number, transaction index, type and
// event index as fixed-width decimals. Refuse to guess if the source changes.
export function decodeCheckpoint(value: string) {
  if (!/^\d{75}$/.test(value) || Number(value.slice(10, 26)) !== 8453) throw new Error("Invalid Base checkpoint");
  const number = Number(value.slice(26, 42));
  const timestamp = Number(value.slice(0, 10));
  if (!Number.isSafeInteger(number) || !timestamp) throw new Error("Incomplete Base checkpoint");
  return { number, timestamp };
}

export async function transaction<T>(pool: Pool, job: (client: PoolClient) => Promise<T>, repeatable = false) {
  const client = await pool.connect();
  try {
    await client.query(repeatable ? "BEGIN ISOLATION LEVEL REPEATABLE READ" : "BEGIN");
    const result = await job(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function cursor(client: PoolClient | Pool, s: Settings, lock = false) {
  const result = await client.query<Cursor>(
    "SELECT identity, number::float8, timestamp::float8, hash FROM batch_cursor " +
    "WHERE id=1 AND current_schema()=$1" + (lock ? " FOR UPDATE" : ""), [s.schema],
  );
  const row = result.rows[0];
  if (!row || row.identity !== identity(s)) throw new Error("Unexpected chain, registry or clock configuration");
  return row;
}

/**
 * Copy just the application tables and the matching block once, in one MVCC
 * snapshot. No Ponder locks, triggers, sync caches or write paths are inherited.
 * Re-deploys resume our own cursor, never re-import the original data.
 */
export async function bootstrap(pool: Pool, s: Settings, readBlock: ReadBlock) {
  return transaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [s.schema]);
    const exists = await client.query("SELECT to_regnamespace($1) IS NOT NULL AS present", [s.schema]);
    if (exists.rows[0].present) return cursor(client, s);
    const source = '"' + s.source + '"';
    const { rows: [meta] } = await client.query(
      "SELECT value FROM " + source + "._ponder_meta WHERE key='app'",
    );
    if (meta?.value?.is_ready !== 1 || meta.value.is_dev !== 0) throw new Error("Ponder source is not ready");
    if (!Array.isArray(meta.value.table_names) || tables.length !== meta.value.table_names.length ||
        tables.some((name) => !meta.value.table_names.includes(name))) throw new Error("Ponder tables changed");
    const { rows: [row] } = await client.query(
      "SELECT latest_checkpoint FROM " + source + "._ponder_checkpoint WHERE chain_id=8453 AND chain_name='base'",
    );
    const cp = decodeCheckpoint(row?.latest_checkpoint);
    if (cp.number < s.start) throw new Error("Source predates the registry");
    const header = await readBlock(cp.number);
    if (header.number !== cp.number || header.timestamp !== cp.timestamp) {
      throw new Error("Source checkpoint disagrees with Base");
    }

    await client.query('CREATE SCHEMA "' + s.schema + '"');
    const path = await client.query("SELECT current_schema() AS target");
    if (path.rows[0].target !== s.schema || s.schema === s.source) throw new Error("Unexpected write schema");
    for (const name of tables) {
      const table = '"' + name + '"';
      await client.query("CREATE TABLE " + table + " (LIKE " + source + "." + table + " INCLUDING ALL)");
      await client.query("INSERT INTO " + table + " SELECT * FROM " + source + "." + table);
    }
    await client.query(
      "CREATE TABLE batch_cursor (id integer PRIMARY KEY CHECK (id=1), identity text NOT NULL, " +
      "number bigint NOT NULL, timestamp bigint NOT NULL, hash text NOT NULL)",
    );
    await client.query("INSERT INTO batch_cursor VALUES (1, $1, $2, $3, $4)", [
      identity(s), header.number, header.timestamp, header.hash,
    ]);
    return cursor(client, s);
  }, true);
}
