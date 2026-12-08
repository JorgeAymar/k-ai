import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { dbUrl, REAL_ADMIN_EMAIL } from "./env";

let pool: Pool | undefined;
export const db = () => (pool ??= new Pool({ connectionString: dbUrl(), max: 4 }));
export async function closeDb() { await pool?.end(); pool = undefined; }

export const TZ = "America/Mexico_City";
/** CONSENT_VERSION of apps/web/src/lib/consent.ts (read at runtime so the suite follows policy bumps). */
export function consentVersion(): string {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const src: string = require("node:fs").readFileSync(require("node:path").resolve(__dirname, "../../../apps/web/src/lib/consent.ts"), "utf8");
  const m = /CONSENT_VERSION\s*=\s*"([^"]+)"/.exec(src);
  if (!m) throw new Error("CONSENT_VERSION not found");
  return m[1]!;
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Local date (YYYY-MM-DD) and time (HH:MM) in the profile time zone. */
export function nowIn(tz = TZ, at = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
export function addDays(d: string, n: number) {
  const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10);
}

export type SeedUser = {
  email: string; role?: "user" | "admin"; name?: string | null;
  lastLogin?: boolean; consent?: boolean; profile?: boolean; locale?: string;
};

function assertTestEmail(email: string) {
  if (!/^e2e-[a-z0-9-]+@example\.test$/.test(email) || email === REAL_ADMIN_EMAIL) throw new Error(`refusing to touch non-test account ${email}`);
}

export async function createUser(u: SeedUser): Promise<string> {
  assertTestEmail(u.email);
  const id = randomUUID();
  await db().query(
    `insert into auth.users (id, email, name, role, status, timezone, locale, consent_version, consent_at, last_login_at, daily_email)
     values ($1,$2,$3,$4,'active',$5,$6,$7,$8,$9,true)`,
    [id, u.email, u.name ?? null, u.role ?? "user", TZ, u.locale ?? "es",
      u.consent === false ? null : consentVersion(), u.consent === false ? null : new Date(),
      u.lastLogin === false ? null : new Date()],
  );
  if (u.profile !== false) await seedProfile(id);
  return id;
}

export async function seedProfile(userId: string) {
  const c = await db().connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.user_id', $1, true)", [userId]);
    await c.query(`insert into profile.profiles (user_id, sex, birth_year, height_cm, activity, goal, weekly_rate_kg, target_weight_kg)
      values ($1,'female',1990,165,'moderate','lose',0.5,60)`, [userId]);
    await c.query(`insert into profile.targets (id, user_id, kcal, protein_g, carbs_g, fat_g, water_glasses, from_date)
      values ($1,$2,1800,110,190,60,8,'2020-01-01')`, [randomUUID(), userId]);
    await c.query(`insert into profile.weights (id, user_id, date, kg) values ($1,$2,$3,68)`, [randomUUID(), userId, addDays(nowIn().date, -3)]);
    await c.query("commit");
  } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
}

/** Creates a browser session row (same scheme as apps/web/src/lib/session.ts) and returns the cookie token. */
export async function createSession(userId: string, userAgent = "e2e"): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db().query(
    `insert into auth.sessions (id, token_hash, user_id, user_agent, expires_at) values ($1,$2,$3,$4, now() + interval '1 day')`,
    [randomUUID(), sha256(token), userId, userAgent],
  );
  return token;
}

/** Inserts a meal (+1 item) directly, for screens that must not depend on the AI. */
export async function seedMeal(userId: string, o: { date: string; time?: string; title: string; type?: string; kcal?: number }) {
  const id = randomUUID();
  const kcal = o.kcal ?? 400;
  const c = await db().connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.user_id', $1, true)", [userId]);
    const eaten = zonedToUtc(o.date, o.time ?? "13:00");
    await c.query(`insert into meal_log.meals (id, user_id, eaten_at, local_date, type, source, title) values ($1,$2,$3,$4,$5,'manual',$6)`,
      [id, userId, eaten, o.date, o.type ?? "lunch", o.title]);
    await c.query(`insert into meal_log.meal_items (id, meal_id, user_id, name, grams, kcal, protein_g, carbs_g, fat_g, food_ref, user_edited)
      values ($1,$2,$3,$4,200,$5,20,40,10,null,false)`, [randomUUID(), id, userId, `${o.title} item`, kcal]);
    await c.query("commit");
  } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
  return id;
}

