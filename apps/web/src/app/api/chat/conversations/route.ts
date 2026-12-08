import { NextResponse } from "next/server";
import { audit } from "@/lib/audit";
import { ListQuery } from "@/lib/chat";
import { clearHistory, listConversations } from "@/lib/chat-history";
import { historyGuard } from "@/lib/chat-history-route";

const NO_STORE = { "cache-control": "no-store" };

/** Lista paginada (30) de las conversaciones de la persona: id, título, fecha y cantidad de mensajes. Sin contenido. */
export async function GET(req: Request) {
  const g = await historyGuard(); if (g.res) return g.res;
  const q = ListQuery.safeParse({ page: new URL(req.url).searchParams.get("page") ?? undefined });
  if (!q.success) return NextResponse.json({ code: "invalid", error: g.t.invalid }, { status: 400 });
  const r = await listConversations(g.user.id, q.data.page);
  return NextResponse.json({ items: r.items.map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt.toISOString(), messageCount: c.messageCount })), hasMore: r.hasMore, page: r.page }, { headers: NO_STORE });
}

/** Borra todo el historial de la persona. */
export async function DELETE() {
  const g = await historyGuard(); if (g.res) return g.res;
  const n = await clearHistory(g.user.id);
  await audit(g.user.id, "chat_history_clear", undefined, { meta: { count: n } });
  return NextResponse.json({ ok: true, deleted: n }, { headers: NO_STORE });
}
