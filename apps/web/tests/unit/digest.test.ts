// Isolate the pure parts of digest.ts from DB / mail / services.
jest.mock("@/lib/db", () => ({ db: {}, authSchema: { users: {} } }));
jest.mock("@/lib/mail", () => ({ sendDailyDigest: jest.fn() }));
jest.mock("@/lib/svc", () => ({ svc: jest.fn() }));
jest.mock("@/lib/budget", () => ({ getBudget: jest.fn() }));

import { generateKeyPairSync } from "node:crypto";
import { SignJWT, importPKCS8, decodeJwt } from "jose";
import type { DaySummary } from "@kai/contracts";
import { DaySummary as DaySummarySchema } from "@kai/contracts";
import { ruleTips, unsubscribeToken, verifyUnsubscribeToken } from "@/lib/digest";
import { getDictFor, fmt } from "@/i18n";

const base: DaySummary = {
  goal: "lose", kcal: 1800, kcalTarget: 2000, proteinG: 120, proteinTarget: 120, carbsG: 200, carbsTarget: 200,
  fatG: 60, fatTarget: 60, waterGlasses: 8, waterTarget: 8, meals: 3, weekKcal: 9000, weekLimit: 14000, daysLeft: 3, streak: 4,
};
const s = (over: Partial<DaySummary> = {}): DaySummary => ({ ...base, ...over });
const R = getDictFor("es").email.rules;

describe("ruleTips", () => {
  it("fixture is a valid DaySummary", () => expect(DaySummarySchema.safeParse(base).success).toBe(true));

  it("on target, nothing missing -> onTarget + walk", () => {
    expect(ruleTips(s())).toEqual({ headline: R.headlineDefault, tips: [R.onTarget, R.walk] });
  });

  it("no meals -> noMeals headline and tip", () => {
    const t = ruleTips(s({ meals: 0, kcal: 0, proteinG: 0, waterGlasses: 8 }));
    expect(t.headline).toBe(R.headlineNoMeals);
    expect(t.tips[0]).toBe(R.noMeals);
  });

  it("over (>110%) -> interpolated kcal excess", () => {
    const t = ruleTips(s({ kcal: 2500 }));
    expect(t.headline).toBe(R.headlineOver);
    expect(t.tips[0]).toBe(fmt(R.over, { kcal: 500 }));
    expect(t.tips[0]).toContain("500");
  });

  it.each([
    [2200, "onTarget"], // exactly 110% is not over
    [2201, "over"],
    [1400, "onTarget"], // exactly 70% is not under
    [1399, "under"],
  ])("boundary kcal=%i of 2000 -> %s", (kcal, key) => {
    const first = ruleTips(s({ kcal })).tips[0]!;
    if (key === "over") expect(first).toBe(fmt(R.over, { kcal: kcal - 2000 }));
    else expect(first).toBe(R[key as "onTarget" | "under"]);
  });

  it("protein tip when < 80% of target (96 g of 120 is not)", () => {
    expect(ruleTips(s({ proteinG: 96 })).tips).not.toContain(fmt(R.protein, { g: 24 }));
    expect(ruleTips(s({ proteinG: 95 })).tips).toContain(fmt(R.protein, { g: 25 }));
  });

  it("water tip when below target", () => {
    expect(ruleTips(s({ waterGlasses: 3 })).tips).toContain(fmt(R.water, { n: 3, target: 8 }));
  });

  it("caps at 3 tips (walk dropped when everything applies)", () => {
    const t = ruleTips(s({ kcal: 3000, proteinG: 10, waterGlasses: 0 }));
    expect(t.tips).toHaveLength(3);
    expect(t.tips).not.toContain(R.walk);
  });

  it("no unresolved {placeholders} and respects lang", () => {
    for (const lang of ["es", "en", "pt"] as const) {
      const t = ruleTips(s({ lang, kcal: 3000, proteinG: 10, waterGlasses: 1 }));
      const L = getDictFor(lang).email.rules;
      expect(t.headline).toBe(L.headlineOver);
      for (const tip of t.tips) expect(tip).not.toMatch(/\{\w+\}/);
    }
  });

  it("output always satisfies the DailyTips contract", async () => {
    const { DailyTips } = await import("@kai/contracts");
    for (const over of [{}, { meals: 0 }, { kcal: 5000 }, { kcal: 100, proteinG: 0, waterGlasses: 0 }]) {
      expect(DailyTips.safeParse(ruleTips(s(over))).success).toBe(true);
    }
  });
});

