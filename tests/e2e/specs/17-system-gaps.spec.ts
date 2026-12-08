import { test, expect, devCode, db } from "../fixtures";
import { throwawayUser } from "../support/throwaway";

/**
 * Huecos del plan que no tenían prueba: política nueva (E2E-015), enlace de un solo uso (E2E-002),
 * actividad del administrador y CSV (E2E-052, CAM-36) y su bloqueo a usuarios normales (E2E-047),
 * y las tareas programadas sin secreto (E2E-057).
 */
test.describe("Política de privacidad nueva (E2E-015)", () => {
  test("con una versión vieja aceptada se pide aceptar la nueva; aceptar lleva a Hoy y guarda la versión vigente", async ({ page, context, run }) => {
    const u = await throwawayUser(run.runId, "policy", {}, context);
    await db().query("update auth.users set consent_version = 'v0-vieja' where id = $1", [u.id]);
    await page.goto("/");
    await expect(page).toHaveURL(/\/consentimiento$/);
    await expect(page.getByRole("heading", { name: "Actualizamos la política de privacidad" })).toBeVisible();
    await expect(page.getByRole("link", { name: /política/i }).first()).toHaveAttribute("href", "/privacidad");
    await page.getByRole("button", { name: "Acepto y continúo" }).click();
    await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
    const { rows } = await db().query("select consent_version from auth.users where id=$1", [u.id]);
    expect(rows[0].consent_version).not.toBe("v0-vieja");
    await page.goto("/consentimiento");
    await expect(page).toHaveURL(/\/$/); // ya al día
  });

  test("'No acepto' cierra la sesión y no cambia la versión aceptada", async ({ page, context, run }) => {
    const u = await throwawayUser(run.runId, "policy-no", {}, context);
    await db().query("update auth.users set consent_version = 'v0-vieja' where id = $1", [u.id]);
    await page.goto("/consentimiento");
    await page.getByRole("button", { name: "No acepto, cerrar sesión" }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
    expect((await db().query("select consent_version v from auth.users where id=$1", [u.id])).rows[0].v).toBe("v0-vieja");
    expect((await db().query("select count(*)::int n from auth.sessions where user_id=$1", [u.id])).rows[0].n).toBe(0);
  });
});

test.describe("Enlace de acceso de un solo uso (E2E-002)", () => {
  test("el enlace del correo inicia sesión una vez; el segundo uso dice que venció", async ({ page, browser, run }) => {
    const u = await throwawayUser(run.runId, "link", {});
    await page.goto("/login");
    await page.getByLabel("Correo", { exact: true }).fill(u.email);
    await page.getByRole("button", { name: "Enviarme un código", exact: true }).click();
    await devCode(page); // espera el paso del código en modo desarrollo
    const link = await page.getByRole("link", { name: "Modo desarrollo: entrar ahora" }).getAttribute("href");
    expect(link).toBeTruthy();
    const url = new URL(link!);
    await page.goto(`${url.pathname}${url.search}`);
    await page.getByRole("button", { name: "Entrar a K-AI" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30_000 });
    await expect(page).not.toHaveURL(/\/login/);

    const ctx = await browser.newContext({ baseURL: page.url().replace(/\/[^/]*$/, "/") });
    const p2 = await ctx.newPage();
    await p2.goto(`${url.pathname}${url.search}`);
    const again = p2.getByRole("button", { name: "Entrar a K-AI" });
    const expired = p2.getByText("El enlace venció o ya se usó. Pide un código nuevo.");
    await expect(again.or(expired)).toBeVisible();
    if (await again.isVisible()) await again.click();
    await expect(expired).toBeVisible();
    await ctx.close();
  });
});

test.describe("Actividad (admin) y CSV", () => {
  test("filtros, parámetros manipulados y página 10000 dan una respuesta controlada; el CSV se descarga", async ({ page, loginAs, context }) => {
    await loginAs("admin");
    await page.goto("/admin/actividad");
    await expect(page.getByRole("heading", { name: "Actividad" })).toBeVisible();
    await page.getByText("Filtrar", { exact: true }).first().click();
    const group = page.getByLabel("Tipo", { exact: true });
    const outcome = page.getByLabel("Resultado", { exact: true });
    await outcome.selectOption({ index: 1 });
    await page.getByRole("button", { name: "Filtrar", exact: true }).click();
    await expect(page).toHaveURL(/outcome=/);
    await expect(group).toBeVisible();
    // Valores manipulados en la URL se ignoran; páginas absurdas se acotan; la petición se recorta a 64 caracteres.
    for (const q of ["?group=zzz&outcome=nope&user=no-uuid", "?page=0", "?page=-5", "?page=abc", "?page=99999999", `?q=${"a".repeat(200)}`, "?q=%3Cscript%3E"]) {
      const res = await page.goto(`/admin/actividad${q}`);
      expect(res?.status(), q).toBeLessThan(500);
      await expect(page.getByRole("heading", { name: "Actividad" }), q).toBeVisible();
    }
    // Página 10000 sin datos: estado vacío, sin error.
    await page.goto("/admin/actividad?page=10000");
    await expect(page.getByRole("heading", { name: "Actividad" })).toBeVisible();
    const csv = await context.request.get("/api/admin/activity?outcome=ok&group=zzz");
    expect(csv.status()).toBe(200);
    expect(csv.headers()["content-type"]).toContain("text/csv");
    expect(csv.headers()["content-disposition"]).toContain("k-ai-activity-");
  });

  test("un usuario normal recibe 404 en el CSV y es redirigido desde /admin/actividad", async ({ page, loginAs, context }) => {
    await loginAs("user");
    expect((await context.request.get("/api/admin/activity")).status()).toBe(404);
    await page.goto("/admin/actividad");
    await expect(page).not.toHaveURL(/\/admin/);
  });

  test("sin sesión el CSV no se entrega", async ({ request }) => {
    const r = await request.get("/api/admin/activity", { maxRedirects: 0 });
    expect([401, 404, 307, 302]).toContain(r.status());
  });
});

test.describe("Tareas programadas sin secreto (E2E-057, parte negativa)", () => {
  for (const path of ["/api/cron/push", "/api/cron/daily-digest", "/api/cron/photo-retention"]) {
    test(`POST ${path} sin credenciales o con un secreto falso devuelve 401`, async ({ request }) => {
      expect((await request.post(path)).status()).toBe(401);
      expect((await request.post(path, { headers: { authorization: "Bearer no-es-el-secreto" } })).status()).toBe(401);
      expect((await request.post(path, { headers: { authorization: "Basic abc" } })).status()).toBe(401);
    });
  }
});
