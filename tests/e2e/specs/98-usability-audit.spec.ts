import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { test, db, nowIn } from "../fixtures";
import { addDays, createUser, seedMeal } from "../support/db";
import { throwawayUser } from "../support/throwaway";
import { E2E_DIR, ROOT } from "../support/env";
import { randomUUID } from "node:crypto";
import type { Locator, Page, Route } from "@playwright/test";

/**
 * Usability audit (measurement/capture script, NOT a product test). Skipped unless E2E_USABILITY_AUDIT=1.
 * It never asserts on findings; it only collects them into docs/qa/usabilidad-live/:
 *   <screen>.png, axe.json, touch-targets.json, keyboard.json, zoom.json, flows.json, console.json.
 * Previous run outputs are kept in docs/qa/usabilidad-live/antes/ (copy before re-running) for before/after comparison.
 * Run (mobile project only; dev server on :3000):
 *   E2E_USABILITY_AUDIT=1 npx playwright test specs/98-usability-audit.spec.ts --project=mobile
 * Axe: uses @axe-core/playwright or axe-core when resolvable from tests/e2e or the repo root; otherwise skipped and
 * a text-contrast check (WCAG AA 4.5/3) is computed instead (recorded in axe.json as engine "own-contrast").
 */
const OUT = resolve(ROOT, "docs/qa/usabilidad-live");
const MEAL_JPG = resolve(__dirname, "../fixtures/meal.generated.jpg");
const W = 390, H = 844;

const axeSource: string | null = (() => {
  for (const base of [E2E_DIR, ROOT]) {
    try {
      const req = createRequire(resolve(base, "package.json"));
      return readFileSync(req.resolve("axe-core/axe.min.js"), "utf8");
    } catch { /* not installed here */ }
  }
  return null;
})();

type Row = Record<string, unknown>;
const axeOut: Row[] = [], touchOut: Row[] = [], keyboardOut: Row[] = [], zoomOut: Row[] = [], consoleOut: Row[] = [];
const flowsOut: Row[] = [];
let consoleBucket: string[] = [];

const save = () => {
  mkdirSync(OUT, { recursive: true });
  const w = (n: string, v: unknown) => writeFileSync(resolve(OUT, n), JSON.stringify(v, null, 2));
  w("axe.json", { engine: axeSource ? "axe-core" : "own-contrast", results: axeOut });
  w("touch-targets.json", touchOut); w("keyboard.json", keyboardOut); w("zoom.json", zoomOut);
  w("flows.json", flowsOut); w("console.json", consoleOut);
};

/* ---------- in-page audits ---------- */

async function axeScan(page: Page, screen: string) {
  try {
    if (axeSource) {
      await page.addScriptTag({ content: axeSource });
      const res = await page.evaluate(async () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const r = await (window as any).axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return r.violations.map((v: any) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, firstSelector: v.nodes[0]?.target?.join(" ") ?? null, help: v.help }));
      });
      axeOut.push({ screen, violations: res });
    } else {
      const res = await page.evaluate(contrastScan);
      axeOut.push({ screen, violations: res });
    }
  } catch (e) { axeOut.push({ screen, error: String(e) }); }
}

/** Own contrast check on text nodes (fallback when axe is not installed). Runs in the page. */
function contrastScan() {
  const cv = document.createElement("canvas"); cv.width = cv.height = 1;
  const cx = cv.getContext("2d", { willReadFrequently: true })!;
  const rgba = (c: string) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = "#000"; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0]!, d[1]!, d[2]!, d[3]! / 255]; };
  const lum = (c: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]!) + 0.7152 * f(c[1]!) + 0.0722 * f(c[2]!); };
  const bgOf = (el: Element) => {
    let base = [255, 255, 255];
    const chain: number[][] = [];
    for (let n: Element | null = el; n; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); if (c[3]! > 0) { chain.push(c); if (c[3]! >= 1) break; } }
    for (const c of chain.reverse()) base = base.map((b, i) => c[i]! * c[3]! + b * (1 - c[3]!));
    return base;
  };
  const bad = new Map<string, { id: string; impact: string; nodes: number; firstSelector: string; help: string }>();
  const sel = (el: Element) => { const p: string[] = []; for (let n: Element | null = el; n && p.length < 4; n = n.parentElement) p.unshift(n.tagName.toLowerCase() + (n.id ? `#${n.id}` : "")); return p.join(">"); };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t = w.nextNode(); t; t = w.nextNode()) {
    if (!t.textContent?.trim()) continue;
    const el = t.parentElement!; const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    if (!r.width || !r.height || cs.visibility === "hidden" || cs.display === "none") continue;
    const fg = rgba(cs.color); const bg = bgOf(el);
    const fgc = fg.slice(0, 3).map((v, i) => v * fg[3]! + bg[i]! * (1 - fg[3]!));
    const [a, b] = [lum(fgc), lum(bg)]; const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const px = parseFloat(cs.fontSize); const large = px >= 24 || (px >= 18.66 && Number(cs.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) {
      const k = "color-contrast"; const e = bad.get(k) ?? { id: k, impact: "serious", nodes: 0, firstSelector: sel(el), help: `text contrast below ${large ? 3 : 4.5}:1 (own check)` };
      e.nodes++; bad.set(k, e);
    }
  }
  return [...bad.values()];
}

