import "server-only";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
/** Código de invitación legible: KAI-XXXX-XXXX (sin caracteres ambiguos). */
export function inviteCode() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = randomBytes(8);
  const part = (o: number) => Array.from({ length: 4 }, (_, i) => A[b[o + i]! % A.length]).join("");
  return `KAI-${part(0)}-${part(4)}`;
}
export const normalizeCode = (c: string) => c.trim().toUpperCase();
/** Código de acceso de 4 dígitos (0000-9999), uniforme. */
export const loginCode = () => String(randomInt(0, 10_000)).padStart(4, "0");
/** Hash del código con sal (id del token): así el mismo código no produce el mismo hash en otro token. */
export const codeHash = (tokenId: string, code: string) => sha256(`${tokenId}:${code}`);
export const safeEqual = (a: string, b: string) => {
  // Se comparan longitudes en BYTES (UTF-8): con caracteres no ASCII, la misma longitud en texto puede dar buffers distintos y timingSafeEqual lanzaría.
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
