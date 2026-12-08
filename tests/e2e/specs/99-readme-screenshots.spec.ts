import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { test, db, nowIn } from "../fixtures";
import { addDays, createSession, createUser, seedMeal } from "../support/db";
import { throwawayUser } from "../support/throwaway";
import { BASE_URL, E2E_DIR, ROOT } from "../support/env";
import type { Page } from "@playwright/test";

/**
 * README screenshots (capture script, NOT a product test). Skipped unless E2E_README_SHOTS=1.
 * Overwrites docs/screenshots/{login,today,scan,review,describe,chat,progress,profile,admin,login-es,login-pt,comida,email-welcome,email-daily}.png
 * Run (mobile project 390x844, dev server on :3000, docker/DB up):
 *   E2E_README_SHOTS=1 npx playwright test specs/99-readme-screenshots.spec.ts --project=mobile
 * Needs the app running with CHAT_ENABLED=true (assistant tab in the nav and /chat); the answer is mocked, no AI is called.
 * Demo data only: throwaway e2e-* users (removed by global teardown). Their e2e-*@example.test addresses are rewritten in the DOM
 * to the demo identity (Lucía Demo, lucia@ejemplo.com) before each capture; in /admin every row that is not a throwaway user is
 * removed from the DOM first (the local DB may hold real accounts). Finally every PNG is OCR'd with tesseract and the test FAILS
 * if any e-mail other than @ejemplo.com / @example.test is readable. Emails come from the app's own renderers
 * (tests/e2e/support/render-emails.cjs, no SMTP) and are screenshotted from the rendered HTML.
 */
const OUT = resolve(ROOT, "docs/screenshots");
const MEAL_JPG = resolve(__dirname, "../fixtures/meal.generated.jpg");
const W = 390, H = 844;
const NAME = "Lucía Demo", EMAIL = "lucia@ejemplo.com";
const PEOPLE = ["ana@ejemplo.com", "marco@ejemplo.com"];
const FILES = ["login", "today", "scan", "review", "describe", "chat", "progress", "profile", "admin", "login-es", "login-pt", "comida", "email-welcome", "email-daily"];

async function asUser(userId: string, fn: (q: (sql: string, p?: unknown[]) => Promise<unknown>) => Promise<void>) {
  const c = await db().connect();
  try {
    await c.query("begin"); await c.query("select set_config('app.user_id', $1, true)", [userId]);
    await fn((sql, p) => c.query(sql, p)); await c.query("commit");
  } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
}

async function seedDemo(userId: string) {
  const today = nowIn().date, yest = addDays(today, -1);
  const kgs = [70.2, 69.8, 70.6, 71.4, 69.9, 70.1, 69.5, 69.2, 70.0, 68.9, 68.6, 68.4];
  await asUser(userId, async (q) => {
    for (let i = 0; i < kgs.length; i++) {
      const d = i === 0 ? addDays(today, -1) : addDays(today, -(i + 3));
      await q(`insert into profile.weights (id, user_id, date, kg) values ($1,$2,$3,$4) on conflict do nothing`, [randomUUID(), userId, d, kgs[i]]);
    }
    await q(`insert into meal_log.water (user_id, local_date, glasses) values ($1,$2,5),($1,$3,8) on conflict do nothing`, [userId, today, yest]);
  });
  const specs: [string, string, string, string, number][] = [
    [today, "08:00", "breakfast", "Avena con fruta", 320], [today, "13:00", "lunch", "Arroz con pollo y ensalada", 610],
    [today, "17:00", "once", "Yogur con nueces", 190], [today, "20:30", "dinner", "Tacos de pescado", 540],
    [yest, "09:00", "breakfast", "Huevos con frijoles", 420], [yest, "14:00", "lunch", "Sopa de verduras", 350], [yest, "20:00", "dinner", "Ensalada con atun", 380],
  ];
  const ids: string[] = [];
  for (const [d, t, ty, title, kcal] of specs) ids.push(await seedMeal(userId, { date: d, time: t, title, type: ty, kcal }));
  for (const i of [1, 3]) await asUser(userId, async (q) => { await q(`update meal_log.meals set photo_key=$2 where id=$1`, [ids[i], `u/${userId}/readme-${i}.webp`]); });
  return { photoMealId: ids[1]! };
}

