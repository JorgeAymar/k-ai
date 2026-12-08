import { test, expect, db, nowIn } from "../fixtures";

test.describe("Progreso", () => {
  test.beforeEach(async ({ loginAs }) => { await loginAs("user"); });
  // Registrar un peso recalcula el máximo diario. El usuario se comparte entre proyectos (mobile, tablet, desktop):
  // se devuelve el peso y la meta de hoy que creó la prueba, para no alterar las pruebas de Hoy y Diario.
  test.afterEach(async ({ run }) => {
    const today = nowIn().date;
    await db().query("delete from profile.weights where user_id=$1 and date=$2", [run.users.user.id, today]);
    await db().query("delete from profile.targets where user_id=$1 and from_date=$2", [run.users.user.id, today]);
  });

  test("@smoke rangos 7 días / Mes / 3 meses", async ({ page }) => {
    await page.goto("/progreso");
    await expect(page.getByRole("heading", { name: "Progreso" })).toBeVisible();
    const bars = page.locator("div.relative.mt-6 > div.flex-1");
    await expect(bars).toHaveCount(7);
    await page.getByRole("link", { name: "Mes", exact: true }).click();
    await expect(page).toHaveURL(/\?r=mes$/);
    await expect(bars).toHaveCount(5);
    await page.getByRole("link", { name: "3 meses" }).click();
    await expect(page).toHaveURL(/\?r=3m$/);
    await expect(bars).toHaveCount(13);
    await page.getByRole("link", { name: "7 días", exact: true }).click();
    await expect(page).toHaveURL(/\?r=semana$/);
    await expect(bars).toHaveCount(7);
    await page.goto("/progreso?r=desconocido");
    await expect(bars).toHaveCount(7);
    await expect(page.getByText("Calorías promedio")).toBeVisible();
    await expect(page.getByText("Macros promedio")).toBeVisible();
    await expect(page.getByText("seguidos registrando")).toBeVisible();
  });

  test("agregar peso: los valores inválidos se bloquean, el valor válido se guarda y se grafica", async ({ page, run }) => {
    await page.goto("/progreso");
    const weightCard = page.getByTestId("weight");
    await expect(weightCard).toContainText("68,0");
    await expect(page.getByText("Registra tu peso varios días para ver la tendencia.")).toBeVisible();
    await page.getByRole("button", { name: "Peso" }).click();
    const input = page.getByLabel("Peso en kg");
    const ok = page.getByRole("button", { name: "Guardar", exact: true });
    for (const bad of ["20", "34.9", "301", "0"]) {
      await input.fill(bad);
      await expect(ok, bad).toBeDisabled();
      await expect(page.getByText("Entre 35 y 300 kg")).toBeVisible();
    }
    await input.fill("");
    await input.pressSequentially("7a2-b");
    await expect(input).toHaveValue("72");
    for (const edge of ["35", "300"]) { await input.fill(edge); await expect(ok).toBeEnabled(); }
    await input.fill("72,5");
    await ok.click();
    await expect(input).toHaveCount(0);
    await expect(weightCard).toContainText("72,5");
    await expect(weightCard).toContainText("+4,5 kg en el periodo");
    // La meta se recalcula con el peso nuevo y queda en el historial.
    const { rows: [goal] } = await db().query("select kcal from profile.targets where user_id=$1 order by from_date desc limit 1", [run.users.user.id]);
    const n = new Intl.NumberFormat("es-CL", { useGrouping: "always" } as unknown as Intl.NumberFormatOptions).format(goal.kcal);
    const nWeek = new Intl.NumberFormat("es-CL", { useGrouping: "always" } as unknown as Intl.NumberFormatOptions).format(goal.kcal * 7);
    await expect(page.getByTestId("max-kcal")).toContainText(n);
    await expect(page.getByTestId("max-kcal")).toContainText(nWeek);
    await expect(page.getByRole("list", { name: "Historial de peso" })).toContainText("72,5");
    await expect(page.getByRole("img", { name: "Gráfico de peso" })).toBeVisible();
    const { rows } = await db().query("select kg from profile.weights where user_id=$1 and date=$2", [run.users.user.id, nowIn().date]);
    expect(rows).toEqual([{ kg: 72.5 }]);

    // Same day again: the value is replaced (one row per day).
    await page.getByRole("button", { name: "Peso" }).click();
    await page.getByLabel("Peso en kg").fill("71");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(weightCard).toContainText("71,0");
    const again = await db().query("select kg from profile.weights where user_id=$1 and date=$2", [run.users.user.id, nowIn().date]);
    expect(again.rows).toEqual([{ kg: 71 }]);
  });
});
