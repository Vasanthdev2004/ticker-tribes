// Opt-in integration test. Use the local PostgreSQL fixture from e2e-anvil.sh.
import pg from "pg";
import { expect, it } from "vitest";
import type { Hex } from "viem";
import { tribe } from "../ponder.schema";
import { bootstrap, cursor, decodeCheckpoint, tables, type Header } from "../batch/bootstrap";
import type { Chain, RegistryEvent } from "../batch/base";
import { ponder } from "../batch/handlers";
import { settings } from "../batch/settings";
import { advance } from "../batch/sync";

it.skipIf(!process.env.TEST_DATABASE_URL)("copies Ponder data, rolls back failures and serializes catch-up", async () => {
  const url = new URL(process.env.TEST_DATABASE_URL!);
  expect(url.hostname).toBe("127.0.0.1");
  expect(url.pathname).toMatch(/^\/tribes_e2e_[a-z0-9_]+$/);
  expect(url.search).toBe("");
  const s = settings({
    DATABASE_SCHEMA: "e2e", DATABASE_URL: url.href, REGISTRY_START_BLOCK: "1",
    REGISTRY_ADDRESS: "0x" + "01".repeat(20), RPC_URL: "http://127.0.0.1",
  });
  s.schema = "recovery_" + Date.now();
  const pool = new pg.Pool({ connectionString: url.href, options: "-c search_path=" + s.schema });
  try {
    const row = (await pool.query("SELECT latest_checkpoint FROM e2e._ponder_checkpoint")).rows[0];
    const checkpoint = decodeCheckpoint(row.latest_checkpoint);
    const block = async (n: number): Promise<Header> => ({
      number: n, timestamp: checkpoint.timestamp + Math.floor((n - checkpoint.number) / 5),
      hash: ("0x" + n.toString(16).padStart(64, "0")) as Hex,
    });
    await expect(bootstrap(pool, s, async n => block(n + 1))).rejects.toThrow(/disagrees/);
    expect((await pool.query("SELECT to_regnamespace($1) AS name", [s.schema])).rows[0].name).toBeNull();
    const seed = await bootstrap(pool, s, block);
    for (const table of tables) {
      const old = "SELECT * FROM e2e." + table;
      const copy = "SELECT * FROM " + table;
      const diff = await pool.query("(" + old + " EXCEPT ALL " + copy + ") UNION ALL (" + copy + " EXCEPT ALL " + old + ")");
      expect(diff.rows, table).toEqual([]);
    }

    const height = seed.number + 1;
    const next = await block(height);
    const log: RegistryEvent = {
      name: "fixture", args: {}, logIndex: 0, blockHash: next.hash, blockNumber: height, transactionHash: "0x01",
    };
    let fail = true;
    let ticks = 0;
    ponder.on("fixture", async ({ context }) => {
      await context.db.update(tribe, { id: 1 }).set(row => ({ members: Number(row.members) + 1 }));
      if (fail) throw new Error("interrupted");
    });
    ponder.on("Clock:block", async () => { ticks++; });
    const rpc: Chain = {
      head: async () => next, block, readAt: async () => { throw new Error("unexpected call"); },
      logs: async (from, to) => from <= height && to >= height ? [log] : [],
    };
    const count = async () => (await pool.query("SELECT members FROM tribe WHERE id=1")).rows[0].members;
    const initial = await count();
    await expect(advance(pool, s, rpc, next)).rejects.toThrow("interrupted");
    expect(await count()).toBe(initial);
    expect(await cursor(pool, s)).toEqual(seed);
    fail = false;
    await expect(advance(pool, s, { ...rpc, block: async n => block(n + 1) }, next)).rejects.toThrow(/hash/);
    await expect(advance(pool, s, { ...rpc, block: n => block(n === height ? n + 1 : n) }, next)).rejects.toThrow(/changed/);
    expect(await count()).toBe(initial);
    await Promise.all([advance(pool, s, rpc, next), advance(pool, s, rpc, next)]);
    expect(await count()).toBe(initial + 1);
    expect((await bootstrap(pool, s, block)).number).toBe(height);
    expect((await advance(pool, s, rpc, seed)).waiting).toBe(true);
    await expect(cursor(pool, { ...s, interval: 1 })).rejects.toThrow(/configuration/);

    const end = await block(height + 432_000);
    for (let i = 1; i <= 144; i++) {
      const result = await advance(pool, s, rpc, end);
      expect(result.caughtUp).toBe(i === 144);
      expect(result.cursor.number).toBe(height + 3000 * i);
    }
    expect(ticks).toBe(144);
    expect(await count()).toBe(initial + 1);
    expect((await pool.query("SELECT members FROM e2e.tribe WHERE id=1")).rows[0].members).toBe(initial);
  } finally {
    await pool.end();
  }
});
