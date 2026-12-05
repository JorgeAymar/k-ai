import { test, expect } from "../fixtures";

test.describe("Public pages and access control", () => {
  test("/privacidad shows the privacy policy without a session", async ({ page }) => {
    await page.goto("/privacidad");
    await expect(page).toHaveURL(/\/privacidad$/);
    await expect(page.getByRole("heading", { name: "Política de privacidad" }).first()).toBeVisible();
    await expect(page.getByText("Qué guardamos")).toBeVisible();
  });

  test("/baja without token shows the invalid-link message", async ({ page }) => {
    await page.goto("/baja");
    await expect(page.getByRole("heading", { name: "El enlace no es válido o venció" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Darme de baja" })).toHaveCount(0);
  });

  test("/baja with a forged token asks to confirm and then rejects it", async ({ page }) => {
    await page.goto("/baja?t=token-falso-e2e");
    await expect(page.getByRole("heading", { name: "¿Dejar de recibir el correo diario?" })).toBeVisible();
    await page.getByRole("button", { name: "Darme de baja" }).click();
    await expect(page).toHaveURL(/estado=invalido/);
    await expect(page.getByRole("heading", { name: "El enlace no es válido o venció" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ir a K-AI" })).toBeVisible();
  });

  test("/offline page renders with a retry link", async ({ page }) => {
    await page.goto("/offline");
    await expect(page.getByRole("heading", { name: "Sin conexión" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Reintentar" })).toHaveAttribute("href", "/");
  });

  test("unknown route shows the localized 404 page", async ({ page, allowConsole, loginAs }) => {
    allowConsole(/status of 404/);
    await loginAs("user");
    const res = await page.goto("/esta-ruta-no-existe-e2e");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "No encontramos esta página" })).toBeVisible();
    await expect(page.getByText("Error 404")).toBeVisible();
    await page.getByRole("link", { name: "Volver a Hoy" }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("/comida with an unknown id shows 404", async ({ page, allowConsole, loginAs }) => {
    allowConsole(/status of 404/);
    await loginAs("user");
    const res = await page.goto("/comida/00000000-0000-4000-8000-000000000000");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "No encontramos esta página" })).toBeVisible();
  });

  for (const path of ["/", "/diario", "/progreso", "/perfil", "/perfil/privacidad", "/escanear", "/revisar", "/admin", "/bienvenida", "/crear-clave", "/comida/00000000-0000-4000-8000-000000000000"]) {
    test(`protected route ${path} without session redirects to /login`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole("heading", { name: /Saca una foto/ })).toBeVisible();
    });
  }

  for (const [method, path] of [["GET", "/api/foods?q=arroz"], ["GET", "/api/export"], ["GET", "/api/budget?date=2026-01-01"], ["GET", "/api/avatar"],
    ["GET", "/api/photo?key=x"], ["POST", "/api/describe"], ["POST", "/api/analyze"]] as const) {
    test(`${method} ${path} without session returns 401`, async ({ request }) => {
      const res = method === "GET" ? await request.get(path) : await request.post(path, { data: {} });
      expect(res.status()).toBe(401);
      expect(await res.json()).toEqual({ error: "unauthorized" });
    });
  }

  test("an invalid session cookie is treated as signed out", async ({ page, context }) => {
    await context.addCookies([{ name: "kai_session", value: "forged-token", domain: "localhost", path: "/" }]);
    await page.goto("/perfil");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("a normal user cannot open /admin (redirected to Hoy)", async ({ page, loginAs }) => {
    await loginAs("user");
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: "Administración" })).toHaveCount(0);
  });

  test("a normal user cannot call admin server actions (no admin row in Perfil)", async ({ page, loginAs }) => {
    await loginAs("user");
    await page.goto("/perfil");
    await expect(page.getByRole("heading", { name: "Perfil" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Administración/ })).toHaveCount(0);
    await expect(page.getByText("Administrador", { exact: true })).toHaveCount(0);
  });
});
