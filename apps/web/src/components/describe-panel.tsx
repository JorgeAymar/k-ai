"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Sparkles } from "lucide-react";

type SR = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };

const EXAMPLES = ["2 huevos revueltos con una tostada y café con leche", "Plato de arroz con pollo y ensalada", "3 tacos de pastor y un refresco"];

/** Describe la comida escribiendo o dictando por voz. */
export function DescribePanel({ busy, onSubmit }: { busy: boolean; onSubmit: (text: string) => void }) {
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const rec = useRef<SR | null>(null);
  const base = useRef("");

  useEffect(() => {
    const W = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    setCanSpeak(!!(W.SpeechRecognition || W.webkitSpeechRecognition));
  }, []);

  function toggleMic() {
    if (listening) { rec.current?.stop(); return; }
    const W = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const Ctor = W.SpeechRecognition || W.webkitSpeechRecognition;
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = "es-MX"; r.interimResults = true; r.continuous = true;
    base.current = text ? `${text.trim()} ` : "";
    r.onresult = (e) => {
      let t = "";
      for (let i = 0; i < e.results.length; i++) t += e.results[i]![0]!.transcript;
      setText((base.current + t).slice(0, 500));
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    rec.current = r; r.start(); setListening(true);
  }

  return (
    <div className="flex flex-1 flex-col px-6">
      <p className="font-display text-xl font-bold">¿Qué comiste?</p>
      <p className="mt-1 text-sm text-white/60">Escríbelo o díctalo. Incluye cantidades si las sabes.</p>
      <div className="relative mt-4">
        <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 500))} rows={5} disabled={busy}
          placeholder="Ej. 2 huevos revueltos, una tostada con aguacate y un café con leche"
          className="w-full resize-none rounded-2xl bg-white/10 p-4 pr-16 text-base text-white outline-none placeholder:text-white/40 focus:ring-2 focus:ring-primary" />
        {canSpeak && (
          <button onClick={toggleMic} disabled={busy} aria-label={listening ? "Detener dictado" : "Dictar por voz"}
            className={`absolute bottom-4 right-3 grid size-11 place-items-center rounded-full ${listening ? "animate-pulse bg-primary" : "bg-white/15"}`}>
            {listening ? <MicOff size={20} /> : <Mic size={20} />}
          </button>
        )}
      </div>
      {listening && <p className="mt-2 text-sm text-primary">Escuchando… habla con naturalidad.</p>}
      {!canSpeak && <p className="mt-2 text-xs text-white/50">Para dictar, usa el micrófono de tu teclado.</p>}
      {!text && (
        <div className="mt-4 flex flex-col gap-2">
          {EXAMPLES.map((ex) => (
            <button key={ex} onClick={() => setText(ex)} className="rounded-xl bg-white/5 px-3 py-2 text-left text-sm text-white/70">“{ex}”</button>
          ))}
        </div>
      )}
      <button disabled={busy || text.trim().length < 2} onClick={() => { rec.current?.stop(); onSubmit(text.trim()); }}
        className="btn-primary mt-auto mb-2 w-full"><Sparkles size={18} />{busy ? "Calculando…" : "Calcular calorías"}</button>
    </div>
  );
}
