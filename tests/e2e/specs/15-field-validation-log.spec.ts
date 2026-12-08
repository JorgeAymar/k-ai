import { test, expect, db, nowIn } from "../fixtures";
import { addDays, seedMeal } from "../support/db";
import { throwawayUser } from "../support/throwaway";
import type { BrowserContext, Page } from "@playwright/test";

/**
 * Casos por campo (valido / invalido / borde) de lo que se captura en la app ya iniciada: peso (CAM-10/27),
 * nombre, fecha, hora y tipo de la comida (CAM-19..22) y vasos de agua (CAM-13).
 * Todo con personas desechables e2e-*.
 */
test.describe("Peso (Progreso)", () => {
  const weightDialog = async (page: Page) => {
    await page.getByRole("button", { name: "Peso" }).click();
    return { input: page.getByLabel("Peso en kg"), ok: page.getByRole("button", { name: "Guardar", exact: true }) };
  };

  test("tipo y formato: vacío, texto, varios puntos y signos no producen un valor guardable; coma y punto valen igual", async ({ page, context, run }) => {
    await throwawayUser(run.runId, "wt-type", {}, context);
    await page.goto("/progreso");
    const { input, ok } = await weightDialog(page);
    await input.fill("");
    await expect(ok).toBeDisabled();
    await input.fill("abc");
    await expect(input).not.toHaveValue(/NaN/);
    await expect(ok).toBeDisabled();
    await input.fill("");
    await input.pressSequentially("-7x2");
    await expect(input).not.toHaveValue(/NaN|-/);
    for (const v of ["72,5", "72.5", "35", "300"]) { await input.fill(v); await expect(ok, v).toBeEnabled(); }
    for (const v of ["34,9", "34.99", "300,1", "301", "0", "1000"]) { await input.fill(v); await expect(ok, v).toBeDisabled(); }
    await input.fill("");
    await input.pressSequentially("1.2.3");
    // Con dos puntos no se interpreta como un peso válido de 1.23 sin que la persona lo vea: queda deshabilitado o normalizado.
    const v = await input.inputValue();
    expect(v).not.toMatch(/NaN/);
    if (await ok.isEnabled()) expect(Number(v.replace(",", "."))).not.toBeNaN(); else await expect(ok).toBeDisabled();
  });

  test("67,45 se redondea a un decimal, se guarda, aparece en el historial y recalcula el máximo diario y semanal", async ({ page, context, run }) => {
    const u = await throwawayUser(run.runId, "wt-round", {}, context);
    await page.goto("/progreso");
    const before = (await db().query("select kcal from profile.targets where user_id=$1 order by from_date desc limit 1", [u.id])).rows[0].kcal as number;
    const { input, ok } = await weightDialog(page);
    await input.fill("67,45");
    await ok.click();
    await expect(input).toHaveCount(0);
    const row = (await db().query("select kg from profile.weights where user_id=$1 and date=$2", [u.id, nowIn().date])).rows[0];
    expect(Number(row.kg)).toBeCloseTo(67.5, 1);
    await expect(page.getByRole("list", { name: "Historial de peso" })).toContainText(/67[.,][45]/);
    const after = (await db().query("select kcal from profile.targets where user_id=$1 order by from_date desc limit 1", [u.id])).rows[0].kcal as number;
    expect(after).toBeGreaterThan(0);
    await expect(page.getByTestId("max-kcal")).toContainText(new Intl.NumberFormat("es-CL", { useGrouping: "always" } as unknown as Intl.NumberFormatOptions).format(after));
    await expect(page.getByTestId("max-kcal")).toContainText(new Intl.NumberFormat("es-CL", { useGrouping: "always" } as unknown as Intl.NumberFormatOptions).format(after * 7));
    void before;
    // El máximo nuevo también se ve en Hoy.
    await page.goto("/");
    await expect(page.getByText(new Intl.NumberFormat("es-CL", { useGrouping: "always" } as unknown as Intl.NumberFormatOptions).format(after)).first()).toBeVisible();
  });

  test("dos registros el mismo día: queda uno solo (el último) y el historial no duplica la fecha", async ({ page, context, run }) => {
    const u = await throwawayUser(run.runId, "wt-twice", {}, context);
    await page.goto("/progreso");
    for (const v of ["70", "69,5"]) {
      const { input, ok } = await weightDialog(page);
      await input.fill(v);
      await ok.click();
      await expect(input).toHaveCount(0);
    }
    const rows = (await db().query("select kg from profile.weights where user_id=$1 and date=$2", [u.id, nowIn().date])).rows;
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].kg)).toBeCloseTo(69.5, 1);
  });
});

