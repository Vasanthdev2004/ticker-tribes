import { setTimeout as delay } from "node:timers/promises";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import api from "../src/api";
import "../src/clock";
import "../src/tribes";
import { baseRpc } from "./base";
import { bootstrap, cursor } from "./bootstrap";
import { config, pool } from "./database";
import { advance } from "./sync";

const rpc = baseRpc(config);
const stop = new AbortController();
let lastSuccess = 0;
let failures = 0;
let height = 0;
let timestamp = 0;

const app = new Hono()
  .use(cors({ origin: "*", maxAge: 86400 }))
  .get("/health", (c) => c.text(""))
  .get("/ready", async (c) => {
    if (!lastSuccess || stop.signal.aborted) return c.text("Waiting for Base sync", 503);
    // Railway also checks this endpoint after deployment. Keep serving the last
    // committed snapshot during an RPC outage, as long as the database is readable.
    if (Date.now() - lastSuccess > 60_000) await cursor(pool, config);
    return c.text("");
  })
  .get("/status", async (c) => {
    if (!lastSuccess) return c.text("Waiting for Base sync", 503);
    const { number, timestamp } = await cursor(pool, config);
    return c.json({ base: { id: 8453, block: { number, timestamp } } });
  })
  .get("/metrics", (c) => c.text([
    "process_resident_memory_bytes " + process.memoryUsage().rss,
    'ponder_indexing_timestamp{chain="base"} ' + timestamp,
    "tribes_indexed_block " + height,
    "tribes_sync_errors_total " + failures,
    "tribes_last_sync_seconds " + Math.floor(lastSuccess / 1000),
    "",
  ].join("\n")))
  .use(async (c, next) => {
    if (!lastSuccess) return c.text("Waiting for Base sync", 503);
    await next();
  })
  .route("/", api)
  .onError((_error, c) => c.json({ error: "Indexer query unavailable" }, 503));

const server = serve({ fetch: app.fetch, port: config.port, hostname: "0.0.0.0" });
for (const name of ["SIGTERM", "SIGINT"] as const) {
  process.once(name, () => {
    stop.abort();
    server.close();
  });
}

async function run() {
  let initialized = false;
  let backoff = 1_000;
  let lastReport = 0;
  while (!stop.signal.aborted) {
    let wait = config.pollMs;
    try {
      if (!initialized) {
        await rpc.check();
        const state = await bootstrap(pool, config, rpc.block);
        initialized = true;
        console.log("Resuming registry at Base block", state.number);
      }
      const head = await rpc.head();
      const result = await advance(pool, config, rpc, head);
      height = result.cursor.number;
      timestamp = result.cursor.timestamp;
      if (result.caughtUp) {
        lastSuccess = Date.now();
        if (lastSuccess - lastReport >= 900_000) {
          console.log("Registry caught up", { height, timestamp, rssMiB: Math.round(process.memoryUsage().rss / 1048576) });
          lastReport = lastSuccess;
        }
      } else {
        // Ponder's initial snapshot can be ahead of the first safe head.
        wait = result.waiting ? Math.min(config.pollMs, 5_000) : 50;
      }
      backoff = 1_000;
    } catch (error) {
      failures++;
      // Keep URLs, SQL arguments and provider credentials out of the logs.
      const kind = error instanceof Error ? error.name : "Exception";
      const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
      const reason = error instanceof Error && /^[A-Za-z0-9 _.,:()-]{1,100}$/.test(error.message) ? error.message : "";
      console.warn("Registry batch failed", { height, kind, code, reason, retryMs: backoff });
      wait = backoff;
      backoff = Math.min(60_000, backoff * 2);
    }
    if (stop.signal.aborted) break;
    await delay(wait, undefined, { signal: stop.signal }).catch(() => {});
  }
  await pool.end();
}
void run();