function touchScan() {
  const vis = (el: Element) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  const name = (el: Element) => (el.getAttribute("aria-label") || (el as HTMLElement).innerText || el.getAttribute("title") || el.getAttribute("placeholder") || el.getAttribute("alt") || (el as HTMLInputElement).value || "").trim().replace(/\s+/g, " ").slice(0, 60);
  return [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button]')]
    .filter(vis).map((el) => ({ el, r: el.getBoundingClientRect() })).filter(({ r }) => r.width < 44 || r.height < 44)
    .map(({ el, r }) => ({ tag: el.tagName.toLowerCase(), role: el.getAttribute("role"), name: name(el), width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10 }));
}

async function keyboardWalk(page: Page, screen: string) {
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
  const order: Row[] = []; const flags: string[] = []; let same = 0; let prev = "";
  const describe = () => page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const cs = getComputedStyle(el);
    const role = el.getAttribute("role") || ({ A: "link", BUTTON: "button", INPUT: "textbox", SELECT: "combobox", TEXTAREA: "textbox" } as Record<string, string>)[el.tagName] || el.tagName.toLowerCase();
    const name = (el.getAttribute("aria-label") || el.innerText || el.getAttribute("title") || el.getAttribute("placeholder") || (el as HTMLInputElement).value || "").trim().replace(/\s+/g, " ").slice(0, 60);
    const hasOutline = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
    const hasShadow = cs.boxShadow !== "none" && cs.boxShadow !== "";
    const key = `${el.tagName}|${name}|${Math.round(el.getBoundingClientRect().top + scrollY)}|${Math.round(el.getBoundingClientRect().left)}`;
    return { key, role, name, outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`, boxShadow: cs.boxShadow, visibleFocus: hasOutline || hasShadow };
  });
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const d = await describe();
    if (!d) { order.push({ i, focused: null }); if (order.slice(0, -1).some((o) => o.focused !== null)) break; continue; } // null after real stops = focus left the page (browser UI), not a page stop
    order.push({ i, role: d.role, name: d.name, visibleFocus: d.visibleFocus, outline: d.outline, boxShadow: d.boxShadow });
    if (!d.visibleFocus) flags.push(`no visible focus indicator: ${d.role} "${d.name}"`);
    same = d.key === prev ? same + 1 : 0; prev = d.key;
    if (same >= 2) { flags.push(`possible keyboard trap on ${d.role} "${d.name}"`); break; }
  }
  const seen = new Set(order.map((o) => `${o.role}|${o.name}`));
  const unreached = await page.evaluate(() => {
    const vis = (el: Element) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
    return [...document.querySelectorAll('button:not([disabled]), a[href], input:not([type=hidden]):not([disabled]), select, textarea')].filter(vis).map((el) => ({
      role: el.getAttribute("role") || ({ A: "link", BUTTON: "button", INPUT: "textbox", SELECT: "combobox", TEXTAREA: "textbox" } as Record<string, string>)[el.tagName] || el.tagName.toLowerCase(),
      name: (el.getAttribute("aria-label") || (el as HTMLElement).innerText || el.getAttribute("placeholder") || "").trim().replace(/\s+/g, " ").slice(0, 60),
      tabindex: el.getAttribute("tabindex"), primary: /primary|btn-primary|bg-brand|bg-accent/.test(el.className.toString()) || (el.tagName === "BUTTON" && (el as HTMLButtonElement).type === "submit"),
    }));
  });
  const notReached = unreached.filter((u) => !seen.has(`${u.role}|${u.name}`));
  for (const u of notReached) flags.push(`${u.primary ? "PRIMARY action " : ""}not reached in 40 tabs: ${u.role} "${u.name}"${u.tabindex === "-1" ? " (tabindex=-1)" : ""}`);
  keyboardOut.push({ screen, tabOrder: order, flags, unreachedPrimary: notReached.filter((u) => u.primary) });
}

function zoomScan(vw: number) {
  const vis = (el: Element) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  const sel = (el: Element) => { const p: string[] = []; for (let n: Element | null = el; n && p.length < 4; n = n.parentElement) p.unshift(n.tagName.toLowerCase() + (n.id ? `#${n.id}` : "")); return p.join(">"); };
  const doc = document.documentElement;
  const texty = [...document.querySelectorAll("body *")].filter((el) => vis(el) && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()));
  const outside = [...document.querySelectorAll("body *")].filter(vis).filter((el) => { const r = el.getBoundingClientRect(); return r.right > vw + 1 || r.left < -1; })
    .filter((el) => !(el.parentElement && el.parentElement.getBoundingClientRect().right > vw + 1)).slice(0, 15).map(sel);
  const clipped = texty.filter((el) => { const s = getComputedStyle(el); return (el.scrollWidth > el.clientWidth + 1 && s.overflowX !== "visible") || (el.scrollHeight > el.clientHeight + 1 && s.overflowY !== "visible" && s.overflowY !== "auto" && s.overflowY !== "scroll") || (s.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1); })
    .slice(0, 20).map((el) => ({ el: sel(el), text: (el.textContent ?? "").trim().slice(0, 40) }));
  const overlaps: Record<string, string>[] = [];
  for (let i = 0; i < texty.length && overlaps.length < 20; i++) for (let j = i + 1; j < texty.length && overlaps.length < 20; j++) {
    const a = texty[i]!, b = texty[j]!; if (a.contains(b) || b.contains(a)) continue;
    const p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
    if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 4 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 4)
      overlaps.push({ a: `${sel(a)} "${(a.textContent ?? "").trim().slice(0, 25)}"`, b: `${sel(b)} "${(b.textContent ?? "").trim().slice(0, 25)}"` });
  }
  return { horizontalOverflow: doc.scrollWidth > doc.clientWidth + 1, scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth, elementsOutsideViewport: outside, clippedText: clipped, overlappingText: overlaps };
}