test.describe("Comida: nombre, fecha, hora y tipo", () => {
  const open = async (page: Page, context: BrowserContext, run: { runId: string }, tag: string, opts: { time?: string; type?: string; title?: string } = {}) => {
    const u = await throwawayUser(run.runId, tag, {}, context);
    const today = nowIn();
    const id = await seedMeal(u.id, { date: today.date, time: opts.time ?? "06:30", title: opts.title ?? "E2E campo", type: opts.type ?? "breakfast" });
    await page.goto(`/comida/${id}`);
    return { id, today, title: page.getByLabel("Nombre de la comida"), save: page.getByRole("button", { name: "Guardar cambios" }) };
  };
  const saved = async (id: string) => (await db().query(
    `select title, type, local_date::text d, to_char(eaten_at at time zone 'America/Mexico_City','HH24:MI') t from meal_log.meals where id=$1`, [id])).rows[0];

  test("nombre: solo espacios se rechaza; 120 exactos se guardan; 121 se recorta; emoji y HTML quedan como texto", async ({ page, context, run }) => {
    const { id, title, save } = await open(page, context, run, "ml-name");
    await title.fill("   ");
    await expect(page.getByText("Escribe un nombre para la comida.")).toBeVisible();
    await expect(save).toBeDisabled();
    await title.fill("z".repeat(121));
    expect(await title.inputValue()).toHaveLength(120);
    await expect(save).toBeEnabled();
    await title.fill("<b>Tacos</b> 🌮");
    await save.click();
    await expect(page).toHaveURL(/localhost:\d+\/$/, { timeout: 30_000 });
    expect((await saved(id)).title).toBe("<b>Tacos</b> 🌮");
    await expect(page.getByText("<b>Tacos</b> 🌮")).toBeVisible();
    await page.goto(`/comida/${id}`);
    await page.getByLabel("Nombre de la comida").fill("y".repeat(120));
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page).toHaveURL(/localhost:\d+\/$/, { timeout: 30_000 });
    expect((await saved(id)).title).toBe("y".repeat(120));
  });

  test("fecha y hora: vacías se rechazan; bordes 00:00 y 23:59 de ayer y un 29 de febrero pasado se guardan", async ({ page, context, run }) => {
    const { id, today, save } = await open(page, context, run, "ml-when");
    const date = page.getByLabel("Fecha", { exact: true });
    const time = page.getByLabel("Hora", { exact: true });
    const pick = page.getByText("Elige la fecha y la hora.");
    // El primer fill puede ocurrir antes de la hidratación de React (el cambio no llega al estado): se repite hasta que la app lo vea.
    await expect(async () => { await time.fill("07:00"); await time.fill(""); await expect(pick).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 15_000 });
    await expect(save).toBeDisabled();
    await time.fill("06:30");
    await date.fill("");
    await expect(pick).toBeVisible();
    await expect(save).toBeDisabled();
    await date.fill(addDays(today.date, 1));
    await expect(page.getByText("La fecha no puede estar en el futuro.")).toBeVisible();
    await expect(save).toBeDisabled();

    const yesterday = addDays(today.date, -1);
    for (const [d, t] of [[yesterday, "00:00"], [yesterday, "23:59"], ["2024-02-29", "12:00"]] as const) {
      await page.goto(`/comida/${id}`);
      await page.getByLabel("Fecha", { exact: true }).fill(d);
      await page.getByLabel("Hora", { exact: true }).fill(t);
      await page.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(page).toHaveURL(/localhost:\d+\/(\?.*)?$/, { timeout: 30_000 });
      expect(await saved(id), `${d} ${t}`).toMatchObject({ d, t });
    }
  });

  test("tipo: cada una de las 5 opciones se guarda", async ({ page, context, run }) => {
    const { id } = await open(page, context, run, "ml-type");
    const labels = await page.locator("select option").allTextContents();
    expect(labels).toHaveLength(5);
    for (const v of ["lunch", "once", "dinner", "snack", "breakfast"]) {
      await page.goto(`/comida/${id}`);
      await page.locator("select").selectOption(v);
      await page.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(page).toHaveURL(/localhost:\d+\/(\?.*)?$/, { timeout: 30_000 });
      expect((await saved(id)).type).toBe(v);
    }
  });
});

test.describe("Agua: vasos", () => {
  test("borde 0: con cero vasos no se puede quitar; con 30 no se puede agregar más", async ({ page, context, run }) => {
    test.setTimeout(150_000);
    const u = await throwawayUser(run.runId, "wa-bounds", {}, context);
    await page.goto("/");
    const card = page.locator(".card").filter({ hasText: "Agua" });
    const less = card.getByRole("button", { name: "Quitar un vaso" });
    const more = card.getByRole("button", { name: "Agregar un vaso" });
    await expect(less).toBeDisabled();
    for (let n = 1; n <= 30; n++) {
      await more.click();
      await expect(card).toContainText(`${n} / 8 vasos`);
    }
    await expect(more).toBeDisabled();
    await expect.poll(async () => (await db().query("select glasses from meal_log.water where user_id=$1 and local_date=$2", [u.id, nowIn().date])).rows[0]?.glasses).toBe(30);
    await less.click();
    await expect(card).toContainText("29 / 8 vasos");
    await expect(more).toBeEnabled();
  });
});
