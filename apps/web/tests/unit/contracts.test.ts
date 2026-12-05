import { VisionItem, VisionResult, MealCreate, MealInput, ProfileInput, DaySummary, computeTargets, MIN_KCAL } from "@kai/contracts";

const ok = (schema: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) => schema.safeParse(v).success;

describe("VisionItem", () => {
  const v = { name_es: "Arroz", name_en: "Rice", grams: 150, confidence: 0.8 };
  const est = { kcal: 130, protein_g: 2.7, carbs_g: 28, fat_g: 0.3 };
  it("valid without est_100g", () => expect(ok(VisionItem, v)).toBe(true));
  it("valid with est_100g", () => expect(ok(VisionItem, { ...v, est_100g: est })).toBe(true));
  it("est_100g bounds: kcal 0..900, macros 0..100", () => {
    expect(ok(VisionItem, { ...v, est_100g: { ...est, kcal: 900, fat_g: 100 } })).toBe(true);
    expect(ok(VisionItem, { ...v, est_100g: { ...est, kcal: 901 } })).toBe(false);
    expect(ok(VisionItem, { ...v, est_100g: { ...est, protein_g: 100.1 } })).toBe(false);
    expect(ok(VisionItem, { ...v, est_100g: { ...est, carbs_g: -1 } })).toBe(false);
    expect(ok(VisionItem, { ...v, est_100g: { kcal: 100 } })).toBe(false); // incomplete
  });
  it.each([
    ["grams 0", { grams: 0 }], ["grams negative", { grams: -5 }], ["grams > 3000", { grams: 3000.1 }],
    ["confidence > 1", { confidence: 1.01 }], ["confidence < 0", { confidence: -0.1 }],
    ["empty name_es", { name_es: "" }], ["missing name_en", { name_en: undefined }], ["grams as string", { grams: "150" }],
  ])("invalid: %s", (_l, over) => expect(ok(VisionItem, { ...v, ...over })).toBe(false));
  it("grams 3000 and confidence 0/1 are accepted", () => {
    expect(ok(VisionItem, { ...v, grams: 3000, confidence: 0 })).toBe(true);
    expect(ok(VisionItem, { ...v, confidence: 1 })).toBe(true);
  });
  it("VisionResult allows up to 20 items", () => {
    expect(ok(VisionResult, { items: Array(20).fill(v) })).toBe(true);
    expect(ok(VisionResult, { items: Array(21).fill(v) })).toBe(false);
    expect(ok(VisionResult, { items: [] })).toBe(true);
  });
});

