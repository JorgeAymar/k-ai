import { test, expect, alertOf } from "../fixtures";
import { throwawayUser } from "../support/throwaway";

/** Código de respaldo por persona: el admin lo genera en /admin y la persona entra con su correo + ese código. */
test.describe("Código de acceso de respaldo", () => {
  test("el admin lo genera para una persona autorizada; entra una vez y no se reutiliza", async ({ page, context, browser, run }) => {
    test.setTimeout(180_000);
    await throwawayUser(run.runId, "bc-admin", { role: "admin" }, context);
    const person = await throwawayUser(run.runId, "bc-person", { lastLogin: false, consent: false, profile: false });

    await page.goto("/admin");
    const row = page.locator("div.card", { hasText: person.email }).first();
    await row.getByRole("button", { name: "Generar código de acceso" }).click();
    const card = row.getByTestId("backup-code-card");
    await expect(card).toContainText(person.email);
    await expect(card).toContainText("Sirve una sola vez, vence en 15 minutos y solo para este correo.");
    await expect(card.getByRole("button", { name: "Copiar" })).toBeVisible();
    const code = (await card.getByTestId("backup-code").textContent())!.trim();
    expect(code).toMatch(/^\d{4}$/);

    const origin = new URL(page.url()).origin;
    const signIn = async (c: string) => {
      const ctx = await browser.newContext({ baseURL: origin });
      const p = await ctx.newPage();
      await p.goto("/login");
      await p.getByLabel("Correo", { exact: true }).fill(person.email);
      await p.getByRole("button", { name: "Ya tengo un código" }).click();
      await p.getByLabel("Código de 4 dígitos").fill(c);
      return { ctx, p };
    };

    const first = await signIn(code);
    await expect(first.p).toHaveURL(/\/bienvenida$/, { timeout: 30_000 });
    await first.ctx.close();

    // Un solo uso: el mismo código ya no abre sesión.
    const second = await signIn(code);
    await expect(alertOf(second.p)).toBeVisible({ timeout: 30_000 });
    await expect(second.p).not.toHaveURL(/\/bienvenida/);
    await second.ctx.close();
  });
});
