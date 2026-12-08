import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";

export type Db<S extends Record<string, unknown> = Record<string, never>> = NodePgDatabase<S>;

/** Crea el cliente Drizzle con el rol propio del servicio (sin BYPASSRLS). */
export function createDb<S extends Record<string, unknown>>(url: string, schema: S): Db<S> {
  const pool = new pg.Pool({ connectionString: url, max: Number(process.env.DB_POOL_MAX) || 10 });
  return drizzle(pool, { schema });
}

/**
 * Ejecuta `fn` en una transacción con `app.user_id` fijado: las políticas RLS
 * de Postgres filtran por usuario aunque una consulta olvide el WHERE.
 */
export function withUser<S extends Record<string, unknown>, T>(
  db: Db<S>,
  userId: string,
  fn: (tx: Parameters<Parameters<Db<S>["transaction"]>[0]>[0]) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    return fn(tx);
  });
}

export { sql, eq, and, desc, asc, gte, lte, between, inArray, count } from "drizzle-orm";