describe("MealCreate", () => {
  const item = { name: "Pollo", grams: 120, kcal: 198, protein_g: 37, carbs_g: 0, fat_g: 4.3 };
  const meal = { eaten_at: "2026-12-05T13:45:00-06:00", local_date: "2026-12-05", type: "lunch", source: "photo", items: [item] };

  it("valid meal; user_edited defaults to false", () => {
    const r = MealCreate.safeParse(meal);
    expect(r.success).toBe(true);
    expect(r.data!.items[0]!.user_edited).toBe(false);
  });
  it("accepts Z and +hh:mm offsets", () => {
    expect(ok(MealCreate, { ...meal, eaten_at: "2026-12-05T19:45:00Z" })).toBe(true);
    expect(ok(MealCreate, { ...meal, eaten_at: "2026-12-05T13:45:00.123+05:30" })).toBe(true);
  });
  it.each([
    ["no offset", { eaten_at: "2026-12-05T13:45:00" }],
    ["space separator", { eaten_at: "2026-12-05 13:45:00Z" }],
    ["not a date", { eaten_at: "yesterday" }],
    ["local_date with time", { local_date: "2026-12-05T00:00:00Z" }],
    ["local_date month 13", { local_date: "2026-13-01" }],
    ["local_date Feb 30", { local_date: "2026-02-30" }],
    ["local_date Feb 29 non-leap", { local_date: "2026-02-29" }],
    ["local_date short", { local_date: "2026-1-5" }],
    ["missing local_date", { local_date: undefined }],
    ["bad type", { type: "brunch" }],
    ["bad source", { source: "fax" }],
    ["title too long", { title: "x".repeat(121) }],
  ])("invalid: %s", (_l, over) => expect(ok(MealCreate, { ...meal, ...over })).toBe(false));
  it("leap day is a valid local_date", () => expect(ok(MealCreate, { ...meal, local_date: "2028-02-29" })).toBe(true));

  it("items: min 1, max 30", () => {
    expect(ok(MealCreate, { ...meal, items: [] })).toBe(false);
    expect(ok(MealCreate, { ...meal, items: Array(30).fill(item) })).toBe(true);
    expect(ok(MealCreate, { ...meal, items: Array(31).fill(item) })).toBe(false);
  });
  it.each([
    ["grams 0", { grams: 0 }, false], ["grams 0.1", { grams: 0.1 }, true], ["grams 3000", { grams: 3000 }, true],
    ["grams 3001", { grams: 3001 }, false], ["negative kcal", { kcal: -1 }, false], ["negative protein", { protein_g: -0.1 }, false],
    ["negative carbs", { carbs_g: -2 }, false], ["negative fat", { fat_g: -3 }, false], ["zero macros", { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }, true],
    ["empty name", { name: "" }, false], ["name 120 chars", { name: "x".repeat(120) }, true], ["name 121 chars", { name: "x".repeat(121) }, false],
    ["food_ref 81 chars", { food_ref: "x".repeat(81) }, false], ["ai_confidence 1.5", { ai_confidence: 1.5 }, false],
    ["NaN kcal", { kcal: Number.NaN }, false], ["Infinity grams", { grams: Infinity }, false],
  ])("item %s -> %p", (_l, over, want) => expect(ok(MealCreate, { ...meal, items: [{ ...item, ...over }] })).toBe(want));

  it("MealInput (no local_date) is the base contract", () => {
    const rest: Partial<typeof meal> = { ...meal };
    delete rest.local_date;
    expect(ok(MealInput, rest)).toBe(true);
  });
});

describe("ProfileInput", () => {
  const p = { sex: "female", birth_year: 1990, height_cm: 165, weight_kg: 70, activity: "moderate", goal: "lose", weekly_rate_kg: 0.5 };
  it("valid", () => expect(ok(ProfileInput, p)).toBe(true));
  it("adults only (18+ by year, evaluated at parse time)", () => {
    const y = new Date().getFullYear();
    expect(ok(ProfileInput, { ...p, birth_year: y - 18 })).toBe(true);
    expect(ok(ProfileInput, { ...p, birth_year: y - 17 })).toBe(false);
    expect(ok(ProfileInput, { ...p, birth_year: 1899 })).toBe(false);
    expect(ok(ProfileInput, { ...p, birth_year: 1990.5 })).toBe(false);
  });
  it.each([
    ["height 119", { height_cm: 119 }], ["height 231", { height_cm: 231 }], ["weight 34", { weight_kg: 34 }],
    ["weight 301", { weight_kg: 301 }], ["rate 1.1", { weekly_rate_kg: 1.1 }], ["rate -0.1", { weekly_rate_kg: -0.1 }],
    ["bad sex", { sex: "other" }], ["bad activity", { activity: "extreme" }],
  ])("invalid: %s", (_l, over) => expect(ok(ProfileInput, { ...p, ...over })).toBe(false));
});

describe("DaySummary", () => {
  it("rejects a kcalTarget below 800", () => {
    const d = { goal: "lose", kcal: 0, kcalTarget: 799, proteinG: 0, proteinTarget: 0, carbsG: 0, carbsTarget: 0, fatG: 0, fatTarget: 0,
      waterGlasses: 0, waterTarget: 8, meals: 0, weekKcal: 0, weekLimit: 0, daysLeft: 1, streak: 0 };
    expect(ok(DaySummary, d)).toBe(false);
    expect(ok(DaySummary, { ...d, kcalTarget: 800 })).toBe(true);
  });
});

