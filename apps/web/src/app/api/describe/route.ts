import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { svc, SvcError } from "@/lib/svc";
import { resolveItems } from "@/lib/resolve";
import { autoSaveMeal } from "@/lib/autosave";
import { getI18n } from "@/i18n/server";

type ParseRes = import("@kai/contracts").VisionResult;

/** Texto (escrito o dictado) → alimentos + macros. */
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { locale, t } = await getI18n();
  const parsed = z.object({ text: z.string().trim().min(2).max(500) }).safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: t.log.api.describeInvalid }, { status: 400 });
  try {
    // lang: la IA entiende la descripción y nombra los platos en el idioma del usuario.
    const p = await svc<ParseRes>(user, "vision", "/v1/parse-text", { method: "POST", json: { ...parsed.data, lang: locale } });
    const items = await resolveItems(user, p.items);
    // Queda registrada de inmediato; la revisión solo la ajusta.
    const meal_id = await autoSaveMeal(user, { items, source: "text" });
    return NextResponse.json({ items, notes: p.notes, meal_id });
  } catch (e) {
    const status = e instanceof SvcError ? e.status : 500;
    return NextResponse.json({ error: status === 429 ? t.log.api.busy : t.log.api.describeFailed }, { status });
  }
}
