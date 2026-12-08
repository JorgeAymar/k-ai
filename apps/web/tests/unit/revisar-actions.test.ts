/**
 * ItemCheck (physical consistency) is a non-exported const inside a "use server" module, so it is
 * exercised through the public saveMeal() action with every side effect mocked.
 */
jest.mock("@/lib/session", () => ({ requireUser: jest.fn() }));
jest.mock("@/lib/audit", () => ({ audit: jest.fn(), errorCode: jest.fn(() => "x") }));
jest.mock("@/lib/svc", () => ({ ...jest.requireActual("@/lib/svc"), svc: jest.fn() }));
jest.mock("@/i18n/server", () => ({ getI18n: jest.fn() }));
jest.mock("next/navigation", () => ({ redirect: jest.fn() }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));

import { requireUser } from "@/lib/session";
import { svc, SvcError } from "@/lib/svc";
import { getI18n } from "@/i18n/server";
import { redirect } from "next/navigation";
import { getDictFor } from "@/i18n";
import { saveMeal, discardMeal } from "@/app/(app)/revisar/actions";
import { testUser } from "./support/fixtures";

const T = getDictFor("es").log.review;
const svcMock = svc as unknown as jest.Mock;
type Item = Parameters<typeof saveMeal>[0]["items"][number];
const item = (over: Partial<Item> = {}): Item => ({ name: "Pollo", grams: 100, kcal: 165, protein_g: 31, carbs_g: 0, fat_g: 3.6, user_edited: false, ...over });
const input = (items: Item[], over = {}) => ({ date: "2026-01-15", time: "13:30", type: "lunch", source: "photo", items, ...over });

beforeEach(() => {
  jest.clearAllMocks();
  (requireUser as jest.Mock).mockResolvedValue(testUser({ timezone: "America/Mexico_City", photoRetention: "30d" }));
  (getI18n as jest.Mock).mockResolvedValue({ t: getDictFor("es") });
  svcMock.mockResolvedValue({});
});

