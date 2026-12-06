import { test, expect, devCode, wrongCode, db, alertOf } from "../fixtures";
import type { Locator, Page } from "@playwright/test";

const nextBtn = (p: Page) => p.getByRole("button", { name: "Continuar" });

async function expectDisabledFor(btn: Locator, input: Locator, values: string[]) {
  for (const v of values) { await input.fill(v); await expect(btn, `value "${v}" must be rejected`).toBeDisabled(); }
}

test.describe("Invitación → código → onboarding → Hoy", () => {
  test("@smoke registro completo por invitación con validaciones del onboarding", async ({ page, context, run, loginAs }, testInfo) => {
    test.setTimeout(180_000);
    const tag = testInfo.project.name;
    // 1. The test admin creates an invitation without e-mail.
    await loginAs("admin");
    await page.goto("/admin");
    await page.getByPlaceholder("¿Para quién? (ej. Ana)").fill(`e2e-invite-${tag}-${run.runId}`);
    await page.getByRole("button", { name: "Crear invitación" }).click();
    await expect(page.getByText("Invitación creada")).toBeVisible();
    const code = (await page.locator("p.font-mono").textContent())!.trim();
    expect(code).toMatch(/^KAI-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    await expect(page.getByText("Compártela ahora:", { exact: false })).toBeVisible();

    // 2. A new person opens the invitation link (signed out).
    await context.clearCookies();
    await page.goto(`/login?invite=${code}`);
    await expect(page.getByText("Entra con tu invitación")).toBeVisible();
    await expect(page.getByLabel("Código de invitación")).toHaveValue(code);
    await expect(page.getByText("Invitación válida")).toBeVisible();
    const email = `e2e-inv-${tag}-${run.runId}@example.test`;
    await page.getByLabel("Correo", { exact: true }).fill(email);
    await page.getByRole("button", { name: "Enviarme código de acceso" }).click();
    const login = await devCode(page);
    await page.getByLabel("Código de 4 dígitos").fill(wrongCode(login));
    await expect(alertOf(page)).toContainText("Te quedan 4 intentos");
    await page.getByLabel("Código de 4 dígitos").fill(login);

    // 3. Onboarding: consent.
    await expect(page).toHaveURL(/\/bienvenida$/, { timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "Tus datos son tuyos" })).toBeVisible();
    const accept = page.getByRole("button", { name: "Acepto y continúo" });
    await expect(accept).toBeDisabled();
    const boxes = page.getByRole("checkbox");
    await expect(boxes).toHaveCount(3);
    await boxes.nth(0).check(); await boxes.nth(1).check();
    await expect(accept).toBeDisabled();
    await boxes.nth(2).check();
    await expect(page.getByRole("link", { name: "Leer la política de privacidad" })).toHaveAttribute("href", "/privacidad");
    await accept.click();

    // Sex.
    await expect(page.getByRole("heading", { name: "¿Cuál es tu sexo biológico?" })).toBeVisible();
    await expect(nextBtn(page)).toBeDisabled();
    await page.getByRole("button", { name: "Mujer" }).click();
    await page.getByRole("button", { name: "Hombre" }).click();
    await nextBtn(page).click();

    // Body data: invalid and edge values.
    await expect(page.getByRole("heading", { name: "Cuéntanos de ti" })).toBeVisible();
    const name = page.getByLabel("¿Cómo te llamamos?");
    const year = page.getByLabel("Año de nacimiento");
    const height = page.getByLabel("Altura (cm)");
    const weight = page.getByLabel("Peso actual (kg)");
    await expect(nextBtn(page)).toBeDisabled();
    await name.fill("Invitada E2E"); await year.fill("1990"); await height.fill("170"); await weight.fill("70");
    await expect(nextBtn(page)).toBeEnabled();
    await expectDisabledFor(nextBtn(page), name, ["", "   "]);
    await name.fill("Invitada E2E");
    const thisYear = new Date().getFullYear();
    await expectDisabledFor(nextBtn(page), year, ["1919", String(thisYear - 17), String(thisYear), "", "abc"]);
    for (const ok of ["1920", String(thisYear - 18)]) { await year.fill(ok); await expect(nextBtn(page)).toBeEnabled(); }
    await year.fill("1990");
    await expectDisabledFor(nextBtn(page), height, ["119", "231", "0", ""]);
    for (const ok of ["120", "230"]) { await height.fill(ok); await expect(nextBtn(page)).toBeEnabled(); }
    await height.fill("170");
    await expectDisabledFor(nextBtn(page), weight, ["34.9", "300.1", "0", ""]);
    for (const ok of ["35", "300", "72,5"]) { await weight.fill(ok); await expect(nextBtn(page)).toBeEnabled(); }
    // Letters are not a number: the field must not show garbage such as "NaN".
    await year.fill("abc");
    await expect(year).not.toHaveValue(/NaN/);
    await expect(nextBtn(page)).toBeDisabled();
    await height.fill("-170");
    await expect(height).toHaveValue("170"); // the minus sign cannot be typed
    // Decimals typed key by key (comma) are kept.
    await weight.fill("");
    await weight.pressSequentially("72,5");
    await expect(weight).toHaveValue("72,5");
    await year.fill("1990");
    await expect(nextBtn(page)).toBeEnabled();
    // Back keeps the data.
    await page.getByRole("button", { name: "Atrás" }).click();
    await expect(page.getByRole("button", { name: /Hombre/ })).toBeVisible();
    await nextBtn(page).click();
    await expect(name).toHaveValue("Invitada E2E");
    await nextBtn(page).click();

    // Activity.
    await expect(page.getByRole("heading", { name: "¿Qué tan activo eres?" })).toBeVisible();
    await expect(nextBtn(page)).toBeDisabled();
    for (const a of ["Sedentario", "Ligero", "Activo", "Muy activo", "Moderado"]) await page.getByRole("button", { name: new RegExp(`^${a}`) }).click();
    await nextBtn(page).click();

    // Goal.
    await expect(page.getByRole("heading", { name: "¿Cuál es tu objetivo?" })).toBeVisible();
    await expect(nextBtn(page)).toBeDisabled();
    await page.getByRole("button", { name: "Mantenerme" }).click();
    await expect(page.getByRole("slider")).toHaveCount(0);
    await page.getByRole("button", { name: "Bajar de peso" }).click();
    const slider = page.getByRole("slider");
    await expect(slider).toBeVisible();
    await expect(page.getByText(/^0\.50? kg por semana$/)).toBeVisible();
    await slider.focus(); await page.keyboard.press("ArrowRight");
    await expect(page.getByText(/^0\.75 kg por semana$/)).toBeVisible();
    await page.getByLabel("Peso meta (kg, opcional)").fill("65");
    await nextBtn(page).click();

    // Summary.
    await expect(page.getByRole("heading", { name: "Tu plan está listo" })).toBeVisible();
    await expect(page.getByText("kcal máximo por día")).toBeVisible();
    const kcal = Number((await page.locator("p.text-5xl").textContent())!.replace(/[^\d]/g, ""));
    expect(kcal).toBeGreaterThan(1000);
    expect(kcal).toBeLessThan(4000);
    await page.getByRole("button", { name: "Empezar" }).click();

    // 4. Hoy.
    await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1, name: "Invitada E2E" })).toBeVisible();
    const { rows } = await db().query(
      `select u.id, u.role, u.consent_version, u.consent_at is not null as consent, p.sex, p.birth_year, p.height_cm, p.activity, p.goal, p.weekly_rate_kg, p.target_weight_kg
         from auth.users u join profile.profiles p on p.user_id = u.id where u.email = $1`, [email]);
    expect(rows[0]).toMatchObject({ role: "user", consent: true, sex: "male", birth_year: 1990, height_cm: 170, activity: "moderate", goal: "lose", weekly_rate_kg: 0.75, target_weight_kg: 65 });
    const inv = await db().query(`select used_by, used_at is not null as used from auth.invites where note = $1`, [`e2e-invite-${tag}-${run.runId}`]);
    expect(inv.rows[0]).toMatchObject({ used_by: rows[0].id, used: true });
  });

  test("un código de invitación desconocido o ya usado se rechaza", async ({ page, run }) => {
    await page.goto("/login?invite=KAI-AAAA-AAAA");
    await expect(page.getByText("Invitación no válida o vencida")).toBeVisible();
    await page.getByLabel("Correo", { exact: true }).fill(`e2e-inv2-${run.runId}@example.test`);
    await page.getByRole("button", { name: "Enviarme código de acceso" }).click();
    await expect(alertOf(page)).toContainText("La invitación no es válida o ya venció.");
  });
});
