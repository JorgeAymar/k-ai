import { getUser } from "@/lib/session";
import { audit } from "@/lib/audit";
import { activityRows, csvCell, CSV_MAX_ROWS, localTime, parseFilters } from "@/lib/activity";
import { getI18n } from "@/i18n/server";

/** CSV de la actividad (mismos filtros que /admin/actividad). Solo admin: para el resto, 404. */
export async function GET(req: Request) {
  const user = await getUser();
  if (!user || user.role !== "admin") {
    if (user) await audit(user.id, "admin_denied", undefined, { outcome: "denied", meta: { path: "/api/admin/activity" } });
    return new Response(null, { status: 404 });
  }
  const f = parseFilters(Object.fromEntries(new URL(req.url).searchParams));
  const rows = await activityRows(f, CSV_MAX_ROWS, 0);
  await audit(user.id, "activity_export", undefined, { meta: { rows: rows.length } });
  const a = (await getI18n()).t.profile.activity;
  const head = [`${a.time} (${user.timezone})`, a.action, "action", a.outcome, a.source, a.user, a.target, a.requestId, a.details];
  const lines = rows.map((r) => [
    localTime(r.at, user.timezone), (a.actions as Record<string, string>)[r.action] ?? r.action, r.action, r.outcome, r.source,
    r.email ?? r.actorId, r.target, r.requestId, r.meta ? JSON.stringify(r.meta) : "",
  ]);
  const body = "﻿" + [head, ...lines].map((l) => l.map(csvCell).join(",")).join("\r\n");
  return new Response(body, { headers: {
    "content-type": "text/csv; charset=utf-8", "cache-control": "no-store",
    "content-disposition": `attachment; filename="k-ai-activity-${new Date().toISOString().slice(0, 10)}.csv"`,
  } });
}
