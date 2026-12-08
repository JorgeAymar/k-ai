/** Controles de seguridad: CSRF en /api, secreto del cron, propiedad de fotos y enlace de acceso fuera de dev. */
import { NextRequest } from "next/server";
import { isOwnPhotoKey } from "@kai/contracts";
import { proxy } from "@/proxy";
import { cronAuthorized } from "@/lib/cron-auth";

const req = (path: string, method: string, site?: string) => new NextRequest(`http://localhost:3000${path}`, {
  method, headers: { cookie: "kai_session=x", ...(site ? { "sec-fetch-site": site } : {}) },
});

describe("proxy: CSRF", () => {
  it.each(["cross-site", "same-site"])("rejects a %s POST to /api", (site) => {
    expect(proxy(req("/api/describe", "POST", site)).status).toBe(403);
  });
  it("allows the app itself, non-browser clients and GET", () => {
    expect(proxy(req("/api/describe", "POST", "same-origin")).status).toBe(200);
    expect(proxy(req("/api/cron/daily-digest", "POST")).status).toBe(200);
    expect(proxy(req("/api/export", "GET", "cross-site")).status).toBe(200);
  });
});

describe("cronAuthorized", () => {
  const secret = "s".repeat(32);
  const call = (auth: string) => cronAuthorized(new Request("http://x", { headers: { authorization: auth } }));
  beforeAll(() => { process.env.CRON_SECRET = secret; });
  it("accepts the secret", () => expect(call(`Bearer ${secret}`)).toBe(true));
  it("rejects same-length non-ASCII input without throwing", () => expect(call(`Bearer ${"é".repeat(32)}`)).toBe(false));
});

describe("isOwnPhotoKey", () => {
  it("only accepts keys inside the user's folder", () => {
    expect(isOwnPhotoKey("a", "u/a/1.webp")).toBe(true);
    expect(isOwnPhotoKey("a", "u/b/1.webp")).toBe(false);
    expect(isOwnPhotoKey("a", "u/a/../b/1.webp")).toBe(false);
  });
});

describe("login link without SMTP", () => {
  const env = { ...process.env };
  afterEach(() => { process.env = { ...env }; jest.resetModules(); });
  it.each(["qa", "prod"])("is never returned to the screen in %s", async (appEnv) => {
    jest.resetModules();
    process.env.APP_ENV = appEnv;
    delete process.env.SMTP_URL;
    const { sendLoginLink } = await import("@/lib/mail");
    await expect(sendLoginLink("e2e-sec-x@example.test", "http://x", "0000", "es")).rejects.toThrow("SMTP_URL");
  });
});
