import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { test, expect } from "../fixtures";
import { ROOT } from "../support/env";
import type { UserKey } from "../support/run";

const SCREENS = resolve(ROOT, "docs/qa/screens");

const PAGES: { name: string; path: string; as?: UserKey; ready: string }[] = [
  { name: "login", path: "/login", ready: "Toma una foto." },
  { name: "hoy", path: "/", as: "user", ready: "Comidas de hoy" },
  { name: "escanear", path: "/escanear", as: "user", ready: "Encuadra todo el plato" },
  { name: "diario", path: "/diario", as: "user", ready: "Todo lo que comiste" },
  { name: "progreso", path: "/progreso", as: "user", ready: "Calorías promedio" },
  { name: "perfil", path: "/perfil", as: "user", ready: "Privacidad y datos" },
  { name: "privacidad-datos", path: "/perfil/privacidad", as: "user", ready: "Sesiones activas" },
  { name: "admin", path: "/admin", as: "admin", ready: "Autorizar a alguien" },
  { name: "privacidad", path: "/privacidad", ready: "Qué guardamos" },
  { name: "404", path: "/no-existe-e2e", as: "user", ready: "No encontramos esta página" },
];

test.describe("@responsive prueba rápida de diseño (tablet / escritorio)", () => {
  for (const pg of PAGES) {
    test(`@responsive ${pg.name}: se renderiza, sin desbordamiento horizontal, captura de pantalla`, async ({ page, loginAs, allowConsole }, testInfo) => {
      if (pg.name === "404") allowConsole(/status of 404/);
      if (pg.as) await loginAs(pg.as);
      await page.goto(pg.path);
      await expect(page.getByText(pg.ready, { exact: false }).first()).toBeVisible();
      await page.waitForLoadState("networkidle").catch(() => {});
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, "no horizontal scroll").toBeLessThanOrEqual(1);
      // Interactive elements stay inside the viewport.
      const offscreen = await page.evaluate(() => [...document.querySelectorAll("a, button, input, select, textarea")]
        .filter((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && s.visibility !== "hidden" && (r.right > window.innerWidth + 1 || r.left < -1); })
        .map((e) => (e.textContent || e.getAttribute("aria-label") || e.tagName).trim().slice(0, 40)));
      expect(offscreen, "controls outside the viewport").toEqual([]);
      mkdirSync(SCREENS, { recursive: true });
      await page.screenshot({ path: resolve(SCREENS, `${testInfo.project.name}-${pg.name}.png`), fullPage: true });
    });
  }
});
