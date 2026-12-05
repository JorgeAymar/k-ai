import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { svc, SvcError } from "@/lib/svc";
import { resolveItems } from "@/lib/resolve";
import { getI18n } from "@/i18n/server";

type VisionRes = { photo_key: string; items: { name_es: string; name_en: string; grams: number; confidence: number }[]; notes?: string };

/** Foto → vision-svc (identifica) → nutrition-svc (calcula). La foto nunca sale del servidor. */
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { locale, t } = await getI18n();
  const image = (await req.formData()).get("image");
  if (!(image instanceof File)) return NextResponse.json({ error: t.log.api.missingImage }, { status: 400 });
  // lang: la IA devuelve los nombres de los platos en el idioma del usuario.
  const fwd = new FormData(); fwd.set("image", image); fwd.set("lang", locale);
  try {
    const v = await svc<VisionRes>(user, "vision", "/v1/analyze", { method: "POST", body: fwd });
    return NextResponse.json({ photo_key: v.photo_key, items: await resolveItems(user, v.items), notes: v.notes });
  } catch (e) {
    const status = e instanceof SvcError ? e.status : 500;
    const byStatus: Record<number, string> = { 400: t.log.api.missingImage, 413: t.log.api.imageTooLarge, 415: t.log.api.imageFormat, 429: t.log.api.busy };
    const msg = byStatus[status];
    return NextResponse.json({ error: msg ?? t.log.api.analyzeFailed }, { status });
  }
}
