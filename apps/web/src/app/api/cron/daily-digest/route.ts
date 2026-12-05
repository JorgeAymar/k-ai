import { timingSafeEqual } from "node:crypto";
import { runDailyDigest } from "@/lib/digest";

export const dynamic = "force-dynamic";

/** Lo llama el contenedor "cron" cada 15 minutos con Authorization: Bearer CRON_SECRET. */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (secret.length < 32 || got.length !== secret.length || !timingSafeEqual(Buffer.from(got), Buffer.from(secret))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return Response.json(await runDailyDigest());
}
