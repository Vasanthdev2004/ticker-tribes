// Compare both directions, including nulls and duplicates, after a dual Anvil run.
import assert from "node:assert/strict";
import pg from "pg";

const url = new URL(process.env.TEST_DATABASE_URL);
assert.equal(url.hostname, "127.0.0.1");
assert.match(url.pathname, /^\/tribes_e2e_[a-z0-9_]+$/);
assert.equal(url.search, "");
const client = new pg.Client({ connectionString: url.href });
await client.connect();
try {
  const { rows } = await client.query("SELECT value->'table_names' AS names FROM e2e._ponder_meta WHERE key='app'");
  const tables = rows[0].names;
  assert.ok(tables.length > 0);
  for (const table of tables) {
    assert.match(table, /^[a-z_]+$/);
    const source = 'SELECT * FROM e2e."' + table + '"';
    const target = 'SELECT * FROM e2e_batch_v1."' + table + '"';
    const result = await client.query(
      "(" + source + " EXCEPT ALL " + target + ") UNION ALL (" + target + " EXCEPT ALL " + source + ") LIMIT 1",
    );
    assert.equal(result.rowCount, 0, "Mismatched table " + table);
  }
  console.log("Matching Ponder and batch rows in all", tables.length, "tables");
} finally {
  await client.end();
}
