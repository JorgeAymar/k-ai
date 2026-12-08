import { NextResponse } from "next/server";
import { audit } from "@/lib/audit";
import { RenameBody } from "@/lib/chat";
import { deleteConversation, getConversation, renameConversation } from "@/lib/chat-history";
import { historyGuard, parseId } from "@/lib/chat-history-route";

const NO_STORE = { "cache-control": "no-store" };
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const g = await historyGuard(); if (g.res) return g.res;
  const id = parseId((await params).id);
  if (!id) return NextResponse.json({ code: "invalid", error: g.t.invalid }, { status: 400 });
  const c = await getConversation(g.user.id, id);
  if (!c) return NextResponse.json({ code: "not_found", error: g.t.historyNotFound }, { status: 404 });
  return NextResponse.json({
    id: c.id, title: c.title, updatedAt: c.updatedAt.toISOString(),
    messages: c.messages.map((m) => ({ id: m.id, role: m.role, content: m.content, hadPhoto: m.hadPhoto, sources: m.sources ?? [], createdAt: m.createdAt.toISOString() })),
  }, { headers: NO_STORE });
}

export async function PATCH(req: Request, { params }: Ctx) {
  const g = await historyGuard(); if (g.res) return g.res;
  const id = parseId((await params).id);
  const body = RenameBody.safeParse(await req.json().catch(() => undefined));
  if (!id || !body.success) return NextResponse.json({ code: "invalid", error: g.t.invalid }, { status: 400 });
  if (!(await renameConversation(g.user.id, id, body.data.title))) return NextResponse.json({ code: "not_found", error: g.t.historyNotFound }, { status: 404 });
  return NextResponse.json({ ok: true, title: body.data.title }, { headers: NO_STORE });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const g = await historyGuard(); if (g.res) return g.res;
  const id = parseId((await params).id);
  if (!id) return NextResponse.json({ code: "invalid", error: g.t.invalid }, { status: 400 });
  if (!(await deleteConversation(g.user.id, id))) return NextResponse.json({ code: "not_found", error: g.t.historyNotFound }, { status: 404 });
  await audit(g.user.id, "chat_conversation_delete", undefined, { meta: { count: 1 } });
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
