import { describe, expect, it } from "vitest";
import { EVENING_PROMPTS, PROMPTS } from "./tips";

describe("prompt de consejos personalizados", () => {
  it.each(["es", "en", "pt"] as const)("%s usa los hábitos, pide 3 tips personales y no culpa", (lang) => {
    const p = PROMPTS[lang];
    expect(p).toContain("habits");
    expect(p).toContain("topFoods");
    expect(p).toContain("weightChangeKg");
    expect(p).toContain("daysWithData");
    expect(p.trimEnd().endsWith("(JSON):")).toBe(true);
  });
  it("español chileno", () => {
    expect(PROMPTS.es).toContain("palta");
    expect(PROMPTS.es).toContain("once");
    expect(PROMPTS.es).toContain("colación");
  });
});

describe("prompt de la noche", () => {
  it.each(["es", "en", "pt"] as const)("%s habla de HOY, no empuja a comer más ni menos y pide formato de miles", (lang) => {
    const p = EVENING_PROMPTS[lang];
    expect(p).toMatch(/HOY|TODAY|HOJE/);
    expect(p).toContain("mealsByType");
    expect(p).toContain("meals = 0");
    expect(p).toContain("recipe");
    expect(p).toContain("165");
    expect(p).toContain("128");
    expect(p).toMatch(/exactamente 3|exactly 3|exatamente 3/);
    expect(p).toMatch(lang === "en" ? /1,500/ : /1\.500/);
    expect(p).toMatch(lang === "en" ? /"max"/ : /"máximo"/);
    expect(p.trimEnd().endsWith("(JSON):")).toBe(true);
  });
});

describe("comida y ejercicio", () => {
  it.each(["es", "en", "pt"] as const)("%s los pide por la mañana y por la noche", (lang) => {
    for (const p of [PROMPTS[lang], EVENING_PROMPTS[lang]]) {
      expect(p).toContain("- foods:");
      expect(p).toContain("- exercise:");
      expect(p).toMatch(/compensa|compensation/);
    }
  });
});

describe("últimos 3 días", () => {
  it.each(["es", "en", "pt"] as const)("%s analiza el patrón y no atribuye hábitos pasados a hoy", (lang) => {
    for (const p of [PROMPTS[lang], EVENING_PROMPTS[lang]]) {
      expect(p).toContain("recentAvg");
      expect(p).toContain("logged=false");
      expect(p).toMatch(/DÍAS ANTERIORES|PREVIOUS days|DIAS ANTERIORES/);
    }
  });
});
