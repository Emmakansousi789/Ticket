import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { pool } from "./client.js";

/**
 * Minimal forward-only migration runner. Reads `migrations/*.sql` in lexical
 * order and applies each within a transaction, recording it in
 * `schema_migrations`. For a real deployment this is replaced by a managed
 * migration tool (Flyway / Atlas / Drizzle Kit), but keeping it dependency-free
 * here means the schema is reproducible from a single SQL directory.
 */
export async function migrate(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const dir = new URL("../../migrations", import.meta.url);
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();

  for (const file of files) {
    const { rowCount } = await pool.query("SELECT 1 FROM schema_migrations WHERE name = $1", [
      file,
    ]);
    if ((rowCount ?? 0) > 0) continue;

    const sql = await readFile(join(dir.pathname, file), "utf8");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
      await client.query("COMMIT");
      console.log(`[migrate] applied ${file}`);
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }
}

// Run directly when invoked as a script.
if (import.meta.url === `file://${process.argv[1]}`) {
  migrate()
    .then(() => pool.end())
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
