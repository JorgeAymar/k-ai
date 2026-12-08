/**
 * Login server actions with every side effect mocked (db, session, mail, headers):
 * - verifyCode / requestLink: attempt limits, lock and no account enumeration.
 * - verifyLogin (magic link) / userForToken: a token issued before the account got locked or blocked
 *   does not open a session while the lock is in effect.
 */
jest.mock("@/lib/db", () => {
  const { fakeDb } = jest.requireActual("./support/fake-db");
  return { db: fakeDb, authSchema: jest.requireActual("@kai/db/schema/auth") };
});
jest.mock("@/lib/session", () => ({ createSession: jest.fn() }));
jest.mock("@/lib/audit", () => ({ ...jest.requireActual("@/lib/audit"), audit: jest.fn() }));
jest.mock("@/lib/mail", () => ({ sendLoginLink: jest.fn().mockResolvedValue({}), sendLockNotice: jest.fn().mockResolvedValue(true) }));
jest.mock("@/lib/client-ip", () => ({ clientIp: jest.fn() }));
jest.mock("@/i18n/server", () => ({ getI18n: jest.fn() }));
jest.mock("next/headers", () => ({ cookies: jest.fn(async () => ({ get: () => undefined, set: jest.fn() })), headers: jest.fn(async () => new Headers()) }));
jest.mock("next/cache", () => ({ refresh: jest.fn() }));
jest.mock("next/navigation", () => ({
  redirect: jest.fn((url: string) => { throw Object.assign(new Error("NEXT_REDIRECT"), { url }); }),
}));

import { createSession } from "@/lib/session";
import { audit } from "@/lib/audit";
import { clientIp } from "@/lib/client-ip";
import { getI18n } from "@/i18n/server";
import { redirect } from "next/navigation";
import { getDictFor } from "@/i18n";
import { authSchema } from "@/lib/db";
import { requestLink, verifyCode } from "@/app/login/actions";
import { codeHash } from "@/lib/crypto";
import { sendLockNotice, sendLoginLink } from "@/lib/mail";
import { verifyLogin } from "@/app/auth/verify/actions";
import { lockedMsg, userForToken } from "@/lib/login";
import { fakeDb, ops, queue, resetFakeDb } from "./support/fake-db";
import { testEmail } from "./support/fixtures";

const E = getDictFor("es").auth.errors;
const EMAIL = testEmail("locked");
const USER_ID = "00000000-0000-4000-8000-0000000000aa";
const inMinutes = (m: number) => new Date(Date.now() + m * 60_000);
const user = (over: Record<string, unknown> = {}) => ({
  id: USER_ID, email: EMAIL, status: "active", lockedUntil: null,
  lastLoginAt: new Date("2026-01-01"), ...over,
});
const token = (over: Record<string, unknown> = {}) => ({ id: "t1", email: EMAIL, usedAt: new Date(), ...over });
const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const redirectedTo = async (p: Promise<unknown>) => { try { await p; } catch (e) { return (e as { url?: string }).url; } return undefined; };

let ipN = 0;
beforeEach(() => {
  jest.clearAllMocks();
  resetFakeDb();
  (getI18n as jest.Mock).mockResolvedValue({ t: getDictFor("es") });
  (clientIp as jest.Mock).mockResolvedValue(`10.0.0.${++ipN}`); // IP nueva por test: no toca el límite en memoria
});

describe("verifyLogin (magic link) refuses a token issued before the lock", () => {
  const linkForm = () => form({ token: "tok", tz: "America/Mexico_City" });

  it("locked account → redirect to the locked message, token consumed, no session", async () => {
    queue.update.push([token()]); // el canje marca el token como usado
    queue.select.push([{ lockedUntil: inMinutes(9.5) }]);
    await expect(redirectedTo(verifyLogin(linkForm()))).resolves.toBe("/login?error=locked&m=10");
    expect(ops[0]).toMatchObject({ op: "update", table: authSchema.loginTokens });
    expect(createSession).not.toHaveBeenCalled();
  });

  it("blocked account → expired, no session", async () => {
    queue.update.push([token()]);
    queue.select.push([{ lockedUntil: null }], [user({ status: "blocked" })]);
    await expect(redirectedTo(verifyLogin(linkForm()))).resolves.toBe("/login?error=expired");
    expect(createSession).not.toHaveBeenCalled();
  });

  it("unlocked active account → session + redirect home", async () => {
    queue.update.push([token()]);
    queue.select.push([{ lockedUntil: null }], [user()]);
    await expect(redirectedTo(verifyLogin(linkForm()))).resolves.toBe("/");
    expect(createSession).toHaveBeenCalledWith(USER_ID);
  });

  it("an old password-recovery link (p=reset) signs in and lands on home", async () => {
    queue.update.push([token()]);
    queue.select.push([{ lockedUntil: null }], [user()]);
    await expect(redirectedTo(verifyLogin(form({ token: "tok", p: "reset" })))).resolves.toBe("/");
  });

  it("used/expired token → expired", async () => {
    queue.update.push([]);
    await expect(redirectedTo(verifyLogin(linkForm()))).resolves.toBe("/login?error=expired");
    expect(createSession).not.toHaveBeenCalled();
  });
});

