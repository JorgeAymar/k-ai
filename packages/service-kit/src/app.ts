import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { bodyLimit } from "hono/body-limit";
import { randomUUID } from "node:crypto";
import pino from "pino";
import type { AuthVars } from "./auth";

// Logs sin datos personales: redacta cualquier campo sensible por si acaso.
export const log = pino({
  redact: ["req.headers.authorization", "email", "*.email", "weight_kg", "items", "image"],
});

/** Datos de un error que se pueden registrar: sin mensaje (puede llevar parámetros de consultas o texto del usuario). */
export function safeError(err: unknown) {
  const e = err as { name?: string; code?: string; cause?: { code?: string } } | null;
  return { error: e?.name ?? "Error", code: e?.code ?? e?.cause?.code };
}

// Debe ser mayor que MAX_IMAGE_MB de vision-svc (la foto viaja como multipart).
const MAX_BODY_BYTES = (Number(process.env.MAX_BODY_MB) || 12) * 1024 * 1024;

const REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

export function createService(name: string) {
  const app = new Hono<{ Variables: AuthVars & { requestId: string } }>();
  // Un registro JSON por petición, con el id de correlación que envía web (x-request-id), y se devuelve en la respuesta.
  app.use(async (c, next) => {
    const got = c.req.header("x-request-id");
    const requestId = got && REQUEST_ID.test(got) ? got : randomUUID();
    const t0 = performance.now();
    c.set("requestId", requestId);
    await next();
    c.res.headers.set("x-request-id", requestId);
    if (c.req.path === "/healthz") return;
    log.info({
      service: name, requestId, method: c.req.method, path: c.req.path, status: c.res.status,
      ms: Math.round(performance.now() - t0), userId: c.get("userId"),
    }, "request");
  });
  app.use(secureHeaders());
  app.use(bodyLimit({ maxSize: MAX_BODY_BYTES }));
  app.get("/healthz", (c) => c.json({ ok: true, service: name }));
  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message || "error" }, err.status);
    log.error({ service: name, requestId: c.get("requestId"), ...safeError(err) }, "unhandled");
    return c.json({ error: "internal" }, 500);
  });
  return app;
}
