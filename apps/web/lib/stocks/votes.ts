import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "drizzle-orm";

import { db } from "../db";
import type { Ballot } from "./directory";

// The local development server can run without a database. Use one file per voter
// so two visitors never have to read, edit and replace a shared tally.
function localDirectory() {
  if (process.env.DATABASE_URL || process.env.VERCEL || process.env.NODE_ENV === "production") return null;
  return process.env.STOCK_VOTES_DIR || join(process.cwd(), "data", "stock-votes");
}

async function localVotes(dir: string, voter: string): Promise<Ballot> {
  const result: Ballot = { counts: {}, choice: null };
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const files = await readdir(dir);
  for (const key of files) {
    if (!/^[0-9a-f]{64}$/.test(key)) continue;
    let token: string;
    try {
      token = await readFile(join(dir, key), "utf8");
    } catch (error) {
      // A concurrent withdrawal may have removed this ballot.
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw error;
    }
    if (!/^0x[0-9a-f]{40}$/.test(token)) throw new Error("Invalid local vote");
    result.counts[token] = (result.counts[token] ?? 0) + 1;
    if (key === voter) result.choice = token;
  }
  return result;
}

export async function readVotes(voter: string): Promise<Ballot> {
  const dir = localDirectory();
  if (dir) return localVotes(dir, voter);
  const { rows } = await db.execute(sql`
    SELECT token, count(*) AS votes, bool_or(voter = ${voter}) AS mine
    FROM ticker_stock_votes GROUP BY token`);
  const state: Ballot = { counts: {}, choice: null };
  for (const row of rows) {
    state.counts[String(row.token)] = Number(row.votes);
    if (row.mine) state.choice = String(row.token);
  }
  return state;
}

/** Returns false when the browser's current network has exhausted its minute bucket. */
export async function setVote(voter: string, token: string | null, bucket: string): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/.test(voter) || (token !== null && !/^0x[0-9a-f]{40}$/.test(token))) {
    throw new Error("Invalid ballot");
  }
  const dir = localDirectory();
  if (dir) {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const path = join(dir, voter);
    if (token === null) {
      await rm(path, { force: true });
    } else {
      const tmp = join(dir, randomUUID() + ".tmp");
      try {
        await writeFile(tmp, token, { flag: "wx", mode: 0o600 });
        // Windows can briefly lock the previous ballot while a concurrent tally reads it.
        // Retry the atomic replacement without removing the existing choice first.
        for (let attempt = 0; ; attempt++) {
          try {
            await rename(tmp, path);
            break;
          } catch (error) {
            if (process.platform !== "win32" || (error as NodeJS.ErrnoException).code !== "EPERM" || attempt >= 4) throw error;
            await new Promise(resolve => setTimeout(resolve, 5 * 2 ** attempt));
          }
        }
      } finally {
        await rm(tmp, { force: true });
      }
    }
    return true;
  }

  // Reserve capacity and write in one Postgres statement across all instances.
  // The conflict key enforces one current choice even across simultaneous tabs.
  const change = token === null
    ? sql`DELETE FROM ticker_stock_votes WHERE voter = ${voter} AND EXISTS (SELECT FROM allowed)`
    : sql`INSERT INTO ticker_stock_votes (voter, token)
          SELECT ${voter}, ${token} FROM allowed
          ON CONFLICT (voter) DO UPDATE SET token = excluded.token
          WHERE ticker_stock_votes.token <> excluded.token`;
  const { rows } = await db.execute(sql`
    WITH cleanup AS (
      DELETE FROM ticker_stock_vote_limits WHERE created_at < now() - interval '10 minutes'
    ), allowed AS (
      INSERT INTO ticker_stock_vote_limits (bucket, hits) VALUES (${bucket}, 1)
      ON CONFLICT (bucket) DO UPDATE SET hits = ticker_stock_vote_limits.hits + 1
        WHERE ticker_stock_vote_limits.hits < 20
      RETURNING 1
    ), changed AS (${change})
    SELECT EXISTS (SELECT FROM allowed) AS accepted`);
  return rows[0]?.accepted === true;
}
