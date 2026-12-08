import { and, eq, isNull } from "drizzle-orm";
import { db, authSchema } from "./db";
import { codeHash, loginCode, randomToken, sha256 } from "./crypto";
import { LOGIN_TTL_MS } from "./login";

const { loginTokens } = authSchema;

/** Retira los códigos pendientes del correo (pedir uno nuevo invalida los anteriores). */
export const retirePending = (email: string) =>
  db.update(loginTokens).set({ usedAt: new Date() }).where(and(eq(loginTokens.email, email), isNull(loginTokens.usedAt)));

/**
 * Crea un token de acceso normal: retira los pendientes, código de 4 dígitos guardado como codeHash(id, código)
 * y token del enlace. No envía nada; quien llama decide cómo entregar el código.
 */
export async function createLoginCode(email: string, ttlMs: number = LOGIN_TTL_MS) {
  await retirePending(email);
  const token = randomToken();
  const code = loginCode();
  const expiresAt = new Date(Date.now() + ttlMs);
  const [lt] = await db.insert(loginTokens).values({ tokenHash: sha256(token), email, expiresAt }).returning({ id: loginTokens.id });
  await db.update(loginTokens).set({ codeHash: codeHash(lt!.id, code) }).where(eq(loginTokens.id, lt!.id));
  return { token, code, expiresAt };
}

/** Código de respaldo (decisión del dueño): activo salvo BACKUP_CODE_ENABLED=false. */
export const backupCodeEnabled = () => !["false", "0", "off"].includes((process.env.BACKUP_CODE_ENABLED ?? "").trim().toLowerCase());

/** Minutos de vida del código de respaldo (BACKUP_CODE_TTL_MINUTES, por defecto 15). */
export function backupCodeTtlMinutes() {
  const n = Number(process.env.BACKUP_CODE_TTL_MINUTES);
  return Number.isFinite(n) && n >= 1 && n <= 24 * 60 ? Math.floor(n) : 15;
}
