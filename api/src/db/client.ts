import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { parse as parseConnectionString } from "pg-connection-string";
import { env } from "../config/env.js";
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
const ssl =
  env.DATABASE_SSL === "off" ? undefined : { rejectUnauthorized: env.DATABASE_SSL === "require" };

export const pool = new TenantPool({
  host: dbConn.host ?? undefined,
  port: dbConn.port ? Number(dbConn.port) : undefined,
  user: dbConn.user ?? undefined,
  password: dbConn.password ?? undefined,
  database: dbConn.database ?? undefined,
  ssl,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

export const db: NodePgDatabase<typeof schema> = drizzle(pool, { schema });

export type Db = typeof db;

/** The query surface shared by the global db and db.transaction() clients. */
export type QueryExecutor = Pick<Db, "select" | "insert" | "update" | "delete">;