/** Rewrites throwaway e-mails (text nodes and input values) to demo ones; `adminOnly` also drops rows of non-throwaway people. */
async function demoize(page: Page, emails: string[], dropReal = false) {
  await page.evaluate(({ emails, dropReal, name }) => {
    const re = /e2e-[a-z0-9-]+@example\.test/gi;
    if (dropReal) {
      // Keep only the people created by this run; every other row (real accounts included) leaves the DOM.
      const section = Array.from(document.querySelectorAll("main > section")).pop()!;
      const rows = Array.from(section.querySelector(":scope > div")!.children);
      rows.forEach((r) => { if (!/e2e-readme-(admin|p1|p2)-/.test(r.textContent ?? "")) r.remove(); });
      const h = section.querySelector("h2")!;
      h.textContent = (h.textContent ?? "").replace(/\d+/, String(section.querySelector(":scope > div")!.children.length));
    }
    let i = 0; const map = new Map<string, string>();
    const sub = (s: string) => s.replace(re, (m) => { const k = m.toLowerCase(); const p = /^e2e-readme-p([12])-/.exec(k); if (p) return emails[Number(p[1])] ?? emails[0]!; if (k.startsWith("e2e-readme-admin-")) return emails[0]!; if (!map.has(k)) map.set(k, emails[Math.min(i++, emails.length - 1)]!); return map.get(k)!; });
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const v = n.nodeValue ?? ""; if (re.test(v)) { re.lastIndex = 0; n.nodeValue = sub(v); } re.lastIndex = 0; }
    document.querySelectorAll("input,textarea").forEach((el) => { const x = el as HTMLInputElement; if (re.test(x.value)) x.value = sub(x.value); re.lastIndex = 0; });
    document.querySelectorAll("input[placeholder*='@']").forEach((el) => el.setAttribute("placeholder", "nombre@ejemplo.com"));
    void name;
  }, { emails, dropReal, name: NAME });
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(500);
}

