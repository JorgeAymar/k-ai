import { resolve } from "node:path";
import { test, expect, db, nowIn } from "../fixtures";
import { addDays, mealsOf, seedMeal } from "../support/db";
import type { Page } from "@playwright/test";

const AI_TIMEOUT = 150_000;
const MEAL_JPG = resolve(__dirname, "../fixtures/meal.generated.jpg");

const kcalTotal = async (p: Page) => Number((await p.locator("section.card p.text-5xl").first().textContent())!.replace(/[^\d]/g, ""));
const itemCards = (p: Page) => p.locator("section").filter({ has: p.getByRole("heading", { name: /Alimentos/ }) }).locator(".card");

/** Puts a review draft in sessionStorage (what /escanear does after the AI answers) and opens /revisar. */
async function openDraft(page: Page, draft: object) {
  await page.goto("/diario");
  await page.evaluate((d) => sessionStorage.setItem("kai_draft", JSON.stringify(d)), draft);
  await page.goto("/revisar");
}
const egg = { name: "Huevo e2e", name_en: "Egg e2e", grams: 100, confidence: 0.9, per_g: { kcal: 1.5, protein_g: 0.12, carbs_g: 0.01, fat_g: 0.1 } };
const toast = { name: "Pan e2e", name_en: "Bread e2e", grams: 50, confidence: 0.4, per_g: { kcal: 2.6, protein_g: 0.08, carbs_g: 0.5, fat_g: 0.03 } };

