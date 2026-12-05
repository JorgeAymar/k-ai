import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { svc, SvcError } from "@/lib/svc";
import { resolveItems } from "@/lib/resolve";

type VisionRes = { photo_key: string; items: { name_es: string; name_en: string; grams: number; confidence: number }[]; notes?: string };

/** Foto → vision-svc (identifica) → nutrition-svc (calcula). La foto nunca sale del servidor. */
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const image = (await req.formData()).get("image");
  if (!(image instanceof File)) return NextResponse.json({ error: "Falta la imagen" }, { status: 400 });
  const fwd = new FormData(); fwd.set("image", image);
  try {
    const v = await svc<VisionRes>(user, "vision", "/v1/analyze", { method: "POST", body: fwd });
    return NextResponse.json({ photo_key: v.photo_key, items: await resolveItems(user, v.items), notes: v.notes });
  } catch (e) {
    return NextResponse.json({ error: e instanceof SvcError ? e.message : "Error al analizar" }, { status: e instanceof SvcError ? e.status : 500 });
  }
}
