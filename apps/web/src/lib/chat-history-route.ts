import "server-only";
import { NextResponse } from "next/server";
import { getUser, type User } from "@/lib/session";
import type { getDictFor } from "@/i18n";
import { getI18n } from "@/i18n/server";
import { chatHistoryEnabled, ConversationId } from "@/lib/chat";
import { historyRateOk } from "@/lib/chat-history";

/** Mismas comprobaciones que /api/chat: 404 si está apagado, sesión, tope de peticiones. El CSRF (same-origin) lo valida proxy.ts. */
type Dict = ReturnType<typeof getDictFor>;
type Guard = { res: NextResponse } | { res?: undefined; user: User; t: Dict["chat"] };

export async function historyGuard(): Promise<Guard> {
  if (!chatHistoryEnabled()) return { res: NextResponse.json({ error: "not_found" }, { status: 404 }) };
  const user = await getUser();
  if (!user) return { res: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  const { t } = await getI18n();
  if (!historyRateOk(user.id)) return { res: NextResponse.json({ code: "rate_limited", error: t.chat.busy }, { status: 429 }) };
  return { user, t: t.chat };
}

export const parseId = (id: string) => { const r = ConversationId.safeParse(id); return r.success ? r.data : null; };
