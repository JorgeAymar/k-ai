import { resolve } from "node:path";
import { writeFileSync } from "node:fs";
import { test, expect, db } from "../fixtures";
import { userRow } from "../support/db";

const AVATAR = resolve(__dirname, "../fixtures/avatar.generated.jpg");

test.describe("Perfil", () => {
  test("@smoke resumen del perfil, metas y enlaces", async ({ page, loginAs, run }) => {
    await loginAs("prof");
    await page.goto("/perfil");
    await expect(page.getByRole("heading", { name: "Perfil" })).toBeVisible();
    await expect(page.getByText(run.users.prof.email)).toBeVisible();
    await expect(page.getByText("kcal/día")).toBeVisible();
    // Current target and goal (another test may have changed the goal through the wizard).
    const t = await db().query("select kcal from profile.targets where user_id=$1 order by from_date desc, id desc limit 1", [run.users.prof.id]);
    const g = await db().query("select goal from profile.profiles where user_id=$1", [run.users.prof.id]);
    const goals: Record<string, string> = { lose: "Bajar de peso", maintain: "Mantenerme", gain: "Ganar músculo" };
    await expect(page.locator("section.card").nth(1)).toContainText(new Intl.NumberFormat("es-CL", { useGrouping: "always" } as unknown as Intl.NumberFormatOptions).format(t.rows[0].kcal));
    await expect(page.locator("section.card").nth(1)).toContainText(goals[g.rows[0].goal]!);
    await expect(page.getByText("K-AI no es consejo médico.", { exact: false })).toBeVisible();

    await expect(page.getByRole("link", { name: /Contraseña/ })).toHaveCount(0);
    await page.getByRole("link", { name: /Privacidad y datos/ }).click();
    await expect(page).toHaveURL(/\/perfil\/privacidad$/);
    await page.getByRole("link", { name: "Atrás" }).click();
    await expect(page).toHaveURL(/\/perfil$/);
  });

  test("editar nombre: vacío no se permite, el nombre nuevo se guarda", async ({ page, loginAs, run }) => {
    await loginAs("prof");
    await page.goto("/perfil");
    await page.getByRole("button", { name: "E2E prof" }).click();
    const input = page.getByPlaceholder("Tu nombre");
    const ok = page.getByRole("button", { name: "Guardar", exact: true });
    await input.fill("   ");
    await expect(ok).toBeDisabled();
    await input.fill("x".repeat(50));
    expect((await input.inputValue()).length).toBe(40);
    await input.fill("Perfil Editado");
    await ok.click();
    await expect(page.getByRole("button", { name: "Perfil Editado" })).toBeVisible();
    expect((await userRow(run.users.prof.email))!.name).toBe("Perfil Editado");
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Perfil Editado" })).toBeVisible();
  });

  test("avatar: subir, menú (cancelar), quitar, archivo inválido", async ({ page, loginAs, run }, testInfo) => {
    await loginAs("prof");
    await page.goto("/perfil");
    const btn = page.getByRole("button", { name: "Cambiar foto de perfil" });
    const chooser = page.waitForEvent("filechooser");
    await btn.click();
    await (await chooser).setFiles(AVATAR);
    await expect(page.getByRole("img", { name: "Tu foto de perfil" })).toBeVisible();
    await expect.poll(async () => (await userRow(run.users.prof.email))!.avatar_updated_at, { timeout: 30_000 }).not.toBeNull();
    await page.reload();
    const img = page.getByRole("img", { name: "Tu foto de perfil" });
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);

    await page.getByRole("button", { name: "Cambiar foto de perfil" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.getByRole("menuitem", { name: "Cancelar" }).click();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await page.getByRole("button", { name: "Cambiar foto de perfil" }).click();
    await page.getByRole("menuitem", { name: "Quitar foto" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Quitar foto" }).click();
    await expect(page.getByRole("img", { name: "Tu foto de perfil" })).toHaveCount(0);
    await expect.poll(async () => (await userRow(run.users.prof.email))!.avatar_updated_at).toBeNull();

    const txt = testInfo.outputPath("not-an-image.txt");
    writeFileSync(txt, "hola");
    await page.locator('input[type="file"]').setInputFiles(txt);
    await expect(page.getByRole("alert").filter({ hasText: "Elige una imagen (máx. 5 MB)." })).toBeVisible();
  });

  test("el selector de idioma ES / EN / PT cambia toda la app y se guarda", async ({ page, loginAs, run }) => {
    await loginAs("prof");
    await page.goto("/perfil");
    const group = page.getByRole("radiogroup", { name: "Idioma" });
    await expect(group.getByRole("radio", { name: "es" })).toHaveAttribute("aria-checked", "true");
    await group.getByRole("radio", { name: "en" }).click();
    await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    expect((await userRow(run.users.prof.email))!.locale).toBe("en");
    await page.getByRole("radiogroup").getByRole("radio", { name: "pt" }).click();
    await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
    await page.getByRole("radiogroup").getByRole("radio", { name: "es" }).click();
    await expect(page.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
    expect((await userRow(run.users.prof.email))!.locale).toBe("es");
  });

  test("el interruptor del correo diario cambia y se conserva", async ({ page, loginAs, run }) => {
    await loginAs("prof");
    await page.goto("/perfil");
    const sw = page.getByRole("switch", { name: "Correo diario" });
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await expect.poll(async () => (await userRow(run.users.prof.email))!.daily_email).toBe(false);
    await page.reload();
    await expect(page.getByRole("switch", { name: "Correo diario" })).toHaveAttribute("aria-checked", "false");
    await page.getByRole("switch", { name: "Correo diario" }).click();
    await expect.poll(async () => (await userRow(run.users.prof.email))!.daily_email).toBe(true);
    // Normal users do not get the admin test button.
    await expect(page.getByRole("button", { name: "Enviar prueba" })).toHaveCount(0);
  });

  test("'Objetivo y datos' vuelve a abrir el asistente con los datos actuales; cancelar y guardar", async ({ page, loginAs, run }) => {
    await loginAs("prof");
    await page.goto("/perfil");
    await page.getByRole("link", { name: /Objetivo y datos/ }).click();
    await expect(page).toHaveURL(/\/bienvenida$/);
    // No consent step (already accepted); data is pre-filled.
    await expect(page.getByRole("heading", { name: "¿Cuál es tu sexo biológico?" })).toBeVisible();
    await page.getByRole("link", { name: "Cancelar" }).click();
    await expect(page).toHaveURL(/\/perfil$/);
    await page.getByRole("link", { name: /Objetivo y datos/ }).click();
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.getByLabel("Altura (cm)")).toHaveValue("165");
    await expect(page.getByLabel("Peso actual (kg)")).toHaveValue("68");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("button", { name: "Mantenerme" }).click();
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page).toHaveURL(/localhost:\d+\/$/, { timeout: 30_000 });
    const { rows } = await db().query("select goal from profile.profiles where user_id=$1", [run.users.prof.id]);
    expect(rows[0].goal).toBe("maintain");
  });

  test("el administrador ve la insignia, la fila de administración y el botón de prueba del correo diario", async ({ page, loginAs }) => {
    await loginAs("admin");
    await page.goto("/perfil");
    await expect(page.getByText("Administrador", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Enviar prueba" }).click();
    await expect(page.getByText(/No se envió|Enviado|No se pudo enviar|No pudimos enviarlo/)).toBeVisible({ timeout: 60_000 });
    await page.getByRole("link", { name: /Administración/ }).click();
    await expect(page).toHaveURL(/\/admin$/);
  });

  test("cerrar sesión termina la sesión", async ({ page, loginAs, run }) => {
    await loginAs("prof");
    await page.goto("/perfil");
    const before = (await db().query("select count(*)::int n from auth.sessions where user_id=$1", [run.users.prof.id])).rows[0].n;
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page).toHaveURL(/\/login$/);
    const after = (await db().query("select count(*)::int n from auth.sessions where user_id=$1", [run.users.prof.id])).rows[0].n;
    expect(after).toBe(before - 1);
    await page.goto("/perfil");
    await expect(page).toHaveURL(/\/login$/);
  });
});
