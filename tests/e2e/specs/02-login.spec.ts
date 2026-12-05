import { test, expect, devCode, wrongCode, db, alertOf } from "../fixtures";
import type { Page } from "@playwright/test";

const email = (p: Page) => p.getByLabel("Correo", { exact: true });
const password = (p: Page) => p.getByLabel("Contraseña", { exact: true });
const enter = (p: Page) => p.getByRole("button", { name: "Entrar", exact: true });

test.describe("Login /login", () => {
  test("@smoke language switch ES / EN / PT re-renders the login screen", async ({ page }) => {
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

  test("privacy policy link in the footer opens /privacidad", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("link", { name: "Política de privacidad" }).click();
    await expect(page).toHaveURL(/\/privacidad$/);
  });

  test("password login: valid credentials open Hoy", async ({ page, run }) => {
    await page.goto("/login");
    await email(page).fill(run.users.login.email);
    await password(page).fill(run.password);
    await enter(page).click();
    await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1, name: "E2E login" })).toBeVisible();
    const { rows } = await db().query("select failed_logins from auth.users where id=$1", [run.users.login.id]);
    expect(rows[0].failed_logins).toBe(0);
  });

  test("password login: show / hide password toggle", async ({ page }) => {
    await page.goto("/login");
    await password(page).fill("secreto123");
    await expect(password(page)).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Mostrar contraseña" }).click();
    await expect(password(page)).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Ocultar contraseña" }).click();
    await expect(password(page)).toHaveAttribute("type", "password");
  });

  test("password login: wrong password shows a generic error and counts the failure", async ({ page, run }) => {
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

  test("password login: unknown account gets the same generic error", async ({ page, run }) => {
    await page.goto("/login");
    await email(page).fill(`e2e-nobody-${run.runId}@example.test`);
    await password(page).fill("cualquiera123");
    await enter(page).click();
    await expect(alertOf(page)).toContainText("Correo o contraseña incorrectos.");
  });

  test("password login: empty fields are blocked by the browser (required)", async ({ page }) => {
    await page.goto("/login");
    await enter(page).click();
    await expect(page).toHaveURL(/\/login$/);
    expect(await email(page).evaluate((e: HTMLInputElement) => e.validity.valueMissing)).toBe(true);
    await email(page).fill("alguien@example.test");
    await enter(page).click();
    expect(await password(page).evaluate((e: HTMLInputElement) => e.validity.valueMissing)).toBe(true);
    await expect(alertOf(page)).toHaveCount(0);
  });

  test("password login: malformed e-mail is rejected (browser + server)", async ({ page }) => {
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

  test("password login: 10 failures lock the account for 15 minutes", async ({ page, run }) => {
    test.setTimeout(120_000);
    await page.goto("/login");
    await email(page).fill(run.users.lock.email);
    for (let i = 1; i <= 10; i++) {
      await password(page).fill(`incorrecta${i}x`);
      await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/login")), enter(page).click()]);
      if (i < 10) await expect(alertOf(page)).toContainText("Correo o contraseña incorrectos.");
    }
    await expect(alertOf(page)).toContainText("Cuenta bloqueada temporalmente. Intenta en 15 minutos.");
    const { rows } = await db().query("select locked_until > now() + interval '14 minutes' as locked from auth.users where id=$1", [run.users.lock.id]);
    expect(rows[0].locked).toBe(true);
  });

  test("code login: wrong code shows remaining attempts, correct code signs in", async ({ page, run }) => {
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

  test("code login: non-digits are filtered from the code field", async ({ page, run }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Entrar con un código" }).click();
    await email(page).fill(run.users.code.email);
    await page.getByRole("button", { name: "Enviarme código de acceso" }).click();
    const input = page.getByLabel("Código de 4 dígitos");
    await input.pressSequentially("ab1c2");
    await expect(input).toHaveValue("12");
    await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeDisabled();
  });

  test("code login: resend issues a new code; the new one works", async ({ page, run }) => {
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

  test("code login: an e-mail without account gets a neutral answer and no code (no account enumeration)", async ({ page, run }) => {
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

  test("code login: invalid e-mail format is refused by the server", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Entrar con un código" }).click();
    await email(page).fill("a@b");
    await page.getByRole("button", { name: "Enviarme código de acceso" }).click();
    await expect(alertOf(page)).toContainText("Escribe un correo válido.");
  });

  test("first login (last_login_at NULL): password + 4-digit code", async ({ page, run }) => {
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

  test("first login: after 5 wrong codes the code is locked until a new one is requested", async ({ page, run }) => {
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
