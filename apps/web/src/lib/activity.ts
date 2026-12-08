import "server-only";
import { and, desc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { db, authSchema } from "./db";
import { AUDIT_GROUPS, OUTCOMES, type AuditGroup, type Outcome } from "./audit-actions";

const { auditLog, users } = authSchema;
export const PAGE_SIZE = 50;
export const CSV_MAX_ROWS = 10_000;

export type ActivityFilters = { group?: AuditGroup; user?: string; outcome?: Outcome; q?: string; page: number };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Parámetros de la URL → filtros válidos (lo que no se reconoce se ignora). */
export function parseFilters(p: Record<string, string | string[] | undefined>): ActivityFilters {
  const s = (k: string) => (typeof p[k] === "string" ? (p[k] as string).trim() : "");
  const group = s("group"), user = s("user"), outcome = s("outcome");
  return {
    group: Object.hasOwn(AUDIT_GROUPS, group) ? (group as AuditGroup) : undefined,
    user: UUID.test(user) ? user : undefined,
    outcome: (OUTCOMES as readonly string[]).includes(outcome) ? (outcome as Outcome) : undefined,
    q: s("q").slice(0, 64) || undefined,
    page: Math.min(10_000, Math.max(1, Math.trunc(Number(s("page"))) || 1)),
  };
}

export function filterQuery(f: ActivityFilters, page?: number) {
  const q = new URLSearchParams();
  if (f.group) q.set("group", f.group);
  if (f.user) q.set("user", f.user);
  if (f.outcome) q.set("outcome", f.outcome);
  if (f.q) q.set("q", f.q);
  if (page && page > 1) q.set("page", String(page));
  const s = q.toString();
  return s ? `?${s}` : "";
}

function where(f: ActivityFilters): SQL | undefined {
  return and(
    f.group ? inArray(auditLog.action, [...AUDIT_GROUPS[f.group]]) : undefined,
    // "De una persona": lo que hizo y lo que otros hicieron sobre su cuenta.
    f.user ? or(eq(auditLog.actorId, f.user), eq(auditLog.target, f.user)) : undefined,
    f.outcome ? eq(auditLog.outcome, f.outcome) : undefined,
    // Id de petición, o la "Referencia" (digest) que muestra la pantalla de error.
    f.q ? or(eq(auditLog.requestId, f.q), sql`${auditLog.meta}->>'digest' = ${f.q}`) : undefined,
  );
}

/** Más reciente primero, con el correo de quien actuó (solo para administradores: llamar tras requireAdmin). */
export function activityRows(f: ActivityFilters, limit: number, offset: number) {
  return db.select({
    id: auditLog.id, at: auditLog.at, action: auditLog.action, outcome: auditLog.outcome, source: auditLog.source,
    requestId: auditLog.requestId, actorId: auditLog.actorId, email: users.email, target: auditLog.target, meta: auditLog.meta,
  }).from(auditLog).leftJoin(users, eq(users.id, auditLog.actorId))
    .where(where(f)).orderBy(desc(auditLog.at), desc(auditLog.id)).limit(limit).offset(offset);
}

/** Celda CSV segura (comillas y fórmulas de hoja de cálculo). */
export function csvCell(v: unknown) {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export const localTime = (d: Date, timeZone: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "medium" }).format(d);
