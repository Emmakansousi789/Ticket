/**
 * Read-only database diagnostic: how far the schema has actually migrated, and
 * which accounts exist.
 *
 * This exists because "is the production schema current?" is the question you
 * ask when a deploy starts returning 500, and answering it used to mean pasting
 * a multi-line JavaScript blob into a terminal — which breaks on zsh (`!` is
 * history expansion), on quoting, and on any difference between a developer's
 * shell and the operator's.
 *
 * It talks to Postgres directly through `pg` rather than importing the app's
 * client, deliberately: no config validation, no dotenv override, no RLS
 * session stamping. It only ever runs SELECTs.
 *
 * Usage against production:
 *
 *   env -u PORT node --env-file=$HOME/.ticket-prod.env --import tsx scripts/dbCheck.ts
 *
 * `env -u PORT` because this repo's shells leak a PORT=0, and Node's
 * --env-file does not override variables already exported.
 */
import pg from "pg";

const { Pool } = pg;
const { parse: parseConnectionString } = await import("pg-connection-string");

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set. Pass it with --env-file=<file>.");
  process.exit(1);
}

// Mirror src/db/client.ts: DATABASE_SSL is the single authority for TLS, so a
// ?sslmode= baked into the URL cannot silently override it.
const sslMode = process.env.DATABASE_SSL ?? "off";
const conn = parseConnectionString(databaseUrl);
const ssl = sslMode === "off" ? undefined : { rejectUnauthorized: sslMode === "require" };

const pool = new Pool({
  host: conn.host ?? undefined,
  port: conn.port ? Number(conn.port) : undefined,
  user: conn.user ?? undefined,
  password: conn.password ?? undefined,
  database: conn.database ?? undefined,
  ssl,
  connectionTimeoutMillis: 10_000,
});

const QUERIES = {
  // to_regclass returns NULL rather than erroring when the table is absent,
  // which is the whole point: a database whose schema predates the migration
  // runner has no bookkeeping table at all.
  migrationsTable: "select to_regclass('public.schema_migrations') as name",
  migrations: "select name, applied_at from schema_migrations order by name",
  userColumns:
    "select column_name from information_schema.columns where table_name = 'users' order by ordinal_position",
  users: "select email from users order by email",
} as const;

function line(label: string, value: string): void {
  console.log(`${label.padEnd(22)} ${value}`);
}

try {
  const host = conn.host ?? "unknown";
  line("database", `${conn.database ?? "unknown"} @ ${host}:${conn.port ?? 5432}`);
  line("ssl mode", sslMode);

  const table = await pool.query(QUERIES.migrationsTable);
  if (table.rows[0]?.name) {
    const applied = await pool.query(QUERIES.migrations);
    line("migrations recorded", String(applied.rowCount ?? 0));
    for (const row of applied.rows as { name: string; applied_at: Date }[]) {
      const when = row.applied_at instanceof Date ? row.applied_at.toISOString().slice(0, 10) : "?";
      console.log(`    ${row.name}  (${when})`);
    }
  } else {
    line("migrations recorded", "NONE — schema_migrations table does not exist");
    console.log("    The schema was created outside the migration runner.");
    console.log("    Running migrate will fail on 0001 (CREATE TYPE already exists).");
    console.log("    Adopt it with: migrate.ts --baseline <last-migration-already-present>");
  }

  // The users table is guaranteed to be missing columns on a partly-migrated
  // database — that is the failure being diagnosed. Ask for the columns that
  // actually exist so the account list still prints instead of erroring out on
  // whichever migration has not run.
  const columns = await pool.query(QUERIES.userColumns);
  const present = new Set((columns.rows as { column_name: string }[]).map((r) => r.column_name));
  line("users columns", `${present.size} (code expects 23)`);

  const optional = ["role", "email_verified"].filter((c) => present.has(c));
  const users = await pool.query(
    `select email${optional.map((c) => `, ${c}`).join("")} from users order by email`,
  );
  if ((users.rowCount ?? 0) === 0) {
    line("users", "none — run the seed to create the demo accounts");
  } else {
    line("users", String(users.rowCount));
    for (const row of users.rows as Record<string, unknown> & { email: string }[]) {
      const bits: string[] = [];
      if (row.role) bits.push(String(row.role));
      if (typeof row.email_verified === "boolean") {
        bits.push(row.email_verified ? "verified" : "UNVERIFIED");
      }
      console.log(`    ${row.email}${bits.length ? `  (${bits.join(", ")})` : ""}`);
    }
  }
} catch (err) {
  console.error("ERROR:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
