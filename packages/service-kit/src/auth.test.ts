import { describe, it, expect, beforeAll } from "vitest";
import { Hono } from "hono";
import { SignJWT, exportSPKI, generateKeyPair } from "jose";

let sign: (claims: Record<string, unknown>, opts?: { iss?: string; aud?: string }) => Promise<string>;
let otherKeySign: typeof sign;
let app: Hono<{ Variables: import("./auth").AuthVars }>;

const A = "0193a5b2-0000-7000-8000-00000000000a";

beforeAll(async () => {
  const good = await generateKeyPair("ES256", { extractable: true });
  const bad = await generateKeyPair("ES256");
  process.env.INTERNAL_JWT_PUBLIC_KEY = await exportSPKI(good.publicKey);
  const mk = (key: CryptoKey) => (claims: Record<string, unknown>, o: { iss?: string; aud?: string } = {}) =>
    new SignJWT(claims).setProtectedHeader({ alg: "ES256" }).setIssuedAt().setExpirationTime("60s")
      .setIssuer(o.iss ?? "kai-web").setAudience(o.aud ?? "kai-services").sign(key);
  sign = mk(good.privateKey);
  otherKeySign = mk(bad.privateKey);

  const { requireUser } = await import("./auth");
  app = new Hono<{ Variables: import("./auth").AuthVars }>();
  app.use("*", requireUser);
  app.get("/me", (c) => c.json({ userId: c.get("userId") }));
});

const call = (token?: string, path = "/me") =>
  app.request(path, { headers: token ? { authorization: `Bearer ${token}` } : {} });

describe("requireUser", () => {
  it("acepta token válido y toma el userId del token", async () => {
    const res = await call(await sign({ sub: A, role: "user" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ userId: A });
  });
  it("ignora userId en la query: solo vale el del token", async () => {
    const res = await call(await sign({ sub: A, role: "user" }), "/me?userId=otro");
    expect(await res.json()).toEqual({ userId: A });
  });
  it("rechaza sin token", async () => expect((await call()).status).toBe(401));
  it("rechaza token firmado con otra clave", async () =>
    expect((await call(await otherKeySign({ sub: A, role: "user" }))).status).toBe(401));
  it("rechaza otra audiencia", async () =>
    expect((await call(await sign({ sub: A, role: "user" }, { aud: "x" }))).status).toBe(401));
  it("rechaza claims inválidos", async () =>
    expect((await call(await sign({ sub: "no-uuid", role: "root" }))).status).toBe(401));
});
