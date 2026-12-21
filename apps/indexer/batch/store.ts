import { and, eq, getTableColumns, getTableName } from "drizzle-orm";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";

type Row = Record<string, unknown>;

/**
 * The subset of Ponder's write API used by tribes.ts and clock.ts. Everything,
 * including reads for update callbacks, is on the transaction holding the cursor.
 * Resolve conflict targets from the real schema, including composite keys.
 */
export function eventStore(client: PoolClient) {
  const sql = drizzle(client, { casing: "snake_case" });
  function keys(table: PgTable) {
    const { columns, primaryKeys } = getTableConfig(table);
    const primary = primaryKeys[0]?.columns ?? columns.filter((c) => c.primary);
    if (!primary.length) throw new Error("Missing primary key on " + getTableName(table));
    return primary;
  }

  function whereKey(table: PgTable, key: Row) {
    const columns = Object.entries(getTableColumns(table));
    return and(...keys(table).map((primary) => {
      const entry = columns.find(([, col]) => col.name === primary.name);
      if (!entry || key[entry[0]] == null) throw new Error("Incomplete key on " + getTableName(table));
      return eq(entry[1], key[entry[0]]);
    }));
  }

  async function find(table: PgTable, key: Row): Promise<Row | null> {
    const [row] = await sql.select().from(table).where(whereKey(table, key)).limit(1);
    return row ?? null;
  }

  function insert(table: PgTable) {
    return {
      values(values: Row | Row[]) {
        const query = sql.insert(table).values(Array.isArray(values) ? values : [values]);
        // Drizzle builders are lazy. A plain await executes the insert exactly once.
        return {
          then: query.then.bind(query),
          onConflictDoNothing: () => query.onConflictDoNothing(),
          onConflictDoUpdate(set: Row) {
            return query.onConflictDoUpdate({ target: keys(table), set });
          },
        };
      },
    };
  }

  function update(table: PgTable, key: Row) {
    return {
      async set(input: Row | ((row: Row) => Row)) {
        let patch: Row;
        if (typeof input === "function") {
          const current = await find(table, key);
          if (!current) throw new Error("Missing row in " + getTableName(table));
          patch = input(current);
        } else {
          patch = input;
        }
        const result = await sql.update(table).set(patch).where(whereKey(table, key));
        if (result.rowCount !== 1) throw new Error("Unexpected update count in " + getTableName(table));
      },
    };
  }
  return { sql, find, insert, update };
}
