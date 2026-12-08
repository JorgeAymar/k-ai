import { cronAuthorized } from "@/lib/cron-auth";
import { runPush } from "@/lib/push";
import { audit, errorCode } from "@/lib/audit";

export const dynamic = "force-dynamic";

/** Lo llama el contenedor "cron" cada 5 minutos con Authorization: Bearer CRON_SECRET. */
export async function POST(req: Request) {
  if (!cronAuthorized(req)) {
    await audit(null, "cron_denied", undefined, { outcome: "denied", meta: { path: "/api/cron/push" } });
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  let r: Awaited<ReturnType<typeof runPush>>;
  try {
    r = await runPush();
  } catch (e) {
    await audit(null, "cron_push", undefined, { outcome: "error", meta: { error: errorCode(e) } });
    throw e;
  }
  await audit(null, "cron_push", undefined, { outcome: r.failed ? "error" : "ok", meta: { candidates: r.candidates, sent: r.sent, skipped: r.skipped, failed: r.failed } });
  return Response.json(r);
}
