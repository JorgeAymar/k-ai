jest.mock("@/lib/db", () => ({ db: {}, authSchema: { users: {} } }));
jest.mock("@/lib/mail", () => ({ sendDailyDigest: jest.fn() }));
jest.mock("@/lib/svc", () => ({ svc: jest.fn() }));
jest.mock("@/lib/budget", () => ({ getBudget: jest.fn() }));

import type { DaySummary } from "@kai/contracts";
import { DaySummary as Schema } from "@kai/contracts";
import { computeHabits, type HabitDay } from "@/lib/habits";
import { ruleTips } from "@/lib/digest";
import { buildPushMessage } from "@/lib/push-core";
import { getDictFor } from "@/i18n";

const T = { kcal: 2000, waterGlasses: 8 };
const day = (i: number, over: Partial<HabitDay> = {}): HabitDay => ({
  date: `2026-12-0${i + 1}`, weekday: (i + 1) % 7, kcal: 1800, proteinG: 60, carbsG: 200, fatG: 60, water: 3,
  meals: [
    { type: "lunch", minutes: 13 * 60, items: ["Arroz", "Pollo"] },
    { type: "dinner", minutes: 22 * 60 + 30, items: ["Arroz", "Palta"] },
  ], ...over,
});
const week = Array.from({ length: 7 }, (_, i) => day(i));

describe("computeHabits", () => {
  it("calcula promedios, comidas repetidas, cenas tardías y desayunos saltados", () => {
    const h = computeHabits(week, T, [{ date: "2026-12-01", kg: 80 }, { date: "2026-12-07", kg: 79.2 }], 0.5);
    expect(h.daysWithData).toBe(7);
    expect(h.avgKcal).toBe(1800);
    expect(h.avgProteinG).toBe(60);
    expect(h.topFoods[0]).toBe("Arroz");
    expect(h.lateDinners).toBe(7);
    expect(h.skipped).toEqual(expect.arrayContaining(["breakfast", "once"]));
    expect(h.firstMeal).toBe("13:00");
    expect(h.lastMeal).toBe("22:30");
    expect(h.lowWaterDays).toBe(7);
    expect(h.weightChangeKg).toBe(-0.8);
    expect(h.weeklyRateKg).toBe(0.5);
  });
  it("cuenta días sobre y bajo el máximo", () => {
    const h = computeHabits([day(0, { kcal: 2500 }), day(1, { kcal: 1000 }), day(2)], T);
    expect(h.daysOver).toBe(1);
    expect(h.daysUnder).toBe(1);
  });
  it("ignora días sin comidas y no inventa nada con poco dato", () => {
    const h = computeHabits([day(0), day(1, { meals: [] })], T);
    expect(h.daysWithData).toBe(1);
    expect(h.skipped).toEqual([]);
    expect(h.weightChangeKg).toBeUndefined();
  });
  it("el resultado cumple el contrato", () => {
    const h = computeHabits(week, T);
    const s: DaySummary = { goal: "lose", kcal: 1800, kcalTarget: 2000, proteinG: 60, proteinTarget: 110, carbsG: 200, carbsTarget: 200, fatG: 60, fatTarget: 60, waterGlasses: 3, waterTarget: 8, meals: 2, weekKcal: 9000, weekLimit: 14000, daysLeft: 3, streak: 4, habits: h };
    expect(Schema.safeParse(s).success).toBe(true);
    const { habits: _h, ...old } = s;
    expect(Schema.safeParse(old).success).toBe(true);
  });
});

describe("ruleTips personalizado", () => {
  const mk = (habits: DaySummary["habits"], over: Partial<DaySummary> = {}): DaySummary => ({
    goal: "lose", kcal: 1800, kcalTarget: 2000, proteinG: 60, proteinTarget: 110, carbsG: 200, carbsTarget: 200, fatG: 60, fatTarget: 60,
    waterGlasses: 3, waterTarget: 8, meals: 2, weekKcal: 9000, weekLimit: 14000, daysLeft: 3, streak: 4, habits, ...over,
  });
  it("menciona cenas tardías, brecha de proteína y tendencia de peso con sus números", () => {
    const t = ruleTips(mk(computeHabits(week, T, [{ date: "a", kg: 80 }, { date: "b", kg: 79 }]))).tips;
    expect(t[0]).toContain("7");
    expect(t[1]).toContain("60");
    expect(t[1]).toContain("110");
    expect(t[2]).toContain("1");
  });
  it("sin cenas tardías menciona el alimento más repetido", () => {
    const early = week.map((d) => ({ ...d, water: 8, proteinG: 120, meals: [{ type: "breakfast" as const, minutes: 480, items: ["Palta"] }, { type: "lunch" as const, minutes: 780, items: ["Palta"] }, { type: "once" as const, minutes: 1000, items: [] }, { type: "dinner" as const, minutes: 1200, items: [] }] }));
    expect(ruleTips(mk(computeHabits(early, T))).tips[1]).toContain("Palta");
  });
  it("con menos de 3 días lo dice con cariño y da un consejo de inicio", () => {
    const R = getDictFor("es").email.rules.habits;
    expect(ruleTips(mk(computeHabits([day(0)], T))).tips.slice(0, 2)).toEqual([R.fewData, R.starter]);
  });
  it("dos personas con hábitos distintos reciben consejos distintos", () => {
    const a = ruleTips(mk(computeHabits(week, T))).tips;
    const b = ruleTips(mk(computeHabits(week.map((d) => ({ ...d, kcal: 2600, meals: [{ type: "breakfast", minutes: 500, items: ["Avena"] }, { type: "lunch", minutes: 800, items: ["Avena"] }, { type: "once", minutes: 1000, items: [] }, { type: "dinner", minutes: 1200, items: [] }] })), T))).tips;
    expect(a).not.toEqual(b);
  });
  it("sin habits conserva el comportamiento anterior y marca ai=false solo con hábitos", () => {
    expect(ruleTips(mk(undefined)).ai).toBeUndefined();
    expect(ruleTips(mk(computeHabits(week, T))).ai).toBe(false);
  });
});

describe("push personalizado", () => {
  const s = { goal: "lose", kcal: 1500, kcalTarget: 2000, proteinG: 0, proteinTarget: 0, carbsG: 0, carbsTarget: 0, fatG: 0, fatTarget: 0, waterGlasses: 5, waterTarget: 8, meals: 2, weekKcal: 0, weekLimit: 0, daysLeft: 1, streak: 5, lang: "es" } as DaySummary;
  it("saluda por el primer nombre y usa un número propio", () => {
    const m = buildPushMessage("morning", s, "Ana María Pérez");
    expect(m.title).toContain("Ana");
    expect(m.title).not.toContain("Pérez");
    expect(m.body).toContain("5 días de racha");
    expect(buildPushMessage("evening", s, "Ana").body).toContain("1.500");
  });
  it("sin nombre usa saludo neutro", () => {
    expect(buildPushMessage("morning", s, null).title).toBe(getDictFor("es").email.push.morningTitle);
  });
});
