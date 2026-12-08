import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { svc, svcStream, SvcError } from "@/lib/svc";
import { getI18n } from "@/i18n/server";
import { audit, errorCode } from "@/lib/audit";
import { dayStartIso, photoLimitBody } from "@/lib/photo-quota";
import { chatEnabled, chatHistoryEnabled, chatLimitFor, chatLimitReached, createSseCollector, parseChatMessages, parseChatMeta, MAX_CHAT_IMAGE_BYTES } from "@/lib/chat";
import { HistoryNotFound, saveAssistant, startTurn } from "@/lib/chat-history";
import { buildChatContext, chatMessagesToday } from "@/lib/chat-context";
import { runChatTool } from "@/lib/chat-tools";
import { todayIn } from "@/lib/dates";
import { groundingFor } from "@/lib/chat-grounding";

/**
 * Asistente nutricionista. Acepta JSON {messages} o multipart (payload JSON + image). El contexto (hábitos, metas, peso)
 * se arma aquí, nunca viene del cliente. Responde en streaming (SSE) relayando el de vision-svc.
 * El CSRF (same-origin) lo valida proxy.ts. En el registro de actividad solo queda el evento, sin texto.
 */
/** Envíos en curso por usuario (antes de quedar registrados): evita que peticiones simultáneas se salten el tope diario. */
const pending = new Map<string, number>();
const MAX_BODY_BYTES = MAX_CHAT_IMAGE_BYTES + 64 * 1024;

export async function POST(req: Request) {
  // Apagado: 404 igual para todos (antes de mirar la sesión), sin revelar que la ruta existe.
  if (!chatEnabled()) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { locale, t } = await getI18n();
  const c = t.chat;
  // Tope de tamaño antes de leer el cuerpo (formData() lo carga entero en memoria).
  const len = Number(req.headers.get("content-length") ?? 0);
  if (!Number.isFinite(len) || len > MAX_BODY_BYTES) return NextResponse.json({ code: "invalid", error: c.invalid }, { status: 413 });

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

  const hist = chatHistoryEnabled() ? parseChatMeta(raw) : { redo: false };
  if (!hist) return NextResponse.json({ code: "invalid", error: c.invalid }, { status: 400 });

  const limit = chatLimitFor(user.role);
  // La reserva se toma antes de cualquier espera: dos envíos a la vez no pueden pasar el tope.
  const inflight = pending.get(user.id) ?? 0;
  pending.set(user.id, inflight + 1);
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    const n = (pending.get(user.id) ?? 1) - 1;
    if (n > 0) pending.set(user.id, n); else pending.delete(user.id);
  };
  const used = (await chatMessagesToday(user).catch((e) => { release(); throw e; })) + inflight;
  if (chatLimitReached(used, limit)) release();
  if (chatLimitReached(used, limit)) return NextResponse.json({ code: "daily_chat_limit", limit, used, error: c.limitChat.replace("{n}", String(limit)) }, { status: 429 });

  // Historial: el mensaje del usuario (solo texto, nunca la imagen) se guarda antes de llamar al modelo. Si el guardado falla, el chat sigue sin historial.
  let convId: string | undefined;
  if (chatHistoryEnabled()) {
    try {
      convId = await startTurn(user.id, { ...(hist.conversationId ? { conversationId: hist.conversationId } : {}), content: messages[messages.length - 1]!.content, hadPhoto: !!image, redo: hist.redo });
    } catch (e) {
      if (e instanceof HistoryNotFound) release();
      if (e instanceof HistoryNotFound) return NextResponse.json({ code: "not_found", error: c.historyNotFound }, { status: 404 });
    }
  }

  const meta = { count: messages.length, photo: !!image };
  try {
    // Contexto y datos nutricionales se arman aquí: el cliente no puede falsificarlos.
    const [context, g] = await Promise.all([buildChatContext(user), groundingFor(user, messages[messages.length - 1]!.content).catch(() => ({ grounding: [], topic: undefined }))]);
    const payload = { messages, context, lang: locale, tools: true, today: todayIn(user.timezone), grounding: g.grounding, ...(g.topic ? { topic: g.topic } : {}) };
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
    // Se guarda la respuesta al terminar el flujo (o parcial si la persona pulsó Detener); si el modelo falla no se guarda nada.
    let searched = false;
    const dec = new TextDecoder();
    const col = createSseCollector();
    const upstream = res.body.getReader();
    const enc = new TextEncoder();
    let buf = "";
    // Las peticiones de herramientas se resuelven aquí (con la persona de la sesión) y no llegan al navegador.
    const toolRequest = async (ev: string) => {
      let j: { t?: string; turn?: string; calls?: { id: string; name: string; input: unknown }[] };
      try { j = JSON.parse(ev.replace(/^data: ?/, "")); } catch { return false; }
      if (j.t !== "tool_use") return false;
      const results = await Promise.all((j.calls ?? []).slice(0, 6).map((call) => runChatTool(user, call, convId)));
      // Si no se pueden entregar, falla de inmediato (el corte libera el turno en vision-svc).
      await svc(user, "vision", "/v1/chat/tool-results", { method: "POST", json: { turn: j.turn, results } });
      return true;
    };
    let saved = false;
    const persist = async () => {
      if (saved || !convId) return; saved = true;
      const r = col.result();
      if (r.errored || !r.text.trim()) return;
      await saveAssistant(user.id, convId, r.text, r.sources).catch(() => false);
    };
    const body = new ReadableStream<Uint8Array>({
      start(ctl) { if (convId) ctl.enqueue(enc.encode(`data: ${JSON.stringify({ t: "conversation", id: convId })}\n\n`)); },
      async pull(ctl) {
        try {
          // Se avanza hasta tener algo que enviar al navegador.
          for (;;) {
            const { done, value } = await upstream.read();
            if (done) { await persist(); ctl.close(); return; }
            buf += dec.decode(value, { stream: true });
            let out = "", i: number;
            while ((i = buf.indexOf("\n\n")) >= 0) {
              const ev = buf.slice(0, i); buf = buf.slice(i + 2);
              if (!(await toolRequest(ev))) out += `${ev}\n\n`;
            }
            if (!out) continue;
            const bytes = enc.encode(out);
            col.push(bytes);
            if (!searched && out.includes('"t":"search"')) { searched = true; void audit(user.id, "chat_web_search", undefined, { meta: { count: 1 } }); }
            ctl.enqueue(bytes);
            return;
          }
        } catch (e) {
          // Corte del cliente (Detener): se conserva el texto parcial; otro error del modelo: nada.
          if (req.signal.aborted) await persist();
          await upstream.cancel().catch(() => undefined);
          ctl.error(e);
        }
      },
      async cancel(reason) { await persist(); await upstream.cancel(reason).catch(() => undefined); },
    });
    return new Response(body, {
      headers: {
        "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store, no-transform", "x-accel-buffering": "no",
        "x-chat-remaining": String(Math.max(0, limit - used - 1)),
      },
    });
  } catch (e) {
    await audit(user.id, "chat_message", undefined, { outcome: "error", meta: { status: e instanceof SvcError ? e.status : 500, error: errorCode(e) } });
    return NextResponse.json({ code: "failed", error: c.error }, { status: 502 });
  } finally {
    release();
  }
}
