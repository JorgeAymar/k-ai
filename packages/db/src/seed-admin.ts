/**
 * Contraseña inicial del administrador (ADMIN_EMAIL + ADMIN_INITIAL_PASSWORD, solo en .env del servidor).
 * Idempotente: solo actúa si el admin aún no tiene contraseña; nunca sobrescribe una ya cambiada.
 * Marca must_change_password: la primera entrada con esa contraseña pide además un código de 4 dígitos enviado
 * al correo. No se obliga a crear otra contraseña (puede cambiarla cuando quiera desde Perfil).
 */
import { randomBytes, scrypt } from "node:crypto";
import pg from "pg";

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const initial = process.env.ADMIN_INITIAL_PASSWORD;
if (!email || !initial) {
  console.log("seed-admin: sin ADMIN_EMAIL o ADMIN_INITIAL_PASSWORD, nada que hacer.");
  process.exit(0);
}

// Mismo formato que apps/web/src/lib/password.ts: scrypt$N$r$p$salt$hash
const N = 2 ** 15, r = 8, p = 1;
const salt = randomBytes(16);
const hash = await new Promise<Buffer>((ok, ko) =>
  scrypt(initial.normalize("NFKC"), salt, 32, { N, r, p, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? ko(e) : ok(k))));
const stored = `scrypt$${N}$${r}$${p}$${salt.toString("base64url")}$${hash.toString("base64url")}`;

const client = new pg.Client({ connectionString: process.env.DATABASE_ADMIN_URL });
await client.connect();
try {
  const res = await client.query(
    `INSERT INTO auth.users (id, email, role, status, password_hash, password_updated_at, must_change_password)
     VALUES (gen_random_uuid(), $1, 'admin', 'active', $2, now(), true)
     ON CONFLICT (email) DO UPDATE
       SET password_hash = EXCLUDED.password_hash, password_updated_at = now(), must_change_password = true, role = 'admin'
       WHERE auth.users.password_hash IS NULL
     RETURNING id`,
    [email, stored],
  );
  console.log(res.rowCount ? "seed-admin: contraseña inicial asignada (al entrar la primera vez se pide un código de 4 dígitos por correo)." : "seed-admin: el admin ya tiene contraseña, sin cambios.");
} finally {
  await client.end();
}
