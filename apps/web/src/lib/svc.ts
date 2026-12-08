import "server-only";
import { SignJWT, importPKCS8 } from "jose";
import type { User } from "./session";
import { requestId } from "./request-id";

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
  constructor(public status: number, message: string, public body?: Record<string, unknown>) { super(message); }
}

const ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Fallo de un servicio → registro de actividad. La ruta va sin query ni ids. */
async function serviceError(userId: string, name: Svc, method: string, path: string, rid: string, status?: number, cause?: unknown) {
  // Carga diferida: svc.ts no depende de la base de datos salvo cuando hay un fallo que registrar.
  const { audit, errorCode } = await import("./audit");
  await audit(userId, "service_error", undefined, {
    outcome: "error", requestId: rid,
    meta: { service: name, method, path: path.split("?")[0]!.replace(ID, ":id"), status, error: cause ? errorCode(cause) : undefined },
  });
}

/** Next conserva un `digest` ya puesto: así la pantalla de error muestra como "Referencia" el id de la petición. */
const withRef = <E>(e: E, rid: string): E => (e instanceof Error ? Object.assign(e, { digest: rid }) : e);

/** fetch al servicio con JWT interno e id de correlación. */
async function call(user: Pick<User, "id" | "role">, name: Svc, path: string, init: { method?: string; headers?: Record<string, string>; body?: BodyInit; signal?: AbortSignal }) {
  const rid = await requestId();
  const method = init.method ?? "GET";
  const headers = { ...init.headers, authorization: `Bearer ${await token(user)}`, "x-request-id": rid };
  let res: Response;
  try {
    res = await fetch(`${BASE[name]}${path}`, { method, headers, body: init.body, cache: "no-store", signal: init.signal });
  } catch (e) {
    await serviceError(user.id, name, method, path, rid, undefined, e);
    throw withRef(e, rid);
  }
  // 404 es una respuesta esperada (p. ej. "ya no existe"), no un fallo del servicio.
  if (!res.ok && res.status !== 404) await serviceError(user.id, name, method, path, rid, res.status);
  return { res, rid };
}

export async function svc<T = unknown>(
  user: Pick<User, "id" | "role">, name: Svc, path: string,
  init: { method?: string; json?: unknown; body?: BodyInit } = {},
): Promise<T> {
  const { res, rid } = await call(user, name, path, {
    method: init.method,
    headers: init.json !== undefined ? { "content-type": "application/json" } : {},
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => undefined) as Record<string, unknown> | undefined;
    const msg = typeof body?.error === "string" ? body.error : undefined;
    throw withRef(new SvcError(res.status, msg || `Error ${res.status}`, body), rid);
  }
  return res.json() as Promise<T>;
}

/** Variante que devuelve la respuesta cruda (para fotos). */
export async function svcRaw(user: Pick<User, "id" | "role">, name: Svc, path: string) {
  return (await call(user, name, path, {})).res;
}

/** POST que devuelve la respuesta cruda para leerla en streaming (asistente). El cuerpo puede ser JSON o multipart. */
export async function svcStream(user: Pick<User, "id" | "role">, name: Svc, path: string, init: { json?: unknown; body?: BodyInit; signal?: AbortSignal }) {
  return (await call(user, name, path, {
    method: "POST", signal: init.signal,
    headers: init.json !== undefined ? { "content-type": "application/json" } : {},
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  })).res;
}
