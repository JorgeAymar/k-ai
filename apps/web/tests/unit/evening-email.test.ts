// Franja, reclamo, elegibilidad y contenido del correo de la noche (sin base de datos ni SMTP reales).
const mockRows: { value: Record<string, unknown>[] } = { value: [] };
const mockSets: Record<string, unknown>[] = [];
const mockClaim = { ok: true };
const mockWhere: unknown[] = [];
jest.mock("@/lib/db", () => ({
  authSchema: { users: new Proxy({}, { get: (_, k) => k }) },
  db: {
    select: () => ({ from: () => ({ where: async (w: unknown) => { mockWhere.push(w); return mockRows.value; } }) }),
    update: () => ({ set: (v: Record<string, unknown>) => { mockSets.push(v); return { where: () => Object.assign(Promise.resolve(), { returning: async () => (mockClaim.ok ? [{ id: "u" }] : []) }) }; } }),
  },
}));
jest.mock("drizzle-orm", () => ({ and: (...a: unknown[]) => a, eq: (a: unknown, b: unknown) => ["eq", a, b], isNotNull: (a: unknown) => ["notNull", a], sql: () => "sql" }));
jest.mock("@/lib/mail", () => ({ sendDailyDigest: jest.fn(), sendEveningEmail: jest.fn(async () => true) }));
jest.mock("@/lib/audit", () => ({ audit: jest.fn(), errorCode: () => "x" }));
jest.mock("@/lib/budget", () => ({ getBudget: jest.fn(async () => ({ weekConsumed: 0, weekLimit: 14000, daysLeft: 3 })) }));
jest.mock("@/lib/svc", () => ({
  svc: jest.fn(async (_u: unknown, _s: string, path: string) => {
    if (path === "/v1/profile") return { profile: { goal: "lose" }, target: { kcal: 2000, proteinG: 100, carbsG: 200, fatG: 60, waterGlasses: 8 } };
    if (path.startsWith("/v1/days/")) return { meals: [{ type: "lunch" }], totals: { kcal: 400, proteinG: 20, carbsG: 40, fatG: 10 }, water: 2 };
    if (path === "/v1/tips") return { headline: "Vamos con más energía", tips: ["Suma 1500 ml de agua."] };
    return { streak: 0 };
  }),
}));

import { Recipe, type DaySummary } from "@kai/contracts";
import { dinnerFits, eveningRuleTips, fallbackExtras, groupNumbers, runEveningEmail } from "@/lib/digest";
import { sendEveningEmail } from "@/lib/mail";
import { svc } from "@/lib/svc";
import { audit } from "@/lib/audit";
import { getDictFor } from "@/i18n";

const send = sendEveningEmail as jest.Mock;
const user = { id: "u", email: "a@b.cl", name: "Ana", timezone: "UTC", locale: "es", lastEveningEmailOn: null };
const at = (h: number) => new Date(Date.UTC(2026, 11, 8, h, 5));
beforeEach(() => { jest.clearAllMocks(); mockRows.value = [user]; mockSets.length = 0; mockWhere.length = 0; mockClaim.ok = true; });

describe("runEveningEmail", () => {
  it("solo sale dentro de las 20:00-20:59 locales", async () => {
    for (const h of [8, 19, 21]) expect((await runEveningEmail(at(h))).sent).toBe(0);
    expect(send).not.toHaveBeenCalled();
    expect((await runEveningEmail(at(20))).sent).toBe(1);
    expect(send.mock.calls[0]![2]).toBe("2026-12-08");
    expect(mockSets[0]).toEqual({ lastEveningEmailOn: "2026-12-08" });
    expect(audit).toHaveBeenCalledWith("u", "email_evening", undefined, undefined);
  });
  it("exige activo, preferencia, consentimiento e inicio de sesión", async () => {
    await runEveningEmail(at(20));
    expect(mockWhere[0]).toEqual([["eq", "status", "active"], ["eq", "dailyEmail", true], ["notNull", "consentAt"], ["notNull", "lastLoginAt"]]);
  });
  it("no repite el mismo día ni envía si otra ejecución reservó", async () => {
    mockRows.value = [{ ...user, lastEveningEmailOn: "2026-12-08" }];
    await runEveningEmail(at(20));
    mockRows.value = [user]; mockClaim.ok = false;
    await runEveningEmail(at(20));
    expect(send).not.toHaveBeenCalled();
  });
  it("libera el día si el envío falla", async () => {
    send.mockRejectedValueOnce(new Error("smtp"));
    expect((await runEveningEmail(at(20))).failed).toBe(1);
    expect(mockSets.at(-1)).toEqual({ lastEveningEmailOn: null });
  });
  it("con poco registrado el titular es neutro y los miles van agrupados", async () => {
    await runEveningEmail(at(20));
    const [, , , summary, tips] = send.mock.calls[0]!;
    expect(summary).toMatchObject({ moment: "evening", mealsByType: { lunch: 1, dinner: 0 } });
    expect(tips.headline).toBe(getDictFor("es").email.rules.evening.headlineDefault);
    expect(tips.tips).toHaveLength(3);
    expect(tips.tips[0]).toBe("Suma 1.500 ml de agua.");
    expect(tips.recipe).toBeDefined();
  });
});

