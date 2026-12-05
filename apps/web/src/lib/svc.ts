import "server-only";
import { SignJWT, importPKCS8 } from "jose";
import type { User } from "./session";

type Svc = "profile" | "meal_log" | "vision" | "nutrition";
const BASE: Record<Svc, string | undefined> = {
  profile: process.env.SVC_PROFILE_URL,
  meal_log: process.env.SVC_MEAL_LOG_URL,
  vision: process.env.SVC_VISION_URL,
  nutrition: process.env.SVC_NUTRITION_URL,
};

let keyP: Promise<CryptoKey> | undefined;
const key = () => (keyP ??= importPKCS8(process.env.INTERNAL_JWT_PRIVATE_KEY!.replace(/\\n/g, "\n"), "ES256"));

/** JWT interno de 60 s: la única forma en que un servicio sabe quién es el usuario. */
async function token(user: Pick<User, "id" | "role">) {
  return new SignJWT({ role: user.role }).setProtectedHeader({ alg: "ES256" }).setSubject(user.id)
    .setIssuer("kai-web").setAudience("kai-services").setIssuedAt().setExpirationTime("60s").sign(await key());
}

export class SvcError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function svc<T = unknown>(
  user: Pick<User, "id" | "role">, name: Svc, path: string,
  init: { method?: string; json?: unknown; body?: BodyInit } = {},
): Promise<T> {
  const headers: Record<string, string> = { authorization: `Bearer ${await token(user)}` };
  if (init.json !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`${BASE[name]}${path}`, {
    method: init.method ?? "GET", headers, cache: "no-store",
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  });
  if (!res.ok) {
    const msg = await res.json().then((j: { error?: string }) => j.error).catch(() => undefined);
    throw new SvcError(res.status, msg || `Error ${res.status}`);
  }
  return res.json() as Promise<T>;
}

/** Variante que devuelve la respuesta cruda (para fotos). */
export async function svcRaw(user: Pick<User, "id" | "role">, name: Svc, path: string) {
  return fetch(`${BASE[name]}${path}`, { headers: { authorization: `Bearer ${await token(user)}` }, cache: "no-store" });
}
