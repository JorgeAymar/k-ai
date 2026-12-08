import { test, expect, db, alertOf } from "../fixtures";
import type { Page } from "@playwright/test";

/**
 * Casos por campo (positivo / negativo / borde) de los formularios de acceso: correo del login (CAM-01) y
 * "Autorizar a una persona" del panel de administración (reemplaza CAM-34/35 de invitaciones).
 */
const email = (p: Page) => p.getByLabel("Correo", { exact: true });
const send = (p: Page) => p.getByRole("button", { name: "Enviarme un código", exact: true });
const nativeValid = (p: Page) => email(p).evaluate((e) => (e as HTMLInputElement).checkValidity());

test.describe("Campo: correo del login", () => {
  test("negativo: vacío y formatos sin arroba o sin dominio los frena el navegador (no se envía nada)", async ({ page }) => {
    await page.goto("/login");
    for (const bad of ["", "a", "a@", "@b.co", "a b@c.co"]) {
      await email(page).fill(bad);
      expect(await nativeValid(page), `"${bad}" no debe ser válido`).toBe(false);
    }
    await email(page).fill("");
    await send(page).click();
    await expect(page.getByLabel("Código de 4 dígitos")).toHaveCount(0); // sigue en el paso del correo
    await expect(page).toHaveURL(/\/login/);
  });

  test("negativo: el servidor también rechaza lo que el navegador deja pasar (a@b, a@, vacío) si se salta la validación del formulario", async ({ page }) => {
    await page.goto("/login");
    const form = page.locator("form").filter({ has: email(page) });
    await form.evaluate((f) => { (f as HTMLFormElement).noValidate = true; });
    for (const bad of ["a@b", "a@", "", "sin-arroba"]) {
      await email(page).fill(bad);
      await send(page).click();
      await expect(alertOf(page), `"${bad}"`).toContainText("Escribe un correo válido.");
    }
  });

  test("borde: mayúsculas y espacios alrededor se normalizan (mensaje de sin acceso, sin cuenta creada)", async ({ page, run }) => {
    await page.goto("/login");
    const raw = `  E2E-Upper-${run.runId}@EXAMPLE.Test  `;
    await email(page).fill(raw);
    await send(page).click();
    await expect(alertOf(page)).toContainText("Este correo no tiene acceso. Pide al administrador que lo autorice.");
    await expect(page.locator("b.font-mono")).toHaveCount(0); // no es una cuenta: ningún código de desarrollo
    const { rows } = await db().query("select count(*)::int n from auth.users where email = $1", [raw.trim().toLowerCase()]);
    expect(rows[0].n).toBe(0);
  });

  test("borde: un correo de más de 254 caracteres recibe una respuesta controlada (error), sin romper la pantalla ni crear cuenta", async ({ page, run }) => {
    await page.goto("/login");
    const long = `e2e-${run.runId}-${"a".repeat(240)}@example.test`;
    expect(long.length).toBeGreaterThan(254);
    const form = page.locator("form").filter({ has: email(page) });
    await form.evaluate((f) => { (f as HTMLFormElement).noValidate = true; });
    await email(page).fill(long);
    await send(page).click();
    await expect(alertOf(page)).toBeVisible();
    const { rows } = await db().query("select count(*)::int n from auth.users where email = $1", [long]);
    expect(rows[0].n).toBe(0);
  });
});

test.describe("Campos: autorizar a una persona (/admin)", () => {
  test.beforeEach(async ({ loginAs, page }) => { await loginAs("admin"); await page.goto("/admin"); });
  const mail = (p: Page) => p.getByLabel("Correo", { exact: true });
  const name = (p: Page) => p.getByLabel("Nombre (opcional)");
  const authorize = (p: Page) => p.getByRole("button", { name: "Autorizar", exact: true });
  const addr = (n: number, run: string, tag: string) => {
    const base = `e2e-${tag}-${run}-`;
    return `${base}${"a".repeat(Math.max(0, n - base.length - "@example.test".length))}@example.test`;
  };

  test("negativo (requerido): sin correo el botón está deshabilitado; solo espacios también", async ({ page }) => {
    await expect(authorize(page)).toBeDisabled();
    await mail(page).fill("   ");
    await expect(authorize(page)).toBeDisabled();
  });

  test("negativo (formato): sin arroba, sin dominio y con espacios internos muestran 'Revisa el correo.' y no crean cuenta", async ({ page, run }) => {
    // type=email: el navegador no bloquea el clic (el botón no es submit); lo valida el servidor.
    for (const bad of ["sin-arroba", "a@", "@example.test", "a@b", "e2e bad@example.test"]) {
      await mail(page).fill(bad);
      await authorize(page).click();
      await expect(alertOf(page), `"${bad}"`).toContainText("Revisa el correo.");
    }
    const { rows } = await db().query("select count(*)::int n from auth.users where email like $1", [`%${run.runId}-bad%`]);
    expect(rows[0].n).toBe(0);
  });

  test("borde (longitud): 254 caracteres se aceptan; 255 se rechazan", async ({ page, run }) => {
    const ok = addr(254, run.runId, "len");
    const tooLong = addr(255, run.runId, "len2");
    expect([ok.length, tooLong.length]).toEqual([254, 255]);
    await mail(page).fill(tooLong);
    await authorize(page).click();
    await expect(alertOf(page)).toContainText("Revisa el correo.");
    await mail(page).fill(ok);
    await authorize(page).click();
    await expect(page.getByText(`${ok} ya puede entrar.`)).toBeVisible();
    const { rows } = await db().query("select status from auth.users where email = $1", [ok]);
    expect(rows[0]).toEqual({ status: "active" });
  });

  test("borde (nombre): máximo 60 caracteres; HTML y emojis se guardan como texto literal", async ({ page, run }) => {
    const first = `e2e-nm-${run.runId}@example.test`;
    await mail(page).fill(first);
    await name(page).fill("n".repeat(75));
    expect((await name(page).inputValue()).length).toBe(60);
    await authorize(page).click();
    await expect(page.getByText(`${first} ya puede entrar.`)).toBeVisible();
    expect((await db().query("select name from auth.users where email=$1", [first])).rows[0].name).toBe("n".repeat(60));

    await page.getByRole("button", { name: "Autorizar a otra persona" }).click();
    const second = `e2e-nm2-${run.runId}@example.test`;
    const weird = "<b>Ana</b> 🥑";
    await mail(page).fill(second);
    await name(page).fill(weird);
    await authorize(page).click();
    await expect(page.getByText(`${second} ya puede entrar.`)).toBeVisible();
    expect((await db().query("select name from auth.users where email=$1", [second])).rows[0].name).toBe(weird);
    await page.reload();
    await expect(page.locator("b b")).toHaveCount(0); // no se interpretó como HTML
    await expect(page.getByText(weird, { exact: false })).toBeVisible();
  });

  test("borde: nombre solo con espacios se guarda vacío; el correo se normaliza a minúsculas", async ({ page, run }) => {
    const raw = `E2E-Trim-${run.runId}@Example.TEST`;
    await mail(page).fill(raw);
    await name(page).fill("    ");
    await authorize(page).click();
    await expect(page.getByText(`${raw.toLowerCase()} ya puede entrar.`)).toBeVisible();
    expect((await db().query("select name from auth.users where email=$1", [raw.toLowerCase()])).rows[0].name).toBeNull();
  });
});
