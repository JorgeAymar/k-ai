import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { svc, SvcError } from "@/lib/svc";
import { resolveItems } from "@/lib/resolve";
import { autoSaveMeal } from "@/lib/autosave";
import { getI18n } from "@/i18n/server";
import { audit, errorCode } from "@/lib/audit";
import { parseMealType, parseWhen } from "@/lib/forms";

type ParseRes = import("@kai/contracts").VisionResult & { model?: string; latency_ms?: number };

/** Texto (escrito o dictado) → alimentos + macros. */
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { locale, t } = await getI18n();
  const body = await req.json().catch(() => ({}));
  const parsed = z.object({ text: z.string().trim().min(2).max(500) }).safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: t.log.api.describeInvalid }, { status: 400 });
  // "Cuándo lo comiste" (opcional): se valida antes de gastar un análisis.
  const when = parseWhen(user.timezone, body?.date, body?.time);
  if (typeof when === "string") return NextResponse.json({ error: when === "future" ? t.log.review.futureWhen : t.log.review.invalidWhen }, { status: 400 });
  try {
    // lang: la IA entiende la descripción y nombra los platos en el idioma del usuario.
    const p = await svc<ParseRes>(user, "vision", "/v1/parse-text", { method: "POST", json: { ...parsed.data, lang: locale } });
    await audit(user.id, "meal_describe", undefined, { meta: { model: p.model, latencyMs: p.latency_ms, items: p.items.length } });
    const items = await resolveItems(user, p.items);
    // Queda registrada de inmediato; la revisión solo la ajusta.
    const meal_id = await autoSaveMeal(user, { items, source: "text", when, type: parseMealType(body?.type) });
    return NextResponse.json({ items, notes: p.notes, meal_id });
  } catch (e) {
    const status = e instanceof SvcError ? e.status : 500;
    await audit(user.id, "meal_describe", undefined, { outcome: "error", meta: { status, error: errorCode(e) } });
    return NextResponse.json({ error: status === 429 ? t.log.api.busy : t.log.api.describeFailed }, { status });
  }
}
