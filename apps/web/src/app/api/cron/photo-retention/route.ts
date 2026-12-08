import { cronAuthorized } from "@/lib/cron-auth";
import { purgeChatHistory, purgeExpiredAuthRows, runPhotoRetention } from "@/lib/retention";
import { audit, errorCode } from "@/lib/audit";

export const dynamic = "force-dynamic";

/** Lo llama el contenedor "cron" cada 6 h: retención de fotos de 30 días + limpieza de sesiones, códigos, actividad y historial del chat vencidos. */
export async function POST(req: Request) {
  if (!cronAuthorized(req)) {
    await audit(null, "cron_denied", undefined, { outcome: "denied", meta: { path: "/api/cron/photo-retention" } });
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const photos = await runPhotoRetention();
    const purged = await purgeExpiredAuthRows();
    const chat = await purgeChatHistory();
    await audit(null, "cron_retention", undefined, { outcome: photos.failed ? "error" : "ok", meta: { ...photos, ...purged, chat_conversations: chat.conversations } });
    return Response.json({ photos, purged, chat });
  } catch (e) {
    await audit(null, "cron_retention", undefined, { outcome: "error", meta: { error: errorCode(e) } });
    throw e;
  }
}
