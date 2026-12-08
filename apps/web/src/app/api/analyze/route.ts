import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { svc, SvcError } from "@/lib/svc";
import { resolveItems } from "@/lib/resolve";
import { autoSaveMeal } from "@/lib/autosave";
import { getI18n } from "@/i18n/server";
import { audit, errorCode } from "@/lib/audit";
import { dayStartIso, photoLimitBody } from "@/lib/photo-quota";
import { parseMealType, parseWhen } from "@/lib/forms";

type VisionRes = { photo_key: string; model?: string; latency_ms?: number } & import("@kai/contracts").VisionResult;

const MAX_BODY = 10 * 1024 * 1024 + 64 * 1024;

/** Foto → vision-svc (identifica) → nutrition-svc (calcula). La foto nunca sale del servidor. */
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { locale, t } = await getI18n();
  // Tamaño máximo (10 MB de imagen + envoltorio multipart) antes de leer el cuerpo.
  if (Number(req.headers.get("content-length")) > MAX_BODY) return NextResponse.json({ error: t.log.api.imageTooLarge }, { status: 413 });
  const form = await req.formData().catch(() => null);
  const image = form?.get("image");
  if (!(image instanceof File)) return NextResponse.json({ error: t.log.api.missingImage }, { status: 400 });
  // "Cuándo lo comiste" (opcional): se valida antes de gastar un análisis.
  const when = parseWhen(user.timezone, form?.get("date"), form?.get("time"));
  if (typeof when === "string") return NextResponse.json({ error: when === "future" ? t.log.review.futureWhen : t.log.review.invalidWhen }, { status: 400 });
  // lang: la IA devuelve los nombres de los platos en el idioma del usuario.
  const fwd = new FormData(); fwd.set("image", image); fwd.set("lang", locale); fwd.set("day_start", dayStartIso(user.timezone));
  const note = form?.get("note");
  if (typeof note === "string" && note.trim()) fwd.set("note", note.trim().slice(0, 500));
  try {
    const v = await svc<VisionRes>(user, "vision", "/v1/analyze", { method: "POST", body: fwd });
    await audit(user.id, "meal_analyze", undefined, { meta: { model: v.model, latencyMs: v.latency_ms, items: v.items.length } });
    const items = await resolveItems(user, v.items);
    // Queda registrada de inmediato; la revisión solo la ajusta.
    const meal_id = await autoSaveMeal(user, { items, source: "photo", photo_key: v.photo_key, when, type: parseMealType(form?.get("type")) });
    return NextResponse.json({ photo_key: v.photo_key, items, notes: v.notes, meal_id });
  } catch (e) {
    const status = e instanceof SvcError ? e.status : 500;
    const lim = e instanceof SvcError && status === 429 ? photoLimitBody(e.body) : undefined;
    if (lim) {
      await audit(user.id, "photo_limit_reached", undefined, { outcome: "denied", meta: lim });
      return NextResponse.json({ error: t.log.api.dailyPhotoLimit.replace("{n}", String(lim.limit)), code: "daily_photo_limit", ...lim }, { status: 429 });
    }
    await audit(user.id, "meal_analyze", undefined, { outcome: "error", meta: { status, error: errorCode(e) } });
    const byStatus: Record<number, string> = { 400: t.log.api.missingImage, 413: t.log.api.imageTooLarge, 415: t.log.api.imageFormat, 429: t.log.api.busy };
    const msg = byStatus[status];
    return NextResponse.json({ error: msg ?? t.log.api.analyzeFailed }, { status });
  }
}

/** Fotos que le quedan hoy al usuario (el tope depende de su rol y lo calcula vision-svc). */
export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const q = await svc<{ limit: number; used: number; remaining: number }>(user, "vision", `/v1/photo-quota?day_start=${encodeURIComponent(dayStartIso(user.timezone))}`);
    return NextResponse.json(q);
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 502 });
  }
}
