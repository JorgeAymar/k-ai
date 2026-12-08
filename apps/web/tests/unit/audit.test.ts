/**
 * Traceability: audit records are written for key actions, carry the request id, never contain sensitive
 * content, never break the user action, and the activity view/export is admin-only.
 */
const rows: Record<string, unknown>[] = [];
let insertFails = false;
let reqHeaders = new Headers();
const cookieJar = { get: () => ({ value: "tok" }), set: jest.fn(), delete: jest.fn() };

jest.mock("@/lib/db", () => {
  const { fakeDb } = jest.requireActual("./support/fake-db");
  return {
    db: {
      ...fakeDb,
      insert: () => ({ values: async (v: Record<string, unknown>) => { if (insertFails) throw new Error("db down: secret-param"); rows.push(v); } }),
    },
    authSchema: jest.requireActual("@kai/db/schema/auth"),
  };
});
jest.mock("next/headers", () => ({ headers: jest.fn(async () => reqHeaders), cookies: jest.fn(async () => cookieJar) }));
jest.mock("next/navigation", () => ({ redirect: jest.fn((url: string) => { throw Object.assign(new Error("NEXT_REDIRECT"), { url }); }) }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/i18n/server", () => ({ getI18n: jest.fn(async () => ({ t: jest.requireActual("@/i18n").getDictFor("es") })) }));

import { NextRequest } from "next/server";
import { audit, cleanMeta, emailRef } from "@/lib/audit";
import { AUDIT_GROUPS } from "@/lib/audit-actions";
import { auditRetentionDays } from "@/lib/audit-db";
import { csvCell, parseFilters } from "@/lib/activity";
import { requireAdmin } from "@/lib/session";
import { svc } from "@/lib/svc";
import { getDictFor } from "@/i18n";
import { proxy } from "@/proxy";
import { onRequestError } from "@/instrumentation";
import { GET as exportCsv } from "@/app/api/admin/activity/route";
import { addWeight } from "@/app/(app)/actions";
import { saveMeal } from "@/app/(app)/revisar/actions";
import { queue, resetFakeDb } from "./support/fake-db";
import { testEmail } from "./support/fixtures";

const USER_ID = "00000000-0000-4000-8000-0000000000bb";
const RID = "11111111-2222-4333-8444-555555555555";
const sessionRow = (role: "user" | "admin") => [{
  user: { id: USER_ID, role, status: "active", email: testEmail("audit"), timezone: "America/Mexico_City", locale: "es", photoRetention: "30d" },
  sessionId: "s1", lastSeenAt: new Date(),
}];
const fetchMock = jest.fn();

beforeEach(() => {
  rows.length = 0; insertFails = false; resetFakeDb();
  reqHeaders = new Headers({ "x-request-id": RID, "x-real-ip": "203.0.113.7" });
  fetchMock.mockReset().mockResolvedValue(Response.json({ id: "00000000-0000-4000-8000-0000000000cc" }));
  global.fetch = fetchMock as never;
  jest.spyOn(console, "error").mockImplementation(() => {});
});

describe("audit()", () => {
  it("records request id, outcome, source and only a hash of the IP", async () => {
    await audit(USER_ID, "export");
    expect(rows[0]).toMatchObject({ actorId: USER_ID, action: "export", requestId: RID, outcome: "ok", source: "web", target: null });
    expect(rows[0]!.ipHash).toMatch(/^[0-9a-f]{16}$/);
    expect(JSON.stringify(rows[0])).not.toContain("203.0.113.7");
  });

  it("marks cron requests", async () => {
    reqHeaders.set("x-audit-source", "cron");
    await audit(null, "cron_digest", undefined, { meta: { sent: 2, failed: 0 } });
    expect(rows[0]).toMatchObject({ source: "cron", meta: { sent: 2, failed: 0 } });
  });

  it("drops meta keys outside the allow list and anything that looks like an e-mail", () => {
    expect(cleanMeta({ password: "x", code: "1234", token: "t", kg: 70, name: "Pollo", reason: testEmail("a"), items: 2 })).toEqual({ items: 2 });
    expect(emailRef(testEmail("A"))).toMatch(/^email:[0-9a-f]{16}$/);
    expect(emailRef(testEmail("A"))).toBe(emailRef(testEmail("a")));
  });

  it("never throws, and does not log the failing query", async () => {
    insertFails = true;
    await expect(audit(USER_ID, "export")).resolves.toBeUndefined();
    expect(JSON.stringify((console.error as jest.Mock).mock.calls)).not.toContain("secret-param");
  });

  it("every action has a name in es, en and pt", () => {
    const actions = Object.values(AUDIT_GROUPS).flat().sort();
    expect(new Set(actions).size).toBe(actions.length);
    for (const l of ["es", "en", "pt"] as const) expect(Object.keys(getDictFor(l).profile.activity.actions).sort()).toEqual(actions);
  });
});

describe("user actions leave a trace without sensitive content", () => {
  it("weight: audited without the value, same request id sent to the service", async () => {
    queue.select.push(sessionRow("user"));
    await addWeight(83.7, "2026-01-15");
    expect(rows).toEqual([expect.objectContaining({ actorId: USER_ID, action: "weight_add", outcome: "ok", requestId: RID })]);
    expect(JSON.stringify(rows)).not.toContain("83.7");
    expect(fetchMock.mock.calls[0][1].headers["x-request-id"]).toBe(RID);
  });

  const meal = { date: "2026-01-15", time: "13:30", type: "lunch", source: "manual",
    items: [{ name: "Milanesa secreta", grams: 100, kcal: 165, protein_g: 31, carbs_g: 0, fat_g: 3.6, user_edited: false }] };

  it("meal: id and counts only, never food names", async () => {
    queue.select.push(sessionRow("user"));
    await expect(saveMeal(meal)).rejects.toMatchObject({ url: "/?d=2026-01-15" });
    expect(rows[0]).toMatchObject({ action: "meal_create", target: "00000000-0000-4000-8000-0000000000cc", meta: { items: 1, source: "manual", photo: false } });
    expect(JSON.stringify(rows)).not.toContain("Milanesa");
  });

  it("an audit failure does not break the action", async () => {
    insertFails = true;
    queue.select.push(sessionRow("user"));
    await expect(saveMeal(meal)).rejects.toMatchObject({ url: "/?d=2026-01-15" });
  });

  it("service errors are recorded (no query string) and the error digest is the request id", async () => {
    fetchMock.mockResolvedValue(Response.json({ error: "boom" }, { status: 502 }));
    await expect(svc({ id: USER_ID, role: "user" }, "nutrition", "/v1/search?q=arroz")).rejects.toMatchObject({ status: 502, digest: RID });
    expect(rows[0]).toMatchObject({ action: "service_error", outcome: "error", requestId: RID, meta: { service: "nutrition", path: "/v1/search", status: 502 } });
    expect(JSON.stringify(rows)).not.toContain("arroz");
  });
});

describe("activity is admin only", () => {
  it("requireAdmin redirects a normal user and records the attempt", async () => {
    queue.select.push(sessionRow("user"));
    await expect(requireAdmin()).rejects.toMatchObject({ url: "/" });
    expect(rows[0]).toMatchObject({ action: "admin_denied", outcome: "denied", actorId: USER_ID });
  });

  it("CSV export: 404 for a normal user", async () => {
    queue.select.push(sessionRow("user"));
    const res = await exportCsv(new Request("http://x/api/admin/activity"));
    expect(res.status).toBe(404);
    expect(rows.map((r) => r.action)).toEqual(["admin_denied"]);
  });

  it("CSV export: admin gets the file and the export itself is recorded", async () => {
    queue.select.push(sessionRow("admin"), [{ at: new Date("2026-01-15T18:00:00Z"), action: "export", outcome: "ok", source: "web", requestId: RID, email: "=cmd", actorId: USER_ID, target: null, meta: null }]);
    const res = await exportCsv(new Request("http://x/api/admin/activity"));
    const body = await res.text();
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(body).toContain(RID);
    expect(body).toContain(`"'=cmd"`);
    expect(body).toContain("2026-01-15 12:00:00");
    expect(rows[0]).toMatchObject({ action: "activity_export", meta: { rows: 1 } });
  });
});

describe("unhandled server errors", () => {
  it("are recorded with the request id and digest, never the message", async () => {
    process.env.NEXT_RUNTIME = "nodejs";
    await onRequestError(Object.assign(new Error("params: secret-param"), { digest: "987654" }),
      { path: "/comida/x?q=secret", method: "GET", headers: { "x-request-id": RID } },
      { routerKind: "App Router", routePath: "/comida/[id]", routeType: "render" } as never);
    delete process.env.NEXT_RUNTIME;
    expect(rows[0]).toMatchObject({ action: "server_error", outcome: "error", requestId: RID, meta: { digest: "987654", path: "/comida/x", route: "/comida/[id]" } });
    expect(JSON.stringify(rows)).not.toContain("secret");
  });
});

describe("helpers", () => {
  it("proxy issues its own request id and returns it", () => {
    const res = proxy(new NextRequest("http://x/login", { headers: { "x-request-id": "forged-id-123", "x-audit-source": "cron" } }));
    const id = res.headers.get("x-request-id")!;
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.headers.get("x-middleware-request-x-request-id")).toBe(id);
    expect(res.headers.get("x-middleware-request-x-audit-source")).toBe("web");
  });

  it("filters ignore unknown values", () => {
    expect(parseFilters({ group: "toString", user: "1 or 1", outcome: "maybe", page: "-3" })).toEqual({ page: 1 });
    expect(csvCell('a"b')).toBe('"a""b"');
  });

  it.each([[undefined, 365], ["abc", 365], ["90", 90], ["1", 30]])("retention days %p -> %i", (v, want) => {
    if (v === undefined) delete process.env.AUDIT_RETENTION_DAYS; else process.env.AUDIT_RETENTION_DAYS = v;
    expect(auditRetentionDays()).toBe(want);
  });
});
