jest.mock("@/lib/svc", () => ({ svc: jest.fn() }));
import { svc } from "@/lib/svc";
import { resolveItems, AI_ESTIMATE_REF } from "@/lib/resolve";
import type { VisionResult } from "@kai/contracts";
import { testUser } from "./support/fixtures";

type Raw = VisionResult["items"][number];
const svcMock = svc as unknown as jest.Mock;
const user = testUser();
const item = (over: Partial<Raw> = {}): Raw => ({ name_es: "Arroz", name_en: "Rice", grams: 150, confidence: 0.9, ...over });
const dbPerG = { kcal: 1.3, protein_g: 0.027, carbs_g: 0.28, fat_g: 0.003 };

beforeEach(() => svcMock.mockReset());

describe("resolveItems", () => {
  it("returns [] without calling nutrition-svc for an empty list", async () => {
    await expect(resolveItems(user, [])).resolves.toEqual([]);
    expect(svcMock).not.toHaveBeenCalled();
  });

  it("sends names to nutrition-svc /v1/resolve", async () => {
    svcMock.mockResolvedValue({ items: [{ found: false }] });
    await resolveItems(user, [item()]);
    expect(svcMock).toHaveBeenCalledWith(user, "nutrition", "/v1/resolve",
      { method: "POST", json: { items: [{ name_en: "Rice", name_es: "Arroz" }] } });
  });

  it("DB hit: uses DB per_g and food_ref, ignores the AI estimate", async () => {
    svcMock.mockResolvedValue({ items: [{ found: true, food_ref: "usda:169756", per_g: dbPerG }] });
    const [r] = await resolveItems(user, [item({ est_100g: { kcal: 500, protein_g: 10, carbs_g: 10, fat_g: 10 } })]);
    expect(r).toEqual({ name: "Arroz", name_en: "Rice", grams: 150, confidence: 0.9, food_ref: "usda:169756", per_g: dbPerG });
    expect(r).not.toHaveProperty("estimated");
  });

  it("rounds grams", async () => {
    svcMock.mockResolvedValue({ items: [{ found: true, food_ref: "x", per_g: dbPerG }, { found: true, food_ref: "y", per_g: dbPerG }] });
    const r = await resolveItems(user, [item({ grams: 150.4 }), item({ grams: 150.5 })]);
    expect(r.map((x) => x.grams)).toEqual([150, 151]);
  });

  it("miss + est_100g: estimated:true, food_ref ai-estimate, per_g = /100", async () => {
    svcMock.mockResolvedValue({ items: [{ found: false }] });
    const [r] = await resolveItems(user, [item({ est_100g: { kcal: 250, protein_g: 20, carbs_g: 30, fat_g: 10 } })]);
    expect(r).toMatchObject({ estimated: true, food_ref: AI_ESTIMATE_REF });
    expect(AI_ESTIMATE_REF).toBe("ai-estimate");
    expect(r!.per_g.kcal).toBeCloseTo(2.5);
    expect(r!.per_g.protein_g).toBeCloseTo(0.2);
    expect(r!.per_g.carbs_g).toBeCloseTo(0.3);
    expect(r!.per_g.fat_g).toBeCloseTo(0.1);
  });

  it("clamps macros so their sum is <= 1 g/g, keeping proportions", async () => {
    svcMock.mockResolvedValue({ items: [{ found: false }] });
    const [r] = await resolveItems(user, [item({ est_100g: { kcal: 600, protein_g: 80, carbs_g: 80, fat_g: 40 } })]);
    const { protein_g, carbs_g, fat_g } = r!.per_g;
    expect(protein_g + carbs_g + fat_g).toBeCloseTo(1, 10);
    expect(protein_g / fat_g).toBeCloseTo(2);
    expect(carbs_g).toBeCloseTo(0.4);
  });

  it("clamps out-of-range estimates (macro > 100 g, kcal > 900)", async () => {
    svcMock.mockResolvedValue({ items: [{ found: false }] });
    const [r] = await resolveItems(user, [item({ est_100g: { kcal: 5000, protein_g: 0, carbs_g: 0, fat_g: 400 } })]);
    expect(r!.per_g.kcal).toBe(9);
    expect(r!.per_g.fat_g).toBe(1);
  });

  it("sum exactly 100 g/100 g is not rescaled", async () => {
    svcMock.mockResolvedValue({ items: [{ found: false }] });
    const [r] = await resolveItems(user, [item({ est_100g: { kcal: 900, protein_g: 0, carbs_g: 0, fat_g: 100 } })]);
    expect(r!.per_g).toEqual({ kcal: 9, protein_g: 0, carbs_g: 0, fat_g: 1 });
  });

  it.each([
    ["no estimate", undefined],
    ["estimate with 0 kcal", { kcal: 0, protein_g: 5, carbs_g: 5, fat_g: 5 }],
    ["estimate with NaN kcal", { kcal: Number.NaN, protein_g: 5, carbs_g: 5, fat_g: 5 }],
  ])("miss + %s -> unknown with 0 kcal", async (_l, est) => {
    svcMock.mockResolvedValue({ items: [{ found: false }] });
    const [r] = await resolveItems(user, [item({ est_100g: est as Raw["est_100g"] })]);
    expect(r).toEqual({ name: "Arroz", name_en: "Rice", grams: 150, confidence: 0.9, unknown: true,
      per_g: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 } });
  });

  it("nutrition-svc failure still resolves every item with estimates / unknown", async () => {
    svcMock.mockRejectedValue(new Error("ECONNREFUSED"));
    const r = await resolveItems(user, [
      item({ name_es: "Tamal", name_en: "Tamale", est_100g: { kcal: 220, protein_g: 6, carbs_g: 25, fat_g: 11 } }),
      item({ name_es: "Salsa rara", name_en: "Odd sauce" }),
    ]);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ name: "Tamal", estimated: true, food_ref: "ai-estimate" });
    expect(r[0]!.per_g.kcal).toBeCloseTo(2.2);
    expect(r[1]).toMatchObject({ name: "Salsa rara", unknown: true });
  });

  it("mixed batch keeps order and handles a short response array", async () => {
    svcMock.mockResolvedValue({ items: [{ found: true, food_ref: "db:1", per_g: dbPerG }] }); // only 1 of 3
    const r = await resolveItems(user, [
      item({ name_es: "A" }), item({ name_es: "B", est_100g: { kcal: 100, protein_g: 1, carbs_g: 1, fat_g: 1 } }), item({ name_es: "C" }),
    ]);
    expect(r.map((x) => x.name)).toEqual(["A", "B", "C"]);
    expect(r[0]).toMatchObject({ food_ref: "db:1" });
    expect(r[1]).toMatchObject({ estimated: true });
    expect(r[2]).toMatchObject({ unknown: true });
  });

  it("property: any valid estimate yields per_g within physical limits", async () => {
    svcMock.mockResolvedValue({ items: [] });
    let seed = 42;
    const rand = (max: number) => ((seed = (seed * 16807) % 2147483647) / 2147483647) * max;
    const items = Array.from({ length: 300 }, () => item({
      est_100g: { kcal: 0.01 + rand(900), protein_g: rand(100), carbs_g: rand(100), fat_g: rand(100) },
    }));
    for (const r of await resolveItems(user, items)) {
      const { kcal, protein_g, carbs_g, fat_g } = r.per_g;
      expect(kcal).toBeGreaterThan(0);
      expect(kcal).toBeLessThanOrEqual(9);
      expect(Math.min(protein_g, carbs_g, fat_g)).toBeGreaterThanOrEqual(0);
      expect(protein_g + carbs_g + fat_g).toBeLessThanOrEqual(1 + 1e-12);
    }
  });
});
