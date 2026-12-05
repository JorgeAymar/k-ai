import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Loads the repo-root .env into process.env (without overriding values already set) so the suite can
 * build the DB admin URL at runtime. Nothing from .env is ever written to disk by the suite.
 */
export const ROOT = resolve(__dirname, "../../..");
export const E2E_DIR = resolve(__dirname, "..");

let loaded = false;
export function loadEnv() {
  if (loaded) return;
  loaded = true;
  const file = resolve(ROOT, ".env");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || line.trimStart().startsWith("#")) continue;
    const [, k, raw] = m;
    const v = raw!.replace(/^(['"])(.*)\1$/, "$2");
    if (process.env[k!] === undefined) process.env[k!] = v;
  }
}

loadEnv();

export const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

/** Admin connection to the local PostgreSQL (port 55432). Credentials come from env (.env), never from files. */
export function dbUrl() {
  if (process.env.E2E_DATABASE_URL) return process.env.E2E_DATABASE_URL;
  const u = process.env.POSTGRES_USER, p = process.env.POSTGRES_PASSWORD;
  if (!u || !p) throw new Error("POSTGRES_USER / POSTGRES_PASSWORD missing (root .env or env vars)");
  const host = process.env.E2E_DB_HOST ?? "127.0.0.1";
  const port = process.env.E2E_DB_PORT ?? "55432";
  const name = process.env.E2E_DB_NAME ?? "kai";
  return `postgres://${encodeURIComponent(u)}:${encodeURIComponent(p)}@${host}:${port}/${name}`;
}

/** Real admin account: the suite must never use or modify it. */
export const REAL_ADMIN_EMAIL = (process.env.ADMIN_EMAIL ?? "").toLowerCase();
