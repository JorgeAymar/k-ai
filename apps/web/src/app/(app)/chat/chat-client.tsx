"use client";
import { BottomNav } from "@/components/bottom-nav";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUp, Camera, Moon, ChevronLeft, Copy, History, ImageIcon, Mic, Plus, RefreshCw, ScanLine, Sparkles, Square, SquarePen, Trash2, X } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/locales";
import { SafeMarkdown } from "@/components/safe-markdown";
import { ConfirmCard } from "@/components/confirm-card";

type Msg = { id: string; role: "user" | "assistant"; content: string; photo?: string; hadPhoto?: boolean; suggestions?: string[]; searching?: boolean; searchFailed?: boolean; sources?: { title: string; url: string; verified: boolean }[]; status?: "streaming" | "stopped" | "error" | "limit"; note?: string };
type ConvItem = { id: string; title: string; updatedAt: string; messageCount: number };
type ConvDetail = { id: string; messages: { id: string; role: "user" | "assistant"; content: string; hadPhoto?: boolean; sources?: { title: string; url: string }[] }[] };
type SR = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error?: string }) => void) | null };

/**
 * Con historial en el servidor (CHAT_HISTORY_ENABLED) en sessionStorage solo queda el id de la última conversación abierta de esta pestaña.
 * Sin historial, la conversación vive solo en el navegador (sessionStorage). Se borra al cerrar sesión; las claves antiguas de localStorage se limpian.
 */
export const CHAT_SESSION_KEY = "kai.chat";
/** Fecha relativa corta (ayer, hace 3 días…) en el idioma de la persona; pasada una semana, día y mes. */
function relDate(iso: string, tag: string): string {
  const d = new Date(iso); const mins = Math.round((Date.now() - d.getTime()) / 60000);
  const rtf = new Intl.RelativeTimeFormat(tag, { numeric: "auto" });
  if (mins < 1) return rtf.format(0, "minute");
  if (mins < 60) return rtf.format(-mins, "minute");
  if (mins < 1440) return rtf.format(-Math.floor(mins / 60), "hour");
  const days = Math.floor(mins / 1440);
  return days < 7 ? rtf.format(-days, "day") : d.toLocaleDateString(tag, { day: "numeric", month: "short" });
}
const uid = () => (crypto.randomUUID?.() ?? String(Math.random()).slice(2));
const persistable = (msgs: Msg[]): Msg[] => msgs.map(({ photo: _p, ...m }) => ({ ...m, ...(m.status === "streaming" ? { status: "stopped" as const } : {}) }));

function readJson<T>(store: Storage, key: string): T | null { try { return JSON.parse(store.getItem(key) ?? "null") as T; } catch { return null; } }
const validMsgs = (v: unknown): Msg[] => (Array.isArray(v) ? v.filter((m): m is Msg => !!m && typeof m.id === "string" && (m.role === "user" || m.role === "assistant") && typeof m.content === "string").slice(-40) : []);

/** Reduce la foto en el teléfono antes de enviarla (máx. 1280 px, JPEG), igual que en Escanear. */
async function downscale(file: File, max = 1280): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * s); canvas.height = Math.round(bmp.height * s);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((r, rej) => canvas.toBlob((b) => (b ? r(b) : rej(new Error("blob"))), "image/jpeg", 0.85));
}

