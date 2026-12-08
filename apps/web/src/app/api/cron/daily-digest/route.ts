import { cronAuthorized } from "@/lib/cron-auth";
import { runDailyDigest, runEveningEmail } from "@/lib/digest";
import { audit, errorCode } from "@/lib/audit";

export const dynamic = "force-dynamic";

/** Lo llama el contenedor "cron" cada 15 minutos con Authorization: Bearer CRON_SECRET. */
export async function POST(req: Request) {
  if (!cronAuthorized(req)) {
    await audit(null, "cron_denied", undefined, { outcome: "denied", meta: { path: "/api/cron/daily-digest" } });
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  let r: Awaited<ReturnType<typeof runDailyDigest>> & { eveningSent: number; eveningFailed: number };
  try {
    const morning = await runDailyDigest();
    const evening = await runEveningEmail();
    r = { ...morning, eveningSent: evening.sent, eveningFailed: evening.failed };
  } catch (e) {
    await audit(null, "cron_digest", undefined, { outcome: "error", meta: { error: errorCode(e) } });
    throw e;
  }
  await audit(null, "cron_digest", undefined, { outcome: r.failed || r.eveningFailed ? "error" : "ok", meta: r });
  return Response.json(r);
}
