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
export async function migrate(options: { baselineThrough?: string } = {}): Promise<void> {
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

    // Baseline mode: a database whose schema was created outside this runner
    // (drizzle-kit push, or the SQL run by hand) has no `schema_migrations`
    // rows, so re-running 0001 dies on `CREATE TYPE user_role already exists`
    // and every later migration is blocked behind it. `--baseline <file>`
    // records migrations UP TO AND INCLUDING <file> without executing them,
    // then carries on applying the rest normally. The cut-off is mandatory:
    // baselining everything would silently mark migrations as applied that
    // never ran, leaving the schema behind the code with no error.
    if (options.baselineThrough && file <= options.baselineThrough) {
      await pool.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
      console.log(`[migrate] BASELINED (not executed) ${file}`);
      continue;
    }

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
  const args = process.argv.slice(2);
  const baselineAt = args.indexOf("--baseline");
  const baselineThrough = baselineAt === -1 ? undefined : args[baselineAt + 1];
  if (baselineAt !== -1 && !baselineThrough) {
    console.error(
      "usage: npm run migrate:baseline -- <last-migration-already-in-the-db>\n" +
        "  e.g. npm run migrate:baseline -- 0004_email_verification.sql",
    );
    process.exit(1);
  }
  if (baselineThrough) {
    console.warn(
      `[migrate] --baseline ${baselineThrough}: recording migrations up to and ` +
        `including that file WITHOUT running them. Everything after it still runs.`,
    );
  }
  migrate({ baselineThrough })
    .then(() => pool.end())
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
