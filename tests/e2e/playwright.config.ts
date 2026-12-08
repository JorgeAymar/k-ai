import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { BASE_URL } from "./support/env";

/** Chrome channel if installed; otherwise the bundled Chromium (chromium-1254) from the Playwright cache. */
function browserLaunch(): { channel?: string; launchOptions?: { executablePath: string } } {
  if (process.env.E2E_CHROMIUM_PATH) return { launchOptions: { executablePath: process.env.E2E_CHROMIUM_PATH } };
  if (existsSync("/Applications/Google Chrome.app") || existsSync("/usr/bin/google-chrome")) return { channel: "chrome" };
  const base = join(homedir(), "Library/Caches/ms-playwright/chromium-1254");
  const mac = existsSync(base) ? readdirSync(base).find((d) => d.startsWith("chrome-mac")) : undefined;
  const app = mac ? readdirSync(join(base, mac)).find((d) => d.endsWith(".app")) : undefined;
  if (mac && app) {
    const dir = join(base, mac, app, "Contents/MacOS");
    const bin = readdirSync(dir)[0];
    if (bin) return { launchOptions: { executablePath: join(dir, bin) } };
  }
  return {};
}

const browser = browserLaunch();
const common = { ...browser, locale: "es-CL", timezoneId: "America/Mexico_City" };

export default defineConfig({
  testDir: "./specs",
  outputDir: "./test-results",
  globalSetup: "./global-setup.ts",
  globalTeardown: "./global-teardown.ts",
  // One worker: the dev server compiles on demand and the AI (Ollama) handles one analysis per user at a time.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { outputFolder: "./report", open: "never" }]],
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
    navigationTimeout: 60_000,
    actionTimeout: 20_000,
  },
  projects: [
    { name: "mobile", use: { ...devices["iPhone 14"], ...common, defaultBrowserType: "chromium" }, grepInvert: /@responsive/ },
    { name: "tablet", use: { ...devices["iPad (gen 7)"], ...common, defaultBrowserType: "chromium" }, grep: /@smoke|@responsive/ },
    { name: "desktop", use: { viewport: { width: 1440, height: 900 }, ...common }, grep: /@smoke|@responsive/ },
  ],
});
