import { randomBytes } from "node:crypto";
import type { BrowserContext } from "@playwright/test";
import { createSession, createUser, type SeedUser } from "./db";
import { BASE_URL } from "./env";

/**
 * Creates a throwaway e2e-*@example.test account (removed by globalTeardown with every other e2e-* user)
 * and, when a context is given, signs it in. Use it for tests that must mutate account-level state
 * (consent, profile, onboarding) without touching the shared seeded users.
 */
export async function throwawayUser(runId: string, tag: string, o: Partial<SeedUser> = {}, ctx?: BrowserContext) {
  const email = `e2e-${tag}-${runId}-${randomBytes(2).toString("hex")}@example.test`.toLowerCase();
  const id = await createUser({ email, name: `E2E ${tag}`, ...o });
  if (ctx) {
    const token = await createSession(id, `e2e-${tag}`);
    await ctx.addCookies([{ name: "kai_session", value: token, domain: new URL(BASE_URL).hostname, path: "/", httpOnly: true, sameSite: "Lax" }]);
  }
  return { id, email };
}
