import { test, expect } from "../fixtures";

test.describe("Páginas públicas y control de acceso", () => {
  test("/privacidad muestra la política de privacidad sin sesión", async ({ page }) => {
    await page.goto("/privacidad");
    await expect(page).toHaveURL(/\/privacidad$/);
    await expect(page.getByRole("heading", { name: "Política de privacidad" }).first()).toBeVisible();
    await expect(page.getByText("Qué guardamos")).toBeVisible();
  });

  test("/baja sin token muestra el mensaje de enlace inválido", async ({ page }) => {
    await page.goto("/baja");
    await expect(page.getByRole("heading", { name: "El enlace no es válido o venció" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Darme de baja" })).toHaveCount(0);
  });

  test("/baja con un token falsificado pide confirmar y luego lo rechaza", async ({ page }) => {
    await page.goto("/baja?t=token-falso-e2e");
    await expect(page.getByRole("heading", { name: "¿Dejar de recibir el correo diario?" })).toBeVisible();
    await page.getByRole("button", { name: "Darme de baja" }).click();
    await expect(page).toHaveURL(/estado=invalido/);
    await expect(page.getByRole("heading", { name: "El enlace no es válido o venció" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ir a K-AI" })).toBeVisible();
  });

  test("la página /offline se muestra con un enlace para reintentar", async ({ page }) => {
    await page.goto("/offline");
    await expect(page.getByRole("heading", { name: "Sin conexión" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Reintentar" })).toHaveAttribute("href", "/");
  });

  test("una ruta desconocida muestra la página 404 localizada", async ({ page, allowConsole, loginAs }) => {
    allowConsole(/status of 404/);
    await loginAs("user");
    const res = await page.goto("/esta-ruta-no-existe-e2e");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "No encontramos esta página" })).toBeVisible();
    await expect(page.getByText("Error 404")).toBeVisible();
    await page.getByRole("link", { name: "Volver a Hoy" }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("/comida con un id desconocido muestra 404", async ({ page, allowConsole, loginAs }) => {
    allowConsole(/status of 404/);
    await loginAs("user");
    // La pantalla de carga de (app) hace streaming: el estado HTTP ya salió como 200 cuando se lanza notFound(); se comprueba la pantalla 404.
    await page.goto("/comida/00000000-0000-4000-8000-000000000000");
    await expect(page.getByRole("heading", { name: "No encontramos esta página" })).toBeVisible();
  });

  for (const path of ["/", "/diario", "/progreso", "/perfil", "/perfil/privacidad", "/escanear", "/revisar", "/admin", "/bienvenida", "/crear-clave", "/comida/00000000-0000-4000-8000-000000000000"]) {
    test(`la ruta protegida ${path} sin sesión redirige a /login`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole("heading", { name: /Toma una foto/ })).toBeVisible();
    });
  }

  for (const [method, path] of [["GET", "/api/foods?q=arroz"], ["GET", "/api/export"], ["GET", "/api/budget?date=2026-01-01"], ["GET", "/api/avatar"],
    ["GET", "/api/photo?key=x"], ["POST", "/api/describe"], ["POST", "/api/analyze"]] as const) {
    test(`${method} ${path} sin sesión devuelve 401`, async ({ request }) => {
      const res = method === "GET" ? await request.get(path) : await request.post(path, { data: {} });
      expect(res.status()).toBe(401);
      expect(await res.json()).toEqual({ error: "unauthorized" });
    });
  }

  test("una cookie de sesión inválida se trata como sesión cerrada", async ({ page, context }) => {
    await context.addCookies([{ name: "kai_session", value: "forged-token", domain: "localhost", path: "/" }]);
    await page.goto("/perfil");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("un usuario normal no puede abrir /admin (se redirige a Hoy)", async ({ page, loginAs }) => {
    await loginAs("user");
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: "Administración" })).toHaveCount(0);
  });

  test("un usuario normal no puede llamar a las acciones de administrador (sin fila de administración en Perfil)", async ({ page, loginAs }) => {
    await loginAs("user");
    await page.goto("/perfil");
    await expect(page.getByRole("heading", { name: "Perfil" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Administración/ })).toHaveCount(0);
    await expect(page.getByText("Administrador", { exact: true })).toHaveCount(0);
  });
});
