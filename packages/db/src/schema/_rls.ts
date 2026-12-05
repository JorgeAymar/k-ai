import { sql } from "drizzle-orm";
import { pgPolicy, uuid } from "drizzle-orm/pg-core";

/** Usuario de la transacción actual (fijado por withUser). */
export const currentUserId = sql`nullif(current_setting('app.user_id', true), '')::uuid`;

/** Columna user_id obligatoria para toda tabla con datos de usuario. */
export const userIdCol = () => uuid("user_id").notNull();

/** Política: cada usuario solo lee y escribe sus filas. */
export const ownerOnly = (table: { userId: unknown }) =>
  pgPolicy("owner_only", {
    for: "all",
    using: sql`user_id = ${currentUserId}`,
    withCheck: sql`user_id = ${currentUserId}`,
  });
