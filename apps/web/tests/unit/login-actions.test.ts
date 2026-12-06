/**
 * Login server actions with every side effect mocked (db, session, mail, headers):
 * - loginWithPassword: a locked account answers exactly like an unknown email / wrong password
 *   (no account enumeration), while the lock is still applied and audited.
 * - verifyLogin (magic link) / userForToken: a token issued before the account got locked or blocked
 *   does not open a session while the lock is in effect.
 */
jest.mock("@/lib/db", () => {
  const { fakeDb } = jest.requireActual("./support/fake-db");
  return { db: fakeDb, authSchema: jest.requireActual("@kai/db/schema/auth") };
});
jest.mock("@/lib/session", () => ({ audit: jest.fn(), createSession: jest.fn() }));
jest.mock("@/lib/mail", () => ({ sendLoginLink: jest.fn().mockResolvedValue({}) }));
jest.mock("@/lib/client-ip", () => ({ clientIp: jest.fn() }));
jest.mock("@/lib/password", () => ({ ...jest.requireActual("@/lib/password"), verifyPassword: jest.fn() }));
jest.mock("@/i18n/server", () => ({ getI18n: jest.fn() }));
jest.mock("next/headers", () => ({ cookies: jest.fn(async () => ({ get: () => undefined, set: jest.fn() })), headers: jest.fn(async () => new Headers()) }));
jest.mock("next/cache", () => ({ refresh: jest.fn() }));
jest.mock("next/navigation", () => ({
  redirect: jest.fn((url: string) => { throw Object.assign(new Error("NEXT_REDIRECT"), { url }); }),
}));

import { audit, createSession } from "@/lib/session";
import { clientIp } from "@/lib/client-ip";
import { MAX_FAILED_LOGINS, verifyPassword } from "@/lib/password";
import { getI18n } from "@/i18n/server";
import { redirect } from "next/navigation";
import { getDictFor } from "@/i18n";
import { authSchema } from "@/lib/db";
import { loginWithPassword, verifyCode } from "@/app/login/actions";
import { verifyLogin } from "@/app/auth/verify/actions";
import { lockedMsg, userForToken } from "@/lib/login";
import { fakeDb, ops, queue, resetFakeDb } from "./support/fake-db";
import { testEmail } from "./support/fixtures";

const E = getDictFor("es").auth.errors;
const EMAIL = testEmail("locked");
const USER_ID = "00000000-0000-4000-8000-0000000000aa";
const inMinutes = (m: number) => new Date(Date.now() + m * 60_000);
const user = (over: Record<string, unknown> = {}) => ({
  id: USER_ID, email: EMAIL, status: "active", passwordHash: "scrypt$x", lockedUntil: null,
  lastLoginAt: new Date("2026-01-01"), mustChangePassword: false, failedLogins: 0, ...over,
});
const token = (over: Record<string, unknown> = {}) => ({ id: "t1", email: EMAIL, inviteId: null, usedAt: new Date(), ...over });
const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const pwForm = (email = EMAIL) => form({ email, password: "whatever-password" });
const redirectedTo = async (p: Promise<unknown>) => { try { await p; } catch (e) { return (e as { url?: string }).url; } return undefined; };

let ipN = 0;
beforeEach(() => {
  jest.clearAllMocks();
  resetFakeDb();
  (getI18n as jest.Mock).mockResolvedValue({ t: getDictFor("es") });
  (clientIp as jest.Mock).mockResolvedValue(`10.0.0.${++ipN}`); // IP nueva por test: no toca el límite en memoria
});

describe("loginWithPassword: locked accounts are indistinguishable from unknown emails", () => {
  const unknownResponse = async () => {
    (verifyPassword as jest.Mock).mockResolvedValue(false);
    queue.select.push([]); // sin usuario
    return loginWithPassword({}, pwForm(testEmail("nobody")));
  };

  it("unknown email → generic badCredentials", async () => {
    await expect(unknownResponse()).resolves.toEqual({ error: E.badCredentials, email: testEmail("nobody"), needsActivation: true });
  });

  it("locked account with the CORRECT password → same response as an unknown email, no session", async () => {
    (verifyPassword as jest.Mock).mockResolvedValue(true);
    queue.select.push([user({ lockedUntil: inMinutes(10) })]);
    const locked = await loginWithPassword({}, pwForm());
    const unknown = await unknownResponse();
    expect({ ...locked, email: "x" }).toEqual({ ...unknown, email: "x" });
    expect(locked.error).toBe(E.badCredentials);
    expect(createSession).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
    // El bloqueo sigue: no se resetea ni se alarga.
    expect(ops.filter((o) => o.op === "update")).toEqual([]);
  });

  it("locked account with a wrong password → same response, lock untouched", async () => {
    (verifyPassword as jest.Mock).mockResolvedValue(false);
    queue.select.push([user({ lockedUntil: inMinutes(10) })]);
    await expect(loginWithPassword({}, pwForm())).resolves.toEqual({ error: E.badCredentials, email: EMAIL, needsActivation: true });
    expect(ops.filter((o) => o.op === "update")).toEqual([]);
  });

  it(`the failure that reaches ${MAX_FAILED_LOGINS} locks + audits, but still answers badCredentials`, async () => {
    (verifyPassword as jest.Mock).mockResolvedValue(false);
    queue.select.push([user({ failedLogins: MAX_FAILED_LOGINS - 1 })]);
    queue.update.push([{ failed: MAX_FAILED_LOGINS }]);
    await expect(loginWithPassword({}, pwForm())).resolves.toEqual({ error: E.badCredentials, email: EMAIL, needsActivation: true });
    const lockWrite = ops.find((o) => o.op === "update" && o.set && "lockedUntil" in o.set);
    expect((lockWrite?.set?.lockedUntil as Date).getTime()).toBeGreaterThan(Date.now());
    expect(audit).toHaveBeenCalledWith(USER_ID, "login_locked");
  });

  it("a wrong password below the threshold → badCredentials, no lock", async () => {
    (verifyPassword as jest.Mock).mockResolvedValue(false);
    queue.select.push([user()]);
    queue.update.push([{ failed: 3 }]);
    await expect(loginWithPassword({}, pwForm())).resolves.toEqual({ error: E.badCredentials, email: EMAIL, needsActivation: true });
    expect(audit).not.toHaveBeenCalled();
  });

  it("an unlocked account with the right password signs in", async () => {
    (verifyPassword as jest.Mock).mockResolvedValue(true);
    queue.select.push([user({ lockedUntil: new Date(Date.now() - 60_000) })]);
    await expect(redirectedTo(loginWithPassword({}, pwForm()))).resolves.toBe("/");
    expect(createSession).toHaveBeenCalledWith(USER_ID);
  });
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

describe("verifyCode still shows the lock to the code holder", () => {
  it("locked account → locked copy", async () => {
    queue.select.push([{ id: USER_ID, lockedUntil: inMinutes(30) }]);
    await expect(verifyCode({}, form({ email: EMAIL, code: "1234" }))).resolves.toEqual({ error: lockedMsg(E, 30 * 60_000), locked: true });
    expect(lockedMsg(E, 30 * 60_000)).toContain("30");
  });
});
