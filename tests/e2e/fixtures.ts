import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";
import { createSession, db, nowIn } from "./support/db";
import { loadRun, type RunState, type UserKey } from "./support/run";
import { BASE_URL } from "./support/env";

type ConsoleEntry = { type: string; text: string; url?: string };

type Fixtures = {
  run: RunState;
  /** Signs the page's context in as a seeded test user (new DB session + cookie). Returns the user. */
  loginAs: (key: UserKey, ctx?: BrowserContext) => Promise<{ id: string; email: string }>;
  /** Console errors matching these patterns are expected in this test (e.g. a deliberate 401/404). */
  allowConsole: (...patterns: RegExp[]) => void;
  allowList: RegExp[];
  /** Keep the PWA install banner (default: pre-dismissed). */
  pwaBanner: boolean;
  /** Auto fixture: records console/pageerror of every page; call it with extra contexts created by a test. */
  consoleGuard: (ctx: BrowserContext) => void;
};

/**
 * console.error messages that are not app bugs. Each entry is explained:
 *  - "Failed to load resource ... 401/404" is emitted by Chromium itself for deliberate negative tests;
 *    tests that expect it opt in via allowConsole() instead of being globally allowed here.
 */
const GLOBAL_ALLOWED: RegExp[] = [];

export const test = base.extend<Fixtures>({
  run: async ({}, use) => { await use(loadRun()); },

  // Every test acts as a distinct client IP: the app's in-memory rate limits are keyed by x-real-ip and would
  // otherwise make repeated local runs flaky (they are not reset between runs of the dev server).
  extraHTTPHeaders: async ({}, use) => {
    const run = loadRun();
    await use({ "x-real-ip": `${run.ipPrefix}.${1 + Math.floor(Math.random() * 250)}` });
  },

  loginAs: async ({ context, run }, use) => {
    await use(async (key, ctx = context) => {
      const u = run.users[key];
      const token = await createSession(u.id, `e2e-${key}`);
      const url = new URL(BASE_URL);
      await ctx.addCookies([{ name: "kai_session", value: token, domain: url.hostname, path: "/", httpOnly: true, sameSite: "Lax" }]);
      return u;
    });
  },

  allowList: async ({}, use) => { await use([]); },
  allowConsole: async ({ allowList }, use) => { await use((...p) => { allowList.push(...p); }); },

  pwaBanner: [false, { option: true }],

  consoleGuard: [async ({ context, allowList, pwaBanner }, use, testInfo) => {
    // Next.js dev tooling (indicator "N" button / dev overlay portal) floats over the bottom navigation in
    // dev mode only; it is not part of the app, so it is hidden. Runtime errors are still caught below.
    await context.addInitScript(() => {
      const css = "nextjs-portal{display:none!important}";
      const add = () => { const s = document.createElement("style"); s.textContent = css; document.documentElement.appendChild(s); };
      if (document.documentElement) add(); else document.addEventListener("DOMContentLoaded", add);
    });
    // The iOS "Instala K-AI" hint (4 s after load) covers the lower part of the screen; it has its own test.
    if (!pwaBanner) await context.addInitScript(() => { try { localStorage.setItem("kai_install_dismissed", "1"); } catch { /* opaque origin */ } });
    const entries: ConsoleEntry[] = [];
    const pageErrors: string[] = [];
    const hook = (p: Page) => {
      p.on("console", (m) => {
        if (["log", "warning", "error", "info"].includes(m.type())) entries.push({ type: m.type(), text: m.text(), url: m.location()?.url });
      });
      p.on("pageerror", (e) => pageErrors.push(`${e.name}: ${e.message}\n${e.stack ?? ""}`));
    };
    const track = (ctx: BrowserContext) => { ctx.pages().forEach(hook); ctx.on("page", hook); };
    track(context);
    await use(track);
    const allowed = [...GLOBAL_ALLOWED, ...allowList];
    const errors = entries.filter((e) => e.type === "error" && !allowed.some((r) => r.test(e.text)));
    const body = [
      ...entries.map((e) => `[${e.type}] ${e.text}${e.url ? `  (${e.url})` : ""}`),
      ...pageErrors.map((e) => `[pageerror] ${e}`),
    ].join("\n");
    if (body) await testInfo.attach("browser-console.txt", { body, contentType: "text/plain" });
    if (testInfo.status === testInfo.expectedStatus) {
      expect.soft(pageErrors, "uncaught page errors").toEqual([]);
      expect.soft(errors.map((e) => e.text), "unexpected console.error").toEqual([]);
    }
  }, { auto: true }],
});

export { expect };
export { db, nowIn };

/** The dev-mode box on the code step: "Modo desarrollo · código <b class=font-mono>1234</b>". */
export async function devCode(page: Page): Promise<string> {
  const b = page.locator("b.font-mono").last();
  await expect(b).toHaveText(/^\d{4}$/, { timeout: 30_000 });
  return (await b.textContent())!.trim();
}

/** A 4-digit code different from the real one. */
export const wrongCode = (code: string) => String((Number(code) + 1) % 10_000).padStart(4, "0");

/** Visible app alerts (excludes Next's empty route announcer, which also has role="alert"). */
export const alertOf = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');
