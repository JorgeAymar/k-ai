import { test, expect, db, nowIn } from "../fixtures";
import { addDays, seedMeal } from "../support/db";

test.describe("Detalle de comida", () => {
  test("@smoke /diario redirige a Hoy (/)", async ({ page, loginAs }) => {
    await loginAs("user");
    await page.goto("/diario");
    await expect(page).toHaveURL(/localhost:\d+\/$/);
    await expect(page.getByRole("heading", { name: "Diario" })).toHaveCount(0);
    await page.goto(`/diario?antes=${addDays(nowIn().date, -7)}`);
    await expect(page).toHaveURL(/localhost:\d+\/(\?.*)?$/); // Next conserva el query string en el redirect
    await expect(page.getByRole("navigation").last().getByRole("link", { name: "Diario" })).toHaveCount(0);
  });

  test("la tira semanal de Hoy muestra las kcal de cada día sembrado (tabular, es-CL)", async ({ page, loginAs, run }) => {
    await loginAs("user");
    const today = nowIn().date;
    const yesterday = addDays(today, -1);
    const id = await seedMeal(run.users.user.id, { date: yesterday, time: "14:00", title: "E2E kcal tira", kcal: 1250 });
    try {
      await page.goto("/");
      const week = page.getByRole("navigation", { name: "Semana" });
      // el usuario es compartido: otros specs agregan comidas hoy, así que el total exacto sale de la base
      const totalOf = async (date: string) => (await db().query(
        `select round(sum(i.kcal))::int kcal from meal_log.meal_items i join meal_log.meals m on m.id=i.meal_id where m.user_id=$1 and m.local_date=$2`,
        [run.users.user.id, date])).rows[0] as { kcal: number };
      const esCL = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ".");
      const sum = await totalOf(today);
      expect(sum.kcal).toBeGreaterThanOrEqual(350); // desayuno sembrado de hoy
      const todayKcal = String(sum.kcal).replace(/\B(?=(\d{3})+$)/g, ".");
      await expect(week.locator(".tabular").filter({ hasText: new RegExp(`^${todayKcal.replace(".", "\\.")}$`) })).toBeVisible();
      // ayer solo cae en la misma semana si hoy no es lunes
      if (new Date(`${today}T12:00:00Z`).getUTCDay() !== 1) {
        const y = (await totalOf(yesterday)).kcal; // 1250 sembradas más lo que haya dejado otro spec
        expect(y).toBeGreaterThanOrEqual(1250);
        await expect(week).toContainText(esCL(y)); // separador de miles es-CL, no coma
        await expect(week).not.toContainText(esCL(y).replace(".", ","));
      }
    } finally {
      await db().query("delete from meal_log.meals where id=$1", [id]);
    }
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
    await expect(page).toHaveURL(/localhost:\d+\/(\?d=\d{4}-\d{2}-\d{2})?$/, { timeout: 30_000 });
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
    await expect(page).toHaveURL(/localhost:\d+\/(\?d=\d{4}-\d{2}-\d{2})?$/, { timeout: 30_000 });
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
    await page.goto("/");
    await page.getByRole("link", { name: /E2E desayuno sembrado/ }).click();
    await expect(page).toHaveURL(/\/comida\//);
    await page.getByRole("button", { name: "Atrás" }).click();
    await expect(page).toHaveURL(/localhost:\d+\/$/);
  });
});
