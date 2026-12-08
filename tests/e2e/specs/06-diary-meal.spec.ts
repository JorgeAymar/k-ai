import { test, expect, db, nowIn } from "../fixtures";
import { addDays, seedMeal } from "../support/db";

test.describe("Diario y detalle de comida", () => {
  test("@smoke /diario lista las comidas por día con totales diarios", async ({ page, loginAs, run }, testInfo) => {
    await loginAs("user");
    const title = `E2E almuerzo de ayer ${testInfo.project.name}`;
    await seedMeal(run.users.user.id, { date: addDays(nowIn().date, -1), time: "14:00", title, kcal: 500 });
    await page.goto("/diario");
    await expect(page.getByRole("heading", { name: "Diario" })).toBeVisible();
    const main = page.getByRole("main");
    await expect(main.getByRole("link", { name: "Hoy", exact: true })).toBeVisible();
    await expect(main.getByRole("link", { name: "Ayer", exact: true })).toBeVisible();
    const yesterday = main.locator("section").filter({ has: page.getByRole("link", { name: "Ayer", exact: true }) });
    await expect(yesterday.getByText(title)).toBeVisible();
    await expect(yesterday).toContainText("/ 1.800 kcal");
    await yesterday.getByRole("link", { name: "Ayer", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`\\?d=${addDays(nowIn().date, -1)}$`));
  });

  test("/diario estado vacío para un usuario sin comidas", async ({ page, loginAs }) => {
    await loginAs("prof");
    await page.goto("/diario");
    await expect(page.getByText("Aún no hay comidas registradas")).toBeVisible();
    await page.getByRole("link", { name: "Registrar comida" }).click();
    await expect(page).toHaveURL(/\/escanear$/);
  });

  test("/diario?antes= pagina hacia días anteriores e ignora valores basura", async ({ page, loginAs, run }) => {
    await loginAs("user");
    await page.goto(`/diario?antes=${addDays(nowIn().date, -7)}`);
    await expect(page.getByText("E2E comida semana pasada")).toBeVisible();
    await expect(page.getByText("E2E desayuno sembrado")).toHaveCount(0);
    await page.goto("/diario?antes=xx");
    await expect(page.getByText("E2E desayuno sembrado")).toBeVisible();
    void run;
  });

  test("/comida/[id]: editar título, tipo, fecha y hora con validaciones", async ({ page, loginAs, run }) => {
    await loginAs("user");
    const today = nowIn();
    const id = await seedMeal(run.users.user.id, { date: today.date, time: "06:30", title: "E2E para editar", type: "breakfast", kcal: 420 });
    await page.goto(`/comida/${id}`);
    const title = page.getByLabel("Nombre de la comida");
    await expect(title).toHaveValue("E2E para editar");
    await expect(page.getByText("E2E para editar item")).toBeVisible();
    await expect(page.locator("p.text-4xl")).toContainText("420");
    const save = page.getByRole("button", { name: "Guardar cambios" });
    await expect(save).toHaveCount(0); // not dirty

    await title.fill("");
    await expect(page.getByText("Escribe un nombre para la comida.")).toBeVisible();
    await expect(save).toBeDisabled();
    await title.fill("x".repeat(130));
    expect((await title.inputValue()).length).toBe(120);

    const date = page.getByLabel("Fecha", { exact: true });
    const time = page.getByLabel("Hora", { exact: true });
    await date.fill(addDays(today.date, 1));
    await expect(page.getByText("La fecha no puede estar en el futuro.")).toBeVisible();
    await expect(save).toBeDisabled();
    await date.fill(today.date);
    await title.fill("E2E editada");
    if (today.time < "23:50") {
      await time.fill("23:59"); // same day, later than now: only the server knows
      await save.click();
      await expect(page.getByText("La fecha y hora no pueden estar en el futuro.")).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/comida/${id}$`));
    }
    const yesterday = addDays(today.date, -1);
    await date.fill(yesterday);
    await time.fill("20:45");
    await page.locator("select").selectOption("dinner");
    await save.click();
    await expect(page).toHaveURL(/\/diario$/, { timeout: 30_000 });
    await expect(page.getByText("E2E editada")).toBeVisible();
    const { rows } = await db().query(
      `select title, type, local_date::text d, to_char(eaten_at at time zone 'America/Mexico_City','HH24:MI') t from meal_log.meals where id=$1`, [id]);
    expect(rows[0]).toEqual({ title: "E2E editada", type: "dinner", d: yesterday, t: "20:45" });
  });

  test("/comida/[id]: eliminar pide confirmación; cancelar la conserva", async ({ page, loginAs, run }) => {
    await loginAs("user");
    const id = await seedMeal(run.users.user.id, { date: nowIn().date, time: "06:45", title: "E2E para borrar" });
    await page.goto(`/comida/${id}`);
    await page.getByRole("button", { name: "Eliminar comida" }).click();
    await expect(page.getByText("¿Eliminar esta comida? No se puede deshacer.")).toBeVisible();
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByText("¿Eliminar esta comida?")).toHaveCount(0);
    await page.getByRole("button", { name: "Eliminar comida" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar comida" }).click();
    await expect(page).toHaveURL(/\/diario$/, { timeout: 30_000 });
    const { rows } = await db().query("select count(*)::int n from meal_log.meals where id=$1", [id]);
    expect(rows[0].n).toBe(0);
  });

  test("/comida/[id]: la comida de otro usuario no es visible (404)", async ({ page, loginAs, run, allowConsole }) => {
    allowConsole(/status of 404/);
    const id = await seedMeal(run.users.user.id, { date: nowIn().date, title: "E2E privada" });
    await loginAs("prof");
    await page.goto(`/comida/${id}`); // el estado HTTP sale como 200 por la pantalla de carga con streaming; se comprueba la pantalla 404
    await expect(page.getByRole("heading", { name: "No encontramos esta página" })).toBeVisible();
    await expect(page.getByText("E2E privada")).toHaveCount(0);
  });

  test("/comida/[id]: botón Atrás", async ({ page, loginAs }) => {
    await loginAs("user");
    await page.goto("/diario");
    await page.getByRole("link", { name: /E2E desayuno sembrado/ }).click();
    await expect(page).toHaveURL(/\/comida\//);
    await page.getByRole("button", { name: "Atrás" }).click();
    await expect(page).toHaveURL(/\/diario$/);
  });
});
