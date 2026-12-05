import "server-only";
import { createHash, randomBytes } from "node:crypto";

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
