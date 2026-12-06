import { test, expect, db, alertOf } from "../fixtures";
import { createSession, userRow } from "../support/db";
import type { Page } from "@playwright/test";

const userRowOf = (p: Page, email: string) => p.locator("div.p-4").filter({ hasText: email }).filter({ has: p.locator("b") }).first();
const inviteRowOf = (p: Page, note: string) => p.locator("div.flex.items-center.gap-3.p-4").filter({ hasText: note });

test.describe("/admin", () => {
  test.beforeEach(async ({ loginAs, context, browserName }) => {
    await loginAs("admin");
    if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  });

  test("@smoke página de administración: personas, invitaciones, la fila propia no tiene acciones", async ({ page, run }) => {
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Administración" })).toBeVisible();
    await expect(page.getByText(/Personas con acceso \(\d+\)/)).toBeVisible();
    const self = userRowOf(page, "E2E admin");
    await expect(self).toContainText("(tú)");
    await expect(self.getByRole("button")).toHaveCount(0);
    // Administrators can never be deleted from here.
    await expect(page.getByRole("button", { name: `Eliminar ${run.users.admin.email}` })).toHaveCount(0);
  });

  test("crear invitación sin correo; copiar; crear otra", async ({ page, run }) => {
    await page.goto("/admin");
    const send = page.getByRole("checkbox");
    await expect(send).toBeDisabled();
    await expect(page.getByText("Escribe un correo para poder enviarla.")).toBeVisible();
    await page.getByPlaceholder("¿Para quién? (ej. Ana)").fill(`e2e-noemail-${run.runId}`);
    await page.getByRole("button", { name: "Crear invitación" }).click();
    await expect(page.getByText("Invitación creada")).toBeVisible();
    const code = (await page.locator("p.font-mono").textContent())!.trim();
    expect(code).toMatch(/^KAI-/);
    await page.getByRole("button", { name: "Copiar" }).click();
    await expect(page.getByRole("button", { name: "Copiado" })).toBeVisible();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toContain(code);
    expect(clip).toContain(`/login?invite=${code}`);
    await page.getByRole("button", { name: "Crear otra" }).click();
    await expect(page.getByPlaceholder("¿Para quién? (ej. Ana)")).toHaveValue("");
    await expect(inviteRowOf(page, `e2e-noemail-${run.runId}`)).toContainText("Pendiente");
  });

  test("crear invitación con correo (envío activado / desactivado) y correo inválido", async ({ page, run }) => {
    await page.goto("/admin");
    const email = page.getByPlaceholder("Correo (opcional: solo ese correo podrá usarla)");
    await email.fill("no-es-correo");
    await page.getByRole("button", { name: "Crear invitación" }).click();
    await expect(page.getByText("Revisa el correo.")).toBeVisible();

    const to = `e2e-invited-${run.runId}@example.test`;
    await page.getByPlaceholder("¿Para quién? (ej. Ana)").fill(`e2e-withemail-${run.runId}`);
    await email.fill(to);
    await expect(page.getByRole("checkbox")).toBeChecked();
    await expect(page.getByText(`Le llegará un correo a ${to}`, { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Crear invitación" }).click();
    await expect(page.getByText("Invitación creada")).toBeVisible();
    // Local dev has no SMTP: the app says so and the admin shares it manually.
    await expect(page.getByText(new RegExp(`(No se pudo enviar el correo a|Invitación enviada por correo a) ${to.replace(/[.]/g, "\\.")}`))).toBeVisible();
    await page.getByRole("button", { name: "Crear otra" }).click();

    await page.getByPlaceholder("¿Para quién? (ej. Ana)").fill(`e2e-nosend-${run.runId}`);
    await email.fill(`e2e-nosend-${run.runId}@example.test`);
    await page.getByRole("checkbox").uncheck();
    await page.getByRole("button", { name: "Crear invitación" }).click();
    await expect(page.getByText(`No se envió correo: compártela tú. Solo e2e-nosend-${run.runId}@example.test podrá usarla.`)).toBeVisible();
    const { rows } = await db().query("select email from auth.invites where note=$1", [`e2e-nosend-${run.runId}`]);
    expect(rows[0].email).toBe(`e2e-nosend-${run.runId}@example.test`);
  });

  test("reenviar y revocar una invitación", async ({ page, run }) => {
    await page.goto("/admin");
    const note = `e2e-withemail-${run.runId}`;
    const row = inviteRowOf(page, note);
    await expect(row).toContainText("Pendiente");
    const hash0 = (await db().query("select code_hash from auth.invites where note=$1", [note])).rows[0].code_hash;
    await row.getByRole("button", { name: `Reenviar invitación a e2e-invited-${run.runId}@example.test` }).click();
    await expect(row.getByText(/Correo enviado|No se pudo enviar el correo/)).toBeVisible();
    const hash1 = (await db().query("select code_hash from auth.invites where note=$1", [note])).rows[0].code_hash;
    expect(hash1, "resend issues a new code").not.toBe(hash0);
    await row.getByRole("button", { name: "Revocar" }).click();
    await expect(inviteRowOf(page, note)).toContainText("Revocada");
    await expect(inviteRowOf(page, note).getByRole("button")).toHaveCount(0);
    const { rows } = await db().query("select revoked_at is not null r from auth.invites where note=$1", [note]);
    expect(rows[0].r).toBe(true);
  });

  test("bloquear y desbloquear a un usuario (sesiones cortadas, login rechazado)", async ({ page, browser, run }) => {
    const victim = run.users.victim;
    const vToken = await createSession(victim.id, "victim");
    await page.goto("/admin");
    const row = userRowOf(page, victim.email);
    await row.getByRole("button", { name: "Bloquear" }).click();
    await expect(row.getByRole("button", { name: "Desbloquear" })).toBeVisible();
    await expect(row).toContainText("Bloqueado");
    await expect.poll(async () => (await userRow(victim.email))!.status).toBe("blocked");
    const { rows } = await db().query("select count(*)::int n from auth.sessions where user_id=$1", [victim.id]);
    expect(rows[0].n).toBe(0);
    void vToken;

    // The blocked person cannot sign in with the password.
    const ctx = await browser.newContext({ baseURL: page.url().replace(/\/admin$/, "") });
    const p2 = await ctx.newPage();
    await p2.goto("/login");
    await p2.getByLabel("Correo", { exact: true }).fill(victim.email);
    await p2.getByLabel("Contraseña", { exact: true }).fill(run.password);
    await p2.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(alertOf(p2)).toContainText("Correo o contraseña incorrectos.");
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
    await page.getByRole("alertdialog").getByRole("button", { name: "Sí, eliminar" }).click();
    await expect(page.getByRole("button", { name: `Eliminar ${victim.email}` })).toHaveCount(0);
    expect(await userRow(victim.email)).toBeUndefined();
    const { rows } = await db().query("select count(*)::int n from profile.profiles where user_id=$1", [victim.id]);
    expect(rows[0].n).toBe(0);
  });
});
