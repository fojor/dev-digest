import postgres from 'postgres';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { schema } from './schema.js';

export type Db = PostgresJsDatabase<typeof schema>;

export interface DbHandle {
  db: Db;
  sql: postgres.Sql;
  close: () => Promise<void>;
}

/**
 * Create a Drizzle client over postgres-js. Used by the app (one shared handle)
 * and by the Testcontainers harness (per-test handle).
 */
/** Default size of the postgres.js connection pool. */
export const DEFAULT_POOL_MAX = 10;

export function createDb(databaseUrl: string, opts?: { max?: number; idleTimeoutSec?: number }): DbHandle {
  const sql = postgres(databaseUrl, {
    max: opts?.max ?? DEFAULT_POOL_MAX,
    idle_timeout: opts?.idleTimeoutSec,
  });
  const db = drizzle(sql, { schema });
  return {
    db,
    sql,
    close: async () => {
      await sql.end({ timeout: 5 });
    },
  };
}
