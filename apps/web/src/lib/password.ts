import "server-only";
import { randomBytes, scrypt as _scrypt, timingSafeEqual } from "node:crypto";

type ScryptOpts = { N: number; r: number; p: number; maxmem: number };
const scrypt = (pw: string, salt: Buffer, len: number, o: ScryptOpts) =>
  new Promise<Buffer>((ok, ko) => _scrypt(pw, salt, len, o, (e, k) => (e ? ko(e) : ok(k))));

const PARAMS: ScryptOpts = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const LEN = 32;

import { MIN_PASSWORD, MAX_PASSWORD } from "./password-rules";
export { MIN_PASSWORD };
export const MAX_FAILED_LOGINS = 10;
export const LOCK_MINUTES = 15;

/** Hash con scrypt: "scrypt$N$r$p$salt$hash" (base64url). Nunca se guarda la contraseña. */
export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(pw.normalize("NFKC"), salt, LEN, PARAMS);
  return `scrypt$${PARAMS.N}$${PARAMS.r}$${PARAMS.p}$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

/** Compara en tiempo constante. Si no hay hash, igual calcula uno (no revela si la cuenta existe). */
export async function verifyPassword(pw: string, stored: string | null | undefined): Promise<boolean> {
  if (!stored) { await scrypt("x", randomBytes(16), LEN, PARAMS); return false; }
  const [alg, N, r, p, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const want = Buffer.from(hash, "base64url");
  const got = await scrypt(pw.normalize("NFKC"), Buffer.from(salt, "base64url"), want.length,
    { N: Number(N), r: Number(r), p: Number(p), maxmem: PARAMS.maxmem });
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Reglas: 8 a 128 caracteres, al menos una letra y un número, sin contener el usuario del correo. */
export function passwordProblem(pw: string, email?: string): "short" | "long" | "weak" | "email" | null {
  if (pw.length < MIN_PASSWORD) return "short";
  if (pw.length > MAX_PASSWORD) return "long";
  if (!/\p{L}/u.test(pw) || !/\d/.test(pw)) return "weak";
  const local = email?.split("@")[0]?.toLowerCase();
  if (local && local.length >= 3 && pw.toLowerCase().includes(local)) return "email";
  return null;
}