export function ChatClient({ historyEnabled, name, kcalLeft, messagesLeft: ml, photosLeft: pl }: { historyEnabled: boolean; name: string | null; kcalLeft: number | null; messagesLeft: number; photosLeft: number | null }) {
  const { t, tag } = useI18n();
  const c = t.chat;
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [convId, setConvId] = useState<string | null>(null);
  const [histOpen, setHistOpen] = useState(false);
  const [hist, setHist] = useState<{ items: ConvItem[]; hasMore: boolean; page: number; status: "loading" | "ok" | "error" }>({ items: [], hasMore: false, page: 1, status: "loading" });
  const [histMsg, setHistMsg] = useState("");
  const [opening, setOpening] = useState(false);
  const [confirm, setConfirm] = useState<null | "all" | ConvItem>(null);
  const [deleting, setDeleting] = useState(false);
  const histBtnRef = useRef<HTMLButtonElement>(null);
  const [input, setInput] = useState("");
  const [attach, setAttach] = useState<{ blob: Blob; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [msgLeft, setMsgLeft] = useState(ml);
  const [photoLeft, setPhotoLeft] = useState(pl);
  const [formError, setFormError] = useState("");
  const [copied, setCopied] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const plusRef = useRef<HTMLButtonElement>(null);
  const [canSpeak, setCanSpeak] = useState(false);
  const [micError, setMicError] = useState("");
  const [ready, setReady] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const blobs = useRef(new Map<string, Blob>());
  const taRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const rec = useRef<SR | null>(null);
  const base = useRef("");
  const voiceBase = useRef("");
  const silence = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** Abre una conversación guardada (sus mensajes, sin imágenes). `restore`: al volver a la pestaña; si ya no existe se ignora en silencio. */
  const openConv = useCallback(async (id: string, restore = false) => {
    setOpening(true); setHistMsg("");
    try {
      const r = await fetch(`/api/chat/conversations/${id}`, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const j = (await r.json()) as ConvDetail;
      abortRef.current?.abort(); blobs.current.clear();
      setMsgs(j.messages.map((m) => ({ id: m.id, role: m.role, content: m.content, ...(m.hadPhoto ? { hadPhoto: true } : {}),
        ...(m.sources && m.sources.length ? { sources: m.sources.map((x) => ({ ...x, verified: true })) } : {}) })));
      setConvId(j.id); setHistOpen(false); setConfirm(null); setInput(""); setAttach(null); setFormError("");
      if (!restore) setTimeout(() => taRef.current?.focus());
    } catch {
      if (restore) { try { sessionStorage.removeItem(CHAT_SESSION_KEY); } catch { /* ok */ } } else setHistMsg(c.historyOpenError);
    } finally { setOpening(false); if (restore) setReady(true); }
  }, [c.historyOpenError]);

  // Al entrar: recuerda la última conversación abierta de esta pestaña y limpia lo que antes se guardaba en localStorage.
  useEffect(() => {
    try { Object.keys(localStorage).filter((k) => k.startsWith("kai.chat.")).forEach((k) => localStorage.removeItem(k)); } catch { /* sin almacenamiento */ }
    const cur = readJson<{ id?: unknown; msgs?: unknown }>(sessionStorage, CHAT_SESSION_KEY);
    const W = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    setCanSpeak(!!(W.SpeechRecognition || W.webkitSpeechRecognition));
    if (historyEnabled) {
      if (cur && typeof cur.id === "string" && /^[0-9a-f-]{36}$/i.test(cur.id)) void openConv(cur.id, true); else setReady(true);
    } else {
      if (cur) setMsgs(validMsgs(cur.msgs));
      setReady(true);
    }
    return () => { clearTimeout(silence.current); rec.current?.stop(); abortRef.current?.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyEnabled]);

  // Guarda al terminar cada respuesta (no en cada token).
  useEffect(() => {
    if (!ready || busy) return;
    try {
      if (historyEnabled) { if (convId) sessionStorage.setItem(CHAT_SESSION_KEY, JSON.stringify({ id: convId })); else sessionStorage.removeItem(CHAT_SESSION_KEY); }
      else sessionStorage.setItem(CHAT_SESSION_KEY, JSON.stringify({ id: "local", msgs: persistable(msgs) }));
    } catch { /* sin espacio */ }
  }, [msgs, busy, ready, convId, historyEnabled]);

  const loadList = useCallback(async (page: number) => {
    setHist((h) => ({ ...h, status: "loading", ...(page === 1 ? { items: [] } : {}) }));
    try {
      const r = await fetch(`/api/chat/conversations?page=${page}`, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const j = (await r.json()) as { items: ConvItem[]; hasMore: boolean };
      setHist((h) => ({ items: page === 1 ? j.items : [...h.items, ...j.items], hasMore: j.hasMore, page, status: "ok" }));
    } catch { setHist((h) => ({ ...h, status: "error" })); }
  }, []);

  function openHistory() { setMenu(false); setHistMsg(""); setConfirm(null); setHistOpen(true); void loadList(1); }
  function closeHistory() { setHistOpen(false); setConfirm(null); histBtnRef.current?.focus(); }

  async function removeConv(target: "all" | ConvItem) {
    setDeleting(true); setHistMsg("");
    try {
      const r = await fetch(target === "all" ? "/api/chat/conversations" : `/api/chat/conversations/${target.id}`, { method: "DELETE" });
      if (!r.ok) throw new Error(String(r.status));
      const gone = target === "all" || target.id === convId;
      setHist((h) => ({ ...h, items: target === "all" ? [] : h.items.filter((x) => x.id !== target.id), ...(target === "all" ? { hasMore: false } : {}) }));
      setConfirm(null);
      if (gone) resetChat();
    } catch { setHistMsg(c.historyDeleteError); } finally { setDeleting(false); }
  }

  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [msgs]);
  useEffect(() => {
    const el = taRef.current; if (!el) return;
    el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 136)}px`;
  }, [input]);
  // Hoja inferior (adjuntar / voz): foco dentro, Tab atrapado, Escape cierra y devuelve el foco al "+".
  const sheetOpen = menu || voiceOpen || histOpen;
  useEffect(() => {
    if (!sheetOpen) return;
    const root = sheetRef.current;
    const items = () => Array.from(root?.querySelectorAll<HTMLElement>("button:not([disabled]),[href]") ?? []);
    items()[voiceOpen ? items().length - 1 : 0]?.focus();
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") { if (e.defaultPrevented) return; if (histOpen) closeHistory(); else if (voiceOpen) cancelVoice(); else { setMenu(false); plusRef.current?.focus(); } return; }
      if (e.key !== "Tab") return;
      const list = items(); if (!list.length) return;
      const first = list[0]!, last = list[list.length - 1]!;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetOpen, voiceOpen, histOpen]);

  const patch = (id: string, f: (m: Msg) => Msg) => setMsgs((all) => all.map((m) => (m.id === id ? f(m) : m)));

  /** Envía `history` (termina en un mensaje del usuario) y transmite la respuesta. */
  async function run(history: Msg[], blob?: Blob, redoTurn = false) {
    const aId = uid();
    setMsgs([...history, { id: aId, role: "assistant", content: "", status: "streaming" }]);
    const ac = new AbortController(); abortRef.current = ac; setBusy(true); setFormError("");
    const turns = history.filter((m) => m.status !== "error" && m.status !== "limit" && m.content.trim()).slice(-10).map((m) => ({ role: m.role, content: m.content.slice(0, 500) }));
    const extra = historyEnabled ? { ...(convId ? { conversationId: convId } : {}), ...(redoTurn ? { redo: true } : {}) } : {};
    const fail = (note: string, status: Msg["status"] = "error") => patch(aId, (m) => ({ ...m, status, note }));
    try {
      let res: Response;
      if (blob) {
        const fd = new FormData(); fd.set("payload", JSON.stringify({ messages: turns, ...extra })); fd.set("image", blob, "foto.jpg");
        res = await fetch("/api/chat", { method: "POST", body: fd, signal: ac.signal });
      } else {
        res = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: turns, ...extra }), signal: ac.signal });
      }
      if (!res.ok || !res.body) {
        const j = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
        if (j.code === "daily_chat_limit") setMsgLeft(0);
        if (j.code === "daily_photo_limit") setPhotoLeft(0);
        fail(j.error || c.error, j.code === "daily_chat_limit" || j.code === "daily_photo_limit" ? "limit" : "error");
        return;
      }
      const left = Number(res.headers.get("x-chat-remaining"));
      if (Number.isFinite(left) && res.headers.has("x-chat-remaining")) setMsgLeft(left);
      const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = ""; let finished = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const ev = buf.slice(0, i); buf = buf.slice(i + 2);
          const line = ev.split("\n").find((l) => l.startsWith("data:"));
          if (!line) continue;
          let j: { t?: string; id?: string; v?: string; suggestions?: string[]; photos?: { remaining?: number }; failed?: boolean; sources?: { title?: string; url?: string; verified?: boolean }[] };
          try { j = JSON.parse(line.slice(5).trim()); } catch { continue; }
          if (j.t === "conversation" && typeof j.id === "string") setConvId(j.id);
          else if (j.t === "delta" && typeof j.v === "string") patch(aId, (m) => ({ ...m, content: m.content + j.v }));
          else if (j.t === "searching") patch(aId, (m) => ({ ...m, searching: true }));
          else if (j.t === "search") {
            const src = (Array.isArray(j.sources) ? j.sources : []).filter((x) => typeof x.url === "string" && x.url.startsWith("https://")).slice(0, 5)
              .map((x) => ({ title: String(x.title ?? x.url).slice(0, 120), url: String(x.url), verified: !!x.verified }));
            patch(aId, (m) => ({ ...m, searching: false, searchFailed: !!j.failed, sources: src }));
          } else if (j.t === "done") {
            finished = true;
            if (typeof j.photos?.remaining === "number") setPhotoLeft(j.photos.remaining);
            patch(aId, (m) => ({ ...m, status: undefined, suggestions: Array.isArray(j.suggestions) ? j.suggestions.filter((s) => typeof s === "string").slice(0, 2) : [] }));
          } else if (j.t === "error") { finished = true; fail(c.error); }
        }
      }
      if (!finished) patch(aId, (m) => (m.content ? { ...m, status: "stopped" } : { ...m, status: "error", note: c.error }));
    } catch (e) {
      if ((e as Error).name === "AbortError") patch(aId, (m) => ({ ...m, status: "stopped" }));
      else fail(c.error);
    } finally {
      setBusy(false); abortRef.current = null; taRef.current?.focus();
    }
  }

  function send(text: string, image?: { blob: Blob; url: string }) {
    const content = (text.trim() || (image ? c.photoDefault : "")).slice(0, 500);
    if (!content || busy || msgLeft <= 0) return;
    const userMsg: Msg = { id: uid(), role: "user", content, ...(image ? { photo: image.url, hadPhoto: true } : {}) };
    if (image) blobs.current.set(userMsg.id, image.blob);
    setInput(""); setAttach(null); setMenu(false);
    rec.current?.stop();
    const hist = msgs.filter((m) => m.status !== "streaming");
    void run([...hist, userMsg], image?.blob);
  }

  /** Reintentar / regenerar: vuelve a enviar el último turno del usuario (con su foto si la tenía). */
  function redo(assistantId: string) {
    if (busy) return;
    const idx = msgs.findIndex((m) => m.id === assistantId);
    const hist = msgs.slice(0, idx);
    const lastUser = hist[hist.length - 1];
    if (!lastUser || lastUser.role !== "user") return;
    void run(hist, blobs.current.get(lastUser.id), true);
  }

  function newChat() { resetChat(); setHistOpen(false); taRef.current?.focus(); }
  function resetChat() {
    abortRef.current?.abort(); rec.current?.stop();
    try { sessionStorage.removeItem(CHAT_SESSION_KEY); } catch { /* ok */ }
    blobs.current.clear();
    setMsgs([]); setConvId(null); setInput(""); setAttach(null); setFormError(""); setMicError(""); setMenu(false); setConfirm(null);
  }

  async function pick(file: File | undefined) {
    setMenu(false); if (!file) return;
    if (photoLeft === 0) { setFormError(fmt(c.limitPhoto, { n: "" }).replace("  ", " ")); return; }
    try { const blob = await downscale(file); setAttach({ blob, url: URL.createObjectURL(blob) }); setFormError(""); } catch { setFormError(c.photoBad); }
  }

  function toggleMic() {
    if (listening) { rec.current?.stop(); return; }
    const W = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const Ctor = W.SpeechRecognition || W.webkitSpeechRecognition;
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = tag; r.interimResults = true; r.continuous = true;
    base.current = input ? `${input.trim()} ` : ""; voiceBase.current = input;
    r.onresult = (e) => {
      let s = "";
      for (let i = 0; i < e.results.length; i++) s += e.results[i]![0]!.transcript;
      setInput((base.current + s).slice(0, 500));
      clearTimeout(silence.current); silence.current = setTimeout(() => r.stop(), 3000);
    };
    r.onend = () => { clearTimeout(silence.current); setListening(false); };
    r.onerror = (e) => {
      clearTimeout(silence.current); setListening(false);
      if (e.error !== "aborted") setVoiceOpen(false); // la hoja taparía el aviso
      if (e.error !== "aborted") setMicError(e.error === "not-allowed" || e.error === "service-not-allowed" ? t.log.describe.micDenied : t.log.describe.micFailed);
    };
    setMicError("");
    try { rec.current = r; r.start(); setListening(true); setVoiceOpen(true); silence.current = setTimeout(() => r.stop(), 8000); } catch { setMicError(t.log.describe.micFailed); }
  }

  /** Cancelar descarta lo dictado; Listo conserva el texto en el campo para revisarlo (no se envía solo). */
  function cancelVoice() { rec.current?.stop(); setInput(voiceBase.current); setVoiceOpen(false); plusRef.current?.focus(); }
  function doneVoice() { rec.current?.stop(); setVoiceOpen(false); taRef.current?.focus(); }

  const empty = msgs.length === 0;
  const limited = msgLeft <= 0;
  const cards = [c.cardWeek, kcalLeft ? fmt(c.cardDinner, { kcal: new Intl.NumberFormat(tag).format(kcalLeft) }) : c.cardDinnerNoKcal, c.cardPan, c.cardOnce];
  const visible = msgs.filter((m) => !(m.status === "limit" && limited && !m.content));
  const lastAssistant = [...msgs].reverse().find((m) => m.role === "assistant");

  return (
    <div className="chat-root fixed inset-0 z-30 flex flex-col bg-bg">
      <header className="flex items-center gap-2 px-3 pt-[max(env(safe-area-inset-top),0.5rem)] pb-2">
        <Link href="/" aria-label={c.back} className="icon-btn"><ChevronLeft size={22} /></Link>
        <h1 className="flex min-w-0 flex-1 flex-wrap items-center justify-center gap-x-2 font-display text-[min(1.125rem,6vw)] font-semibold leading-tight">
          <span className="min-w-0">{c.title}</span><span className="chip bg-primary-soft text-on-primary">{c.ai}</span>
        </h1>
        {historyEnabled && <button ref={histBtnRef} type="button" onClick={openHistory} aria-label={c.history} title={c.history} aria-haspopup="dialog" aria-expanded={histOpen} className="icon-btn"><History aria-hidden size={20} /></button>}
        <button type="button" onClick={newChat} aria-label={c.newChat} title={c.newChat} className="icon-btn"><SquarePen size={20} /></button>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {empty && (
          <div className="mx-auto flex max-w-xl flex-col items-center pt-6 text-center">
            <span aria-hidden className="grid size-14 place-items-center rounded-full bg-primary text-on-primary"><Sparkles size={26} /></span>
            <h2 className="mt-4 font-display text-2xl font-semibold">{name ? fmt(c.greeting, { name }) : c.greetingNoName}</h2>
            <p className="mt-2 max-w-sm text-sm text-ink-muted">{c.photoHint}</p>
            <div role="group" aria-label={c.cardsLabel} className="mt-6 flex w-full flex-col gap-3">
              {cards.map((q) => (
                <button key={q} type="button" disabled={busy || limited} onClick={() => send(q)} className="card flex min-h-14 items-center justify-between gap-3 !rounded-[1.75rem] px-5 py-3 text-left text-sm font-medium disabled:opacity-60"><span className="min-w-0">{q}</span><ArrowRight aria-hidden size={18} className="shrink-0 text-ink-muted" /></button>
              ))}
            </div>
          </div>
        )}

        {opening && !histOpen && <p role="status" className="px-4 pt-6 text-center text-sm text-ink-muted">{c.historyLoading}</p>}
        <div role="log" aria-live="polite" aria-relevant="additions text" aria-label={c.log} aria-busy={busy} className="mx-auto max-w-2xl space-y-5 pt-2">
          {visible.map((m, i) => m.role === "user" ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[85%] rounded-3xl rounded-br-lg bg-primary-soft px-4 py-3 text-base">
                <span className="sr-only">{c.you}: </span>
                {m.photo && <img src={m.photo} alt={c.photoAlt} className="mb-2 max-h-48 w-full rounded-2xl object-cover" />}
                {m.hadPhoto && !m.photo && <p className="mb-1 flex items-center gap-1 text-sm text-ink-muted"><Camera aria-hidden size={14} />{c.withPhoto}</p>}
                <p className="whitespace-pre-wrap break-words">{m.content}</p>
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex gap-3">
              <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-on-primary"><Sparkles size={16} /></span>
              <div className="min-w-0 flex-1 text-base leading-relaxed">
                <span className="sr-only">{c.assistant}: </span>
                {m.searching && <p className="text-sm text-ink-muted">{c.searching}</p>}
                {m.content ? <SafeMarkdown text={m.content} /> : m.status === "streaming" && !m.searching ? <p className="text-ink-muted">{c.writing}</p> : null}
                {m.searchFailed && <p className="mt-1 text-xs text-ink-muted">{c.searchFailed}</p>}
                {m.sources && m.sources.length > 0 && (
                  <div className="mt-2 text-xs text-ink-muted">
                    <p className="font-semibold">{c.searched}</p>
                    <ul aria-label={c.sources} className="mt-1 flex flex-wrap gap-1">
                      {m.sources.map((x) => (
                        <li key={x.url}><a href={x.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-11 max-w-[14rem] items-center truncate rounded-full border border-border bg-surface px-3 text-ink underline">{x.title}{!x.verified && <span className="ml-1 shrink-0 text-ink-muted"> ({c.unverified})</span>}</a></li>
                      ))}
                    </ul>
                  </div>
                )}
                {m.status === "streaming" && m.content && <span aria-hidden className="chat-caret" />}
                {m.status === "stopped" && <p className="mt-1 text-xs text-ink-muted">{c.stopped}</p>}
                {(m.status === "error" || (m.status === "limit" && !limited)) && (
                  <div role="alert" className="mt-1 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">
                    <p>{m.note || c.error}</p>
                    {m.status === "error" && !busy && <button type="button" onClick={() => redo(m.id)} className="mt-1 inline-flex min-h-11 items-center gap-1 font-semibold underline"><RefreshCw aria-hidden size={14} />{c.retry}</button>}
                  </div>
                )}
                {!m.status && m.content && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-1 [&>*]:max-w-full [&>*]:break-words [&>*]:text-left">
                    <button type="button" onClick={() => { void navigator.clipboard?.writeText(m.content); setCopied(m.id); setTimeout(() => setCopied(""), 2000); }}
                      className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sm text-ink-muted"><Copy aria-hidden size={14} />{copied === m.id ? c.copied : c.copy}</button>
                    {m.id === lastAssistant?.id && !busy && (
                      <button type="button" onClick={() => redo(m.id)} className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sm text-ink-muted"><RefreshCw aria-hidden size={14} />{c.regenerate}</button>
                    )}
                    {visible[i - 1]?.hadPhoto && (
                      <Link href="/escanear" className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sm text-primary-strong"><ScanLine aria-hidden size={14} />{c.logMeal}</Link>
                    )}
                  </div>
                )}
                {m.id === lastAssistant?.id && !busy && !m.status && m.suggestions && m.suggestions.length > 0 && (
                  <div role="group" aria-label={c.suggestionsLabel} className="mt-1 flex flex-wrap gap-2">
                    {m.suggestions.map((s) => <button key={s} type="button" disabled={limited} onClick={() => send(s)} className="min-h-11 rounded-full bg-surface px-4 py-2 text-left text-sm font-medium disabled:opacity-60">{s}</button>)}
                  </div>
                )}
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>
      </main>

      {sheetOpen && <div aria-hidden onClick={() => (histOpen ? closeHistory() : voiceOpen ? cancelVoice() : setMenu(false))} className="fixed inset-0 z-40 bg-black/40" />}
      <footer className="chat-footer px-3 pb-8 pt-1">
        <div className="@container mx-auto max-w-2xl">
          {limited && (
            <section aria-labelledby="chat-limit" className="mb-2 rounded-3xl bg-primary-soft p-5">
              <span aria-hidden className="grid size-10 place-items-center rounded-full bg-surface text-primary-strong"><Moon size={20} /></span>
              <h2 id="chat-limit" className="mt-3 font-display text-xl font-semibold">{c.limitTitle}</h2>
              <p className="mt-1 text-sm">{c.limitNote}</p>
              <Link href="/" className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-on-primary">{c.limitGo}<ArrowRight aria-hidden size={16} /></Link>
            </section>
          )}
          {formError && <p role="alert" className="mb-1 px-2 text-sm text-danger">{formError}</p>}
          {micError && <p role="alert" className="mb-1 px-2 text-sm text-danger">{micError}</p>}
          {(menu || voiceOpen) && (
            <div ref={sheetRef} role="dialog" aria-modal="true" aria-label={voiceOpen ? c.voiceTitle : c.add}
              className="fixed inset-x-0 bottom-0 z-50 mx-auto max-w-2xl rounded-t-[2rem] bg-surface px-4 pb-[max(env(safe-area-inset-bottom),1rem)] pt-3 shadow-[0_-8px_30px_rgb(0_0_0/0.15)]">
              <div aria-hidden className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-border" />
              {menu && !voiceOpen && (
                <div className="flex flex-col gap-2">
                  <button type="button" onClick={() => camRef.current?.click()} className="flex min-h-14 items-center gap-4 rounded-2xl bg-bg px-3 text-left"><span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-soft text-primary-strong"><Camera size={20} /></span><span className="min-w-0"><span className="block font-semibold">{c.takePhoto}</span><span className="block text-sm text-ink-muted">{c.takePhotoNote}</span></span></button>
                  <button type="button" onClick={() => galRef.current?.click()} className="flex min-h-14 items-center gap-4 rounded-2xl bg-bg px-3 text-left"><span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-black/5 text-ink"><ImageIcon size={20} /></span><span className="min-w-0"><span className="block font-semibold">{c.gallery}</span><span className="block text-sm text-ink-muted">{c.galleryNote}</span></span></button>
                  {photoLeft !== null && <p className="px-2 text-xs text-ink-muted">{fmt(c.photosLeft, { n: String(photoLeft) })}</p>}
                </div>
              )}
              {voiceOpen && (
                <div>
                  <div className="rounded-2xl bg-bg p-4">
                    <p className="flex justify-between text-xs font-semibold text-primary-strong"><span>{c.voiceTitle}</span><span className="text-ink-muted">{tag}</span></p>
                    <p aria-live="polite" className="mt-2 min-h-12 whitespace-pre-wrap break-words text-base">{input.slice(voiceBase.current.length).trim() || (listening ? c.voiceListening : "")}</p>
                  </div>
                  <p role="status" className="mt-3 flex items-center justify-center gap-2 text-sm font-medium"><Mic aria-hidden size={18} className={listening ? "text-primary-strong motion-safe:animate-pulse" : "text-ink-muted"} />{listening ? c.voiceListening : "\u00a0"}</p>
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <button type="button" onClick={cancelVoice} className="min-h-12 rounded-full bg-black/5 px-4 font-semibold">{c.voiceCancel}</button>
                    <button type="button" onClick={doneVoice} className="min-h-12 rounded-full bg-primary px-4 font-semibold text-on-primary">{c.voiceDone}</button>
                  </div>
                  <p className="mt-3 text-center text-xs text-ink-muted">{c.voiceReview}</p>
                </div>
              )}
            </div>
          )}
          {histOpen && (
            <div ref={sheetRef} role="dialog" aria-modal="true" aria-labelledby="chat-hist-title"
              className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] max-w-2xl flex-col rounded-t-[2rem] bg-surface px-4 pb-[max(env(safe-area-inset-bottom),1rem)] pt-3 shadow-[0_-8px_30px_rgb(0_0_0/0.15)]">
              <div aria-hidden className="mx-auto mb-3 h-1.5 w-10 shrink-0 rounded-full bg-border" />
              <div className="flex items-center gap-2">
                <h2 id="chat-hist-title" className="min-w-0 flex-1 font-display text-xl font-semibold">{c.historyTitle}</h2>
                <button type="button" onClick={closeHistory} aria-label={c.close} className="icon-btn shrink-0"><X aria-hidden size={20} /></button>
              </div>
              <button type="button" onClick={newChat} className="mt-3 flex min-h-11 w-full items-center gap-3 rounded-2xl bg-primary-soft px-4 text-left text-sm font-semibold text-on-primary"><SquarePen aria-hidden size={18} />{c.historyNew}</button>
              <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
                {histMsg && <p role="alert" className="mb-2 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{histMsg}</p>}
                {hist.status === "loading" && hist.items.length === 0 && <p role="status" className="px-2 py-6 text-center text-sm text-ink-muted">{c.historyLoading}</p>}
                {hist.status === "error" && (
                  <div role="alert" className="rounded-xl bg-warn-soft px-3 py-3 text-sm text-warn">
                    <p>{c.historyError}</p>
                    <button type="button" onClick={() => void loadList(hist.items.length ? hist.page + 1 : 1)} className="mt-1 inline-flex min-h-11 items-center gap-1 font-semibold underline"><RefreshCw aria-hidden size={14} />{c.historyRetry}</button>
                  </div>
                )}
                {hist.status === "ok" && hist.items.length === 0 && <p className="px-2 py-6 text-center text-sm text-ink-muted">{c.historyEmpty}</p>}
                {hist.items.length > 0 && (
                  <ul className="divide-y divide-border">
                    {hist.items.map((it) => (
                      <li key={it.id} className="py-1">
                        <div className="flex items-center gap-1">
                          <button type="button" disabled={opening || deleting} onClick={() => void openConv(it.id)} aria-current={it.id === convId ? "true" : undefined}
                            className="min-h-11 min-w-0 flex-1 rounded-xl px-3 py-2 text-left disabled:opacity-60">
                            <span className="block break-words text-sm font-medium">{it.title || c.untitled}</span>
                            <span className="block text-xs text-ink-muted">{relDate(it.updatedAt, tag)} · {fmt(c.historyMessages, { n: String(it.messageCount) })}</span>
                          </button>
                          <button type="button" disabled={deleting} onClick={() => { setHistMsg(""); setConfirm(it); }} aria-label={`${c.historyDelete}: ${it.title || c.untitled}`} className="icon-btn shrink-0 text-ink-muted"><Trash2 aria-hidden size={18} /></button>
                        </div>
                        {confirm && confirm !== "all" && confirm.id === it.id && (
                          <ConfirmCard message={fmt(c.historyDeleteAsk, { title: it.title || c.untitled })} action={c.historyDeleteYes} pending={deleting} onCancel={() => setConfirm(null)} onConfirm={() => void removeConv(it)} />
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {hist.status === "ok" && hist.hasMore && <button type="button" onClick={() => void loadList(hist.page + 1)} className="mt-2 min-h-11 w-full rounded-full bg-black/5 px-4 text-sm font-semibold">{c.historyMore}</button>}
                {hist.items.length > 0 && (
                  <div className="mt-3">
                    {confirm === "all" ? (
                      <ConfirmCard message={c.historyClearAsk} action={c.historyClearYes} pending={deleting} onCancel={() => setConfirm(null)} onConfirm={() => void removeConv("all")} />
                    ) : (
                      <button type="button" disabled={deleting} onClick={() => { setHistMsg(""); setConfirm("all"); }} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold text-danger"><Trash2 aria-hidden size={16} />{c.historyClear}</button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
          <input ref={camRef} hidden type="file" accept="image/*" capture="environment" tabIndex={-1} aria-hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
          <input ref={galRef} hidden type="file" accept="image/*" tabIndex={-1} aria-hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
          <form onSubmit={(e) => { e.preventDefault(); if (busy) abortRef.current?.abort(); else send(input, attach ?? undefined); }}
            className={`flex flex-wrap items-end justify-end gap-1 rounded-[1.75rem] p-1.5 has-[textarea:focus-visible]:ring-2 has-[textarea:focus-visible]:ring-primary-strong ${limited ? "bg-black/5" : "bg-surface"}`}>
            <button ref={plusRef} type="button" onClick={() => setMenu((v) => !v)} disabled={busy || limited} aria-label={menu ? c.close : c.add} aria-haspopup="dialog" aria-expanded={menu} className="icon-btn !bg-bg shrink-0 disabled:opacity-50"><Plus aria-hidden size={20} className={`transition-transform duration-200 motion-reduce:transition-none ${menu ? "rotate-45" : ""}`} /></button>
            <div className="min-w-0 flex-1 @max-[16rem]:order-first @max-[16rem]:basis-full">
              {attach && (
                <div className="relative mb-1 mt-1 inline-block">
                  <img src={attach.url} alt={c.photoAlt} className="h-16 rounded-xl object-cover" />
                  <button type="button" onClick={() => setAttach(null)} aria-label={c.removePhoto} className="absolute -right-3 -top-3 grid size-11 place-items-center"><span className="grid size-6 place-items-center rounded-full bg-ink text-white"><X aria-hidden size={14} /></span></button>
                </div>
              )}
              <textarea ref={taRef} value={input} rows={1} maxLength={500} disabled={limited} aria-label={c.composerLabel} placeholder={c.placeholder}
                onChange={(e) => setInput(e.target.value.slice(0, 500))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) { e.preventDefault(); if (!busy) send(input, attach ?? undefined); }
                }}
                className="max-h-[8.5rem] min-h-11 w-full resize-none bg-transparent px-2 py-2.5 text-base outline-none placeholder:overflow-hidden placeholder:text-ellipsis placeholder:whitespace-nowrap disabled:opacity-60" />
            </div>
            {canSpeak && (
              <button type="button" onClick={toggleMic} disabled={busy || limited} aria-label={t.log.describe.dictate} aria-haspopup="dialog"
                className={`icon-btn shrink-0 !bg-bg disabled:opacity-50`}><Mic aria-hidden size={20} /></button>
            )}
            <button type="submit" disabled={!busy && (limited || (!input.trim() && !attach))} aria-label={busy ? c.stop : c.send}
              className={`grid shrink-0 place-items-center rounded-full disabled:opacity-50 ${busy ? "h-11 gap-2 bg-[#1A1C19] px-4 text-sm font-semibold text-white" : "size-11 bg-primary text-on-primary"}`}>{busy ? <><Square aria-hidden size={14} fill="currentColor" /><span>{c.stop}</span></> : <ArrowUp aria-hidden size={20} />}</button>
          </form>
          <p className="mt-1 px-2 text-center text-xs text-ink-muted">{c.disclaimer}{msgLeft <= 5 && ` · ${fmt(c.messagesLeft, { n: String(msgLeft) })}`}</p>
        </div>
      </footer>
      <BottomNav chat inChat />
    </div>
  );
}
