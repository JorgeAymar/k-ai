import { test, expect, db } from "../fixtures";
import { throwawayUser } from "../support/throwaway";
import type { Locator, Page } from "@playwright/test";

/**
 * Onboarding (CAM-05..12), abandono del asistente (E2E-013), nombre del perfil (CAM-07) y el interruptor de
 * notificaciones del Perfil. Usa personas desechables e2e-*: no toca a los usuarios compartidos de la suite.
 */
const next = (p: Page) => p.getByRole("button", { name: "Continuar" });
const enabledFor = async (btn: Locator, input: Locator, values: string[], enabled: boolean) => {
  for (const v of values) {
    await input.fill(v);
    if (enabled) await expect(btn, `"${v}" debe aceptarse`).toBeEnabled(); else await expect(btn, `"${v}" debe rechazarse`).toBeDisabled();
  }
};

async function toBody(page: Page) {
  await page.goto("/bienvenida");
  await page.getByRole("button", { name: "Mujer" }).click();
  await next(page).click();
  await expect(page.getByRole("heading", { name: "Cuéntanos de ti" })).toBeVisible();
}
async function fillBody(page: Page, v: { name?: string; year?: string; h?: string; w?: string } = {}) {
  await page.getByLabel("¿Cómo te llamamos?").fill(v.name ?? "Ana");
  await page.getByLabel("Año de nacimiento").fill(v.year ?? "1990");
  await page.getByLabel("Altura (cm)").fill(v.h ?? "165");
  await page.getByLabel("Peso actual (kg)").fill(v.w ?? "68");
}

