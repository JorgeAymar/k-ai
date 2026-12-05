import { cronAuthorized } from "@/lib/cron-auth";
import { runDailyDigest } from "@/lib/digest";

export const dynamic = "force-dynamic";

/** Lo llama el contenedor "cron" cada 15 minutos con Authorization: Bearer CRON_SECRET. */
export async function POST(req: Request) {
  if (!cronAuthorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json(await runDailyDigest());
}
