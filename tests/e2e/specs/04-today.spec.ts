import { test, expect, db, nowIn } from "../fixtures";
import { addDays } from "../support/db";

/** Monday of the week of `d` (YYYY-MM-DD), like apps/web/src/lib/budget.ts weekRange. */
function monday(d: string) {
  const dow = new Date(`${d}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(d, -((dow + 6) % 7));
}

test.describe("Hoy (/)", () => {
  test.beforeEach(async ({ loginAs }) => { await loginAs("user"); });

  test("@smoke encabezado, anillo de calorías, macros, comida precargada, presupuesto semanal", async ({ page, run }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "E2E user" })).toBeVisible();
    await expect(page.getByText(/Buenos días|Buenas tardes|Buenas noches/)).toBeVisible();
    await expect(page.getByText("Comidas de hoy")).toBeVisible();
    await expect(page.getByText("E2E desayuno sembrado")).toBeVisible();
    // Ring = target (1800) - kcal eaten today; computed from the DB because earlier tests may have added meals.
    const { rows } = await db().query(`select coalesce(sum(i.kcal),0)::float k from meal_log.meal_items i join meal_log.meals m on m.id=i.meal_id
      where m.user_id=$1 and m.local_date=$2`, [run.users.user.id, nowIn().date]);
    const eaten = Math.round(rows[0].k);
    const ring = page.locator("section").filter({ hasText: /Te quedan hoy|Pasaste tu máximo de hoy/ });
    await expect(ring).toContainText(new Intl.NumberFormat("es-CL", { useGrouping: "always" } as unknown as Intl.NumberFormatOptions).format(eaten));
    await expect(ring).toContainText(new Intl.NumberFormat("es-CL", { useGrouping: "always" } as unknown as Intl.NumberFormatOptions).format(Math.abs(1800 - eaten)));
    await expect(ring).toContainText(eaten <= 1800 ? "kcal disponibles hoy" : "kcal por encima de tu máximo diario");
    for (const m of ["Proteína", "Carbos", "Grasas"]) await expect(page.getByText(m, { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Esta semana", { exact: true })).toBeVisible();
    await expect(page.getByText("Lun a dom")).toBeVisible();
  });

  test("navegación semanal: semana anterior, un día, semana siguiente, sin días futuros", async ({ page }) => {
    const today = nowIn().date;
    const mon = monday(today);
    await page.goto("/");
    const week = page.getByRole("navigation", { name: "Semana" });
    // Today is the active day.
    await expect(week.locator('[aria-current="date"]')).toContainText(String(Number(today.slice(8))));
    // Future days of this week are not links.
    const futureCount = 6 - ((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7);
    await expect(week.locator("span[aria-disabled]")).toHaveCount(futureCount);
    await expect(week.getByRole("link", { name: "Semana siguiente" })).toHaveCount(0);

    await week.getByRole("link", { name: "Semana anterior" }).click();
    await expect(page).toHaveURL(new RegExp(`\\?d=${addDays(mon, -1)}$`));
    await expect(page.getByText("Comidas del día")).toBeVisible();
    // Last week's seeded meal is on today-8.
    const target = addDays(today, -8);
    if (monday(target) === addDays(mon, -7)) {
      await week.locator(`a[href="/?d=${target}"]`).click();
      await expect(page).toHaveURL(new RegExp(`\\?d=${target}$`));
      await expect(page.getByText("E2E comida semana pasada")).toBeVisible();
      await expect(week.locator(`a[href="/?d=${target}"]`)).toHaveAttribute("aria-current", "date");
    }
    await week.getByRole("link", { name: "Semana siguiente" }).click();
    await expect(page).toHaveURL(/localhost:\d+\/$/);
    await expect(page.getByText("Comidas de hoy")).toBeVisible();
  });

  test("un ?d= futuro vuelve a hoy; un ?d= basura se ignora", async ({ page }) => {
    await page.goto(`/?d=${addDays(nowIn().date, 3)}`);
    await expect(page.getByText("Comidas de hoy")).toBeVisible();
    await page.goto("/?d=no-es-fecha");
    await expect(page.getByText("Comidas de hoy")).toBeVisible();
  });

  test("agua: tocar vasos para marcar y desmarcar, se guarda por día", async ({ page, run }) => {
    await page.goto("/");
    const card = page.locator(".card").filter({ hasText: "Agua" });
    await card.getByRole("button", { name: "3 vasos" }).click();
    await expect(card.getByRole("button", { name: "3 vasos" })).toHaveAttribute("aria-pressed", "true");
    await expect(card.getByRole("button", { name: "4 vasos" })).toHaveAttribute("aria-pressed", "false");
    await expect(card).toContainText("3 / 8 vasos");
    await expect.poll(async () => (await db().query("select glasses from meal_log.water where user_id=$1 and local_date=$2", [run.users.user.id, nowIn().date])).rows[0]?.glasses).toBe(3);
    // Tapping the last filled glass removes it.
    await card.getByRole("button", { name: "3 vasos" }).click();
    await expect(card).toContainText("2 / 8 vasos");
    await expect.poll(async () => (await db().query("select glasses from meal_log.water where user_id=$1 and local_date=$2", [run.users.user.id, nowIn().date])).rows[0]?.glasses).toBe(2);
    await page.reload();
    await expect(page.locator(".card").filter({ hasText: "Agua" })).toContainText("2 / 8 vasos");
    await page.locator(".card").filter({ hasText: "Agua" }).getByRole("button", { name: "1 vaso", exact: true }).click();
    await expect(page.locator(".card").filter({ hasText: "Agua" })).toContainText("1 / 8 vasos");
  });

  test("agua: se puede marcar en el día anterior y queda guardada en ese día", async ({ page, run }) => {
    const d = new Date(`${nowIn().date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1);
    const yesterday = d.toISOString().slice(0, 10);
    const saved = async () => (await db().query("select glasses from meal_log.water where user_id=$1 and local_date=$2", [run.users.user.id, yesterday])).rows[0]?.glasses;
    const card = () => page.locator(".card").filter({ hasText: "Agua" });
    // Como lo hace la persona: toca el día de ayer en la fila de la semana (o el de la semana anterior si hoy es lunes).
    await page.goto("/");
    if (new Date(`${nowIn().date}T12:00:00Z`).getUTCDay() === 1) await page.getByRole("link", { name: "Semana anterior" }).click();
    else await page.getByRole("link", { name: "Día anterior" }).click();
    await expect(page).toHaveURL(new RegExp(`d=${yesterday}`));
    await card().getByRole("button", { name: "5 vasos" }).click();
    await expect(card()).toContainText("5 / 8 vasos");
    await expect.poll(saved).toBe(5);
    await page.reload();
    await expect(card()).toContainText("5 / 8 vasos");
  });

  test("agua: mientras carga otro día no se puede marcar un vaso en el día anterior en pantalla", async ({ page, run }) => {
    const today = nowIn().date;
    const target = addDays(today, -1);
    const glassesToday = async () => (await db().query("select glasses from meal_log.water where user_id=$1 and local_date=$2", [run.users.user.id, today])).rows[0]?.glasses ?? 0;
    await page.goto("/");
    if (monday(today) === today) await page.getByRole("link", { name: "Semana anterior" }).click();
    const dayLink = page.getByRole("link", { name: "Día anterior" });
    await expect(dayLink).toHaveAttribute("href", `/?d=${target}`);
    const before = await glassesToday();
    // Conexión lenta: la respuesta del día elegido tarda 3 s.
    let release = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    await page.route((u) => u.searchParams.get("d") === target, async (route) => { await gate; await route.continue(); });
    const card = page.locator(".card").filter({ hasText: "Agua" });
    await dayLink.click();
    await expect(page.locator("[aria-busy=true]")).toBeVisible();
    await card.getByRole("button", { name: "6 vasos" }).click({ force: true });
    release();
    await expect(page).toHaveURL(new RegExp(`d=${target}`));
    await expect(card).toContainText("Agua · ayer");
    expect(await glassesToday()).toBe(before);
  });

  test("la tarjeta de comida abre el detalle de la comida", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: /E2E desayuno sembrado/ }).click();
    await expect(page).toHaveURL(/\/comida\/[0-9a-f-]{36}$/);
    await expect(page.getByLabel("Nombre de la comida")).toHaveValue("E2E desayuno sembrado");
  });

  test("@smoke la navegación inferior llega a cada sección", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation").last();
    await nav.getByRole("link", { name: "Progreso" }).click();
    await expect(page).toHaveURL(/\/progreso$/);
    await expect(page.getByRole("heading", { name: "Progreso" })).toBeVisible();
    await page.getByRole("navigation").last().getByRole("link", { name: "Diario" }).click();
    await expect(page).toHaveURL(/\/diario$/);
    await page.getByRole("navigation").last().getByRole("link", { name: "Perfil" }).click();
    await expect(page).toHaveURL(/\/perfil$/);
    await page.getByRole("navigation").last().getByRole("link", { name: "Hoy" }).click();
    await expect(page).toHaveURL(/localhost:\d+\/$/);
    await page.getByRole("link", { name: "Registrar", exact: true }).click();
    await expect(page).toHaveURL(/\/escanear$/);
    await page.getByRole("link", { name: "Cerrar" }).click();
    await expect(page).toHaveURL(/localhost:\d+\/$/);
  });

  test("el avatar del encabezado abre Perfil; 'Agregar alimento' abre la búsqueda de alimentos", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Perfil" }).first().click();
    await expect(page).toHaveURL(/\/perfil$/);
    await page.goto("/");
    await page.getByRole("link", { name: "Agregar alimento" }).click();
    await expect(page).toHaveURL(/\/revisar$/);
    await expect(page.getByRole("heading", { name: "Agregar alimento" })).toBeVisible();
  });
});

test.describe("Aviso de instalación PWA", () => {
  test.use({ pwaBanner: true });
  test("iOS muestra el aviso 'Instala K-AI'; el cierre se recuerda", async ({ page, loginAs }) => {
    await loginAs("user");
    await page.goto("/");
    const hint = page.getByText("Instala K-AI");
    await expect(hint).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: "Cerrar" }).click();
    await expect(hint).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("kai_install_dismissed"))).toBe("1");
    await page.reload();
    await page.waitForTimeout(5_000);
    await expect(hint).toHaveCount(0);
  });
});
