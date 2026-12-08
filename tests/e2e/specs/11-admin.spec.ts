import { test, expect, db, alertOf } from "../fixtures";
import { createSession, userRow } from "../support/db";
import type { Page } from "@playwright/test";

const userRowOf = (p: Page, email: string) => p.locator("div.p-4").filter({ hasText: email }).filter({ has: p.locator("b") }).first();

test.describe("/admin", () => {
  test.beforeEach(async ({ loginAs, context, browserName }) => {
    await loginAs("admin");
    if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  });

  test("@smoke página de administración: personas autorizadas, la fila propia no tiene acciones", async ({ page, run }) => {
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Administración" })).toBeVisible();
    await expect(page.getByText(/Personas autorizadas \(\d+\)/)).toBeVisible();
    const self = userRowOf(page, "E2E admin");
    await expect(self).toContainText("(tú)");
    await expect(self.getByRole("button")).toHaveCount(0);
    // Administrators can never be deleted from here.
    await expect(page.getByRole("button", { name: `Eliminar ${run.users.admin.email}` })).toHaveCount(0);
  });

  test("autorizar a una persona: fila activa, sin consentimiento, en la lista", async ({ page, run }) => {
    await page.goto("/admin");
    const to = `E2E-Auth-${run.runId}@Example.test`; // se normaliza a minúsculas
    await page.getByLabel("Correo", { exact: true }).fill(to);
    await page.getByLabel("Nombre (opcional)").fill(`e2e-persona-${run.runId}`);
    await page.getByRole("button", { name: "Autorizar", exact: true }).click();
    const lower = to.toLowerCase();
    await expect(page.getByText(`${lower} ya puede entrar.`)).toBeVisible();
    const u = await userRow(lower);
    expect(u).toMatchObject({ status: "active", role: "user", consent_at: null, name: `e2e-persona-${run.runId}` });
    await page.getByRole("button", { name: "Autorizar a otra persona" }).click();
    await expect(page.getByLabel("Correo", { exact: true })).toHaveValue("");
    await expect(userRowOf(page, lower)).toContainText("Aún no entra");
  });

  test("autorizar, correo inválido y correo repetido", async ({ page, run }) => {
    await page.goto("/admin");
    const email = page.getByLabel("Correo", { exact: true });
    await email.fill("no-es-correo");
    await page.getByRole("button", { name: "Autorizar", exact: true }).click();
    await expect(page.getByText("Revisa el correo.")).toBeVisible();

    const to = `e2e-notified-${run.runId}@example.test`;
    await email.fill(to);
    await page.getByRole("button", { name: "Autorizar", exact: true }).click();
    await expect(page.getByText(`${to} ya puede entrar.`)).toBeVisible();
    await page.getByRole("button", { name: "Autorizar a otra persona" }).click();

    await email.fill(to);
    await page.getByRole("button", { name: "Autorizar", exact: true }).click();
    await expect(page.getByText("Ese correo ya está autorizado.")).toBeVisible();
  });

  test("bloquear y desbloquear a un usuario (sesiones cortadas, login rechazado)", async ({ page, browser, run }) => {
    const victim = run.users.victim;
    const vToken = await createSession(victim.id, "victim");
    await page.goto("/admin");
    const row = userRowOf(page, victim.email);
    await row.getByRole("button", { name: "Bloquear" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Bloquear" }).click();
    await expect(row.getByRole("button", { name: "Desbloquear" })).toBeVisible();
    await expect(row).toContainText("Bloqueado");
    await expect.poll(async () => (await userRow(victim.email))!.status).toBe("blocked");
    const { rows } = await db().query("select count(*)::int n from auth.sessions where user_id=$1", [victim.id]);
    expect(rows[0].n).toBe(0);
    void vToken;

    // The blocked person sees the deactivated-account message and gets no code.
    const ctx = await browser.newContext({ baseURL: page.url().replace(/\/admin$/, "") });
    const p2 = await ctx.newPage();
    await p2.goto("/login");
    await p2.getByLabel("Correo", { exact: true }).fill(victim.email);
    await p2.getByRole("button", { name: "Enviarme un código", exact: true }).click();
    await expect(p2.locator("p[role=alert]")).toContainText("Esta cuenta está desactivada. Contacta al administrador.");
    await expect(p2.getByText("Revisa tu correo")).toHaveCount(0);
    await expect(p2.locator("b.font-mono")).toHaveCount(0);
    await ctx.close();

    await row.getByRole("button", { name: "Desbloquear" }).click();
    await expect(row.getByRole("button", { name: "Bloquear" })).toBeVisible();
    await expect.poll(async () => (await userRow(victim.email))!.status).toBe("active");
  });

  test("eliminar a un usuario: confirmación, cancelar y luego eliminar con todos sus datos", async ({ page, run }) => {
    const victim = run.users.victim;
    await page.goto("/admin");
    const del = page.getByRole("button", { name: `Eliminar ${victim.email}` });
    await del.click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText(`¿Eliminar la cuenta de ${victim.email}?`);
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialog).toHaveCount(0);
    await del.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar cuenta" }).click();
    await expect(page.getByRole("button", { name: `Eliminar ${victim.email}` })).toHaveCount(0);
    expect(await userRow(victim.email)).toBeUndefined();
    const { rows } = await db().query("select count(*)::int n from profile.profiles where user_id=$1", [victim.id]);
    expect(rows[0].n).toBe(0);
  });
});
