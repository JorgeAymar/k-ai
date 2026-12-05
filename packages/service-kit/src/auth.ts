import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { importSPKI, jwtVerify } from "jose";
import { InternalClaims } from "@kai/contracts";

export const INTERNAL_AUDIENCE = "kai-services";
export const INTERNAL_ISSUER = "kai-web";

export type AuthVars = { userId: string; role: "user" | "admin" };

let keyPromise: Promise<CryptoKey> | undefined;

/** Carga la clave pública ES256 (PEM) desde INTERNAL_JWT_PUBLIC_KEY. */
function publicKey(): Promise<CryptoKey> {
  const pem = process.env.INTERNAL_JWT_PUBLIC_KEY;
  if (!pem) throw new Error("INTERNAL_JWT_PUBLIC_KEY no configurada");
  keyPromise ??= importSPKI(pem, "ES256");
  return keyPromise;
}

/**
 * Verifica el JWT interno firmado por `web`. El userId SOLO sale de aquí:
 * nunca del body, query ni path. Responde 401 sin detalles.
 */
export const requireUser = createMiddleware<{ Variables: AuthVars }>(async (c, next) => {
  const header = c.req.header("authorization");
  if (!header?.startsWith("Bearer ")) throw new HTTPException(401);
  try {
    const { payload } = await jwtVerify(header.slice(7), await publicKey(), {
      algorithms: ["ES256"],
      audience: INTERNAL_AUDIENCE,
      issuer: INTERNAL_ISSUER,
      maxTokenAge: "120s",
    });
    const claims = InternalClaims.parse(payload);
    c.set("userId", claims.sub);
    c.set("role", claims.role);
  } catch {
    throw new HTTPException(401);
  }
  await next();
});