describe("saveMeal / ItemCheck physical consistency", () => {
  it("valid item is saved (POST /v1/meals) and redirects to the day", async () => {
    await expect(saveMeal(input([item()]))).resolves.toBeUndefined();
    expect(svcMock).toHaveBeenCalledWith(expect.anything(), "meal_log", "/v1/meals",
      expect.objectContaining({ method: "POST", json: expect.objectContaining({ eaten_at: "2026-01-15T13:30:00-06:00", local_date: "2026-01-15" }) }));
    expect(redirect).toHaveBeenCalledWith("/?d=2026-01-15");
  });

  it.each([
    ["pure fat 100 g / 900 kcal", { grams: 100, kcal: 900, protein_g: 0, carbs_g: 0, fat_g: 100 }],
    ["kcal at the 9.2 kcal/g + 1 margin", { grams: 10, kcal: 93, protein_g: 0, carbs_g: 0, fat_g: 10 }],
    ["macro = grams + 0.5 rounding margin", { grams: 10, kcal: 40, protein_g: 10.5, carbs_g: 0, fat_g: 0 }],
    ["water: 0 everything", { grams: 250, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }],
    ["max grams 3000", { grams: 3000, kcal: 3000, protein_g: 10, carbs_g: 10, fat_g: 10 }],
  ])("accepts: %s", async (_l, over) => {
    await expect(saveMeal(input([item(over)]))).resolves.toBeUndefined();
  });

  it.each([
    ["negative kcal", { kcal: -1 }],
    ["negative protein", { protein_g: -0.1 }],
    ["negative carbs", { carbs_g: -1 }],
    ["negative fat", { fat_g: -1 }],
    ["zero grams", { grams: 0 }],
    ["over 3000 g", { grams: 3001 }],
    ["kcal denser than fat (> 9.2/g + 1)", { grams: 10, kcal: 94, protein_g: 0, carbs_g: 0, fat_g: 0 }],
    ["one macro heavier than the food", { grams: 10, protein_g: 11, kcal: 44, carbs_g: 0, fat_g: 0 }],
    ["macros sum > weight (*1.02 + 1)", { grams: 100, protein_g: 40, carbs_g: 40, fat_g: 24, kcal: 500 }],
    ["NaN kcal", { kcal: Number.NaN }],
  ])("rejects: %s", async (_l, over) => {
    await expect(saveMeal(input([item(), item(over)]))).resolves.toEqual({ error: T.invalidItems });
    expect(svcMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid date/time and future meals", async () => {
    await expect(saveMeal(input([item()], { time: "24:00" }))).resolves.toEqual({ error: T.invalidWhen });
    await expect(saveMeal(input([item()], { date: "2026-02-30" }))).resolves.toEqual({ error: T.invalidWhen });
    const future = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    await expect(saveMeal(input([item()], { date: future }))).resolves.toEqual({ error: T.futureWhen });
  });

  it("empty item list fails the MealCreate contract", async () => {
    await expect(saveMeal(input([]))).resolves.toEqual({ error: T.invalidMeal });
  });
});

describe("saveMeal persistence (replace vs create, no duplicates)", () => {
  const MEAL_ID = "11111111-1111-4111-8111-111111111111";
  const calls = () => svcMock.mock.calls.map((c) => `${c[3]?.method ?? "GET"} ${c[2]}`);

  it("meal_id present: PUT replaces, no POST", async () => {
    await saveMeal(input([item()], { meal_id: MEAL_ID }));
    expect(calls()).toEqual([`PUT /v1/meals/${MEAL_ID}`]);
  });

  it("PUT 404 -> creates with POST", async () => {
    svcMock.mockRejectedValueOnce(new SvcError(404, "not found"));
    await saveMeal(input([item()], { meal_id: MEAL_ID }));
    expect(calls()).toEqual([`PUT /v1/meals/${MEAL_ID}`, "POST /v1/meals"]);
  });

  it("PUT 500 -> error, never a second (duplicate) meal", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    svcMock.mockRejectedValueOnce(new SvcError(500, "boom"));
    await expect(saveMeal(input([item()], { meal_id: MEAL_ID }))).resolves.toEqual({ error: T.saveFailed });
    expect(calls()).toEqual([`PUT /v1/meals/${MEAL_ID}`]);
    expect(redirect).not.toHaveBeenCalled();
  });

  it("invalid meal_id is ignored -> POST", async () => {
    await saveMeal(input([item()], { meal_id: "../../admin" }));
    expect(calls()).toEqual(["POST /v1/meals"]);
  });

  it("photo retention 'none': photo_key not stored and the photo is deleted", async () => {
    (requireUser as jest.Mock).mockResolvedValue(testUser({ timezone: "UTC", photoRetention: "none" }));
    await saveMeal(input([item()], { photo_key: "u/x/p.jpg" }));
    expect(svcMock.mock.calls[0]![3].json.photo_key).toBeUndefined();
    expect(calls()).toEqual(["POST /v1/meals", "DELETE /v1/photo?key=u%2Fx%2Fp.jpg"]);
  });
});

describe("discardMeal", () => {
  const MEAL_ID = "22222222-2222-4222-8222-222222222222";
  it("deletes and redirects; 404 counts as already gone", async () => {
    svcMock.mockRejectedValueOnce(new SvcError(404, "gone"));
    await expect(discardMeal(MEAL_ID)).resolves.toBeUndefined();
    expect(redirect).toHaveBeenCalledWith("/");
  });
  it("other errors are reported and do not redirect", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    svcMock.mockRejectedValueOnce(new SvcError(503, "down"));
    await expect(discardMeal(MEAL_ID)).resolves.toEqual({ error: T.discardFailed });
    expect(redirect).not.toHaveBeenCalled();
  });
  it("rejects a non-uuid id", async () => {
    await expect(discardMeal("not-a-uuid")).rejects.toThrow();
    expect(svcMock).not.toHaveBeenCalled();
  });
});
