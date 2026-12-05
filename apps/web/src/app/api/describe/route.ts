import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { svc, SvcError } from "@/lib/svc";
import { resolveItems } from "@/lib/resolve";

type ParseRes = { items: { name_es: string; name_en: string; grams: number; confidence: number }[]; notes?: string };

/** Texto (escrito o dictado) → alimentos + macros. */
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = z.object({ text: z.string().trim().min(2).max(500) }).safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Describe tu comida (máx. 500 caracteres)." }, { status: 400 });
  try {
    const p = await svc<ParseRes>(user, "vision", "/v1/parse-text", { method: "POST", json: parsed.data });
    return NextResponse.json({ items: await resolveItems(user, p.items), notes: p.notes });
  } catch (e) {
    return NextResponse.json({ error: e instanceof SvcError ? e.message : "Error" }, { status: e instanceof SvcError ? e.status : 500 });
  }
}