describe("userForToken (shared by link and code)", () => {
  const tx = fakeDb as never;
  it("locked user → null", async () => {
    queue.select.push([user({ lockedUntil: inMinutes(5) })]);
    await expect(userForToken(tx, token() as never, "UTC")).resolves.toBeNull();
  });
  it("blocked user → null", async () => {
    queue.select.push([user({ status: "blocked" })]);
    await expect(userForToken(tx, token() as never, "UTC")).resolves.toBeNull();
  });
  it("active, unlocked user → id", async () => {
    queue.select.push([user()]);
    await expect(userForToken(tx, token() as never, "UTC")).resolves.toBe(USER_ID);
  });
});

const codeForm = (code: string) => form({ email: EMAIL, code });
const pending = () => ({ id: "t1", email: EMAIL, codeHash: codeHash("t1", "1234"), attempts: 0 });
const noFails = [{ n: 0 }];
const noIp = [{ recent: 0, total: 0 }];

describe("verifyCode", () => {
  it("locked account + correct code → locked copy (code holder only), no session", async () => {
    queue.select.push([{ id: USER_ID, lockedUntil: inMinutes(30) }], noIp, noFails, [pending()]);
    queue.update.push([{ attempts: 1 }]);
    await expect(verifyCode({}, codeForm("1234"))).resolves.toEqual({ error: lockedMsg(E, 30 * 60_000), locked: true });
    expect(createSession).not.toHaveBeenCalled();
  });

  it("locked account + wrong code → same answer as an unknown email", async () => {
    const answer = async (u: unknown[]) => {
      queue.select.push(u, noIp, noFails, [pending()], noFails);
      queue.update.push([{ attempts: 1 }]);
      return verifyCode({}, codeForm("0000"));
    };
    const locked = await answer([{ id: USER_ID, lockedUntil: inMinutes(30) }]);
    expect(locked).toEqual(await answer([]));
  });

  it("no attempt left to reserve → the code is not even compared (parallel guesses)", async () => {
    queue.select.push([{ id: USER_ID, lockedUntil: null }], noIp, noFails, [pending()]);
    queue.update.push([]); // otra petición gastó el último intento
    await expect(verifyCode({}, codeForm("1234"))).resolves.toEqual({ error: E.tooManyAttempts, locked: true });
    expect(createSession).not.toHaveBeenCalled();
  });

  it("correct code → session + home, whatever an old form sends as purpose", async () => {
    queue.select.push([{ id: USER_ID, lockedUntil: null }], noIp, noFails, [pending()], [user()]);
    queue.update.push([{ attempts: 1 }], [], [token()]);
    await expect(redirectedTo(verifyCode({}, form({ email: EMAIL, code: "1234", purpose: "reset" })))).resolves.toBe("/");
    expect(createSession).toHaveBeenCalledWith(USER_ID);
  });

  it("the 40th wrong code in 24 h (any IP) locks the account 60 min, audits it and notifies a person who has logged in", async () => {
    queue.select.push([{ id: USER_ID, lockedUntil: null, lastLoginAt: new Date("2026-01-01"), locale: "es" }], noIp, [{ n: 39 }], [pending()], [{ n: 40 }]);
    queue.update.push([{ attempts: 1 }]);
    await expect(verifyCode({}, codeForm("0000"))).resolves.toEqual({ error: E.tooManyRequests, locked: true });
    const lockWrite = ops.find((o) => o.op === "update" && o.set && "lockedUntil" in o.set);
    const ms = (lockWrite?.set?.lockedUntil as Date).getTime() - Date.now();
    expect(ms).toBeGreaterThan(59 * 60_000); expect(ms).toBeLessThanOrEqual(60 * 60_000);
    expect(audit).toHaveBeenCalledWith(USER_ID, "login_code_locked", undefined, { outcome: "denied", meta: { scope: "email" } });
    expect(sendLockNotice).toHaveBeenCalledTimes(1);
    expect(sendLockNotice).toHaveBeenCalledWith(EMAIL, "es");
  });

  it("no lock notice for a person who never logged in", async () => {
    queue.select.push([{ id: USER_ID, lockedUntil: null, lastLoginAt: null, locale: "es" }], noIp, [{ n: 39 }], [pending()], [{ n: 40 }]);
    queue.update.push([{ attempts: 1 }]);
    await verifyCode({}, codeForm("0000"));
    expect(sendLockNotice).not.toHaveBeenCalled();
  });

  it("an IP reaching 10 wrong codes in 30 min is locked WITHOUT locking the account", async () => {
    queue.select.push([{ id: USER_ID, lockedUntil: null, lastLoginAt: new Date("2026-01-01"), locale: "es" }], [{ recent: 9, total: 9 }], [{ n: 9 }], [pending()], [{ n: 10 }]);
    queue.update.push([{ attempts: 1 }]);
    await expect(verifyCode({}, codeForm("0000"))).resolves.toEqual({ error: E.tooManyRequests, locked: true });
    expect(ops.some((o) => o.op === "update" && o.set && "lockedUntil" in o.set)).toBe(false);
    expect(audit).toHaveBeenCalledWith(USER_ID, "login_code_locked", undefined, { outcome: "denied", meta: { scope: "ip" } });
    expect(sendLockNotice).not.toHaveBeenCalled();
    // el código/enlace pendiente de la persona sigue vivo: ningún update lo marca como usado
    expect(ops.some((o) => o.op === "update" && o.set && "usedAt" in o.set)).toBe(false);
  });

  it("a locked IP is refused before the code is even compared; another IP is not affected", async () => {
    queue.select.push([{ id: USER_ID, lockedUntil: null }], [{ recent: 10, total: 10 }]);
    await expect(verifyCode({}, codeForm("1234"))).resolves.toEqual({ error: E.tooManyRequests, locked: true });
    expect(createSession).not.toHaveBeenCalled();
    // otra IP (sin fallos propios) con el código correcto entra
    queue.select.push([{ id: USER_ID, lockedUntil: null }], noIp, [{ n: 10 }], [pending()], [user()]);
    queue.update.push([{ attempts: 1 }], [], [token()]);
    await expect(redirectedTo(verifyCode({}, codeForm("1234")))).resolves.toBe("/");
  });

  it("limits code submissions per IP", async () => {
    (clientIp as jest.Mock).mockResolvedValue("10.9.9.9");
    for (let i = 0; i < 30; i++) await verifyCode({}, codeForm("0000"));
    await expect(verifyCode({}, codeForm("0000"))).resolves.toEqual({ error: E.tooManyRequests, locked: true });
  });
});