describe("contenido", () => {
  const s: DaySummary = { goal: "lose", moment: "evening", kcal: 1500, kcalTarget: 2000, proteinG: 50, proteinTarget: 100, carbsG: 100, carbsTarget: 200,
    fatG: 40, fatTarget: 60, waterGlasses: 3, waterTarget: 8, meals: 2, weekKcal: 0, weekLimit: 14000, daysLeft: 1, streak: 0,
    mealsByType: { breakfast: 1, lunch: 1, once: 0, dinner: 0, snack: 0 } };
  it.each(["es", "en", "pt"] as const)("respaldo en %s: 3 recomendaciones y cena sin placeholders", (lang) => {
    for (const over of [{}, { meals: 0 }, { kcal: 2500 }, { kcal: 300 }]) {
      const t = eveningRuleTips({ ...s, lang, ...over });
      expect(t.tips).toHaveLength(3);
      expect(Recipe.safeParse(t.recipe).success).toBe(true);
      for (const x of t.tips) expect(x).not.toMatch(/\{\w+\}/);
    }
  });
  it.each(["es", "en", "pt"] as const)("%s: con carbohidratos sobre el máximo la cena es ligera y rechaza la de la IA", (lang) => {
    const high: DaySummary = { ...s, lang, carbsG: 165, carbsTarget: 128 };
    const t = eveningRuleTips(high);
    expect(t.recipe).toEqual(getDictFor(lang).email.dinners.light);
    expect(t.tips.join(" ")).toContain("165");
    expect(dinnerFits(t.recipe, high)).toBe(true);
    expect(dinnerFits({ ...t.recipe!, ingredients: ["1 taza de quinoa", "pollo"] }, high)).toBe(false);
  });
  it("incluye total de comidas, semana frente al máximo y la receta", () => {
    const { renderEveningEmail } = jest.requireActual<typeof import("@/lib/mail")>("@/lib/mail");
    const m = renderEveningEmail("Ana", "2026-12-08", { ...s, weekKcal: 9000 }, eveningRuleTips(s), "#");
    for (const body of [m.html, m.text]) {
      expect(body).toContain("2 comidas registradas");
      expect(body).toContain("semana: 9.000 de 14.000 kcal");
      expect(body).toContain(eveningRuleTips(s).recipe!.title);
    }
  });
  it.each(["es", "en", "pt"] as const)("%s: comida y movimiento en ambos correos, sin compensar", (lang) => {
    const { renderEveningEmail, renderDailyDigest } = jest.requireActual<typeof import("@/lib/mail")>("@/lib/mail");
    const x = getDictFor(lang).email.extras;
    for (const moment of ["morning", "evening"] as const) {
      const sum: DaySummary = { ...s, lang, moment };
      const tips = { headline: "Hola", tips: ["uno dos"], ...fallbackExtras(sum) };
      expect(tips.exercise.length).toBeLessThanOrEqual(2);
      expect(tips.exercise.join(" ")).toMatch(/\d+/);
      expect(tips.exercise.join(" ")).not.toMatch(/quem|burn|compens/i);
      const render = moment === "evening" ? renderEveningEmail : renderDailyDigest;
      const m = render("Ana", "2026-12-08", sum, tips, "#", lang);
      for (const text of [x.foodTitle, x.exerciseTitle, tips.foods[0]!, x.exerciseNote]) {
        expect(m.text).toContain(text);
        expect(m.html).toContain(text);
      }
    }
  });
  it("groupNumbers no toca horas ni decimales", () => {
    expect(groupNumbers("1500 kcal y 1,800 a las 20:00, 2,5 vasos")).toBe("1.500 kcal y 1.800 a las 20:00, 2,5 vasos");
    expect(groupNumbers("1500 kcal", "en")).toBe("1,500 kcal");
  });
  it("HTML y texto: máximo, miles es-CL, comidas por tipo y baja", () => {
    const { renderEveningEmail } = jest.requireActual<typeof import("@/lib/mail")>("@/lib/mail");
    const m = renderEveningEmail("Ana", "2026-12-08", s, eveningRuleTips(s), "https://x/baja?t=1");
    for (const body of [m.html, m.text]) {
      expect(body).toContain("1.500");
      expect(body).toContain("2.000");
      expect(body).toContain("Desayuno");
      expect(body).toContain("https://x/baja?t=1");
      expect(body).toMatch(/máximo/);
      expect(body).not.toMatch(/meta (de )?\d/);
    }
    expect(renderEveningEmail(null, "2026-12-08", { ...s, meals: 0 }, eveningRuleTips({ ...s, meals: 0 }), "#").text).toContain(getDictFor("es").email.evening.noData);
  });
});

