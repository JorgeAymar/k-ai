import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { bodyLimit } from "hono/body-limit";
import pino from "pino";
import type { AuthVars } from "./auth";

// Logs sin datos personales: redacta cualquier campo sensible por si acaso.
export const log = pino({
  redact: ["req.headers.authorization", "email", "*.email", "weight_kg", "items", "image"],
});

export function createService(name: string) {
  const app = new Hono<{ Variables: AuthVars }>();
  app.use(secureHeaders());
  app.use(bodyLimit({ maxSize: 12 * 1024 * 1024 }));
  app.get("/healthz", (c) => c.json({ ok: true, service: name }));
  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message || "error" }, err.status);
    log.error({ service: name, err: err.message }, "unhandled");
    return c.json({ error: "internal" }, 500);
  });
  return app;
}