test.describe("README screenshots", () => {
  test.skip(process.env.E2E_README_SHOTS !== "1", "set E2E_README_SHOTS=1 to regenerate docs/screenshots");
  test.setTimeout(600_000);

  test("capture README images", async ({ page, context, run, allowConsole, allowRequests }) => {
    allowConsole(/[\s\S]*/); allowRequests(/[\s\S]*/);
    mkdirSync(OUT, { recursive: true });
    await page.setViewportSize({ width: W, height: H });
    await context.route("**/api/photo**", (r) => r.fulfill({ status: 200, contentType: "image/jpeg", body: readFileSync(MEAL_JPG) }));
    const shot = async (name: string, o: { emails?: string[]; dropReal?: boolean; full?: boolean } = {}) => {
      await settle(page);
      await demoize(page, o.emails ?? [EMAIL], o.dropReal);
      // Full-page captures: the sticky menu would otherwise be painted over the middle of the page.
      if (o.full) await page.addStyleTag({ content: "nav.sticky { position: static !important; }" });
      await page.waitForTimeout(150);
      await page.screenshot({ path: resolve(OUT, `${name}.png`), fullPage: o.full ?? false });
    };
    const go = (p: string) => page.goto(p);
    const lang = async (l: string) => { await context.addCookies([{ name: "kai_lang", value: l, domain: new URL(BASE_URL).hostname, path: "/" }]); };

    // Logged-out login screens (cookie kai_lang picks the language)
    await lang("en"); await go("/login"); await shot("login");
    await lang("es"); await go("/login"); await shot("login-es");
    await lang("pt"); await go("/login"); await shot("login-pt");
    await lang("es");

    // Demo user (Spanish app)
    await context.clearCookies(); await lang("es");
    const u = await throwawayUser(run.runId, "readme", { name: NAME }, context);
    const { photoMealId } = await seedDemo(u.id);

    await go("/"); await shot("today");
    await page.route("**/api/chat/conversations**", (r) => r.fulfill({ json: { conversations: [] } }));
    await page.route("**/api/chat", (r) => r.fulfill({
      status: 200, contentType: "text/event-stream", headers: { "x-chat-remaining": "9" },
      body: [
        { t: "delta", v: "Para la once te propongo **pan integral con palta y huevo**, cerca de 320 kcal (estimación).\n\n- Proteína: ~14 g\n- Carbohidratos: ~28 g\n- Grasas: ~17 g" },
        { t: "done", suggestions: ["Dame una opción más liviana", "¿Cómo voy esta semana?"], photos: { limit: 10, remaining: 10 } },
      ].map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""),
    }));
    await go("/chat");
    await page.getByLabel("Mensaje para el nutricionista").fill("¿Qué puedo comer en la once?");
    await page.getByRole("button", { name: "Enviar", exact: true }).click();
    await page.getByRole("log").getByText("Proteína").waitFor();
    await shot("chat");
    await go("/progreso"); await shot("progress", { full: true });
    await go("/escanear"); await page.getByRole("button", { name: "Foto", exact: true }).click().catch(() => {}); await shot("scan");
    await page.getByRole("button", { name: "Texto", exact: true }).click().catch(() => {});
    await page.locator("textarea").first().fill("Dos huevos revueltos con pan tostado y un café con leche").catch(() => {});
    await shot("describe");
    await go("/");
    await page.evaluate((d) => sessionStorage.setItem("kai_draft", JSON.stringify(d)), {
      source: "text", text: "Dos huevos con pan",
      items: [
        { name: "Huevo", name_en: "Egg", grams: 100, confidence: 0.9, per_g: { kcal: 1.5, protein_g: 0.12, carbs_g: 0.01, fat_g: 0.1 } },
        { name: "Pan tostado", name_en: "Toast", grams: 50, confidence: 0.8, per_g: { kcal: 2.6, protein_g: 0.08, carbs_g: 0.5, fat_g: 0.03 } },
      ],
    });
    await go("/revisar"); await shot("review", { full: true });
    await go(`/comida/${photoMealId}`); await shot("comida", { full: true });
    await go("/perfil"); await shot("profile", { full: true });

    // Admin: throwaway admin; rows of anyone who is not a throwaway user are removed from the DOM, the rest renamed to demo people
    await context.clearCookies(); await lang("es");
    const mk = (tag: string, name: string, role: "user" | "admin" = "user") =>
      createUser({ email: `e2e-readme-${tag}-${run.runId}-${Math.floor(Math.random() * 1e4)}@example.test`.toLowerCase(), name, role });
    const adminId = await mk("admin", NAME, "admin");
    await mk("p1", "Ana Demo"); await mk("p2", "Marco Demo");
    const { BASE_URL: base } = { BASE_URL };
    await context.addCookies([{ name: "kai_session", value: await createSession(adminId, "e2e-readme-admin"), domain: new URL(base).hostname, path: "/", httpOnly: true, sameSite: "Lax" }]);
    await go("/admin"); await shot("admin", { emails: [EMAIL, ...PEOPLE], dropReal: true, full: true });

    // Emails: rendered by the app's own functions with demo data, then screenshotted
    const dir = mkdtempSync(resolve(tmpdir(), "kai-mail-"));
    execFileSync("node", [resolve(E2E_DIR, "support/render-emails.cjs"), dir], { stdio: "inherit", env: { ...process.env, APP_URL: BASE_URL } });
    await context.clearCookies();
    const mailPage = await context.newPage();
    await mailPage.setViewportSize({ width: 600, height: 900 });
    for (const n of ["welcome", "daily"]) {
      await mailPage.setContent(readFileSync(resolve(dir, `email-${n}.html`), "utf8"), { waitUntil: "load" });
      await mailPage.waitForTimeout(1200);
      await mailPage.screenshot({ path: resolve(OUT, `email-${n}.png`), fullPage: true });
    }
    await mailPage.close();
    writeFileSync(resolve(dir, ".done"), "");

    // OCR guard: no readable e-mail other than demo / throwaway domains in any saved PNG
    const bad: string[] = [];
    for (const f of FILES) {
      let text = "";
      try { text = execFileSync("tesseract", [resolve(OUT, `${f}.png`), "stdout", "--psm", "11"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); }
      catch (e) { bad.push(`${f}: tesseract failed (${String(e).slice(0, 80)})`); continue; }
      for (const m of text.match(/[A-Za-z0-9._%+-]+\s?@\s?[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+/g) ?? [])
        if (!/@\s?(ejemplo\.com|example\.test)$/i.test(m)) bad.push(`${f}: ${m}`);
    }
    test.expect(bad, `real-looking e-mails or OCR failure in screenshots (delete the PNGs and fix):\n${bad.join("\n")}`).toEqual([]);
    test.expect(readdirSync(OUT).filter((f) => FILES.includes(f.replace(/\.png$/, ""))).length).toBe(FILES.length);
  });
});
