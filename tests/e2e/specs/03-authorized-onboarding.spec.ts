import { test, expect, devCode, wrongCode, db, alertOf } from "../fixtures";
import type { Locator, Page } from "@playwright/test";

const nextBtn = (p: Page) => p.getByRole("button", { name: "Continuar" });

async function expectDisabledFor(btn: Locator, input: Locator, values: string[]) {
  for (const v of values) { await input.fill(v); await expect(btn, `value "${v}" must be rejected`).toBeDisabled(); }
}

test.describe("Persona autorizada → código → onboarding → Hoy", () => {
  test("@smoke primer acceso de una persona autorizada con validaciones del onboarding", async ({ page, context, run, loginAs }, testInfo) => {
    test.setTimeout(180_000);
    const tag = testInfo.project.name;
    const email = `e2e-auth-${tag}-${run.runId}@example.test`;
    // 1. The test admin authorizes an email (no notice email is sent from the test).
    await loginAs("admin");
    await page.goto("/admin");
    await page.getByLabel("Correo", { exact: true }).fill(email);
    await page.getByLabel("Nombre (opcional)").fill("Autorizada E2E");
    await page.getByRole("button", { name: "Autorizar", exact: true }).click();
    await expect(page.getByText(`${email} ya puede entrar.`)).toBeVisible();
    const row = await db().query(`select status, role, consent_at from auth.users where email = $1`, [email]);
    expect(row.rows[0]).toMatchObject({ status: "active", role: "user", consent_at: null });

    // 2. That person signs in with the e-mailed 4-digit code (signed out, no invitation anywhere).
    await context.clearCookies();
    await page.goto("/login");
    await expect(page.getByLabel("Código de invitación")).toHaveCount(0);
    await expect(page.getByText(/invitaci[oó]n/i)).toHaveCount(0);
    await page.getByLabel("Correo", { exact: true }).fill(email);
    await page.getByRole("button", { name: "Enviarme un código", exact: true }).click();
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
    await name.fill("Autorizada E2E"); await year.fill("1990"); await height.fill("170"); await weight.fill("70");
    await expect(nextBtn(page)).toBeEnabled();
    await expectDisabledFor(nextBtn(page), name, ["", "   "]);
    await name.fill("Autorizada E2E");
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
    await expect(name).toHaveValue("Autorizada E2E");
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
    await expect(page.getByText(/^0,50? kg por semana$/)).toBeVisible();
    await slider.focus(); await page.keyboard.press("ArrowRight");
    await expect(page.getByText(/^0,75 kg por semana$/)).toBeVisible();
    await page.getByLabel("Peso meta (kg, opcional)").fill("65");
    await nextBtn(page).click();

    // Summary.
    await expect(page.getByRole("heading", { name: "Tu plan está listo" })).toBeVisible();
    await expect(page.getByText("Máximo de kcal por día")).toBeVisible();
    const kcal = Number((await page.locator("p.text-5xl").textContent())!.replace(/[^\d]/g, ""));
    expect(kcal).toBeGreaterThan(1000);
    expect(kcal).toBeLessThan(4000);
    await page.getByRole("button", { name: "Empezar" }).click();

    // 4. Hoy.
    await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1, name: "Autorizada E2E" })).toBeVisible();
    const { rows } = await db().query(
      `select u.id, u.role, u.consent_version, u.consent_at is not null as consent, p.sex, p.birth_year, p.height_cm, p.activity, p.goal, p.weekly_rate_kg, p.target_weight_kg
         from auth.users u join profile.profiles p on p.user_id = u.id where u.email = $1`, [email]);
    expect(rows[0]).toMatchObject({ role: "user", consent: true, sex: "male", birth_year: 1990, height_cm: 170, activity: "moderate", goal: "lose", weekly_rate_kg: 0.75, target_weight_kg: 65 });
  });

  test("un correo no autorizado ve el mensaje de sin acceso y no recibe código", async ({ page, run }) => {
    await page.goto("/login?invite=KAI-AAAA-AAAA"); // un enlace viejo con ?invite= se ignora
    await expect(page.getByLabel("Código de invitación")).toHaveCount(0);
    const email = `e2e-noauth-${run.runId}@example.test`;
    await page.getByLabel("Correo", { exact: true }).fill(email);
    await page.getByRole("button", { name: "Enviarme un código", exact: true }).click();
    await expect(page.locator("p[role=alert]")).toContainText("Este correo no tiene acceso. Pide al administrador que lo autorice.");
    await expect(page.getByLabel("Código de 4 dígitos")).toHaveCount(0); // sin paso de código: nada se envió
    await expect(page).toHaveURL(/\/login/);
    const { rows } = await db().query(`select count(*)::int n from auth.users where email = $1`, [email]);
    expect(rows[0].n).toBe(0);
  });
});
