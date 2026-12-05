import { existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import sharp from "sharp";
import { BASE_URL, E2E_DIR, ROOT } from "./support/env";
import { addDays, cleanupTestUsers, closeDb, createSession, createUser, nowIn, seedMeal } from "./support/db";
import { emailFor, saveRun, USER_KEYS, type RunState, type UserKey } from "./support/run";

/** Fixture images derived from the app's own (Pexels-licensed) assets, see docs/CREDITS.md. */
async function fixtures() {
  const meal = resolve(E2E_DIR, "fixtures/meal.generated.jpg");
  const avatar = resolve(E2E_DIR, "fixtures/avatar.generated.jpg");
  if (!existsSync(meal)) await sharp(resolve(ROOT, "apps/web/public/img/meal-lunch.webp")).resize(800).jpeg({ quality: 80 }).toFile(meal);
  if (!existsSync(avatar)) await sharp(resolve(ROOT, "apps/web/public/img/hero-vegetables.webp")).resize(300, 300, { fit: "cover" }).jpeg({ quality: 80 }).toFile(avatar);
}

/** First request to a not-yet-compiled Next dev route can take 20-40 s: compile everything up front. */
async function warmUp(token: string, mealId: string) {
  const routes = ["/login", "/privacidad", "/offline", "/baja", "/no-existe-e2e", "/", "/diario", "/progreso", "/perfil",
    "/perfil/privacidad", "/escanear", "/revisar", "/agregar", "/bienvenida", "/crear-clave", "/consentimiento", "/admin",
    `/comida/${mealId}`, "/api/foods?q=arroz", "/api/budget?date=" + nowIn().date, "/auth/verify"];
  const t0 = Date.now();
  for (const r of routes) {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 120_000);
    try {
      const res = await fetch(BASE_URL + r, { headers: { cookie: `kai_session=${token}` }, redirect: "manual", signal: ctl.signal });
      await res.arrayBuffer();
    } catch (e) { console.warn(`[e2e] warm-up ${r} failed: ${(e as Error).message}`); }
    finally { clearTimeout(timer); }
  }
  console.log(`[e2e] warm-up done in ${Math.round((Date.now() - t0) / 1000)} s`);
}

export default async function globalSetup() {
  const res = await fetch(BASE_URL + "/login").catch(() => null);
  if (!res) throw new Error(`Dev server not reachable at ${BASE_URL}. Start it first (the suite never starts it).`);

  const stale = await cleanupTestUsers();
  if (stale.users) console.log(`[e2e] removed ${stale.users} stale test users`);
  await fixtures();

  const runId = Date.now().toString(36) + randomBytes(2).toString("hex");
  // Random per-run password: letters + digits (passes passwordProblem), never written outside .auth/.
  const password = `Pw${randomBytes(9).toString("base64url").replace(/[^a-zA-Z0-9]/g, "x")}7a`;
  const ipPrefix = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  const users = {} as RunState["users"];
  for (const key of USER_KEYS) {
    const email = emailFor(key, runId);
    const id = await createUser({
      email, password,
      role: key === "admin" ? "admin" : "user",
      name: key === "victim" ? null : `E2E ${key}`,
      lastLogin: key !== "first",
    });
    users[key as UserKey] = { id, email };
  }
  const today = nowIn().date;
  const mealId = await seedMeal(users.user.id, { date: today, time: "08:00", title: "E2E desayuno sembrado", type: "breakfast", kcal: 350 });
  await seedMeal(users.user.id, { date: addDays(today, -8), title: "E2E comida semana pasada", kcal: 600 });
  saveRun({ runId, password, ipPrefix, users, extraIds: [] });

  const token = await createSession(users.admin.id, "e2e-warmup");
  await warmUp(token, mealId);
  await closeDb();
}
