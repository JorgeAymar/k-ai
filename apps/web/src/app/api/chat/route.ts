import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { svcStream, SvcError } from "@/lib/svc";
import { getI18n } from "@/i18n/server";
import { audit, errorCode } from "@/lib/audit";
import { dayStartIso, photoLimitBody } from "@/lib/photo-quota";
import { chatEnabled, chatLimitFor, chatLimitReached, parseChatMessages, MAX_CHAT_IMAGE_BYTES } from "@/lib/chat";
import { buildChatContext, chatMessagesToday } from "@/lib/chat-context";
import { groundingFor } from "@/lib/chat-grounding";

/**
 * Asistente nutricionista. Acepta JSON {messages} o multipart (payload JSON + image). El contexto (hábitos, metas, peso)
 * se arma aquí, nunca viene del cliente. Responde en streaming (SSE) relayando el de vision-svc.
 * El CSRF (same-origin) lo valida proxy.ts. En el registro de actividad solo queda el evento, sin texto.
 */
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { locale, t } = await getI18n();
  const c = t.chat;
  if (!chatEnabled()) return NextResponse.json({ code: "chat_disabled", error: c.disabled }, { status: 404 });

  let raw: unknown, image: File | undefined;
  if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    try { raw = JSON.parse(String(form?.get("payload") ?? "")); } catch { raw = undefined; }
    const f = form?.get("image");
    if (f instanceof File && f.size > 0) image = f;
  } else raw = await req.json().catch(() => undefined);
  const messages = parseChatMessages(raw);
  if (!messages) return NextResponse.json({ code: "invalid", error: c.invalid }, { status: 400 });
  if (image && (image.size > MAX_CHAT_IMAGE_BYTES || !image.type.startsWith("image/"))) return NextResponse.json({ code: "invalid_image", error: c.photoBad }, { status: 400 });

  const limit = chatLimitFor(user.role);
  const used = await chatMessagesToday(user);
  if (chatLimitReached(used, limit)) return NextResponse.json({ code: "daily_chat_limit", limit, used, error: c.limitChat.replace("{n}", String(limit)) }, { status: 429 });

  const meta = { count: messages.length, photo: !!image };
  try {
    // Contexto y datos nutricionales se arman aquí: el cliente no puede falsificarlos.
    const [context, g] = await Promise.all([buildChatContext(user), groundingFor(user, messages[messages.length - 1]!.content).catch(() => ({ grounding: [], topic: undefined }))]);
    const payload = { messages, context, lang: locale, grounding: g.grounding, ...(g.topic ? { topic: g.topic } : {}) };
    let res: Response;
    if (image) {
      const fd = new FormData();
      fd.set("payload", JSON.stringify(payload)); fd.set("image", image); fd.set("day_start", dayStartIso(user.timezone));
      res = await svcStream(user, "vision", "/v1/chat", { body: fd, signal: req.signal });
    } else {
      res = await svcStream(user, "vision", `/v1/chat?day_start=${encodeURIComponent(dayStartIso(user.timezone))}`, { json: payload, signal: req.signal });
    }
    if (!res.ok || !res.body) {
      const body = await res.json().catch(() => undefined) as Record<string, unknown> | undefined;
      const pl = photoLimitBody(body);
      await audit(user.id, pl ? "photo_limit_reached" : "chat_message", undefined, { outcome: "error", meta: { status: res.status } });
      if (pl) return NextResponse.json({ code: "daily_photo_limit", ...pl, error: c.limitPhoto.replace("{n}", String(pl.limit)) }, { status: 429 });
      return NextResponse.json({ code: "failed", error: res.status === 429 ? c.busy : res.status === 415 ? c.photoBad : c.error }, { status: res.status === 429 || res.status === 415 ? res.status : 502 });
    }
    // Se registra antes de transmitir: así los envíos simultáneos ya cuentan para el tope diario.
    await audit(user.id, "chat_message", undefined, { meta });
    // Si vision-svc hizo una búsqueda en internet, se registra el evento (sin la consulta) al verla pasar.
    let searched = false;
    const tap = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, ctl) {
        ctl.enqueue(chunk);
        if (!searched && new TextDecoder().decode(chunk).includes('"t":"search"')) { searched = true; void audit(user.id, "chat_web_search", undefined, { meta: { count: 1 } }); }
      },
    });
    return new Response(res.body.pipeThrough(tap), {
      headers: {
        "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store, no-transform", "x-accel-buffering": "no",
        "x-chat-remaining": String(Math.max(0, limit - used - 1)),
      },
    });
  } catch (e) {
    await audit(user.id, "chat_message", undefined, { outcome: "error", meta: { status: e instanceof SvcError ? e.status : 500, error: errorCode(e) } });
    return NextResponse.json({ code: "failed", error: c.error }, { status: 502 });
  }
}