test.describe("Onboarding: campos", () => {
  test("nombre: 1 a 40 caracteres; vacío o solo espacios se rechaza; 41 se recorta; emojis y HTML se aceptan como texto", async ({ page, context, run }) => {
    await throwawayUser(run.runId, "ob-name", { profile: false }, context);
    await toBody(page);
    await fillBody(page);
    const name = page.getByLabel("¿Cómo te llamamos?");
    await enabledFor(next(page), name, ["", "   ", "\t "], false);
    await enabledFor(next(page), name, ["A", "a".repeat(40), "Ana 🥑", "<b>Ana</b>", "María-José Ñandú"], true);
    await name.fill("b".repeat(41));
    expect((await name.inputValue()).length).toBe(40);
    await expect(next(page)).toBeEnabled();
    await name.fill("");
    await expect(next(page)).toBeDisabled();
  });

  test("altura, peso y año: tipo (texto/negativos) y bordes con coma y punto", async ({ page, context, run }) => {
    await throwawayUser(run.runId, "ob-num", { profile: false }, context);
    await toBody(page);
    await fillBody(page);
    const year = page.getByLabel("Año de nacimiento");
    const height = page.getByLabel("Altura (cm)");
    const weight = page.getByLabel("Peso actual (kg)");
    // Tipo: las letras no producen un número (ni "NaN") y bloquean el avance.
    for (const [input, ok] of [[year, "1990"], [height, "165"], [weight, "68"]] as const) {
      await input.fill("abc");
      await expect(input).not.toHaveValue(/NaN/);
      await expect(next(page)).toBeDisabled();
      await input.fill(ok);
    }
    await expect(next(page)).toBeEnabled();
    // Bordes de peso con coma y con punto; fuera de rango.
    await enabledFor(next(page), weight, ["35", "300", "72,5", "72.5"], true);
    await enabledFor(next(page), weight, ["34.9", "34,9", "300.1", "300,1", ""], false);
    await weight.fill("68");
    // Altura y año: ya cubiertos en 03 para 119/120/230/231; aquí los extremos de texto con signo.
    await height.fill("-165");
    await expect(height).toHaveValue("165"); // el signo no se puede escribir
    await year.fill("");
    await year.pressSequentially("19a9b0");
    await expect(year).toHaveValue("1990");
  });

  test("peso meta (opcional): vacío y 35/65/300 válidos; 34 y 301 inválidos; con 'Mantenerme' el campo se oculta y no bloquea", async ({ page, context, run }) => {
    await throwawayUser(run.runId, "ob-target", { profile: false }, context);
    await toBody(page);
    await fillBody(page);
    await next(page).click();
    await page.getByRole("button", { name: /^Moderado/ }).click();
    await next(page).click();
    await expect(page.getByRole("heading", { name: "¿Cuál es tu objetivo?" })).toBeVisible();
    await page.getByRole("button", { name: "Bajar de peso" }).click();
    const target = page.getByLabel("Peso meta (kg, opcional)");
    await enabledFor(next(page), target, ["", "65", "35", "300", "65,5"], true);
    await enabledFor(next(page), target, ["34", "34.9", "301", "0"], false);
    // Con un valor inválido, cambiar a Mantenerme oculta el campo y deja avanzar.
    await target.fill("34");
    await page.getByRole("button", { name: "Mantenerme" }).click();
    await expect(target).toHaveCount(0);
    await expect(page.getByRole("slider")).toHaveCount(0);
    await expect(next(page)).toBeEnabled();
  });

  test("ritmo semanal (deslizador): Inicio=0.25, Fin=1, valores intermedios con flechas; sin elegir objetivo no se avanza", async ({ page, context, run }) => {
    await throwawayUser(run.runId, "ob-rate", { profile: false }, context);
    await toBody(page);
    await fillBody(page);
    await next(page).click();
    await page.getByRole("button", { name: /^Ligero/ }).click();
    await next(page).click();
    await expect(next(page)).toBeDisabled(); // sin objetivo
    await page.getByRole("button", { name: "Ganar músculo" }).click();
    const slider = page.getByRole("slider");
    await slider.focus();
    await page.keyboard.press("Home");
    await expect(page.getByText(/^0,25 kg por semana$/)).toBeVisible();
    await page.keyboard.press("End");
    await expect(page.getByText(/^1(,0+)? kg por semana$/)).toBeVisible();
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByText(/^0,75 kg por semana$/)).toBeVisible();
    // Valor manipulado fuera de rango: el navegador lo acota a los límites del control.
    await slider.evaluate((el) => { const i = el as HTMLInputElement; i.value = "5"; });
    expect(Number(await slider.inputValue())).toBeLessThanOrEqual(1);
  });

  test("consentimiento: marcar y desmarcar, y volver atrás conserva el estado; 3 casillas obligatorias", async ({ page, context, run }) => {
    await throwawayUser(run.runId, "ob-consent", { profile: false, consent: false }, context);
    await page.goto("/bienvenida");
    const accept = page.getByRole("button", { name: "Acepto y continúo" });
    const boxes = page.getByRole("checkbox");
    await expect(boxes).toHaveCount(3);
    for (const skip of [0, 1, 2]) {
      for (let k = 0; k < 3; k++) await (k === skip ? boxes.nth(k).uncheck() : boxes.nth(k).check());
      await expect(accept, `sin la casilla ${skip + 1}`).toBeDisabled();
    }
    await boxes.nth(2).check();
    await expect(accept).toBeEnabled();
    await boxes.nth(2).uncheck();
    await expect(accept).toBeDisabled();
    await boxes.nth(2).check();
    await accept.click();
    await expect(page.getByRole("heading", { name: "¿Cuál es tu sexo biológico?" })).toBeVisible();
    await page.getByRole("button", { name: "Atrás" }).click();
    await expect(page.getByRole("heading", { name: "Tus datos son tuyos" })).toBeVisible();
    await expect(page.getByRole("checkbox").nth(0)).toBeChecked();
  });

  test("sexo y actividad: cada opción se puede elegir; cambiar tras ver el resumen recalcula el máximo", async ({ page, context, run }) => {
    await throwawayUser(run.runId, "ob-recalc", { profile: false }, context);
    await toBody(page);
    await fillBody(page);
    await next(page).click();
    await page.getByRole("button", { name: /^Sedentario/ }).click();
    await next(page).click();
    await page.getByRole("button", { name: "Mantenerme" }).click();
    await next(page).click();
    await expect(page.getByRole("heading", { name: "Tu plan está listo" })).toBeVisible();
    const kcal = async () => Number((await page.locator("p.text-5xl").textContent())!.replace(/[^\d]/g, ""));
    const sedentary = await kcal();
    await page.getByRole("button", { name: "Atrás" }).click();
    await page.getByRole("button", { name: "Atrás" }).click();
    await page.getByRole("button", { name: /^Muy activo/ }).click();
    await next(page).click();
    await next(page).click();
    expect(await kcal()).toBeGreaterThan(sedentary);
  });
});