describe("computeTargets (Mifflin-St Jeor)", () => {
  const NOW = new Date(2026, 5, 1); // local June 1st, 2026
  type P = Parameters<typeof computeTargets>[0];

  it("female, 30 y, 165 cm, 70 kg, moderate, lose 0.5 kg/wk", () => {
    // BMR = 10*70 + 6.25*165 - 5*30 - 161 = 1420.25; TDEE = *1.55 = 2201.39; -550 = 1651.4 -> 1650
    expect(computeTargets({ sex: "female", birth_year: 1996, height_cm: 165, weight_kg: 70, activity: "moderate", goal: "lose", weekly_rate_kg: 0.5 }, NOW))
      .toEqual({ kcal: 1650, protein_g: 126, fat_g: 46, carbs_g: 183, water_glasses: 8 });
  });

  it("male, 36 y, 180 cm, 80 kg, active, maintain", () => {
    // BMR = 800 + 1125 - 180 + 5 = 1750; TDEE = *1.725 = 3018.75 -> 3020
    expect(computeTargets({ sex: "male", birth_year: 1990, height_cm: 180, weight_kg: 80, activity: "active", goal: "maintain", weekly_rate_kg: 0 }, NOW))
      .toEqual({ kcal: 3020, protein_g: 144, fat_g: 84, carbs_g: 422, water_glasses: 8 });
  });

  it("male, 26 y, 175 cm, 70 kg, light, gain 0.5 kg/wk (half surplus, 2 g/kg protein)", () => {
    // BMR = 700 + 1093.75 - 130 + 5 = 1668.75; TDEE = *1.375 = 2294.53; +275 = 2569.53 -> 2570
    expect(computeTargets({ sex: "male", birth_year: 2000, height_cm: 175, weight_kg: 70, activity: "light", goal: "gain", weekly_rate_kg: 0.5 }, NOW))
      .toEqual({ kcal: 2570, protein_g: 140, fat_g: 71, carbs_g: 343, water_glasses: 8 });
  });

  it("never goes below the safe minimum (female 1200, male 1500)", () => {
    const f: P = { sex: "female", birth_year: 1958, height_cm: 150, weight_kg: 45, activity: "sedentary", goal: "lose", weekly_rate_kg: 1 };
    expect(computeTargets(f, NOW)).toEqual({ kcal: MIN_KCAL.female, protein_g: 81, fat_g: 33, carbs_g: 145, water_glasses: 8 });
    expect(computeTargets({ ...f, sex: "male" }, NOW).kcal).toBe(MIN_KCAL.male);
  });

  it("weekly rate above 1 kg is clamped to 1", () => {
    const p: P = { sex: "male", birth_year: 1990, height_cm: 180, weight_kg: 100, activity: "active", goal: "lose", weekly_rate_kg: 1 };
    expect(computeTargets({ ...p, weekly_rate_kg: 2 }, NOW)).toEqual(computeTargets(p, NOW));
  });

  it("activity multipliers are ordered and kcal is a multiple of 10", () => {
    const acts = ["sedentary", "light", "moderate", "active", "very_active"] as const;
    const ks = acts.map((activity) => computeTargets({ sex: "male", birth_year: 1990, height_cm: 180, weight_kg: 80, activity, goal: "maintain", weekly_rate_kg: 0 }, NOW).kcal);
    expect([...ks].sort((a, b) => a - b)).toEqual(ks);
    for (const k of ks) expect(k % 10).toBe(0);
  });

  it("macros add up to the kcal target (±rounding)", () => {
    const t = computeTargets({ sex: "female", birth_year: 1985, height_cm: 160, weight_kg: 60, activity: "light", goal: "maintain", weekly_rate_kg: 0 }, NOW);
    expect(Math.abs(t.protein_g * 4 + t.carbs_g * 4 + t.fat_g * 9 - t.kcal)).toBeLessThanOrEqual(10);
  });

  it("carbs never negative when protein is very high", () => {
    const t = computeTargets({ sex: "female", birth_year: 1958, height_cm: 150, weight_kg: 300, activity: "sedentary", goal: "gain", weekly_rate_kg: 0 }, NOW);
    expect(t.carbs_g).toBeGreaterThanOrEqual(0);
  });
});
