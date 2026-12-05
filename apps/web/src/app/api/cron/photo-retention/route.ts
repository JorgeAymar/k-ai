import { cronAuthorized } from "@/lib/cron-auth";
import { purgeExpiredAuthRows, runPhotoRetention } from "@/lib/retention";

export const dynamic = "force-dynamic";

/** Lo llama el contenedor "cron" cada 6 h: retención de fotos de 30 días + limpieza de sesiones/códigos vencidos. */
export async function POST(req: Request) {
  if (!cronAuthorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json({ photos: await runPhotoRetention(), purged: await purgeExpiredAuthRows() });
}
