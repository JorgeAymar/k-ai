import { randomBytes, randomUUID } from "node:crypto";
import { test, expect, alertOf } from "../fixtures";
import { throwawayUser } from "../support/throwaway";
import { db, sha256, userRow } from "../support/db";
import { BASE_URL } from "../support/env";

/**
 * Bloqueo por intentos: los fallos se cuentan por (correo, IP). Una IP que falla 10 códigos en 30 min queda
 * bloqueada SOLO ella; la persona legítima desde otra IP entra. El admin puede desbloquear con "Desbloquear acceso".
 *
 * La IP se simula con X-Forwarded-For: clientIp() usa primero X-Real-IP (que nginx sobrescribe en producción) y solo
 * después X-Forwarded-For, así que esto funciona contra un servidor sin nginx delante (dev/CI local) y se omite si no.
 */
const behindProxy = !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(BASE_URL);

/** Inserta un código de 4 dígitos vigente para el correo (como lo haría requestLink). */
async function seedCode(email: string, code: string, minutes = 15) {
  const id = randomUUID();
  await db().query(
    `insert into auth.login_tokens (id, token_hash, code_hash, email, expires_at) values ($1,$2,$3,$4, now() + ($5 || ' minutes')::interval)`,
    [id, sha256(randomBytes(16).toString("hex")), sha256(`${id}:${code}`), email, String(minutes)],
  );
}

test.describe("Bloqueo por correo + IP", () => {
  test.skip(behindProxy, "la IP simulada con X-Forwarded-For solo vale sin nginx delante");

  test("una IP que falla 10 códigos queda bloqueada, pero la persona desde otra IP entra", async ({ browser, run }) => {
    test.setTimeout(240_000);
    const person = await throwawayUser(run.runId, "lock-person");
    const origin = new URL(BASE_URL).origin;
    const open = async (ip: string) => {
      const ctx = await browser.newContext({ baseURL: origin, extraHTTPHeaders: { "x-forwarded-for": ip } });
      const p = await ctx.newPage();
      await p.goto("/login");
      await p.getByLabel("Correo", { exact: true }).fill(person.email);
      await p.getByRole("button", { name: "Ya tengo un código" }).click();
      return { ctx, p };
    };
    const tryCode = async (p: Awaited<ReturnType<typeof open>>["p"], code: string) => {
      await p.getByLabel("Código de 4 dígitos").fill(code);
    };

    // IP atacante: 10 códigos incorrectos (5 por código; se siembra un código nuevo a mitad).
    const attacker = await open("203.0.113.10");
    await seedCode(person.email, "1234");
    const failures = async () => (await db().query(`select count(*)::int as n from auth.login_failures where email = $1`, [person.email])).rows[0].n as number;
    const wrongAndWait = async (code: string, expected: number) => {
      await expect(attacker.p.getByLabel("Código de 4 dígitos")).toHaveValue("", { timeout: 30_000 });
      await tryCode(attacker.p, code);
      await expect.poll(failures, { timeout: 30_000 }).toBe(expected);
    };
    for (let i = 0; i < 5; i++) await wrongAndWait("0000", i + 1);
    await seedCode(person.email, "1234", 20);
    // El campo queda deshabilitado tras 5 fallos del mismo código: se vuelve a la pantalla para usar el nuevo.
    await attacker.p.goto("/login");
    await attacker.p.getByLabel("Correo", { exact: true }).fill(person.email);
    await attacker.p.getByRole("button", { name: "Ya tengo un código" }).click();
    for (let i = 0; i < 5; i++) await wrongAndWait("0001", 6 + i);
    // La cuenta NO quedó bloqueada globalmente (solo esa IP).
    expect((await userRow(person.email))!.locked_until).toBeNull();
    await attacker.ctx.close();

    // Persona legítima desde otra IP con el código correcto: entra.
    await seedCode(person.email, "4321", 25);
    const legit = await open("203.0.113.20");
    await tryCode(legit.p, "4321");
    await expect(legit.p).not.toHaveURL(/\/login/, { timeout: 30_000 });
    await legit.ctx.close();

    // La IP atacante sigue bloqueada aunque ahora acierte el código.
    await seedCode(person.email, "1111", 30);
    const again = await open("203.0.113.10");
    await tryCode(again.p, "1111");
    await expect(alertOf(again.p)).toBeVisible({ timeout: 30_000 });
    await expect(again.p).toHaveURL(/\/login/);
    await again.ctx.close();
  });
});

test.describe("Desbloqueo por el admin", () => {
  test("'Desbloquear acceso' solo aparece si la persona está bloqueada y la desbloquea", async ({ page, context, run }) => {
    test.setTimeout(120_000);
    await throwawayUser(run.runId, "unlock-admin", { role: "admin" }, context);
    const locked = await throwawayUser(run.runId, "unlock-locked");
    const free = await throwawayUser(run.runId, "unlock-free");
    await db().query(`update auth.users set locked_until = now() + interval '30 minutes' where email = $1`, [locked.email]);

    await page.goto("/admin");
    const rowOf = (email: string) => page.locator("div.card", { hasText: email }).first();
    await expect(rowOf(free.email).getByRole("button", { name: "Desbloquear acceso" })).toHaveCount(0);
    const btn = rowOf(locked.email).getByRole("button", { name: "Desbloquear acceso" });
    await expect(btn).toBeVisible();
    await btn.click();
    await expect(btn).toHaveCount(0, { timeout: 15_000 });

    expect((await userRow(locked.email))!.locked_until).toBeNull();
    const { rows } = await db().query(`select count(*)::int as n from auth.audit_log where action = 'user_unlock' and target = $1`, [locked.id]);
    expect(rows[0].n).toBe(1);
  });
});
