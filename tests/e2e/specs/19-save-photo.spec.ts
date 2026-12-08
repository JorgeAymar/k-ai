import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test, expect, db, nowIn } from "../fixtures";
import { seedMeal } from "../support/db";
import { throwawayUser } from "../support/throwaway";

const MEAL_JPG = resolve(__dirname, "../fixtures/meal.generated.jpg");

test.describe("Guardar foto en el teléfono", () => {
  test("botón solo con foto y descarga de respaldo con nombre amigable", async ({ page, context, run }, testInfo) => {
    const { id: userId } = await throwawayUser(run.runId, `sp-${testInfo.workerIndex}`, {}, context);
    const date = nowIn().date;
    const withPhoto = await seedMeal(userId, { date, title: "E2E con foto" });
    const noPhoto = await seedMeal(userId, { date, title: "E2E sin foto" });
    const c = await db().connect();
    try {
      await c.query("begin"); await c.query("select set_config('app.user_id', $1, true)", [userId]);
      await c.query("update meal_log.meals set photo_key=$2 where id=$1", [withPhoto, `u/${userId}/save-photo.webp`]);
      await c.query("commit");
    } finally { c.release(); }
    await page.route("**/api/photo**", (r) => r.fulfill({ status: 200, contentType: "image/jpeg", body: readFileSync(MEAL_JPG) }));
    await page.addInitScript(() => { Object.defineProperty(navigator, "canShare", { value: () => false, configurable: true }); });

    await page.goto(`/comida/${noPhoto}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Guardar foto en mi teléfono" })).toHaveCount(0);

    await page.goto(`/comida/${withPhoto}`);
    const btn = page.getByRole("button", { name: "Guardar foto en mi teléfono" });
    await expect(btn).toBeVisible();
    expect((await btn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const [download] = await Promise.all([page.waitForEvent("download"), btn.click()]);
    expect(download.suggestedFilename()).toBe(`k-ai-comida-${date}.jpg`);
  });
});
