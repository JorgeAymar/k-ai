import { resolve } from "node:path";
import { test, expect } from "../fixtures";
import { mealsOf } from "../support/db";
import { throwawayUser } from "../support/throwaway";
import type { Page, Route } from "@playwright/test";

/**
 * /escanear sin IA real: las respuestas de /api/describe y /api/analyze se simulan con page.route, así se
 * prueban pestañas Foto/Texto/Voz, la descripción (CAM-18), la nota previa a la foto (CAM-15), el archivo (CAM-16),
 * los estados deshabilitados durante un análisis (CAM-17) y los errores traducidos, de forma determinista.
 * La voz usa un reconocedor simulado (no hay micrófono real): se prueba la interfaz, no la transcripción.
 */
const MEAL_JPG = resolve(__dirname, "../fixtures/meal.generated.jpg");
const NO_FOOD = { items: [], notes: "" };
const ok = (route: Route, body: object, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
const textTab = (p: Page) => p.getByRole("button", { name: "Texto", exact: true });
const submit = (p: Page) => p.getByRole("button", { name: "Calcular calorías" });

test.describe("Descripción por texto: campo y envío", () => {
  test.beforeEach(async ({ context, run }, testInfo) => { await throwawayUser(run.runId, `sc-${testInfo.workerIndex}`, {}, context); });

  test("longitudes: 1 carácter y solo espacios no se envían; 2 y 500 sí; 501+ se recorta a 500", async ({ page }) => {
    await page.goto("/escanear");
    await textTab(page).click();
    const area = page.locator("textarea");
    for (const bad of ["", "a", "   ", " a "]) { await area.fill(bad); await expect(submit(page), JSON.stringify(bad)).toBeDisabled(); }
    for (const good of ["ab", "pan", "x".repeat(500)]) { await area.fill(good); await expect(submit(page), good.slice(0, 5)).toBeEnabled(); }
    expect(await area.inputValue()).toHaveLength(500);
    await area.fill("y".repeat(501));
    expect(await area.inputValue()).toHaveLength(500);
    await area.fill("y".repeat(2000));
    expect(await area.inputValue()).toHaveLength(500);
  });

  test("el texto se envía recortado, con otros idiomas, emojis y HTML tal cual; sin comida reconocida no se crea nada", async ({ page }) => {
    const bodies: { text: string }[] = [];
    await page.route("**/api/describe", (r) => { bodies.push(r.request().postDataJSON()); return ok(r, NO_FOOD); });
    await page.goto("/escanear");
    await textTab(page).click();
    const area = page.locator("textarea");
    const samples = ["  2 huevos y pan  ", "two eggs and toast", "dois ovos com pão", "3 tacos 🌮 <b>x</b>"];
    for (const s of samples) {
      await area.fill(s);
      await submit(page).click();
      await expect(page.locator("p[role=alert]")).toContainText("No entendimos qué comiste");
      await expect(submit(page)).toBeEnabled();
    }
    expect(bodies.map((b) => b.text)).toEqual(samples.map((s) => s.trim()));
  });

  test("error del servidor (400/429/500) se muestra traducido y el texto escrito se conserva para reintentar", async ({ page, allowConsole, allowRequests }) => {
    allowConsole(/Failed to load resource/);
    allowRequests(/\/api\/describe 500/);
    let n = 0;
    const errors = [{ s: 400, e: "Descripción no válida." }, { s: 429, e: "Hay muchos análisis a la vez. Intenta en un momento." }, { s: 500, e: "No pudimos procesar la descripción." }];
    await page.route("**/api/describe", (r) => { const x = errors[n++ % errors.length]!; return ok(r, { error: x.e }, x.s); });
    await page.goto("/escanear");
    await textTab(page).click();
    await page.locator("textarea").fill("arroz con pollo");
    for (const x of errors) {
      await submit(page).click();
      await expect(page.locator("p[role=alert]")).toContainText(x.e);
      await expect(page.locator("textarea")).toHaveValue("arroz con pollo");
    }
  });

  test("mientras se calcula, las pestañas y el campo se deshabilitan y se puede cancelar", async ({ page }) => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    await page.route("**/api/describe", async (r) => { await gate; await ok(r, NO_FOOD); });
    await page.goto("/escanear");
    await textTab(page).click();
    await page.locator("textarea").fill("un plato de arroz");
    await submit(page).click();
    await expect(page.getByText("Calculando tus calorías…")).toBeVisible();
    await expect(page.getByRole("button", { name: "Foto", exact: true })).toBeDisabled();
    await expect(textTab(page)).toBeDisabled();
    await expect(page.locator("textarea")).toBeDisabled();
    release();
    await expect(page.locator("p[role=alert]")).toContainText("No entendimos qué comiste");
    await expect(textTab(page)).toBeEnabled();
  });
});

