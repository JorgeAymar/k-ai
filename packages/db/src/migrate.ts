import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_ADMIN_URL });
try {
  await migrate(drizzle(pool), { migrationsFolder: new URL("../migrations", import.meta.url).pathname });
  console.log("Migraciones aplicadas.");
} catch (err) {
  console.error("Error en migración:", err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
