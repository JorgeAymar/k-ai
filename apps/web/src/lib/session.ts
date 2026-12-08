import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt } from "drizzle-orm";
import { db, authSchema } from "./db";
import { randomToken, sha256 } from "./crypto";
import { audit } from "./audit";

const { sessions, users } = authSchema;
export const COOKIE = "kai_session";
const MAX_AGE_S = 30 * 24 * 3600;

export type User = typeof users.$inferSelect;

/** Usuario de la sesión actual (o null). Cacheado por request. */
export const getUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await db
    .select({ user: users, sessionId: sessions.id, lastSeenAt: sessions.lastSeenAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  if (!row || row.user.status !== "active") return null;
  if (Date.now() - row.lastSeenAt.getTime() > 10 * 60_000) {
    await db.update(sessions).set({ lastSeenAt: new Date() }).where(eq(sessions.id, row.sessionId));
  }
  return row.user;
});

export async function requireUser(): Promise<User> {
  const u = await getUser();
  if (!u) redirect("/login");
  return u;
}

export async function requireAdmin(): Promise<User> {
  const u = await requireUser();
  if (u.role !== "admin") {
    await audit(u.id, "admin_denied", undefined, { outcome: "denied" });
    redirect("/");
  }
  return u;
}

export async function currentSessionHash() {
  const t = (await cookies()).get(COOKIE)?.value;
  return t ? sha256(t) : null;
}

export async function createSession(userId: string) {
  const token = randomToken();
  const ua = (await headers()).get("user-agent")?.slice(0, 200) ?? null;
  // La sesión que este navegador ya tuviera deja de valer (no quedan tokens antiguos vivos).
  const previous = await currentSessionHash();
  if (previous) await db.delete(sessions).where(eq(sessions.tokenHash, previous));
  await db.insert(sessions).values({
    tokenHash: sha256(token), userId, userAgent: ua, expiresAt: new Date(Date.now() + MAX_AGE_S * 1000),
  });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: MAX_AGE_S,
  });
  await audit(userId, "session_create");
}

export async function destroySession() {
  const h = await currentSessionHash();
  const gone = h ? await db.delete(sessions).where(eq(sessions.tokenHash, h)).returning({ userId: sessions.userId }) : [];
  (await cookies()).delete(COOKIE);
  if (gone[0]) await audit(gone[0].userId, "logout");
}