/** Mexico City is UTC-6 all year (no DST since 2022). */
function zonedToUtc(date: string, time: string) { return new Date(`${date}T${time}:00-06:00`).toISOString(); }

export async function mealsOf(userId: string) {
  const { rows } = await db().query(`select id, title, type, local_date::text as local_date, source, photo_key,
      (select count(*)::int from meal_log.meal_items i where i.meal_id = m.id) as items
    from meal_log.meals m where user_id = $1 order by created_at`, [userId]);
  return rows as { id: string; title: string; type: string; local_date: string; source: string; photo_key: string | null; items: number }[];
}

/** Seeds one chat conversation with a user and an assistant message (auth.chat_*). Returns the conversation id. */
export async function seedChatConversation(userId: string, o: { title: string; user: string; assistant: string }): Promise<string> {
  const { rows } = await db().query(`insert into auth.chat_conversations (id, user_id, title, message_count) values (gen_random_uuid(), $1, $2, 2) returning id`, [userId, o.title]);
  const id = rows[0].id as string;
  await db().query(`insert into auth.chat_messages (id, conversation_id, user_id, role, content, had_photo, created_at) values (gen_random_uuid(), $1, $4, 'user', $2, false, now()), (gen_random_uuid(), $1, $4, 'assistant', $3, false, now() + interval '1 second')`, [id, o.user, o.assistant, userId]);
  return id;
}

export async function chatCounts(userId: string) {
  const { rows } = await db().query(`select (select count(*)::int from auth.chat_conversations where user_id = $1) as conversations,
    (select count(*)::int from auth.chat_messages m join auth.chat_conversations c on c.id = m.conversation_id where c.user_id = $1) as messages`, [userId]);
  return rows[0] as { conversations: number; messages: number };
}

export async function userRow(email: string) {
  const { rows } = await db().query(`select * from auth.users where email = $1`, [email]);
  return rows[0] as Record<string, unknown> | undefined;
}

/**
 * Deletes every row created by test accounts (all e2e-*@example.test users, this run and stale ones) in every
 * schema, by user_id. Returns the deleted ids so the caller can remove their S3 objects (u/<id>/).
 */
export async function cleanupTestUsers(): Promise<{ users: number; invites: number; ids: string[] }> {
  const c = await db().connect();
  try {
    const { rows } = await c.query(`select id, email from auth.users where email like 'e2e-%@example.test'`);
    const ids = rows.filter((r) => /^e2e-.*@example\.test$/.test(r.email) && r.email !== REAL_ADMIN_EMAIL).map((r) => r.id as string);
    await c.query("begin");
    let invites = 0;
    if (ids.length) {
      for (const t of ["meal_log.meal_items", "meal_log.meals", "meal_log.water", "profile.weights", "profile.targets", "profile.profiles", "vision.jobs"]) {
        await c.query(`delete from ${t} where user_id = any($1::uuid[])`, [ids]);
      }
      await c.query(`delete from auth.chat_messages where conversation_id in (select id from auth.chat_conversations where user_id = any($1::uuid[]))`, [ids]);
      await c.query(`delete from auth.chat_conversations where user_id = any($1::uuid[])`, [ids]);
      invites = (await c.query(`delete from auth.invites where created_by = any($1::uuid[]) or used_by = any($1::uuid[])`, [ids])).rowCount ?? 0;
      await c.query(`delete from auth.audit_log where actor_id = any($1::uuid[])`, [ids]);
      await c.query(`delete from auth.sessions where user_id = any($1::uuid[])`, [ids]);
      await c.query(`delete from auth.users where id = any($1::uuid[])`, [ids]);
    }
    // Tokens (and legacy invites, a table no longer written by the app) addressed to test e-mails (also those whose user never got created).
    await c.query(`delete from auth.login_tokens where email like 'e2e-%@example.test'`);
    await c.query(`delete from auth.login_failures where email like 'e2e-%@example.test'`);
    invites += (await c.query(`delete from auth.invites where email like 'e2e-%@example.test' or note like 'e2e-%'`)).rowCount ?? 0;
    await c.query("commit");
    return { users: ids.length, invites, ids };
  } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
}
