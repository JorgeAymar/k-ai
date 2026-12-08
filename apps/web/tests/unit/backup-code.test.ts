/** generateBackupCode: solo admin, solo personas activas, token normal con TTL, sin correo, un solo uso y límite por hora. */
jest.mock("@/lib/db", () => {
  const { fakeDb } = jest.requireActual("./support/fake-db");
  return { db: fakeDb, authSchema: jest.requireActual("@kai/db/schema/auth") };
});
jest.mock("@/lib/session", () => ({ requireAdmin: jest.fn() }));
jest.mock("@/lib/audit", () => ({ ...jest.requireActual("@/lib/audit"), audit: jest.fn() }));
jest.mock("@/lib/audit-db", () => ({ anonymizeAudit: jest.fn() }));
jest.mock("@/lib/svc", () => ({ svc: jest.fn() }));
jest.mock("@/lib/mail", () => ({ sendLoginLink: jest.fn() }));
jest.mock("@/i18n/server", () => ({ getI18n: jest.fn() }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));

import { requireAdmin } from "@/lib/session";
import { audit } from "@/lib/audit";
import { sendLoginLink } from "@/lib/mail";
import { getI18n } from "@/i18n/server";
import { getDictFor } from "@/i18n";
import { authSchema } from "@/lib/db";
import { codeHash } from "@/lib/crypto";
import { generateBackupCode } from "@/app/(app)/admin/actions";
import { ops, queue, resetFakeDb } from "./support/fake-db";

const ADMIN = { id: "00000000-0000-4000-8000-0000000000ad", role: "admin", locale: "es" };
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const person = (id: string, status = "active") => ({ id, email: "ana@example.test", status });

beforeEach(() => {
  jest.clearAllMocks(); resetFakeDb();
  delete process.env.BACKUP_CODE_ENABLED; delete process.env.BACKUP_CODE_TTL_MINUTES;
  (getI18n as jest.Mock).mockResolvedValue({ t: getDictFor("es") });
  (requireAdmin as jest.Mock).mockResolvedValue(ADMIN);
});

it("non-admin is rejected (requireAdmin redirects) and nothing is created", async () => {
  (requireAdmin as jest.Mock).mockRejectedValue(new Error("NEXT_REDIRECT"));
  await expect(generateBackupCode(uid(1))).rejects.toThrow("NEXT_REDIRECT");
  expect(ops).toHaveLength(0);
});

it("inactive user is rejected without creating a token", async () => {
  queue.select.push([person(uid(2), "blocked")]);
  const r = await generateBackupCode(uid(2));
  expect(r).toMatchObject({ error: getDictFor("es").profile.admin.backupInactive });
  expect(ops.some((o) => o.op === "insert")).toBe(false);
});

it("disabled by flag returns an error", async () => {
  process.env.BACKUP_CODE_ENABLED = "false";
  const r = await generateBackupCode(uid(3));
  expect(r).toHaveProperty("error");
  expect(ops).toHaveLength(0);
});

it("creates a normal single-use token with the configured TTL, sends no email and keeps the code out of the audit", async () => {
  process.env.BACKUP_CODE_TTL_MINUTES = "10";
  queue.select.push([person(uid(4))]);
  queue.insert.push([{ id: "tok1" }]);
  const before = Date.now();
  const r = (await generateBackupCode(uid(4))) as { code: string; minutes: number; expiresAt: string };
  if (!r.code) throw new Error("expected code");
  expect(r.code).toMatch(/^\d{4}$/);
  expect(r.minutes).toBe(10);
  expect(new Date(r.expiresAt).getTime() - before).toBeGreaterThan(9.9 * 60_000);
  expect(new Date(r.expiresAt).getTime() - before).toBeLessThan(10.1 * 60_000);
  const ins = ops.find((o) => o.op === "insert" && o.table === authSchema.loginTokens);
  expect(ins).toBeTruthy();
  // los pendientes se retiran (single use: usedAt nulo hasta el canje) y se guarda solo el hash del código
  expect(ops.find((o) => o.op === "update" && o.set && "usedAt" in o.set)).toBeTruthy();
  expect(ops.find((o) => o.op === "update" && o.set && "codeHash" in o.set)?.set?.codeHash).toBe(codeHash("tok1", r.code));
  expect(sendLoginLink).not.toHaveBeenCalled();
  const calls = (audit as jest.Mock).mock.calls.filter((c) => c[1] === "backup_code_issue");
  expect(calls).toHaveLength(1);
  expect(calls[0][2]).toBe(uid(4));
  expect(JSON.stringify(calls)).not.toContain(r.code);
});

it("rate limit: 5 per person per hour, the 6th is refused", async () => {
  for (let i = 0; i < 5; i++) {
    queue.select.push([person(uid(5))]); queue.insert.push([{ id: `t${i}` }]);
    expect(await generateBackupCode(uid(5))).toHaveProperty("code");
  }
  queue.select.push([person(uid(5))]);
  expect(await generateBackupCode(uid(5))).toMatchObject({ error: getDictFor("es").profile.admin.backupLimit });
});
