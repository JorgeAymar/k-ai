import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { svc } from "@/lib/svc";

export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = new URL(req.url).searchParams.get("q") ?? "";
  if (q.trim().length < 2) return NextResponse.json({ results: [] });
  return NextResponse.json(await svc(user, "nutrition", `/v1/search?q=${encodeURIComponent(q.trim().slice(0, 60))}`));
}