test.describe("Escanear + Revisar", () => {
  test.beforeEach(async ({ loginAs }) => { await loginAs("user"); });

  test("chip ×2 duplica los gramos actuales, recalcula kcal y respeta el máximo; ×½ lo revierte", async ({ page }) => {
    await openDraft(page, { items: [{ ...egg }], source: "photo" });
    const card = itemCards(page).first();
    const before = await kcalTotal(page);
    await card.getByRole("button", { name: "Duplicar la cantidad de Huevo e2e" }).click();
    await expect(card.getByRole("textbox", { name: "Gramos" })).toHaveValue("200");
    expect(await kcalTotal(page)).toBe(before * 2);
    await card.getByRole("button", { name: "Reducir a la mitad la cantidad de Huevo e2e" }).click();
    await expect(card.getByRole("textbox", { name: "Gramos" })).toHaveValue("100");
    for (let n = 0; n < 5; n++) await card.getByRole("button", { name: "Triplicar la cantidad de Huevo e2e" }).click();
    await expect(card.getByRole("textbox", { name: "Gramos" })).toHaveValue("3000");
  });

  test("/revisar sin borrador vuelve a Hoy", async ({ page }) => {
    await page.goto("/diario");
    await page.evaluate(() => sessionStorage.clear());
    await page.goto("/revisar");
    await expect(page).toHaveURL(/localhost:\d+\/$/);
  });

  test("@smoke /escanear: pestañas, ejemplos, estado del botón de describir, atajo de búsqueda", async ({ page }) => {
    await page.goto("/escanear");
    await expect(page.getByText("Encuadra todo el plato")).toBeVisible();
    await expect(page.getByRole("button", { name: "Elegir de la galería" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Tomar foto" })).toBeVisible();
    await page.getByRole("button", { name: "Texto", exact: true }).click();
    await expect(page.getByText("¿Qué comiste?")).toBeVisible();
    const submit = page.getByRole("button", { name: "Calcular calorías" });
    await expect(submit).toBeDisabled();
    await page.locator("textarea").fill("a");
    await expect(submit).toBeDisabled();
    await page.locator("textarea").fill("");
    await page.getByRole("button", { name: /Plato de arroz con pollo/ }).click();
    await expect(page.locator("textarea")).toHaveValue("Plato de arroz con pollo y ensalada");
    await expect(submit).toBeEnabled();
    // Max 500 characters.
    await page.locator("textarea").fill("x".repeat(600));
    expect((await page.locator("textarea").inputValue()).length).toBe(500);
    await page.getByRole("button", { name: "Foto" }).click();
    await page.getByRole("link", { name: "Buscar alimento" }).click();
    await expect(page).toHaveURL(/\/revisar$/);
    await expect(page.getByRole("heading", { name: "Agregar alimento" })).toBeVisible();
  });

  test("describir con texto (IA real): autoguardado, gramos +/-, porción, quitar, agregar ingrediente, guardar sin duplicados", async ({ page, run }) => {
    test.setTimeout(AI_TIMEOUT + 90_000);
    const before = await mealsOf(run.users.user.id);
    await page.goto("/escanear");
    await page.getByRole("button", { name: "Texto", exact: true }).click();
    await page.locator("textarea").fill("2 huevos revueltos, una tostada de pan integral y un café con leche");
    await page.getByRole("button", { name: "Calcular calorías" }).click();
    await expect(page.getByRole("button", { name: "Calculando…" })).toBeVisible();
    await expect(page).toHaveURL(/\/revisar$/, { timeout: AI_TIMEOUT });

    // Auto-save: the meal already exists before pressing save.
    await expect(page.getByText("Análisis listo.", { exact: false })).toBeVisible();
    const afterAuto = await mealsOf(run.users.user.id);
    expect(afterAuto.length).toBe(before.length + 1);
    const auto = afterAuto.at(-1)!;
    expect(auto.source).toBe("text");
    expect(auto.items).toBeGreaterThan(0);
    await expect(page.getByText("“2 huevos revueltos", { exact: false })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Alimentos detectados" })).toBeVisible();

    const cards = itemCards(page);
    const n = await cards.count();
    expect(n).toBeGreaterThan(0);
    // Grams +/-.
    const grams = cards.first().getByLabel("Gramos");
    const g0 = Number(await grams.inputValue());
    await cards.first().getByRole("button", { name: "Más" }).click();
    // Proporcional: 5 g bajo 50 g, 10 g hasta 200 g, 25 g por encima (el "menos" usa el tramo de g - 1).
    const step = (g: number) => (g < 50 ? 5 : g < 200 ? 10 : 25);
    const g1 = g0 + step(g0);
    await expect(grams).toHaveValue(String(g1));
    await cards.first().getByRole("button", { name: "Menos" }).click();
    await expect(grams).toHaveValue(String(Math.max(5, g1 - step(g1 - 1))));
    const g2 = Math.max(5, g1 - step(g1 - 1));
    // Typed grams: invalid value reverts, valid one is applied.
    await grams.fill("5000"); await grams.blur();
    await expect(grams).toHaveValue(String(g2));
    await grams.fill("120"); await grams.press("Enter");
    await expect(grams).toHaveValue("120");

    // Portion ½ halves the total, "Toda la porción" restores it.
    const full = await kcalTotal(page);
    await page.getByRole("button", { name: "½" }).click();
    if (full > 0) await expect.poll(() => kcalTotal(page)).toBeLessThan(full * 0.6);
    await page.getByRole("button", { name: "Toda la porción" }).click();
    await expect.poll(() => kcalTotal(page)).toBe(full);

    // Remove one item (if there are several), then add one via search.
    if (n > 1) {
      await cards.last().getByRole("button", { name: "Quitar" }).click();
      await expect(cards).toHaveCount(n - 1);
    }
    const now = await cards.count();
    await page.getByRole("button", { name: "Agregar ingrediente" }).click();
    await page.getByPlaceholder("Buscar: arroz, huevo, tacos…").fill("arroz");
    const firstResult = page.locator("ul li button").first();
    await expect(firstResult).toBeVisible({ timeout: 30_000 });
    await firstResult.click();
    await expect(page.getByRole("heading", { name: "Agregar alimento" })).toHaveCount(0);
    await expect(cards).toHaveCount(now + 1);

    const title = page.getByPlaceholder("Nombre de la comida");
    await title.fill("E2E desayuno descrito");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`\\?d=${nowIn().date}$`), { timeout: 30_000 });
    await expect(page.getByText("E2E desayuno descrito")).toBeVisible();

    const after = await mealsOf(run.users.user.id);
    expect(after.length, "saving the reviewed meal must not create a duplicate").toBe(before.length + 1);
    const saved = after.find((m) => m.id === auto.id)!;
    expect(saved.title).toBe("E2E desayuno descrito");
    expect(saved.items).toBe(now + 1);
  });

  test("subida de foto (IA real): pasos del análisis, autoguardado con foto, revisar y guardar", async ({ page, run }) => {
    test.setTimeout(AI_TIMEOUT + 90_000);
    const before = await mealsOf(run.users.user.id);
    await page.goto("/escanear");
    await page.locator('input[type="file"]').nth(1).setInputFiles(MEAL_JPG);
    await expect(page.getByRole("listitem").filter({ hasText: "Subiendo foto de forma segura" })).toBeVisible(); // la frase también va en un aviso sr-only
    await expect(page.getByRole("button", { name: "Tomar foto" })).toBeDisabled();
    await expect(page).toHaveURL(/\/revisar$/, { timeout: AI_TIMEOUT });
    await expect(page.getByText(/Solo tú ves tu foto|Nadie más ve tu foto/)).toBeVisible();
    const after = await mealsOf(run.users.user.id);
    expect(after.length).toBe(before.length + 1);
    const auto = after.at(-1)!;
    expect(auto.source).toBe("photo");
    expect(auto.photo_key).toMatch(new RegExp(`^u/${run.users.user.id}/`));
    await page.getByPlaceholder("Nombre de la comida").fill("E2E comida con foto");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page).toHaveURL(/\?d=\d{4}-\d{2}-\d{2}$/, { timeout: 30_000 });
    expect((await mealsOf(run.users.user.id)).length).toBe(before.length + 1);
    // The meal photo is served to its owner.
    const card = page.getByRole("link", { name: /E2E comida con foto/ });
    const img = card.locator("img");
    await expect(img).toBeVisible();
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
  });

  test("registro manual: hoja de búsqueda, validaciones de alimento personalizado, validación de fecha/hora/tipo, guardar", async ({ page, run }) => {
    const before = await mealsOf(run.users.user.id);
    await page.goto("/agregar");
    await expect(page).toHaveURL(/\/revisar$/);
    await expect(page.getByRole("heading", { name: "Agregar alimento" })).toBeVisible();
    await page.getByRole("button", { name: "Cerrar" }).click();
    await expect(page.getByRole("button", { name: "Guardar", exact: true })).toBeDisabled();
    await expect(page.getByRole("button", { name: /Descartar/ })).toHaveCount(0);

    // Search with < 2 chars shows nothing; a real search returns results.
    await page.getByRole("button", { name: "Agregar ingrediente" }).click();
    const q = page.getByPlaceholder("Buscar: arroz, huevo, tacos…");
    await q.fill("h");
    await expect(page.locator("ul li button")).toHaveCount(0);
    await q.fill("huevo");
    await expect(page.locator("ul li button").first()).toBeVisible({ timeout: 30_000 });
    await page.locator("ul li button").first().click();
    await expect(itemCards(page)).toHaveCount(1);

    // Custom food with validations.
    await page.getByRole("button", { name: "Agregar ingrediente" }).click();
    await page.getByPlaceholder("Buscar: arroz, huevo, tacos…").fill("Salsa e2e");
    await page.getByRole("button", { name: "¿No está? Crear alimento personalizado" }).click();
    await expect(page.getByRole("heading", { name: "Alimento personalizado" })).toBeVisible();
    await expect(page.getByPlaceholder("Nombre", { exact: true })).toHaveValue("Salsa e2e");
    const sheet = page.locator("div.z-40");
    const field = (l: string) => sheet.getByLabel(l, { exact: true });
    const add = page.getByRole("button", { name: "Agregar", exact: true });
    await field("kcal (porción)").fill("1000");
    await add.click();
    await expect(page.getByText("Las kcal no pueden pasar de 900 para 100 g.")).toBeVisible();
    await field("kcal (porción)").fill("80");
    await field("Proteína g").fill("50"); await field("Carbos g").fill("40"); await field("Grasas g").fill("20");
    await add.click();
    await expect(page.getByText("Proteína, carbos y grasas juntos no pueden pesar más que la porción.")).toBeVisible();
    await field("Gramos").fill("0");
    await add.click();
    await expect(page.getByText("Los gramos deben estar entre 1 y 3000.")).toBeVisible();
    await field("Gramos").fill("-5");
    await expect(field("Gramos")).toHaveValue("5"); // the minus sign cannot be typed
    await field("Gramos").fill("100"); await field("Proteína g").fill("2"); await field("Carbos g").fill("10"); await field("Grasas g").fill("3");
    await page.getByPlaceholder("Nombre", { exact: true }).fill("");
    await expect(add).toBeDisabled();
    await page.getByPlaceholder("Nombre", { exact: true }).fill("Salsa e2e");
    await add.click();
    await expect(itemCards(page)).toHaveCount(2);
    await expect(page.getByText("Salsa e2e")).toBeVisible();

    // Type selector.
    const type = page.locator("select");
    await expect(type.locator("option")).toHaveText(["Desayuno", "Almuerzo", "Once", "Cena", "Colación"]);
    await type.selectOption("dinner");

    // Date / time validation.
    const now = nowIn();
    const date = page.getByLabel("Fecha", { exact: true });
    const time = page.getByLabel("Hora", { exact: true });
    await expect(date).toHaveValue(now.date);
    await expect(date).toHaveAttribute("max", now.date);
    if (now.time < "23:58") {
      await time.fill("23:59");
      await expect(page.getByText("La fecha y hora no pueden estar en el futuro.")).toBeVisible();
      await page.getByRole("button", { name: "Guardar", exact: true }).click();
      await expect(page).toHaveURL(/\/revisar$/);
    }
    await date.fill(addDays(now.date, 1));
    await expect(page.getByText("La fecha y hora no pueden estar en el futuro.")).toBeVisible();
    await date.fill("");
    await expect(page.getByText("Elige la fecha y la hora.")).toBeVisible();
    const yesterday = addDays(now.date, -1);
    await date.fill(yesterday);
    await time.fill("21:15");
    await expect(page.getByText(/no pueden estar en el futuro|Elige la fecha/)).toHaveCount(0);

    await page.getByPlaceholder("Nombre de la comida").fill("E2E cena manual");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`\\?d=${yesterday}$`), { timeout: 30_000 });
    await expect(page.getByText("E2E cena manual")).toBeVisible();
    const after = await mealsOf(run.users.user.id);
    expect(after.length).toBe(before.length + 1);
    expect(after.at(-1)).toMatchObject({ title: "E2E cena manual", type: "dinner", local_date: yesterday, source: "search", items: 2 });
  });

  test("comida autoguardada: 'Guardar cambios' la reemplaza (sin duplicado) y conserva las ediciones", async ({ page, run }) => {
    const id = await seedMeal(run.users.user.id, { date: nowIn().date, time: "07:00", title: "E2E auto", type: "breakfast" });
    const before = (await mealsOf(run.users.user.id)).length;
    await openDraft(page, { meal_id: id, items: [egg, toast], source: "text", text: "huevo y pan" });
    await expect(page.getByText("Análisis listo.", { exact: false })).toBeVisible();
    await expect(page.getByPlaceholder("Nombre de la comida")).toHaveValue("Huevo e2e, Pan e2e");
    // Low confidence warning for the bread (0.4).
    await expect(page.getByText("¿Es correcto? Revisa la porción")).toHaveCount(1);
    await expect.poll(() => kcalTotal(page)).toBe(150 + 130);
    await itemCards(page).nth(1).getByRole("button", { name: "Quitar" }).click();
    await expect.poll(() => kcalTotal(page)).toBe(150);
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page).toHaveURL(/\?d=/, { timeout: 30_000 });
    const after = await mealsOf(run.users.user.id);
    expect(after.length).toBe(before);
    expect(after.find((m) => m.id === id)).toMatchObject({ items: 1, title: "Huevo e2e, Pan e2e" });
    // The draft is cleared: /revisar goes back to Hoy.
    await page.goto("/revisar");
    await expect(page).toHaveURL(/localhost:\d+\/$/);
  });

  test("comida autoguardada: 'Descartar' pide confirmación y elimina la comida", async ({ page, run }) => {
    const id = await seedMeal(run.users.user.id, { date: nowIn().date, time: "07:30", title: "E2E a descartar", type: "snack" });
    await openDraft(page, { meal_id: id, items: [egg], source: "text" });
    const discard = page.getByRole("button", { name: "Descartar esta comida" });
    await discard.click();
    await expect(page.getByRole("alertdialog")).toContainText("¿Descartar esta comida?");
    expect((await mealsOf(run.users.user.id)).some((m) => m.id === id)).toBe(true);
    await page.getByRole("button", { name: "Descartar comida" }).click();
    await expect(page).toHaveURL(/localhost:\d+\/$/, { timeout: 30_000 });
    expect((await mealsOf(run.users.user.id)).some((m) => m.id === id)).toBe(false);
    const { rows } = await db().query("select count(*)::int n from meal_log.meal_items where meal_id=$1", [id]);
    expect(rows[0].n).toBe(0);
  });

  test("el botón 'Atrás' de la revisión vuelve a la pantalla anterior", async ({ page }) => {
    await openDraft(page, { items: [egg], source: "search" });
    await page.getByRole("button", { name: "Atrás" }).click();
    await expect(page).toHaveURL(/\/diario$/);
  });
});
