import { test, expect, devCode, wrongCode, db, alertOf } from "../fixtures";
import type { Page } from "@playwright/test";

const email = (p: Page) => p.getByLabel("Correo", { exact: true });
const enter = (p: Page) => p.getByRole("button", { name: "Entrar", exact: true });

test.describe("Inicio de sesión /login", () => {
  test("@smoke el cambio de idioma ES / EN / PT vuelve a mostrar la pantalla de login", async ({ page }) => {
    await page.goto("/login");
    const es = page.getByRole("button", { name: "ES", exact: true });
    await expect(es).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("heading", { name: /Toma una foto\./ })).toBeVisible();

    await page.getByRole("button", { name: "EN", exact: true }).click();
    await expect(page.getByRole("heading", { name: /Snap a photo\./ })).toBeVisible();
    await expect(page.getByRole("button", { name: "EN", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Email me a code" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", /en/);

    await page.getByRole("button", { name: "PT", exact: true }).click();
    await expect(page.getByRole("heading", { name: /Tire uma foto\./ })).toBeVisible();
    await expect(page.getByText("Entrar com um código", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "ES", exact: true }).click();
    await expect(page.getByRole("heading", { name: /Toma una foto\./ })).toBeVisible();
    const cookie = (await page.context().cookies()).find((c) => c.name === "kai_lang");
    expect(cookie?.value).toBe("es");
  });

  test("el enlace a la política de privacidad del pie de página abre /privacidad", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("link", { name: "Política de privacidad" }).click();
    await expect(page).toHaveURL(/\/privacidad$/);
  });

  test("login: un solo flujo con correo, sin contraseña; las URL antiguas no se rompen", async ({ page }) => {
    for (const path of ["/login", "/login?modo=activar", "/login?modo=recuperar"]) {
      await page.goto(path);
      await expect(email(page)).toBeVisible();
      await expect(page.getByRole("button", { name: "Enviarme un código", exact: true })).toBeVisible();
      await expect(page.locator('input[type="password"]')).toHaveCount(0);
    }
  });

  test("login: un enlace antiguo con p=reset abre Hoy y /crear-clave lleva a Perfil", async ({ page, run }) => {
    await page.goto("/login");
    await email(page).fill(run.users.login.email);
    await page.getByRole("button", { name: "Enviarme un código", exact: true }).click();
    const link = await page.getByRole("link", { name: "Modo desarrollo: entrar ahora" }).getAttribute("href");
    const url = new URL(link!);
    await page.goto(`${url.pathname}${url.search}&p=reset`);
    await page.getByRole("button", { name: "Entrar a K-AI" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "E2E login" })).toBeVisible({ timeout: 30_000 });
    await page.goto("/crear-clave");
    await expect(page).toHaveURL(/\/perfil$/);
  });

  test("login con código: un código incorrecto muestra los intentos restantes, el correcto inicia sesión", async ({ page, run }) => {
    await page.goto("/login");
    await expect(page.getByText("Te enviaremos un código de 4 dígitos a tu correo.")).toBeVisible();
    await email(page).fill(run.users.code.email);
    await page.getByRole("button", { name: "Enviarme un código", exact: true }).click();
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
    await email(page).fill(run.users.code.email);
    await page.getByRole("button", { name: "Enviarme un código", exact: true }).click();
    const input = page.getByLabel("Código de 4 dígitos");
    await input.pressSequentially("ab1c2");
    await expect(input).toHaveValue("12");
    await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeDisabled();
  });

  test("login con código: reenviar emite un código nuevo; el nuevo funciona", async ({ page, run }) => {
    await page.goto("/login");
    await email(page).fill(run.users.code.email);
    await page.getByRole("button", { name: "Enviarme un código", exact: true }).click();
    const first = await devCode(page);
    await page.getByRole("button", { name: "Enviarme un código nuevo" }).click();
    await expect(page.getByText("Te enviamos un código nuevo.")).toBeVisible();
    await expect.poll(async () => (await page.locator("b.font-mono").last().textContent())?.trim()).not.toBe(first);
    const second = await devCode(page);
    await page.getByLabel("Código de 4 dígitos").fill(second);
    await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  });

  test("login con código: un correo sin autorización ve un mensaje claro en el paso del correo, sin código", async ({ page, run }) => {
    await page.goto("/login");
    await email(page).fill(`e2e-nobody-${run.runId}@example.test`);
    await page.getByRole("button", { name: "Enviarme un código", exact: true }).click();
    await expect(alertOf(page)).toContainText("Este correo no tiene acceso. Pide al administrador que lo autorice.");
    await expect(page.getByText("Revisa tu correo")).toHaveCount(0);
    await expect(page.getByLabel("Código de 4 dígitos")).toHaveCount(0);
    await expect(page.locator("b.font-mono")).toHaveCount(0);
    const { rows } = await db().query("select count(*)::int as n from auth.users where email=$1", [`e2e-nobody-${run.runId}@example.test`]);
    expect(rows[0].n).toBe(0);
  });

  test("login con código: el servidor rechaza un formato de correo inválido", async ({ page }) => {
    await page.goto("/login");
    await email(page).fill("a@b");
    await page.getByRole("button", { name: "Enviarme un código", exact: true }).click();
    await expect(alertOf(page)).toContainText("Escribe un correo válido.");
  });

  test("login con código: 10 códigos incorrectos bloquean esa IP, no la cuenta", async ({ page, run }) => {
    const wrongs = (code: string) => Array.from({ length: 10 }, (_, i) => String((Number(code) + 11 + i * 7) % 10_000).padStart(4, "0")).filter((c) => c !== code);
    const input = page.getByLabel("Código de 4 dígitos");
    const msgs = ["Te quedan 4 intentos", "Te quedan 3 intentos", "Te quedan 2 intentos", "Te queda 1 intento"];
    for (const last of ["Demasiados intentos. Pide un código nuevo.", "Demasiados intentos. Espera unos minutos."]) {
      await page.goto("/login");
      await email(page).fill(run.users.lock.email);
      await page.getByRole("button", { name: "Enviarme un código", exact: true }).click();
      const bad = wrongs(await devCode(page));
      for (const [i, msg] of [...msgs, last].entries()) {
        await input.fill(bad[i]!);
        await expect(alertOf(page)).toContainText(msg);
      }
      await expect(input).toBeDisabled();
    }
    // Regla nueva: se bloquea la IP que falla; la cuenta solo con el tope global (40 en 24 h).
    const { rows } = await db().query("select u.locked_until, (select count(*)::int from auth.login_failures f where f.email = u.email) as fails from auth.users u where u.id=$1", [run.users.lock.id]);
    expect(rows[0].locked_until).toBeNull();
    expect(rows[0].fails).toBeGreaterThanOrEqual(10);
    expect((await page.context().cookies()).some((c) => c.name === "kai_session")).toBe(false);
  });
});
