import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { getBudget } from "@/lib/budget";

export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const d = new URL(req.url).searchParams.get("date");
  return NextResponse.json(await getBudget(user, d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined));
}
