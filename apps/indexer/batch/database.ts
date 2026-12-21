import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { settings } from "./settings";

export const config = settings(process.env);
export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  // Keep the original Ponder tables out of the write search path, even on startup.
  options: "-c search_path=" + config.schema + " -c statement_timeout=15000 -c idle_in_transaction_session_timeout=90000",
  max: 4,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  application_name: "tribes-batch",
});
pool.on("error", () => console.warn("Idle database connection lost"));
export const db = drizzle(pool, { casing: "snake_case" });