describe("unsubscribe token", () => {
  const userId = "00000000-0000-4000-8000-0000000000aa";
  const ownKey = () => importPKCS8(process.env.INTERNAL_JWT_PRIVATE_KEY!, "ES256");

  it("sign -> verify returns the user id", async () => {
    const t = await unsubscribeToken(userId);
    await expect(verifyUnsubscribeToken(t)).resolves.toBe(userId);
    const c = decodeJwt(t);
    expect(c).toMatchObject({ sub: userId, iss: "kai-web", aud: "kai-unsubscribe", p: "daily_email" });
    expect(c.exp! - c.iat!).toBe(60 * 86400);
  });

  it("accepts the key with escaped \\n (as stored in .env)", async () => {
    const pem = process.env.INTERNAL_JWT_PRIVATE_KEY!;
    process.env.INTERNAL_JWT_PRIVATE_KEY = pem.replace(/\n/g, "\\n");
    try {
      await expect(verifyUnsubscribeToken(await unsubscribeToken(userId))).resolves.toBe(userId);
    } finally { process.env.INTERNAL_JWT_PRIVATE_KEY = pem; }
  });

  it("rejects tampered tokens", async () => {
    const t = await unsubscribeToken(userId);
    const [h, p, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ ...decodeJwt(t), sub: "someone-else" })).toString("base64url");
    await expect(verifyUnsubscribeToken(`${h}.${forged}.${sig}`)).resolves.toBeNull();
    await expect(verifyUnsubscribeToken(`${h}.${p}.${sig!.slice(0, -4)}AAAA`)).resolves.toBeNull();
  });

  it("rejects tokens signed with another key", async () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const t = await new SignJWT({ p: "daily_email" }).setProtectedHeader({ alg: "ES256" }).setSubject(userId)
      .setIssuer("kai-web").setAudience("kai-unsubscribe").setIssuedAt().setExpirationTime("60d").sign(privateKey);
    await expect(verifyUnsubscribeToken(t)).resolves.toBeNull();
  });

  it("rejects service tokens (wrong audience), wrong purpose and expired tokens", async () => {
    const k = await ownKey();
    const mk = (claims: object, aud: string, exp: string | number) => new SignJWT(claims as never)
      .setProtectedHeader({ alg: "ES256" }).setSubject(userId).setIssuer("kai-web").setAudience(aud).setIssuedAt(0).setExpirationTime(exp).sign(k);
    await expect(verifyUnsubscribeToken(await mk({ role: "user" }, "kai-services", "1h"))).resolves.toBeNull();
    await expect(verifyUnsubscribeToken(await mk({ p: "other" }, "kai-unsubscribe", "1h"))).resolves.toBeNull();
    await expect(verifyUnsubscribeToken(await mk({ p: "daily_email" }, "kai-unsubscribe", Math.floor(Date.now() / 1000) - 60))).resolves.toBeNull();
  });

  it("rejects garbage and alg=none", async () => {
    await expect(verifyUnsubscribeToken("")).resolves.toBeNull();
    await expect(verifyUnsubscribeToken("a.b.c")).resolves.toBeNull();
    const none = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${Buffer.from(JSON.stringify({ sub: userId, p: "daily_email", iss: "kai-web", aud: "kai-unsubscribe" })).toString("base64url")}.`;
    await expect(verifyUnsubscribeToken(none)).resolves.toBeNull();
  });
});
