import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { parse as parseConnectionString } from "pg-connection-string";
import { env } from "../config/env.js";
import { SUPABASE_ROOT_CA_2021 } from "../lib/supabaseCa.js";
import * as schema from "./schema.js";
import { authContext } from "./authContext.js";

const { Pool } = pg;

/**
 * A Pool that stamps every checked-out connection with the current user id via
 * `app.current_user_id`, so the Row-Level Security policies (see
 * migrations/0003_rls.sql) can restrict rows to the authenticated user.
 *
 * Supabase note: the session state set here survives on the Supabase SESSION
 * pooler (port 5432) and the direct connection, but NOT on the transaction
 * pooler (port 6543), which assigns a new backend per transaction. Use the
 * session pooler (or direct) connection string for this app.
 *
 * The value is read from AsyncLocalStorage (set by the auth middleware) and
 * re-set on every checkout, so a pooled connection never leaks one request's
 * user id into another.
 */
type ConnectCallback = (
  err: Error | undefined,
  client: pg.PoolClient | undefined,
  done: (release?: unknown) => void,
) => void;

class TenantPool extends Pool {
  private async stamp(client: pg.PoolClient): Promise<void> {
    const userId = authContext.getStore()?.userId ?? "";
    await client.query("SELECT set_config('app.current_user_id', $1, false)", [userId]);
  }

  // `pg.Pool.query()` calls `connect(callback)` internally, while our code and
  // the migration runner call `connect()` (promise form). Overriding only the
  // promise signature silently drops the callback and makes `pool.query()`
  // hang forever, so BOTH overloads must be preserved and stamped.
  override connect(): Promise<pg.PoolClient>;
  override connect(cb: ConnectCallback): void;
  override connect(cb?: ConnectCallback): Promise<pg.PoolClient> | void {
    if (!cb) {
      return super.connect().then(async (client) => {
        await this.stamp(client);
        return client;
      });
    }
    super.connect((err, client, done) => {
      if (err || !client) {
        cb(err, client, done);
        return;
      }
      this.stamp(client).then(
        () => cb(undefined, client, done),
        (stampErr: Error) => cb(stampErr, client, done),
      );
    });
  }
}

// The connection string is parsed into explicit fields so `DATABASE_SSL` is the
// single authority for TLS: a `?sslmode=` baked into a Supabase URL (which
// node-postgres maps to strict cert verification) can't silently override it.
const dbConn = parseConnectionString(env.DATABASE_URL);

/**
 * TLS policy for the DB connection. "ca" is the production mode: the Supabase
 * session pooler presents a chain self-signed by Supabase's own Root 2021 CA,
 * which system-trust verification rejects, so the CA is pinned (embedded in
 * lib/supabaseCa.ts, no filesystem lookup — this runs in a lambda) and
 * verification is enforced against it. Verified against the live pooler; the
 * CA is valid through 2031-04-26.
 */
function sslConfig(): pg.ConnectionConfig["ssl"] {
  if (env.DATABASE_SSL === "off") return undefined;
  if (env.DATABASE_SSL === "no-verify") return { rejectUnauthorized: false };
  if (env.DATABASE_SSL === "require") return { rejectUnauthorized: true };
  return { ca: SUPABASE_ROOT_CA_2021, rejectUnauthorized: true };
}

export const pool = new TenantPool({
  host: dbConn.host ?? undefined,
  port: dbConn.port ? Number(dbConn.port) : undefined,
  user: dbConn.user ?? undefined,
  password: dbConn.password ?? undefined,
  database: dbConn.database ?? undefined,
  ssl: sslConfig(),
  // Supabase's Nano plan allows ~15 direct connections per user+db at the
  // shared pooler. This app also runs as Vercel lambda instances, each with
  // its own pool, so the per-instance cap must stay well under the plan limit
  // or mass testing exhausts the pooler and every request 500s. 3 x ~10
  // concurrent lambdas fits inside the ceiling; raise BOTH numbers together
  // (Supabase pool size and this value) if the plan is upgraded.
  max: env.DB_POOL_MAX,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  // Bound how long a request waits for a connection before failing. Without
  // this a pool exhaustion event holds requests open indefinitely.
  statement_timeout: env.DB_STATEMENT_TIMEOUT_MS,
  query_timeout: env.DB_STATEMENT_TIMEOUT_MS,
});

export const db: NodePgDatabase<typeof schema> = drizzle(pool, { schema });

export type Db = typeof db;

/** The query surface shared by the global db and db.transaction() clients. */
export type QueryExecutor = Pick<Db, "select" | "insert" | "update" | "delete">;
