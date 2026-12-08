import { readFileSync } from "node:fs";
import { test, expect, db, nowIn } from "../fixtures";
import { createSession, seedMeal, userRow } from "../support/db";

const sessionsOf = async (id: string) => (await db().query("select count(*)::int n from auth.sessions where user_id=$1", [id])).rows[0].n as number;

test.describe("Perfil → Privacidad y datos", () => {
  test("@smoke las opciones de retención de fotos se guardan", async ({ page, loginAs, run }) => {
    await loginAs("privacy");
    await page.goto("/perfil/privacidad");
    await expect(page.getByRole("heading", { name: "Privacidad y datos" })).toBeVisible();
    const radio = (name: string) => page.getByRole("radio", { name: new RegExp(name) });
    await expect(radio("Guardar 30 días")).toBeChecked();
    await radio("Guardar siempre").check();
    await expect.poll(async () => (await userRow(run.users.privacy.email))!.photo_retention).toBe("forever");
    await page.reload();
    await expect(radio("Guardar siempre")).toBeChecked();
    await radio("Borrar al guardar la comida").check();
    await expect.poll(async () => (await userRow(run.users.privacy.email))!.photo_retention).toBe("none");
    await radio("Guardar 30 días").check();
    await expect.poll(async () => (await userRow(run.users.privacy.email))!.photo_retention).toBe("30d");
  });

  test("exportar mis datos descarga un JSON con mi cuenta", async ({ page, loginAs, run }) => {
    await loginAs("privacy");
    await page.goto("/perfil/privacidad");
    const dl = page.waitForEvent("download");
    await page.getByRole("link", { name: /Exportar mis datos/ }).click();
    const file = await dl;
    expect(file.suggestedFilename()).toMatch(/^k-ai-mis-datos-\d{4}-\d{2}-\d{2}\.json$/);
    const json = JSON.parse(readFileSync((await file.path())!, "utf8"));
    expect(json.account.email).toBe(run.users.privacy.email);
    expect(json).toHaveProperty("profile");
    expect(json).toHaveProperty("meals");
  });

  test("la fila de consentimiento muestra la versión y enlaza a la política", async ({ page, loginAs }) => {
    await loginAs("privacy");
    await page.goto("/perfil/privacidad");
    await expect(page.getByText(/Versión \d+\.\d+ · aceptado el/)).toBeVisible();
    await page.getByRole("link", { name: /Consentimiento/ }).click();
    await expect(page).toHaveURL(/\/privacidad$/);
  });

  test("sesiones: listar, cerrar las demás y luego cerrar todas", async ({ page, loginAs, run }) => {
    const me = await loginAs("privacy");
    await createSession(me.id, "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1");
    await createSession(me.id, "Mozilla/5.0 (Windows NT 10.0) Chrome/120");
    await page.goto("/perfil/privacidad");
    await expect(page.getByText("Este dispositivo")).toHaveCount(1);
    await expect(page.getByText("iPhone · Safari")).toBeVisible();
    await expect(page.getByText("Windows · Chrome")).toBeVisible();
    expect(await sessionsOf(me.id)).toBeGreaterThanOrEqual(3);
    await page.getByRole("button", { name: "Cerrar las demás sesiones" }).click();
    await expect(page.getByRole("button", { name: "Cerrar las demás sesiones" })).toHaveCount(0);
    expect(await sessionsOf(me.id)).toBe(1);
    await page.getByRole("button", { name: "Cerrar sesión en todos los dispositivos" }).click();
    await page.getByRole("button", { name: "Cerrar todas las sesiones" }).click();
    await expect(page).toHaveURL(/\/login$/);
    expect(await sessionsOf(run.users.privacy.id)).toBe(0);
  });

  test("eliminar cuenta: se requiere la palabra de confirmación y luego se elimina todo", async ({ page, loginAs, run }) => {
    const me = await loginAs("deleter");
    await seedMeal(me.id, { date: nowIn().date, title: "E2E del deleter" });
    await page.goto("/perfil/privacidad");
    await page.getByRole("button", { name: "Eliminar mi cuenta y todos mis datos" }).click();
    await expect(page.getByText("Eliminar cuenta").first()).toBeVisible();
    const input = page.getByPlaceholder("ELIMINAR");
    const del = page.getByRole("button", { name: "Eliminar cuenta", exact: true });
    await expect(del).toBeDisabled();
    await input.fill("BORRAR");
    await expect(del).toBeDisabled();
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(input).toHaveCount(0);
    await page.getByRole("button", { name: "Eliminar mi cuenta y todos mis datos" }).click();
    await page.getByPlaceholder("ELIMINAR").fill(" eliminar ");
    await expect(del).toBeEnabled();
    await del.click();
    await expect(page).toHaveURL(/\/login$/, { timeout: 30_000 });
    expect(await userRow(run.users.deleter.email)).toBeUndefined();
    for (const t of ["meal_log.meals", "meal_log.meal_items", "profile.profiles", "profile.targets", "profile.weights"]) {
      const { rows } = await db().query(`select count(*)::int n from ${t} where user_id=$1`, [me.id]);
      expect(rows[0].n, t).toBe(0);
    }
    expect(await sessionsOf(me.id)).toBe(0);
  });
});
