import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { E2E_DIR } from "./env";

/** Accounts seeded by globalSetup. Keys are stable; e-mails carry the run id. */
export const USER_KEYS = [
  "admin",    // test admin (role admin): /admin, invitations
  "user",     // main flows: Hoy, scan, review, diary, meal detail, progress
  "prof",     // /perfil: name, avatar, language, daily e-mail
  "privacy",  // /perfil/privacidad: retention, sessions, export
  "deleter",  // delete own account
  "pw",       // /crear-clave password change
  "login",    // password login (valid / invalid)
  "lock",     // lockout after 10 failures
  "code",     // "Entrar con un código"
  "first",    // first login: last_login_at NULL -> password + 4-digit code
  "victim",   // admin block / unblock / delete
] as const;
export type UserKey = (typeof USER_KEYS)[number];

export type RunState = {
  runId: string;
  password: string;                // random per run, kept only in .auth (gitignored)
  ipPrefix: string;                // per-run fake client IP prefix (in-memory rate limits are per IP)
  users: Record<UserKey, { id: string; email: string }>;
  extraIds: string[];              // ids of accounts created by the app during the run (invitation flow)
};

const DIR = resolve(E2E_DIR, ".auth");
const FILE = resolve(DIR, "run.json");

export function saveRun(s: RunState) { mkdirSync(DIR, { recursive: true }); writeFileSync(FILE, JSON.stringify(s, null, 2), { mode: 0o600 }); }
export function loadRun(): RunState {
  if (!existsSync(FILE)) throw new Error("run state missing: globalSetup did not run");
  return JSON.parse(readFileSync(FILE, "utf8"));
}
export const emailFor = (key: string, runId: string) => `e2e-${key}-${runId}@example.test`;
