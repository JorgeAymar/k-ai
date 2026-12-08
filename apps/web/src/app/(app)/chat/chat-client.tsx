"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUp, Camera, Moon, ChevronLeft, Copy, ImageIcon, Mic, MicOff, Plus, RefreshCw, ScanLine, Sparkles, Square, SquarePen, X } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/locales";
import { SafeMarkdown } from "@/components/safe-markdown";

type Msg = { id: string; role: "user" | "assistant"; content: string; photo?: string; hadPhoto?: boolean; suggestions?: string[]; searching?: boolean; searchFailed?: boolean; sources?: { title: string; url: string; verified: boolean }[]; status?: "streaming" | "stopped" | "error" | "limit"; note?: string };
type Conv = { id: string; title: string; msgs: Msg[] };
type SR = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error?: string }) => void) | null };

/** La conversación vive solo en el navegador: sessionStorage (actual) y localStorage por usuario (últimas 10). Se borran al cerrar sesión. */
export const CHAT_SESSION_KEY = "kai.chat";
const recentKey = (userId: string) => `kai.chat.recent.${userId}`;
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

export function ChatClient({ userId, name, kcalLeft, messagesLeft: ml, photosLeft: pl }: { userId: string; name: string | null; kcalLeft: number | null; messagesLeft: number; photosLeft: number | null }) {
  const { t, tag } = useI18n();
  const c = t.chat;
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [convId, setConvId] = useState(() => uid());
  const [recent, setRecent] = useState<Conv[]>([]);
  const [input, setInput] = useState("");
  const [attach, setAttach] = useState<{ blob: Blob; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [msgLeft, setMsgLeft] = useState(ml);
  const [photoLeft, setPhotoLeft] = useState(pl);
  const [formError, setFormError] = useState("");
  const [copied, setCopied] = useState("");
  const [listening, setListening] = useState(false);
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
  const silence = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Carga la conversación de esta pestaña y las recientes.
  useEffect(() => {
    const cur = readJson<{ id: string; msgs: unknown }>(sessionStorage, CHAT_SESSION_KEY);
    if (cur && typeof cur.id === "string") { setConvId(cur.id); setMsgs(validMsgs(cur.msgs)); }
    const r = readJson<Conv[]>(localStorage, recentKey(userId));
    setRecent(Array.isArray(r) ? r.filter((x) => x && typeof x.id === "string" && typeof x.title === "string").slice(0, 10).map((x) => ({ ...x, msgs: validMsgs(x.msgs) })) : []);
    const W = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    setCanSpeak(!!(W.SpeechRecognition || W.webkitSpeechRecognition));
    setReady(true);
    return () => { clearTimeout(silence.current); rec.current?.stop(); abortRef.current?.abort(); };
  }, [userId]);

  const saveRecent = useCallback((id: string, list: Msg[]) => {
    const first = list.find((m) => m.role === "user");
    if (!first) return;
    const entry: Conv = { id, title: first.content.slice(0, 60), msgs: persistable(list) };
    const prev = readJson<Conv[]>(localStorage, recentKey(userId)) ?? [];
    const next = [entry, ...(Array.isArray(prev) ? prev.filter((x) => x.id !== id) : [])].slice(0, 10);
    try { localStorage.setItem(recentKey(userId), JSON.stringify(next)); } catch { /* sin espacio */ }
    setRecent(next);
  }, [userId]);

  // Guarda al terminar cada respuesta (no en cada token).
  useEffect(() => {
    if (!ready || busy) return;
    try { sessionStorage.setItem(CHAT_SESSION_KEY, JSON.stringify({ id: convId, msgs: persistable(msgs) })); } catch { /* sin espacio */ }
    if (msgs.length) saveRecent(convId, msgs);
  }, [msgs, busy, ready, convId, saveRecent]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [msgs]);
  useEffect(() => {
    const el = taRef.current; if (!el) return;
    el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 136)}px`;
  }, [input]);
  useEffect(() => { if (!menu) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [menu]);

  const patch = (id: string, f: (m: Msg) => Msg) => setMsgs((all) => all.map((m) => (m.id === id ? f(m) : m)));

  /** Envía `history` (termina en un mensaje del usuario) y transmite la respuesta. */
  async function run(history: Msg[], blob?: Blob) {
    const aId = uid();
    setMsgs([...history, { id: aId, role: "assistant", content: "", status: "streaming" }]);
    const ac = new AbortController(); abortRef.current = ac; setBusy(true); setFormError("");
    const turns = history.filter((m) => m.status !== "error" && m.status !== "limit" && m.content.trim()).slice(-10).map((m) => ({ role: m.role, content: m.content.slice(0, 500) }));
    const fail = (note: string, status: Msg["status"] = "error") => patch(aId, (m) => ({ ...m, status, note }));
    try {
      let res: Response;
      if (blob) {
        const fd = new FormData(); fd.set("payload", JSON.stringify({ messages: turns })); fd.set("image", blob, "foto.jpg");
        res = await fetch("/api/chat", { method: "POST", body: fd, signal: ac.signal });
      } else {
        res = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: turns }), signal: ac.signal });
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
          let j: { t?: string; v?: string; suggestions?: string[]; photos?: { remaining?: number }; failed?: boolean; sources?: { title?: string; url?: string; verified?: boolean }[] };
          try { j = JSON.parse(line.slice(5).trim()); } catch { continue; }
          if (j.t === "delta" && typeof j.v === "string") patch(aId, (m) => ({ ...m, content: m.content + j.v }));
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
    void run(hist, blobs.current.get(lastUser.id));
  }

  function newChat() {
    abortRef.current?.abort(); rec.current?.stop();
    try { sessionStorage.removeItem(CHAT_SESSION_KEY); } catch { /* ok */ }
    blobs.current.clear();
    setMsgs([]); setConvId(uid()); setInput(""); setAttach(null); setFormError(""); setMicError(""); setMenu(false);
    taRef.current?.focus();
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
    base.current = input ? `${input.trim()} ` : "";
    r.onresult = (e) => {
      let s = "";
      for (let i = 0; i < e.results.length; i++) s += e.results[i]![0]!.transcript;
      setInput((base.current + s).slice(0, 500));
      clearTimeout(silence.current); silence.current = setTimeout(() => r.stop(), 3000);
    };
    r.onend = () => { clearTimeout(silence.current); setListening(false); if (rec.current === r) taRef.current?.focus(); };
    r.onerror = (e) => {
      clearTimeout(silence.current); setListening(false);
      if (e.error !== "aborted") setMicError(e.error === "not-allowed" || e.error === "service-not-allowed" ? t.log.describe.micDenied : t.log.describe.micFailed);
    };
    setMicError("");
    try { rec.current = r; r.start(); setListening(true); silence.current = setTimeout(() => r.stop(), 8000); } catch { setMicError(t.log.describe.micFailed); }
  }

  const empty = msgs.length === 0;
  const limited = msgLeft <= 0;
  const cards = [c.cardWeek, kcalLeft ? fmt(c.cardDinner, { kcal: new Intl.NumberFormat(tag).format(kcalLeft) }) : c.cardDinnerNoKcal, c.cardPan, c.cardOnce];
  const visible = msgs.filter((m) => !(m.status === "limit" && limited && !m.content));
  const lastAssistant = [...msgs].reverse().find((m) => m.role === "assistant");

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-bg">
      <header className="flex items-center gap-2 px-3 pt-[max(env(safe-area-inset-top),0.5rem)] pb-2">
        <Link href="/" aria-label={c.back} className="icon-btn"><ChevronLeft size={22} /></Link>
        <h1 className="flex min-w-0 flex-1 flex-wrap items-center justify-center gap-x-2 font-display text-lg font-semibold leading-tight">
          <span className="min-w-0">{c.title}</span><span className="chip bg-primary-soft text-on-primary">{c.ai}</span>
        </h1>
        <button type="button" onClick={newChat} aria-label={c.newChat} title={c.newChat} className="icon-btn"><SquarePen size={20} /></button>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {empty && (
          <div className="mx-auto flex max-w-xl flex-col items-center pt-6 text-center">
            <span aria-hidden className="grid size-14 place-items-center rounded-full bg-primary text-on-primary"><Sparkles size={26} /></span>
            <h2 className="mt-4 font-display text-2xl font-semibold">{name ? fmt(c.greeting, { name }) : c.greetingNoName}</h2>
            <p className="mt-2 max-w-sm text-sm text-ink-muted">{c.photoHint}</p>
            <div role="group" aria-label={c.cardsLabel} className="mt-6 grid w-full grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3">
              {cards.map((q) => (
                <button key={q} type="button" disabled={busy || limited} onClick={() => send(q)} className="card min-h-14 p-4 text-left text-sm font-medium disabled:opacity-60">{q}</button>
              ))}
            </div>
            {recent.length > 0 && (
              <section aria-labelledby="chat-recent" className="mt-8 w-full text-left">
                <h3 id="chat-recent" className="eyebrow px-2">{c.recent}</h3>
                <ul className="card mt-2 divide-y divide-border overflow-hidden">
                  {recent.map((r) => (
                    <li key={r.id}><button type="button" onClick={() => { setConvId(r.id); setMsgs(r.msgs); }} className="min-h-11 w-full truncate px-4 py-3 text-left text-sm">{r.title || c.untitled}</button></li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        <div role="log" aria-live="polite" aria-relevant="additions text" aria-label={c.log} aria-busy={busy} className="mx-auto max-w-2xl space-y-5 pt-2">
          {visible.map((m, i) => m.role === "user" ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[85%] rounded-3xl rounded-br-lg bg-primary-soft px-4 py-3 text-base">
                <span className="sr-only">{c.you}: </span>
                {m.photo && <img src={m.photo} alt={c.photoAlt} className="mb-2 max-h-48 w-full rounded-2xl object-cover" />}
                {m.hadPhoto && !m.photo && <p className="mb-1 flex items-center gap-1 text-sm text-ink-muted"><Camera aria-hidden size={14} />{c.photoAlt}</p>}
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
                  <div className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-1">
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

      <footer className="px-3 pb-[max(env(safe-area-inset-bottom),0.5rem)] pt-1">
        <div className="mx-auto max-w-2xl">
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
          {listening && <p role="status" className="mb-1 px-2 text-sm text-primary-strong">{t.log.describe.listening}</p>}
          {menu && (
            <div role="group" aria-label={c.add} className="card mb-2 flex flex-col p-1 shadow-lg">
              <button type="button" onClick={() => camRef.current?.click()} className="flex min-h-11 items-center gap-3 rounded-2xl px-3 text-left text-sm font-medium"><Camera aria-hidden size={18} />{c.takePhoto}</button>
              <button type="button" onClick={() => galRef.current?.click()} className="flex min-h-11 items-center gap-3 rounded-2xl px-3 text-left text-sm font-medium"><ImageIcon aria-hidden size={18} />{c.gallery}</button>
              {photoLeft !== null && <p className="px-3 pb-2 text-xs text-ink-muted">{fmt(c.photosLeft, { n: String(photoLeft) })}</p>}
            </div>
          )}
          <input ref={camRef} hidden type="file" accept="image/*" capture="environment" tabIndex={-1} aria-hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
          <input ref={galRef} hidden type="file" accept="image/*" tabIndex={-1} aria-hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
          <form onSubmit={(e) => { e.preventDefault(); if (busy) abortRef.current?.abort(); else send(input, attach ?? undefined); }}
            className={`flex items-end gap-1 rounded-[1.75rem] p-1.5 ${limited ? "bg-black/5" : "bg-surface"}`}>
            <button type="button" onClick={() => setMenu((v) => !v)} disabled={busy || limited} aria-label={c.add} aria-expanded={menu} className="icon-btn !bg-bg shrink-0 disabled:opacity-50"><Plus size={20} /></button>
            <div className="min-w-0 flex-1">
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
                className="max-h-[8.5rem] min-h-11 w-full resize-none bg-transparent px-2 py-2.5 text-base outline-offset-0 disabled:opacity-60" />
            </div>
            {canSpeak && (
              <button type="button" onClick={toggleMic} disabled={busy || limited} aria-label={listening ? t.log.describe.stopDictation : t.log.describe.dictate} aria-pressed={listening}
                className={`icon-btn shrink-0 ${listening ? "animate-pulse !bg-primary" : "!bg-bg"} disabled:opacity-50`}>{listening ? <MicOff size={20} /> : <Mic size={20} />}</button>
            )}
            <button type="submit" disabled={!busy && (limited || (!input.trim() && !attach))} aria-label={busy ? c.stop : c.send}
              className="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-on-primary disabled:opacity-50">{busy ? <Square size={18} fill="currentColor" /> : <ArrowUp size={20} />}</button>
          </form>
          <p className="mt-1 px-2 text-center text-xs text-ink-muted">{c.disclaimer}{msgLeft <= 5 && ` · ${fmt(c.messagesLeft, { n: String(msgLeft) })}`}</p>
        </div>
      </footer>
    </div>
  );
}
