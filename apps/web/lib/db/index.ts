import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "./schema";

type Db = NeonHttpDatabase<typeof schema>;
let real: Db | undefined;

/** Connects on first use, so the build and the site pages need no DATABASE_URL; only the routes that use it do. */
function connect(): Db {
  if (real) return real;
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  real = drizzle(neon(process.env.DATABASE_URL), { schema });
  return real;
}

export const db = new Proxy({} as Db, {
  get(_, key) {
    const target = connect();
    const value = Reflect.get(target, key);
    return typeof value === "function" ? value.bind(target) : value;
  },
});
