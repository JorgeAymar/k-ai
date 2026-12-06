import { randomBytes } from "node:crypto";
import { test, expect, db, alertOf } from "../fixtures";
import { createSession } from "../support/db";
import type { Page } from "@playwright/test";

const rule = (p: Page, name: string) => p.getByRole("listitem").filter({ hasText: name });
const ruleOk = async (p: Page, name: string, ok: boolean) =>
  expect(rule(p, name)).toHaveClass(ok ? /text-success/ : /text-ink-muted/);

test.describe("/crear-clave (cambiar contraseña)", () => {
  test("reglas en vivo, no coinciden, misma contraseña, el éxito cierra las otras sesiones, la contraseña nueva funciona", async ({ page, context, loginAs, run }) => {
    const me = await loginAs("pw");
    await createSession(me.id, "other-device");
    await page.goto("/crear-clave");
    await expect(page.getByRole("heading", { name: "Cambia tu contraseña" })).toBeVisible();
    const pw = page.getByLabel("Contraseña nueva", { exact: true });
    const confirm = page.getByLabel("Confirma la contraseña", { exact: true });
    const save = page.getByRole("button", { name: "Guardar contraseña" });

    await pw.fill("abc1");
    await ruleOk(page, "Al menos 8 caracteres", false); await ruleOk(page, "Letras y números", true);
    await pw.fill("abcdefgh");
    await ruleOk(page, "Al menos 8 caracteres", true); await ruleOk(page, "Letras y números", false);
    const local = run.users.pw.email.split("@")[0]!;
    await pw.fill(`${local}9`);
    await ruleOk(page, "No incluir tu correo", false);
    await pw.fill("x".repeat(140));
    expect((await pw.inputValue()).length).toBe(128);
    await expect(save).toBeDisabled();

    const fresh = `Nueva${randomBytes(6).toString("hex")}9`;
    await pw.fill(fresh);
    await confirm.fill(fresh + "x");
    await expect(page.getByText("Las contraseñas coinciden")).toHaveCount(0);
    await expect(save).toBeDisabled();

    // Same as the current password -> server error.
    await pw.fill(run.password); await confirm.fill(run.password);
    await expect(page.getByText("Las contraseñas coinciden")).toBeVisible();
    await save.click();
    await expect(alertOf(page)).toContainText("La contraseña nueva debe ser distinta de la actual.");

    await pw.fill(fresh); await confirm.fill(fresh);
    await save.click();
    await expect(page).toHaveURL(/localhost:\d+\/$/, { timeout: 30_000 });
    const { rows } = await db().query("select count(*)::int n from auth.sessions where user_id=$1", [me.id]);
    expect(rows[0].n, "other sessions are closed").toBe(1);

    await context.clearCookies();
    await page.goto("/login");
    await page.getByLabel("Correo", { exact: true }).fill(run.users.pw.email);
    await page.getByLabel("Contraseña", { exact: true }).fill(run.password);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(alertOf(page)).toContainText("Correo o contraseña incorrectos.");
    await page.getByLabel("Contraseña", { exact: true }).fill(fresh);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page).toHaveURL(/localhost:\d+\/$/, { timeout: 30_000 });
  });

  test("cerrar sesión desde /crear-clave", async ({ page, loginAs }) => {
    await loginAs("pw");
    await page.goto("/crear-clave");
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
});