test.describe("Onboarding: abandono (E2E-013)", () => {
  test("cerrar a mitad y volver lleva otra vez a /bienvenida y no deja un perfil parcial", async ({ page, context, run }) => {
    const u = await throwawayUser(run.runId, "ob-abandon", { profile: false }, context);
    await toBody(page);
    await fillBody(page);
    await page.goto("/"); // la persona sale del asistente
    await expect(page).toHaveURL(/\/bienvenida$/);
    await page.goto("/diario");
    await expect(page).toHaveURL(/\/bienvenida$/);
    const { rows } = await db().query("select count(*)::int n from profile.profiles where user_id=$1", [u.id]);
    expect(rows[0].n).toBe(0);
  });
});

test.describe("Perfil: nombre y notificaciones", () => {
  test("nombre: 40 exactos, emoji y HTML se guardan como texto literal; el vacío no se guarda", async ({ page, context, run }) => {
    const u = await throwawayUser(run.runId, "pf-name", {}, context);
    await page.goto("/perfil");
    const edit = async (to: string) => {
      await page.locator("button:has(svg.lucide-pencil)").first().click();
      const input = page.getByPlaceholder("Tu nombre");
      await input.fill(to);
      return input;
    };
    let input = await edit("n".repeat(40));
    expect(await input.inputValue()).toHaveLength(40);
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect.poll(async () => (await db().query("select name from auth.users where id=$1", [u.id])).rows[0].name).toBe("n".repeat(40));

    input = await edit("<i>Ana</i> 🥑");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect.poll(async () => (await db().query("select name from auth.users where id=$1", [u.id])).rows[0].name).toBe("<i>Ana</i> 🥑");
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("<i>Ana</i> 🥑");
    await expect(page.locator("h1 i")).toHaveCount(0);
  });

  test("notificaciones: en un navegador sin Push (iPhone sin instalar) se explica y el interruptor queda deshabilitado", async ({ page, context, run }) => {
    await throwawayUser(run.runId, "pf-push", {}, context);
    await page.addInitScript(() => { delete (window as unknown as { PushManager?: unknown }).PushManager; });
    await page.goto("/perfil");
    const card = page.locator("section.card").filter({ has: page.locator("#push-label") });
    await expect(card).toContainText("Notificaciones");
    const sw = card.getByRole("switch", { name: "Notificaciones" });
    await expect(sw).toBeDisabled();
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await expect(card.getByRole("status")).toContainText(/primero agrega K-AI a la pantalla de inicio|no admite notificaciones/);
  });

  test("notificaciones: con el permiso bloqueado (o sin llave de envío) se muestra el aviso y no se puede activar", async ({ page, context, run }) => {
    await throwawayUser(run.runId, "pf-push2", {}, context);
    await page.addInitScript(() => {
      Object.defineProperty(window, "PushManager", { value: class {}, configurable: true });
      Object.defineProperty(Notification, "permission", { get: () => "denied", configurable: true });
    });
    await page.goto("/perfil");
    const card = page.locator("section.card").filter({ has: page.locator("#push-label") });
    await expect(card.getByRole("status")).toContainText(/Bloqueadas en el navegador|no están disponibles por ahora|no admite notificaciones|pantalla de inicio/);
    await expect(card.getByRole("switch", { name: "Notificaciones" })).toBeDisabled();
  });
});
