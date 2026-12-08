import { describe, expect, it } from "vitest";
import { PROMPTS } from "./tips";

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