describe("personalización por usuario", () => {
  const data: Record<string, { kcal: number; target: number; water: number; food: string; kg: number }> = {
    u1: { kcal: 1600, target: 2100, water: 3, food: "Palta", kg: 70 },
    u2: { kcal: 2900, target: 2400, water: 6, food: "Lentejas", kg: 90 },
  };
  const two = [user, { ...user, id: "u2", email: "beto@b.cl", name: "Beto", locale: "en" }].map((u, i) => ({ ...u, id: `u${i + 1}` }));

  it.each(["ia", "respaldo"])("cada persona recibe solo sus datos y una nota distinta (%s)", async (mode) => {
    const mock = svc as jest.Mock;
    const original = mock.getMockImplementation()!;
    mock.mockImplementation(async (u: { id: string }, _s: string, path: string, init?: { json: DaySummary }) => {
      const d = data[u.id]!;
      if (path === "/v1/profile") return { profile: { goal: "lose" }, target: { kcal: d.target, proteinG: 100, carbsG: 200, fatG: 60, waterGlasses: 8 } };
      if (path.startsWith("/v1/days/")) if (path.endsWith("2026-12-06")) return { meals: [], totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 }, water: 0 };
      if (path.startsWith("/v1/days/")) return { meals: [{ type: "lunch", eatenAt: "2026-12-07T13:00:00Z", items: [{ name: d.food }] }], totals: { kcal: d.kcal, proteinG: 90, carbsG: 100, fatG: 40 }, water: d.water };
      if (path.startsWith("/v1/weights")) return { weights: [{ date: "2026-12-02", kg: d.kg }] };
      if (path === "/v1/tips") {
        if (mode === "respaldo") throw new Error("sin IA");
        return { headline: `Nota ${init!.json.kcal}`, tips: [`Repite ${init!.json.habits!.topFoods[0]}`] };
      }
      return { streak: 0 };
    });
    mockRows.value = two;
    expect((await runEveningEmail(at(20))).sent).toBe(2);
    mock.mockImplementation(original);

    const [a, b] = send.mock.calls;
    expect([a![0], a![1], a![6]]).toEqual(["a@b.cl", "Ana", "es"]);
    expect([b![0], b![1], b![6]]).toEqual(["beto@b.cl", "Beto", "en"]);
    expect(a![3]).toMatchObject({ kcal: 1600, kcalTarget: 2100, waterGlasses: 3 });
    expect(b![3]).toMatchObject({ kcal: 2900, kcalTarget: 2400, waterGlasses: 6 });
    expect(a![3].habits.topFoods).toEqual(["Palta"]);
    expect(b![3].habits.topFoods).toEqual(["Lentejas"]);
    expect(a![4].tips).not.toEqual(b![4].tips);
    for (const [call, kcal] of [[a!, 1600], [b!, 2900]] as const) {
      const sum = call[3];
      expect(sum.recent.map((r: { date: string; partial: boolean; logged: boolean }) => [r.date, r.partial, r.logged]))
        .toEqual([["2026-12-06", false, false], ["2026-12-07", false, true], ["2026-12-08", true, true]]);
      expect(sum.recentAvg).toMatchObject({ daysWithData: 1, completeDays: 2, kcal });
      expect(sum.habits.firstMeal).toBeUndefined();
      expect(sum.habits.lastMeal).toBeUndefined();
    }
    const { renderEveningEmail, renderDailyDigest } = jest.requireActual<typeof import("@/lib/mail")>("@/lib/mail");
    for (const render of [renderEveningEmail, renderDailyDigest]) {
      const m = render("Ana", "2026-12-08", a![3], a![4], "#", "es");
      for (const body of [m.html, m.text]) {
        expect(body).toContain("Últimos 3 días");
        expect(body).toContain("sin registro");
        expect(body).toContain("hoy, parcial");
        expect(body).toContain("Promedio de 1 de 2 días completos con registro: 1.600 kcal");
        expect(body).not.toContain("2.900");
      }
    }
    const [ta, tb] = [JSON.stringify(a![4]), JSON.stringify(b![4])];
    expect(ta).not.toMatch(/Lentejas|2\.900|2,900/);
    expect(tb).not.toMatch(/Palta|1\.600|1,600/);
    if (mode === "respaldo") { expect(ta).toContain("2.100"); expect(tb).toContain("2,900"); }
  });
});
