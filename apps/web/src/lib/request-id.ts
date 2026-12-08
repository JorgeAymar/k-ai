import "server-only";
import { randomUUID } from "node:crypto";
import { headers } from "next/headers";

const VALID = /^[A-Za-z0-9-]{8,64}$/;

/** Id de correlación de la petición actual (lo pone proxy.ts). Fuera de una petición se genera uno. */
export async function requestId(): Promise<string> {
  try {
    const id = (await headers()).get("x-request-id");
    if (id && VALID.test(id)) return id;
  } catch { /* fuera de una petición */ }
  return randomUUID();
}
