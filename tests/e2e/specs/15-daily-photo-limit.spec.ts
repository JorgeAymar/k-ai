import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { test, expect } from "../fixtures";
import { db } from "../support/db";
import { throwawayUser } from "../support/throwaway";

const MEAL_JPG = resolve(__dirname, "../fixtures/meal.generated.jpg");
/** Default MAX_PHOTOS_PER_DAY (the suite runs against a service started with the default). */
const LIMIT = 10;

/** Seeds finished analyses for today directly in vision.jobs (no AI call involved). */
async function seedJobs(userId: string, n: number, status: "done" | "failed") {
  const c = await db().connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.user_id', $1, true)", [userId]);
    for (let i = 0; i < n; i++) {
      await c.query("insert into vision.jobs (id, user_id, status, image_key) values ($1,$2,$3,$4)", [randomUUID(), userId, status, `u/${userId}/${randomUUID()}.webp`]);
    }
    await c.query("commit");
  } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
}

test.describe("Tope diario de fotos", () => {
  test("con 10 análisis hoy, /escanear muestra el aviso sin llamar al modelo", async ({ page, context, run, allowConsole }) => {
    allowConsole(/Failed to load resource.*429/); // el 429 del tope diario es la respuesta esperada
    const u = await throwawayUser(run.runId, "photolimit", {}, context);
    await seedJobs(u.id, 6, "done");
    await seedJobs(u.id, LIMIT - 6, "failed"); // los intentos fallidos también cuentan
    await page.goto("/escanear");
    await page.locator('input[type="file"]').nth(1).setInputFiles(MEAL_JPG);
    await expect(page.locator("p[role=alert]")).toContainText(`Llegaste al máximo de ${LIMIT} fotos de comida hoy`);
    await expect(page.locator("p[role=alert]")).toContainText("texto o voz");
    // Texto sigue disponible (no se limita).
    await page.getByRole("button", { name: "Texto", exact: true }).click();
    await expect(page.getByText("¿Qué comiste?")).toBeVisible();
  });

  test("con 8 análisis hoy, la pestaña Foto muestra cuántas quedan", async ({ page, context, run }) => {
    const u = await throwawayUser(run.runId, "photoleft", {}, context);
    await seedJobs(u.id, LIMIT - 2, "done");
    await page.goto("/escanear");
    await expect(page.getByText("Te quedan 2 fotos hoy")).toBeVisible();
  });
});