/* ---------- per-screen capture ---------- */

async function settle(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(400);
}

async function audit(page: Page, screen: string) {
  await settle(page);
  consoleOut.push({ screen, errors: [...consoleBucket] }); consoleBucket = [];
  const safe = async (label: string, fn: () => Promise<unknown>) => { try { await fn(); } catch (e) { flowsOut.push({ screen, auditStep: label, error: String(e).slice(0, 200) }); } };
  await safe("screenshot", () => page.screenshot({ path: resolve(OUT, `${screen}.png`), fullPage: true }));
  await safe("axe", () => axeScan(page, screen));
  await safe("touch", async () => { touchOut.push({ screen, small: await page.evaluate(touchScan) }); });
  await safe("keyboard", () => keyboardWalk(page, screen));
  await safe("zoom", async () => {
    await page.setViewportSize({ width: 320, height: H });
    await page.evaluate(() => { document.documentElement.style.fontSize = "32px"; });
    await page.waitForTimeout(400);
    zoomOut.push({ screen, viewport: "320px, root font 32px (200%)", ...(await page.evaluate(zoomScan, 320)) });
  });
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; }).catch(() => {});
  await page.setViewportSize({ width: W, height: H });
  save();
}

/* ---------- seeding (demo data only) ---------- */

async function asUser<T>(userId: string, fn: (q: (sql: string, p?: unknown[]) => Promise<unknown>) => Promise<T>) {
  const c = await db().connect();
  try {
    await c.query("begin"); await c.query("select set_config('app.user_id', $1, true)", [userId]);
    const r = await fn((sql, p) => c.query(sql, p)); await c.query("commit"); return r;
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
  const withPhoto: string[] = [];
  const specs: [string, string, string, string, number][] = [
    [today, "08:00", "breakfast", "Avena con fruta", 320], [today, "13:00", "lunch", "Arroz con pollo y ensalada", 610],
    [today, "17:00", "snack", "Yogur con nueces", 190], [today, "20:30", "dinner", "Tacos de pescado", 540],
    [yest, "09:00", "breakfast", "Huevos con frijoles", 420], [yest, "14:00", "lunch", "Sopa de verduras", 350], [yest, "20:00", "dinner", "Ensalada con atun", 380],
  ];
  const ids: string[] = [];
  for (const [d, t, ty, title, kcal] of specs) ids.push(await seedMeal(userId, { date: d, time: t, title, type: ty, kcal }));
  // photos on the lunch and the dinner of today (served from the local fixture by page.route on /api/photo)
  for (const i of [1, 3]) { withPhoto.push(ids[i]!); await asUser(userId, (q) => q(`update meal_log.meals set photo_key=$2 where id=$1`, [ids[i], `u/${userId}/audit-${i}.webp`])); }
  return { noPhotoMealId: ids[0]!, photoMealId: ids[1]! };
}

/* ---------- flows (real clicks, counted) ---------- */

class Counter {
  clicks = 0; inputs = 0; steps: string[] = []; t0 = Date.now();
  async click(l: Locator, label: string) { await l.click(); this.clicks++; this.steps.push(`click: ${label}`); }
  async fill(l: Locator, v: string, label: string) { await l.fill(v); this.inputs++; this.steps.push(`type: ${label}`); }
  result(task: string, extra: Row = {}) { return { task, clicks: this.clicks, typedFields: this.inputs, taps: this.clicks + this.inputs, ms: Date.now() - this.t0, steps: this.steps, ...extra }; }
}

const ok = (route: Route, body: object) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

test.describe("Usability audit", () => {
  test.skip(process.env.E2E_USABILITY_AUDIT !== "1", "set E2E_USABILITY_AUDIT=1 to run the usability audit");
  test.setTimeout(900_000);

  test("capture all screens and flows", async ({ page, context, run, allowConsole, allowRequests }) => {
    // Findings must never fail the run: console noise / failed requests are collected, not asserted.
    allowConsole(/[\s\S]*/); allowRequests(/[\s\S]*/);
    page.on("console", (m) => { if (m.type() === "error") consoleBucket.push(m.text().slice(0, 300)); });
    page.on("pageerror", (e) => consoleBucket.push(`pageerror: ${e.message.slice(0, 300)}`));
    mkdirSync(OUT, { recursive: true });
    await page.setViewportSize({ width: W, height: H });
    await context.route("**/api/photo**", (r) => r.fulfill({ status: 200, contentType: "image/jpeg", body: readFileSync(MEAL_JPG) }));
    const go = async (path: string) => { await page.goto(path); };
    const today = nowIn().date, yest = addDays(today, -1);

    // Logged-out screens
    await go("/login"); await audit(page, "login");
    const lg = await throwawayUser(run.runId, "audit-login");
    await page.getByLabel("Correo", { exact: true }).fill(lg.email);
    await page.getByRole("button", { name: "Enviarme un código", exact: true }).click();
    await page.getByLabel("Código de 4 dígitos").waitFor({ timeout: 30_000 }).catch(() => {});
    await audit(page, "login-codigo");

    // Onboarding step (account without profile)
    await context.clearCookies();
    await throwawayUser(run.runId, "audit-onb", { profile: false }, context);
    await go("/"); await audit(page, "onboarding");

    // Main demo user
    await context.clearCookies();
    const u = await throwawayUser(run.runId, "audit-user", {}, context);
    const { noPhotoMealId, photoMealId } = await seedDemo(u.id);

    await go("/"); await audit(page, "hoy");
    await go(`/?d=${yest}`); await audit(page, "hoy-ayer");
    await go("/progreso"); await audit(page, "progreso");
    await go("/diario"); await audit(page, "diario");
    await go("/escanear"); await page.getByRole("button", { name: "Foto", exact: true }).click().catch(() => {}); await audit(page, "escanear-foto");
    await page.getByRole("button", { name: "Texto", exact: true }).click().catch(() => {}); await audit(page, "escanear-texto");
    await page.getByRole("button", { name: "Voz", exact: true }).click().catch(() => {}); await audit(page, "escanear-voz");

    await go("/diario");
    await page.evaluate((d) => sessionStorage.setItem("kai_draft", JSON.stringify(d)), {
      source: "text", text: "huevo y pan",
      items: [
        { name: "Huevo", name_en: "Egg", grams: 100, confidence: 0.9, per_g: { kcal: 1.5, protein_g: 0.12, carbs_g: 0.01, fat_g: 0.1 } },
        { name: "Pan", name_en: "Bread", grams: 50, confidence: 0.4, per_g: { kcal: 2.6, protein_g: 0.08, carbs_g: 0.5, fat_g: 0.03 } },
      ],
    });
    await go("/revisar"); await audit(page, "revisar");

    await go(`/comida/${noPhotoMealId}`); await audit(page, "comida-sin-foto");
    await go(`/comida/${photoMealId}`); await audit(page, "comida-con-foto");
    await go("/perfil"); await audit(page, "perfil");
    await go("/perfil/privacidad"); await audit(page, "privacidad");

    // Admin
    await context.clearCookies();
    const adminId = await createUser({ email: `e2e-audit-admin-${run.runId}-${Math.floor(Math.random() * 1e4)}@example.test`.toLowerCase(), name: "E2E audit admin", role: "admin" });
    const { createSession } = await import("../support/db");
    const { BASE_URL } = await import("../support/env");
    await context.addCookies([{ name: "kai_session", value: await createSession(adminId, "e2e-audit-admin"), domain: new URL(BASE_URL).hostname, path: "/", httpOnly: true, sameSite: "Lax" }]);
    await go("/admin"); await audit(page, "admin");
    await go("/admin/actividad"); await audit(page, "admin-actividad");

    // Flows with the demo user
    await context.clearCookies();
    const fu = await throwawayUser(run.runId, "audit-flows", {}, context);
    const { noPhotoMealId: fMeal } = await seedDemo(fu.id);
    const flow = async (task: string, fn: (c: Counter) => Promise<Row | void>) => {
      const c = new Counter();
      try { const extra = await fn(c); flowsOut.push(c.result(task, extra ?? {})); }
      catch (e) { flowsOut.push(c.result(task, { error: String(e).slice(0, 300), completed: false })); }
      save();
    };

    await flow("Registrar agua (1 vaso)", async (c) => {
      await go("/"); c.t0 = Date.now();
      const card = page.locator(".card").filter({ hasText: "Agua" });
      await c.click(card.getByRole("button", { name: "Agregar un vaso" }), "Agregar un vaso");
      await page.waitForTimeout(500);
      return { result: (await card.textContent())?.replace(/\s+/g, " ").slice(0, 80) };
    });

    await flow("Registrar peso y ver el nuevo maximo", async (c) => {
      await go("/progreso"); c.t0 = Date.now();
      await c.click(page.getByRole("button", { name: "Peso" }), "Peso");
      await c.fill(page.getByLabel("Peso en kg"), "99", "Peso en kg = 99");
      await c.click(page.getByRole("button", { name: "Guardar", exact: true }), "Guardar");
      await page.waitForTimeout(1000);
      const body = (await page.locator("main").innerText()).replace(/\s+/g, " ");
      return { maxVisibleOnScreen: /99/.test(body), note: "max counted as seen when 99 appears on Progreso without extra taps" };
    });

    await flow("Abrir ayer", async (c) => {
      await go("/diario"); c.t0 = Date.now();
      await c.click(page.getByRole("main").getByRole("link", { name: "Ayer", exact: true }).first(), "Ayer");
      await page.waitForLoadState("domcontentloaded");
      return { url: page.url() };
    });

    await flow("Editar gramos de una comida guardada", async (c) => {
      await go("/diario"); c.t0 = Date.now();
      await c.click(page.getByRole("link", { name: /Avena con fruta/ }).first(), "abrir comida (Diario)");
      await page.waitForURL(/\/comida\//);
      // El detalle solo muestra el resumen; los gramos se editan en Revisar (botón "Editar alimentos y cantidades").
      await c.click(page.getByRole("button", { name: "Editar alimentos y cantidades" }), "Editar alimentos y cantidades");
      await page.waitForURL(/\/revisar/);
      const grams = page.getByLabel("Gramos").first();
      await c.fill(grams, "250", "Gramos = 250");
      await c.click(page.getByRole("button", { name: "Guardar cambios" }), "Guardar cambios");
      await page.waitForTimeout(1000);
      return { mealId: fMeal };
    });

    await flow("Texto a Revisar (describe simulado) y Guardar", async (c) => {
      await page.route("**/api/describe", (r) => ok(r, { items: [
        { name: "Huevo", name_en: "Egg", grams: 100, confidence: 0.9, per_g: { kcal: 1.5, protein_g: 0.12, carbs_g: 0.01, fat_g: 0.1 } },
        { name: "Pan", name_en: "Bread", grams: 50, confidence: 0.8, per_g: { kcal: 2.6, protein_g: 0.08, carbs_g: 0.5, fat_g: 0.03 } },
      ], notes: "" }));
      await go("/"); c.t0 = Date.now();
      await go("/escanear");
      await c.click(page.getByRole("button", { name: "Texto", exact: true }), "pestana Texto");
      await c.fill(page.locator("textarea"), "huevo y pan", "descripcion");
      await c.click(page.getByRole("button", { name: "Calcular calorías" }), "Calcular calorías");
      await page.waitForURL(/\/revisar$/, { timeout: 30_000 });
      await c.click(page.getByRole("button", { name: "Guardar", exact: true }), "Guardar");
      await page.waitForURL(/\?d=/, { timeout: 30_000 });
      return { note: "navigation to /escanear counted as direct (bottom-nav tap not included)" };
    });

    // Photo flow: Escanear > Foto (gallery input), note field, analyze mocked, Revisar, x2 chip, Guardar.
    await flow("Foto (analyze simulado), nota, x2 y Guardar", async (c) => {
      await page.route("**/api/analyze", (r) => r.request().method() === "POST"
        ? ok(r, { items: [
          { name: "Arroz con pollo", name_en: "Chicken rice", grams: 250, confidence: 0.85, per_g: { kcal: 1.6, protein_g: 0.1, carbs_g: 0.2, fat_g: 0.04 } },
          { name: "Ensalada", name_en: "Salad", grams: 80, confidence: 0.7, per_g: { kcal: 0.2, protein_g: 0.01, carbs_g: 0.03, fat_g: 0.01 } },
        ], notes: "" })
        : ok(r, { remaining: 5 }));
      await go("/escanear");
      await audit(page, "escanear-foto-nota");
      c.t0 = Date.now();
      await c.fill(page.getByLabel(/Detalles del plato/), "porcion grande", "nota (Detalles del plato)");
      await page.locator('input[type="file"]').nth(1).setInputFiles(MEAL_JPG);
      c.clicks++; c.steps.push("select photo from gallery (file input, counted as 1 tap)");
      await page.waitForURL(/\/revisar$/, { timeout: 30_000 });
      await c.click(page.getByRole("button", { name: /Duplicar la cantidad de/ }).first(), "chip x2");
      await c.click(page.getByRole("button", { name: "Guardar", exact: true }), "Guardar");
      await page.waitForURL(/\?d=/, { timeout: 30_000 });
      await page.unroute("**/api/analyze");
    });

    // Voice flow: fake SpeechRecognition (both constructors, like spec 16), dictation, Calcular, Revisar, Guardar.
    await flow("Voz (dictado simulado) a Revisar y Guardar", async (c) => {
      await page.addInitScript(() => {
        class SR {
          lang = ""; interimResults = false; continuous = false;
          onresult: ((e: unknown) => void) | null = null; onend: (() => void) | null = null; onerror: ((e: unknown) => void) | null = null;
          start() { setTimeout(() => this.onresult?.({ results: [Object.assign([{ transcript: "dos huevos con pan" }], { isFinal: true })] }), 50); }
          stop() { this.onend?.(); }
        }
        const w = window as unknown as { webkitSpeechRecognition: unknown; SpeechRecognition: unknown };
        w.webkitSpeechRecognition = SR; w.SpeechRecognition = SR;
      });
      await go("/escanear"); c.t0 = Date.now();
      await c.click(page.getByRole("button", { name: "Voz", exact: true }), "pestana Voz");
      await c.click(page.getByRole("button", { name: "Dictar por voz" }), "Dictar por voz");
      await page.waitForFunction(() => ((document.querySelector("textarea") as HTMLTextAreaElement | null)?.value.length ?? 0) > 1);
      await c.click(page.getByRole("button", { name: "Calcular calorías" }), "Calcular calorías");
      await page.waitForURL(/\/revisar$/, { timeout: 30_000 });
      await c.click(page.getByRole("button", { name: "Guardar", exact: true }), "Guardar");
      await page.waitForURL(/\?d=/, { timeout: 30_000 });
      return { note: "uses the /api/describe mock from the text flow (still registered); dictation is stubbed; Voz tab is already a Tab step" };
    });

    save();
  });
});
