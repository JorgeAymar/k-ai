import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { getBudget } from "@/lib/budget";

export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = new URL(req.url).searchParams;
  const d = q.get("date");
  const exclude = q.get("exclude"); // comida auto-guardada que se está revisando: no se cuenta dos veces
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return NextResponse.json(await getBudget(user, z.iso.date().safeParse(d).success ? d! : undefined,
    exclude && uuid.test(exclude) ? exclude : undefined));
}