test.describe("Nota previa a la foto y archivo", () => {
  test.beforeEach(async ({ context, run }, testInfo) => { await throwawayUser(run.runId, `sn-${testInfo.workerIndex}`, {}, context); });

  test("nota: visible por defecto; vacía no se envía; 500 exactos se conservan y 501+ se recorta; viaja con la foto", async ({ page }) => {
    const sent: string[] = [];
    await page.route("**/api/analyze", (r) => { if (r.request().method() !== "POST") return r.fallback(); sent.push(r.request().postData() ?? ""); return ok(r, NO_FOOD); });
    await page.goto("/escanear");
    const note = page.getByLabel(/Detalles del plato/);
    await expect(note).toBeVisible();
    await expect(note).toHaveAttribute("placeholder", "Ej. dos plátanos");
    await note.fill("z".repeat(501));
    expect(await note.inputValue()).toHaveLength(500);
    await note.fill("pollo frito con mayonesa");
    await page.locator('input[type="file"]').first().setInputFiles(MEAL_JPG);
    await expect(page.locator("p[role=alert]")).toContainText("No encontramos comida en la foto");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('name="note"');
    expect(sent[0]).toContain("pollo frito con mayonesa");
    // Sin nota, el campo `note` no se envía.
    await page.goto("/escanear");
    await page.locator('input[type="file"]').first().setInputFiles(MEAL_JPG);
    await expect(page.locator("p[role=alert]")).toContainText("No encontramos comida en la foto");
    expect(sent).toHaveLength(2);
    expect(sent[1]).not.toContain('name="note"');
  });

  test("archivo inválido (texto renombrado o vacío): error claro, sin comida creada", async ({ page, context, run, allowConsole }) => {
    allowConsole(/Failed to load resource/);
    const u = await throwawayUser(run.runId, "sn-file", {}, context);
    // Si el cliente dejara pasar el archivo, el servidor simulado lo rechaza: nunca se llama a la IA real.
    await page.route("**/api/analyze", (r) => ok(r, { error: "Imagen no válida." }, 400));
    await page.goto("/escanear");
    const input = page.locator('input[type="file"]').first();
    for (const f of [
      { name: "falso.jpg", mimeType: "image/jpeg", buffer: Buffer.from("esto no es una imagen") },
      { name: "vacio.png", mimeType: "image/png", buffer: Buffer.alloc(0) },
    ]) {
      await input.setInputFiles(f);
      await expect(page.locator("p[role=alert]")).toBeVisible();
    }
    expect(await mealsOf(u.id)).toHaveLength(0);
  });
});

test.describe("Pestañas Foto / Texto / Voz", () => {
  test.beforeEach(async ({ context, run }, testInfo) => { await throwawayUser(run.runId, `st-${testInfo.workerIndex}`, {}, context); });

  test("sin reconocimiento de voz solo hay Foto y Texto, con la indicación de usar el micrófono del teclado", async ({ page }) => {
    await page.addInitScript(() => { delete (window as unknown as Record<string, unknown>).SpeechRecognition; delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition; });
    await page.goto("/escanear");
    await expect(page.getByRole("button", { name: "Voz", exact: true })).toHaveCount(0);
    await textTab(page).click();
    await expect(page.getByText("Para dictar, usa el micrófono de tu teclado.")).toBeVisible();
  });

  const stub = () => {
    class SR {
      lang = ""; interimResults = false; continuous = false;
      onresult: ((e: unknown) => void) | null = null; onend: (() => void) | null = null; onerror: ((e: { error: string }) => void) | null = null;
      start() {
        (window as unknown as { __srStarted: number }).__srStarted = ((window as unknown as { __srStarted?: number }).__srStarted ?? 0) + 1;
        setTimeout(() => {
          if (MODE === "denied") { this.onerror?.({ error: "not-allowed" }); this.onend?.(); }
          else this.onresult?.({ results: [Object.assign([{ transcript: "dos huevos con pan" }], { isFinal: true })] });
        }, 50);
      }
      stop() { (window as unknown as { __srStopped: boolean }).__srStopped = true; this.onend?.(); }
    }
    const MODE = (window as unknown as { __mode: string }).__mode;
    // Chromium moderno expone también `SpeechRecognition` (el que la app lee primero): hay que sustituir ambos.
    const w = window as unknown as { webkitSpeechRecognition: unknown; SpeechRecognition: unknown };
    w.webkitSpeechRecognition = SR; w.SpeechRecognition = SR;
  };

  test("voz con permiso denegado: aparece la pestaña Voz y el mensaje de permiso", async ({ page }) => {
    await page.addInitScript(() => { (window as unknown as { __mode: string }).__mode = "denied"; });
    await page.addInitScript(stub);
    await page.goto("/escanear");
    await page.getByRole("button", { name: "Voz", exact: true }).click();
    await page.getByRole("button", { name: "Dictar por voz" }).click();
    await expect(page.locator("p[role=alert]")).toContainText("No hay permiso para usar el micrófono");
    await expect(submit(page)).toBeDisabled();
  });

  test("voz con transcripción simulada: el texto queda editable; al cambiar de pestaña el micrófono se apaga", async ({ page }) => {
    await page.addInitScript(() => { (window as unknown as { __mode: string }).__mode = "ok"; });
    await page.addInitScript(stub);
    await page.goto("/escanear");
    await page.getByRole("button", { name: "Voz", exact: true }).click();
    await expect(page.getByRole("button", { name: "Voz", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Dictar por voz" }).click();
    await expect(page.locator("textarea")).toHaveValue("dos huevos con pan");
    await page.locator("textarea").fill("dos huevos con pan y café");
    await expect(submit(page)).toBeEnabled();
    await page.getByRole("button", { name: "Foto", exact: true }).click();
    expect(await page.evaluate(() => (window as unknown as { __srStopped?: boolean }).__srStopped)).toBe(true);
  });
});
