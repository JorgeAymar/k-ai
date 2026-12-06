import "server-only";
import { headers } from "next/headers";

/**
 * IP del cliente. Producción: Cloudflare → nginx (real_ip con los rangos de Cloudflare) → app;
 * nginx sobrescribe X-Real-IP con la IP real, así que se usa primero. X-Forwarded-For solo como
 * respaldo (el primer valor lo puede inventar el cliente). Sin cabeceras (desarrollo): "local".
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-real-ip")?.trim() || h.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}
