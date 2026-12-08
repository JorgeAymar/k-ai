import "server-only";
import { headers } from "next/headers";
import { db, authSchema } from "./db";
import { sha256 } from "./crypto";
import { clientIp } from "./client-ip";
import { requestId } from "./request-id";
import type { AuditAction, Outcome } from "./audit-actions";

/**
 * Registro de actividad (auth.audit_log, solo se añade). Reglas:
 * - nunca contraseñas, códigos, tokens, textos de correo, nombres de alimentos, pesos ni fotos;
 * - el correo solo como hash (emailRef) y la IP solo como hash;
 * - auditar nunca rompe la acción del usuario.
 */
type Meta = Record<string, string | number | boolean | null | undefined>;
export type AuditOpts = { outcome?: Outcome; source?: "web" | "cron" | "system"; meta?: Meta; requestId?: string; noIp?: boolean };

/** Únicas claves que se guardan en meta: cualquier otra se descarta. */
const META_KEYS = new Set([
  "method", "reason", "status", "service", "path", "model", "latencyMs", "items", "count", "sent", "skipped", "failed",
  "candidates", "users", "cleared", "deleted", "sessions", "loginTokens", "audit", "id", "mealId", "value", "locale",
  "timezone", "via", "error", "digest", "route", "source", "photo", "purpose", "rows", "tool",
]);

export function cleanMeta(meta?: Meta): Record<string, string | number | boolean> | null {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(meta ?? {})) {
    if (!META_KEYS.has(k) || v === null || v === undefined) continue;
    if (typeof v === "number" || typeof v === "boolean") out[k] = v;
    else if (typeof v === "string" && !v.includes("@")) out[k] = v.slice(0, 120);
  }
  return Object.keys(out).length ? out : null;
}

/** Referencia a un correo sin guardarlo (para intentos de entrada sin cuenta). */
export const emailRef = (email: string) => `email:${sha256(email.trim().toLowerCase()).slice(0, 16)}`;

/** Código corto de un error, sin su mensaje (los mensajes pueden llevar datos de la consulta). */
export function errorCode(e: unknown): string {
  const x = e as { status?: unknown; code?: unknown; name?: unknown; cause?: { code?: unknown } } | null;
  if (typeof x?.status === "number") return `http_${x.status}`;
  const code = x?.code ?? x?.cause?.code;
  return String(typeof code === "string" ? code : x?.name ?? "Error").slice(0, 40);
}

// Los rechazos los puede provocar cualquiera sin sesión: tope por (acción, IP) para que no inunden la tabla.
const DENIED_MAX = 60, DENIED_WINDOW_MS = 15 * 60_000;
const denied = new Map<string, { n: number; since: number }>();
function flooding(key: string) {
  const now = Date.now();
  if (denied.size > 5000) denied.clear();
  const e = denied.get(key);
  if (!e || now - e.since > DENIED_WINDOW_MS) { denied.set(key, { n: 1, since: now }); return false; }
  return ++e.n > DENIED_MAX;
}

async function requestSource(): Promise<"web" | "cron" | "system"> {
  try { return (await headers()).get("x-audit-source") === "cron" ? "cron" : "web"; } catch { return "system"; }
}

export async function audit(actorId: string | null, action: AuditAction, target?: string, opts: AuditOpts = {}): Promise<void> {
  try {
    const ip = opts.noIp ? "local" : await clientIp().catch(() => "local");
    const outcome = opts.outcome ?? "ok";
    if (outcome === "denied" && ip !== "local" && flooding(`${action}|${ip}`)) return;
    await db.insert(authSchema.auditLog).values({
      actorId, action, target: target ?? null, outcome,
      source: opts.source ?? (await requestSource()),
      requestId: opts.requestId ?? (await requestId()),
      meta: cleanMeta(opts.meta),
      ipHash: ip !== "local" ? sha256(ip).slice(0, 16) : null,
    });
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "audit failed", action, error: errorCode(e) }));
  }
}

/** Ejecuta una operación y registra su resultado (ok o error). El error se vuelve a lanzar. */
export async function audited<T>(
  actorId: string | null, action: AuditAction, fn: () => Promise<T>, opts: { target?: string; meta?: Meta } = {},
): Promise<T> {
  let result: T;
  try {
    result = await fn();
  } catch (e) {
    await audit(actorId, action, opts.target, { outcome: "error", meta: { ...opts.meta, error: errorCode(e) } });
    throw e;
  }
  await audit(actorId, action, opts.target, opts.meta ? { meta: opts.meta } : undefined);
  return result;
}