describe("requestLink: unauthorized emails get a clear message (owner decision)", () => {
  const ask = (extra: Record<string, string> = {}) => requestLink({}, form({ email: EMAIL, ...extra }));

  it("unknown email → not-authorized error, no decoy, nothing sent, denied audit row", async () => {
    queue.select.push([], noFails, noFails);
    await expect(ask()).resolves.toEqual({ error: E.notAuthorized, email: EMAIL });
    expect(ops.filter((o) => o.op === "insert")).toHaveLength(0);
    expect(sendLoginLink).not.toHaveBeenCalled();
    expect(audit).toHaveBeenCalledWith(null, "login_code_requested", expect.anything(), { outcome: "denied", meta: { reason: "not_authorized" } });
  });

  it("a leftover invite field is ignored: same not-authorized error", async () => {
    queue.select.push([], noFails, noFails);
    await expect(ask({ invite: "KAI-AAAA-AAAA" })).resolves.toEqual({ error: E.notAuthorized, email: EMAIL });
    expect(sendLoginLink).not.toHaveBeenCalled();
  });

  it("blocked account → deactivated message, nothing sent", async () => {
    queue.select.push([user({ status: "blocked" })], noFails, noFails);
    await expect(ask()).resolves.toEqual({ error: E.inactive, email: EMAIL });
    expect(sendLoginLink).not.toHaveBeenCalled();
  });

  it("locked account → neutral try-later message, nothing sent", async () => {
    queue.select.push([user({ lockedUntil: inMinutes(30) })], noFails, noFails);
    await expect(ask()).resolves.toEqual({ error: E.tryLater, email: EMAIL });
    expect(sendLoginLink).not.toHaveBeenCalled();
  });

  it("authorized (existing active) account → code sent", async () => {
    queue.select.push([user()], noFails, noFails);
    queue.insert.push([{ id: "t1" }]);
    await expect(ask()).resolves.toEqual({ ok: true, email: EMAIL });
    expect(sendLoginLink).toHaveBeenCalled();
  });
});

describe("userForToken: only authorized emails get in", () => {
  it("unknown, non-admin email with a valid token → null (no account is created)", async () => {
    const tx = fakeDb as never;
    queue.select.push([]);
    await expect(userForToken(tx, token() as never, "UTC")).resolves.toBeNull();
    expect(ops.some((o) => o.op === "insert")).toBe(false);
  });
});
