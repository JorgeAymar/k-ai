import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import { getI18n } from "@/i18n/server";
import { todayIn } from "@/lib/dates";
import { dayStartIso } from "@/lib/photo-quota";
import { chatEnabled, chatHistoryEnabled, chatLimitFor } from "@/lib/chat";
import { chatMessagesToday } from "@/lib/chat-context";
import { firstName } from "@/lib/digest";
import type { Day, ProfileRes } from "@/lib/types";
import { ChatClient } from "./chat-client";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: `${t.chat.title} · K-AI` };
}

export default async function Chat() {
  if (!chatEnabled()) notFound();
  const user = await requireUser();
  const today = todayIn(user.timezone);
  const [p, day, used, photos] = await Promise.all([
    svc<ProfileRes>(user, "profile", "/v1/profile").catch(() => null),
    svc<Day>(user, "meal_log", `/v1/days/${today}`).catch(() => null),
    chatMessagesToday(user).catch(() => 0),
    svc<{ remaining: number }>(user, "vision", `/v1/photo-quota?day_start=${encodeURIComponent(dayStartIso(user.timezone))}`).catch(() => null),
  ]);
  const limit = chatLimitFor(user.role);
  const kcalLeft = p?.target && day ? Math.round(p.target.kcal - day.totals.kcal) : null;
  return (
    <ChatClient historyEnabled={chatHistoryEnabled()} name={firstName(user.name)} kcalLeft={kcalLeft !== null && kcalLeft > 0 ? kcalLeft : null}
      messagesLeft={Math.max(0, limit - used)} photosLeft={photos?.remaining ?? null} />
  );
}
