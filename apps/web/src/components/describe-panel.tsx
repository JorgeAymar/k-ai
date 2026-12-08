"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Sparkles } from "lucide-react";
import { useI18n } from "@/i18n/client";

type SR = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error?: string }) => void) | null };

/** Describe la comida escribiendo o dictando por voz. `voice`: pestaña Audio, con el micrófono como acción principal. */
export function DescribePanel({ busy, voice, onSubmit }: { busy: boolean; voice?: boolean; onSubmit: (text: string) => void }) {
  const { t, tag } = useI18n();
  const d = t.log.describe;
  const EXAMPLES = [d.example1, d.example2, d.example3];
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const rec = useRef<SR | null>(null);
  const base = useRef("");
  const silence = useRef<ReturnType<typeof setTimeout>>(undefined);
  const submitRef = useRef<HTMLButtonElement>(null);
  const [micError, setMicError] = useState("");

  useEffect(() => {
    const W = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    setCanSpeak(!!(W.SpeechRecognition || W.webkitSpeechRecognition));
    // Al cambiar de pestaña o salir, el micrófono se apaga.
    return () => { clearTimeout(silence.current); rec.current?.stop(); };
  }, []);

  function toggleMic() {
    if (listening) { rec.current?.stop(); return; }
    const W = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const Ctor = W.SpeechRecognition || W.webkitSpeechRecognition;
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = tag; r.interimResults = true; r.continuous = true;
    base.current = text ? `${text.trim()} ` : "";
    r.onresult = (e) => {
      let t = "";
      for (let i = 0; i < e.results.length; i++) t += e.results[i]![0]!.transcript;
      setText((base.current + t).slice(0, 500));
      // Tras ~3 s sin voz se corta el dictado solo.
      clearTimeout(silence.current);
      silence.current = setTimeout(() => r.stop(), 3000);
    };
    r.onend = () => { clearTimeout(silence.current); setListening(false); if (rec.current === r) submitRef.current?.focus(); };
    r.onerror = (e) => {
      clearTimeout(silence.current);
      setListening(false);
      if (e.error !== "aborted") setMicError(e.error === "not-allowed" || e.error === "service-not-allowed" ? d.micDenied : d.micFailed);
    };
    setMicError("");
    try { rec.current = r; r.start(); setListening(true); silence.current = setTimeout(() => r.stop(), 8000); } catch { setMicError(d.micFailed); }
  }

  return (
    <div className="flex flex-1 shrink-0 flex-col px-6">
      <p id="describe-label" className="font-display text-2xl font-semibold">{d.title}</p>
      <p className="mt-1 text-sm text-white/80">{voice ? d.voiceHint : d.hint}</p>
      {voice && canSpeak && (
        <button type="button" onClick={toggleMic} disabled={busy} aria-label={listening ? d.stopDictation : d.dictate}
          className={`mx-auto mt-4 grid size-20 shrink-0 place-items-center rounded-full ${listening ? "animate-pulse bg-primary text-ink" : "bg-white/15"}`}>
          {listening ? <MicOff size={32} /> : <Mic size={32} />}
        </button>
      )}
      <div className="relative mt-4">
        <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 500))} rows={5} disabled={busy} aria-labelledby="describe-label"
          placeholder={d.placeholder}
          className="w-full resize-none rounded-xl border border-white/50 bg-white/10 p-4 pr-16 text-base text-white placeholder:text-white/75" />
        {canSpeak && !voice && (
          <button onClick={toggleMic} disabled={busy} aria-label={listening ? d.stopDictation : d.dictate}
            className={`absolute bottom-4 right-3 grid size-11 place-items-center rounded-full ${listening ? "animate-pulse bg-primary" : "bg-white/15"}`}>
            {listening ? <MicOff size={20} /> : <Mic size={20} />}
          </button>
        )}
      </div>
      {listening && <p role="status" className="mt-2 text-sm text-primary">{d.listening}</p>}
      {micError && <p role="alert" className="mt-2 text-sm">{micError}</p>}
      {!canSpeak && <p className="mt-2 text-xs text-white/80">{d.keyboardMic}</p>}
      {!text && (
        <div className="mt-4 flex flex-col gap-2">
          {EXAMPLES.map((ex) => (
            <button key={ex} onClick={() => setText(ex)} className="min-h-11 rounded-xl bg-white/5 px-3 py-2 text-left text-sm text-white/85">“{ex}”</button>
          ))}
        </div>
      )}
      <button ref={submitRef} disabled={busy || text.trim().length < 2} onClick={() => { rec.current?.stop(); onSubmit(text.trim()); }}
        className="btn-primary mt-auto mb-2 w-full shrink-0 disabled:!bg-white/10 disabled:!text-white/75 disabled:!opacity-100"><Sparkles size={18} />{busy ? d.calculating : d.submit}</button>
    </div>
  );
}
