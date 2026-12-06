import { test, expect, devCode, wrongCode, db, alertOf } from "../fixtures";
import type { Page } from "@playwright/test";

const email = (p: Page) => p.getByLabel("Correo", { exact: true });
const password = (p: Page) => p.getByLabel("Contraseña", { exact: true });
const enter = (p: Page) => p.getByRole("button", { name: "Entrar", exact: true });

test.describe("Inicio de sesión /login", () => {
  test("@smoke el cambio de idioma ES / EN / PT vuelve a mostrar la pantalla de login", async ({ page }) => {
    await page.goto("/login");
    const es = page.getByRole("button", { name: "ES", exact: true });
    await expect(es).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("heading", { name: /Saca una foto\./ })).toBeVisible();

    await page.getByRole("button", { name: "EN", exact: true }).click();
    await expect(page.getByRole("heading", { name: /Snap a photo\./ })).toBeVisible();
    await expect(page.getByRole("button", { name: "EN", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", /en/);

    await page.getByRole("button", { name: "PT", exact: true }).click();
    await expect(page.getByRole("heading", { name: /Tire uma foto\./ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Entrar com um código" })).toBeVisible();

    await page.getByRole("button", { name: "ES", exact: true }).click();
    await expect(page.getByRole("heading", { name: /Saca una foto\./ })).toBeVisible();
    const cookie = (await page.context().cookies()).find((c) => c.name === "kai_lang");
    expect(cookie?.value).toBe("es");
  });

  test("el enlace a la política de privacidad del pie de página abre /privacidad", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("link", { name: "Política de privacidad" }).click();
    await expect(page).toHaveURL(/\/privacidad$/);
  });

  test("login con contraseña: credenciales válidas abren Hoy", async ({ page, run }) => {
    await page.goto("/login");
    await email(page).fill(run.users.login.email);
    await password(page).fill(run.password);
    await enter(page).click();
    await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1, name: "E2E login" })).toBeVisible();
    const { rows } = await db().query("select failed_logins from auth.users where id=$1", [run.users.login.id]);
    expect(rows[0].failed_logins).toBe(0);
  });

  test("login con contraseña: botón mostrar / ocultar contraseña", async ({ page }) => {
    await page.goto("/login");
    await password(page).fill("secreto123");
    await expect(password(page)).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Mostrar contraseña" }).click();
    await expect(password(page)).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Ocultar contraseña" }).click();
    await expect(password(page)).toHaveAttribute("type", "password");
  });

  test("login con contraseña: una contraseña incorrecta muestra un error genérico y cuenta el fallo", async ({ page, run }) => {
    await page.goto("/login");
    await email(page).fill(run.users.login.email);
    await password(page).fill("incorrecta123");
    await enter(page).click();
    await expect(alertOf(page)).toContainText("Correo o contraseña incorrectos.");
    await expect(page).toHaveURL(/\/login$/);
    const { rows } = await db().query("select failed_logins from auth.users where id=$1", [run.users.login.id]);
    expect(rows[0].failed_logins).toBe(1);
    // The e-mail stays filled in after the error.
    await expect(email(page)).toHaveValue(run.users.login.email);
  });

  test("login con contraseña: una cuenta desconocida recibe el mismo error genérico", async ({ page, run }) => {
    await page.goto("/login");
    await email(page).fill(`e2e-nobody-${run.runId}@example.test`);
    await password(page).fill("cualquiera123");
    await enter(page).click();
    await expect(alertOf(page)).toContainText("Correo o contraseña incorrectos.");
  });

  test("login con contraseña: el navegador bloquea los campos vacíos (required)", async ({ page }) => {
    await page.goto("/login");
    await enter(page).click();
    await expect(page).toHaveURL(/\/login$/);
    expect(await email(page).evaluate((e: HTMLInputElement) => e.validity.valueMissing)).toBe(true);
    await email(page).fill("alguien@example.test");
    await enter(page).click();
    expect(await password(page).evaluate((e: HTMLInputElement) => e.validity.valueMissing)).toBe(true);
    await expect(alertOf(page)).toHaveCount(0);
  });

  test("login con contraseña: un correo mal formado se rechaza (navegador + servidor)", async ({ page }) => {
    await page.goto("/login");
    await email(page).fill("no-es-un-correo");
    await password(page).fill("algo12345");
    await enter(page).click();
    expect(await email(page).evaluate((e: HTMLInputElement) => e.validity.typeMismatch)).toBe(true);
    // "a@b" passes the browser check but not the server one: still the generic error, no session.
    await email(page).fill("a@b");
    await enter(page).click();
    await expect(alertOf(page)).toContainText("Correo o contraseña incorrectos.");
    expect((await page.context().cookies()).some((c) => c.name === "kai_session")).toBe(false);
  });

  test("login con contraseña: 10 fallos bloquean la cuenta por 15 minutos sin revelar que existe", async ({ page, run }) => {
    test.setTimeout(120_000);
    const submit = async (pw: string) => {
      await password(page).fill(pw);
      await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/login")), enter(page).click()]);
      // Siempre el mismo error genérico: un correo con cuenta bloqueada no se distingue de uno desconocido.
      await expect(alertOf(page)).toContainText("Correo o contraseña incorrectos.");
    };
    await page.goto("/login");
    await email(page).fill(run.users.lock.email);
    for (let i = 1; i <= 10; i++) await submit(`incorrecta${i}x`);
    const { rows } = await db().query("select locked_until > now() + interval '14 minutes' as locked from auth.users where id=$1", [run.users.lock.id]);
    expect(rows[0].locked).toBe(true);
    // Bloqueada: ni la contraseña correcta inicia sesión.
    await submit(run.password);
    expect((await page.context().cookies()).some((c) => c.name === "kai_session")).toBe(false);
  });

  test("login con código: un código incorrecto muestra los intentos restantes, el correcto inicia sesión", async ({ page, run }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Entrar con un código" }).click();
    await expect(page.getByText("Te enviaremos un código de 4 dígitos a tu correo.")).toBeVisible();
    await email(page).fill(run.users.code.email);
    await page.getByRole("button", { name: "Enviarme código de acceso" }).click();
    await expect(page.getByText("Revisa tu correo")).toBeVisible();
    await expect(page.getByText(run.users.code.email)).toBeVisible();
    const code = await devCode(page);

    const input = page.getByLabel("Código de 4 dígitos");
    await input.fill(wrongCode(code));
    await expect(alertOf(page)).toContainText("Código incorrecto. Te quedan 4 intentos.");
    await expect(input).toHaveValue("");
    await input.fill(wrongCode(wrongCode(code)) === code ? "9999" : wrongCode(wrongCode(code)));
    await expect(alertOf(page)).toContainText("Código incorrecto. Te quedan 3 intentos.");

    await input.fill(code);
    await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1, name: "E2E code" })).toBeVisible();
  });

  test("login con código: el campo de código filtra lo que no son dígitos", async ({ page, run }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Entrar con un código" }).click();
    await email(page).fill(run.users.code.email);
    await page.getByRole("button", { name: "Enviarme código de acceso" }).click();
    const input = page.getByLabel("Código de 4 dígitos");
    await input.pressSequentially("ab1c2");
    await expect(input).toHaveValue("12");
    await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeDisabled();
  });

  test("login con código: reenviar emite un código nuevo; el nuevo funciona", async ({ page, run }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Entrar con un código" }).click();
    await email(page).fill(run.users.code.email);
    await page.getByRole("button", { name: "Enviarme código de acceso" }).click();
    const first = await devCode(page);
    await page.getByRole("button", { name: "Enviarme un código nuevo" }).click();
    await expect(page.getByText("Te enviamos un código nuevo.")).toBeVisible();
    await expect.poll(async () => (await page.locator("b.font-mono").last().textContent())?.trim()).not.toBe(first);
    const second = await devCode(page);
    await page.getByLabel("Código de 4 dígitos").fill(second);
    await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  });

  test("login con código: un correo sin cuenta recibe una respuesta neutral y ningún código (sin enumeración de cuentas)", async ({ page, run }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Entrar con un código" }).click();
    await page.getByRole("button", { name: "Volver a iniciar sesión" }).click();
    await expect(password(page)).toBeVisible();
    await page.getByRole("button", { name: "Entrar con un código" }).click();
    await email(page).fill(`e2e-nobody-${run.runId}@example.test`);
    await page.getByRole("button", { name: "Enviarme código de acceso" }).click();
    await expect(page.getByText("Revisa tu correo")).toBeVisible();
    await expect(page.locator("b.font-mono")).toHaveCount(0);
    const { rows } = await db().query("select count(*)::int as n from auth.login_tokens where email=$1", [`e2e-nobody-${run.runId}@example.test`]);
    expect(rows[0].n).toBe(0);
  });

  test("login con código: el servidor rechaza un formato de correo inválido", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Entrar con un código" }).click();
    await email(page).fill("a@b");
    await page.getByRole("button", { name: "Enviarme código de acceso" }).click();
    await expect(alertOf(page)).toContainText("Escribe un correo válido.");
  });

  test("primer inicio de sesión (last_login_at NULL): contraseña + código de 4 dígitos", async ({ page, run }) => {
    await page.goto("/login");
    await email(page).fill(run.users.first.email);
    await password(page).fill(run.password);
    await enter(page).click();
    await expect(page.getByText("Revisa tu correo")).toBeVisible({ timeout: 30_000 });
    const code = await devCode(page);
    await page.getByLabel("Código de 4 dígitos").fill(wrongCode(code));
    await expect(alertOf(page)).toContainText("Código incorrecto. Te quedan 4 intentos.");
    await page.getByLabel("Código de 4 dígitos").fill(code);
    await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
    const { rows } = await db().query("select last_login_at is not null as ok from auth.users where id=$1", [run.users.first.id]);
    expect(rows[0].ok).toBe(true);
  });

  test("primer inicio de sesión: tras 5 códigos incorrectos el código se bloquea hasta pedir uno nuevo", async ({ page, run }) => {
    // Reset: make "first" a first-time user again (the previous test signed it in).
    await db().query("update auth.users set last_login_at = null where id=$1", [run.users.first.id]);
    await page.goto("/login");
    await email(page).fill(run.users.first.email);
    await password(page).fill(run.password);
    await enter(page).click();
    const code = await devCode(page);
    const input = page.getByLabel("Código de 4 dígitos");
    const wrongs = Array.from({ length: 10 }, (_, i) => String((Number(code) + 11 + i * 7) % 10_000).padStart(4, "0")).filter((c) => c !== code);
    const msgs = ["Te quedan 4 intentos", "Te quedan 3 intentos", "Te quedan 2 intentos", "Te queda 1 intento", "Demasiados intentos. Pide un código nuevo."];
    for (let i = 0; i < 5; i++) {
      await input.fill(wrongs[i]!);
      await expect(alertOf(page)).toContainText(msgs[i]!);
    }
    await expect(input).toBeDisabled();
  });
});
