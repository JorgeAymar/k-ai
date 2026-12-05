import { describe, expect, it } from "vitest";
import { lookupLocal } from "./foods";

const ref = (q: string) => lookupLocal(q)?.ref ?? null;

describe("lookupLocal", () => {
  it("mantiene las coincidencias buenas", () => {
    expect(ref("pizza")).toBe("local:pizza");
    expect(ref("chicken tacos")).toBe("local:tacos");
    expect(ref("tacos")).toBe("local:tacos");
    expect(ref("chicken breast")).toBe("local:grilled_chicken_breast");
    expect(ref("white rice cooked")).toBe("local:white_rice_cooked");
    expect(ref("salmon")).toBe("local:salmon_cooked");
    expect(ref("fried rice")).toBe("local:fried_rice");
    expect(ref("peanut butter")).toBe("local:peanut_butter");
  });

  it("no confunde fragmentos ni palabras sueltas con salmón", () => {
    expect(ref("quinoa")).not.toBe("local:salmon_cooked");
    expect(ref("sal")).not.toBe("local:salmon_cooked");
    expect(ref("sal")).toBe("local:salt");
  });

  it("rice cake no es pastel de chocolate (UT-080)", () => {
    expect(ref("rice cake")).not.toBe("local:chocolate_cake");
    expect(ref("rice cakes")).not.toBe("local:chocolate_cake");
    expect(lookupLocal("rice cake")?.per100.kcal).toBeLessThan(400);
  });

  it("cauliflower rice no es arroz blanco (UT-080)", () => {
    const hit = lookupLocal("cauliflower rice");
    expect(hit?.ref).not.toBe("local:white_rice_cooked");
    expect(hit?.per100.kcal ?? 0).toBeLessThan(50);
  });

  it("butter chicken no es mantequilla (UT-081)", () => {
    const hit = lookupLocal("butter chicken");
    expect(hit?.ref).not.toBe("local:butter");
    expect(hit?.per100.kcal ?? 0).toBeLessThan(300);
  });

  it("los sustitutos no caen al alimento base", () => {
    expect(ref("almond milk")).not.toBe("local:whole_milk");
    expect(ref("diet soda")).not.toBe("local:soda");
  });
});
