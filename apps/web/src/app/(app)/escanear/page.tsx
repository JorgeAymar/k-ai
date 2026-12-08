"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Camera, ImageIcon, Lock, Search, X } from "lucide-react";
import { DescribePanel } from "@/components/describe-panel";
import { saveDraft } from "@/lib/draft";
import { useI18n } from "@/i18n/client";
import { toast } from "@/components/toast";
import { WhenFields } from "@/components/when-fields";
import { ApiError, parseMealType, requestErrorMessage, type MealType, type When } from "@/lib/forms";
import { dayLabel } from "@/lib/dates";
import { localNow } from "../revisar/actions";

/** Reduce la imagen en el teléfono antes de subirla (más rápido y menos datos). */
async function downscale(file: File, max = 1280): Promise<{ blob: Blob; preview: string }> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * s); canvas.height = Math.round(bmp.height * s);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), "image/jpeg", 0.85));
  const small = document.createElement("canvas"); const ps = 480 / Math.max(canvas.width, canvas.height);
  small.width = canvas.width * ps; small.height = canvas.height * ps;
  small.getContext("2d")!.drawImage(canvas, 0, 0, small.width, small.height);
  return { blob, preview: small.toDataURL("image/jpeg", 0.7) };
}

export default function Escanear() {
  const router = useRouter();
  const { t, tag } = useI18n();
  const STEPS = [t.log.scan.stepUpload, t.log.scan.stepIdentify, t.log.scan.stepPortions, t.log.scan.stepNutrients];
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string>();
  const [step, setStep] = useState(-1);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"photo" | "text" | "audio">("photo");
  const [busy, setBusy] = useState(false);
  // Dictado disponible en este navegador (se sabe solo en el cliente). Sin él no hay pestaña Audio.
  const [canSpeak, setCanSpeak] = useState(false);
  const [note, setNote] = useState("");
  // Cancelar el análisis en curso y aviso si tarda más de lo normal (15 s).
  const abort = useRef<AbortController | null>(null);
  const [slow, setSlow] = useState(false);
  // "Cuándo lo comiste": null = ahora. `?d=` (viendo un día pasado en Hoy) lo deja ya puesto.
  const [now, setNow] = useState<When | null>(null);
  const [when, setWhen] = useState<When | null>(null);
  const [showWhen, setShowWhen] = useState(false);
  const [type, setType] = useState<MealType>(); // `?t=`: botón + de un tipo de comida en Hoy
  const [left, setLeft] = useState<number | null>(null); // fotos que quedan hoy (solo se muestra con ≤ 3)
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const q = new URLSearchParams(window.location.search);
    const d = q.get("d");
    setType(parseMealType(q.get("t")));
    const W = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    setCanSpeak(!!(W.SpeechRecognition || W.webkitSpeechRecognition));
    fetch("/api/analyze").then((r) => (r.ok ? r.json() : null)).then((q) => { if (alive.current && typeof q?.remaining === "number") setLeft(q.remaining); }).catch(() => {});
    localNow().then((n) => {
      setNow(n);
      if (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d < n.date) setWhen({ date: d, time: n.time });
    }).catch(() => {});
    return () => { alive.current = false; };
  }, []);
  const tabs = (canSpeak ? ["photo", "text", "audio"] : ["photo", "text"]) as ("photo" | "text" | "audio")[];
  const shown = mode === "audio" && !canSpeak ? "text" : mode;
  const whenLabel = !when || !now ? t.log.when.now
    : `${dayLabel(when.date || now.date, now.date, { tag, today: t.common.today, yesterday: t.common.yesterday })} · ${when.time}`;

  /** Si la respuesta llega cuando la persona ya cerró la cámara, no se cambia de pantalla: solo se avisa. */
  function done(draft: Parameters<typeof saveDraft>[0]) {
    if (!alive.current) { if (draft.meal_id) toast(t.log.scan.savedInBackground); return; }
    saveDraft({ ...draft, type, when: when ?? undefined });
    router.push("/revisar");
  }
  /** Devuelve los datos de la API o lanza un error que se puede mostrar. */
  async function read(res: Response) {
    if (res.status === 401) { router.push("/login?error=session"); throw new ApiError(t.auth.login.sessionExpired); }
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.items) throw new ApiError(data?.error ?? t.common.errorGeneric);
    return data;
  }

  const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";
  const cancel = () => abort.current?.abort();

  async function onText(text: string) {
    setError(""); setBusy(true); setSlow(false);
    const ctl = new AbortController(); abort.current = ctl;
    const slowTimer = setTimeout(() => setSlow(true), 15000);
    try {
      const res = await fetch("/api/describe", { method: "POST", signal: ctl.signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ text, type, ...when }) });
      const data = await read(res);
      if (!data.items.length) { setError(data.notes || t.log.scan.noFoodText); return; }
      done({ meal_id: data.meal_id, items: data.items, source: "text", text });
    } catch (e) {
      if (isAbort(e)) { toast(t.log.scan.cancelled); return; }
      setError(requestErrorMessage(e, { offline: t.common.offline, fallback: t.log.scan.textFailed }));
    } finally { clearTimeout(slowTimer); setSlow(false); setBusy(false); }
  }

  async function onFile(f?: File) {
    if (!f) return;
    setError(""); setSlow(false);
    const ctl = new AbortController(); abort.current = ctl;
    let timers: ReturnType<typeof setTimeout>[] = [];
    try {
      const { blob, preview } = await downscale(f);
      setPreview(preview); setStep(0);
      timers = [...[1, 2, 3].map((k) => setTimeout(() => setStep(k), k * 2500)), setTimeout(() => setSlow(true), 15000)];
      const fd = new FormData(); fd.set("image", blob, "meal.jpg");
      if (note.trim()) fd.set("note", note.trim());
      if (type) fd.set("type", type);
      if (when) { fd.set("date", when.date); fd.set("time", when.time); }
      const res = await fetch("/api/analyze", { method: "POST", body: fd, signal: ctl.signal });
      timers.forEach(clearTimeout); setSlow(false);
      const data = await read(res);
      setLeft((n) => (n === null ? n : Math.max(0, n - 1)));
      if (!data.items.length) { setStep(-1); setError(data.notes || t.log.scan.noFoodPhoto); return; }
      done({ meal_id: data.meal_id, photo_key: data.photo_key, preview, items: data.items, source: "photo", notes: data.notes });
    } catch (e) {
      timers.forEach(clearTimeout); setSlow(false); setStep(-1);
      if (isAbort(e)) { setPreview(undefined); toast(t.log.scan.cancelled); return; }
      setError(requestErrorMessage(e, { offline: t.common.offline, fallback: t.log.scan.photoFailed }));
    }
  }

  return (
    <main className="fixed inset-0 z-30 flex flex-col overflow-y-auto bg-ink text-white md:absolute">
      <h1 className="sr-only">{t.today.scanMeal}</h1>
      {/* Zona de avisos siempre presente para que el lector de pantalla anuncie cada paso. */}
      <p role="status" className="sr-only">{slow ? t.log.scan.slow : step >= 0 ? STEPS[step] : busy ? t.log.describe.calculating : ""}</p>
      <header className="flex items-center justify-between gap-2 p-4 pt-[max(env(safe-area-inset-top),1rem)]">
        <Link href="/" aria-label={t.common.close} className="grid size-11 shrink-0 place-items-center rounded-full bg-white/10"><X /></Link>
        <span className="flex min-w-0 items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-medium">
          <Lock size={12} className="shrink-0" />{t.log.scan.privateBadge}
        </span>
        <span className="w-11 shrink max-[360px]:hidden" />
      </header>

      <div style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }} className="mx-auto mb-4 grid w-[min(20rem,calc(100%-3rem))] shrink-0 rounded-full bg-white/10 p-1 text-sm font-semibold">
        {tabs.map((m) => (
          <button key={m} onClick={() => { setMode(m); setError(""); }} disabled={step >= 0 || busy} aria-pressed={shown === m}
            className={`min-h-11 rounded-full py-2 ${shown === m ? "bg-primary text-on-primary" : "text-white/85"}`}>{m === "photo" ? t.log.scan.tabPhoto : m === "text" ? t.log.scan.tabText : t.log.scan.tabAudio}</button>
        ))}
      </div>

      <div className="mx-6 mb-3">
        <button type="button" disabled={step >= 0 || busy || !now} aria-expanded={showWhen}
          onClick={() => setShowWhen((v) => !v)} className="min-h-11 w-full rounded-xl bg-white/10 px-3 text-sm font-semibold">
          {t.log.when.label} {whenLabel}
        </button>
        {showWhen && now && step < 0 && !busy && (
          <div className="mt-2">
            <WhenFields dark value={when ?? now} now={now} onChange={(w) => setWhen(w.date === now.date && w.time === now.time ? null : w)} />
          </div>
        )}
      </div>

      {shown === "photo" && left !== null && left <= 3 && left > 0 && <p className="mx-6 mb-3 text-center text-xs text-white/85">{t.log.api.photosLeft.replace("{n}", String(left))}</p>}
      {shown !== "photo" && error && <p role="alert" className="mx-6 mb-3 rounded-xl bg-white/10 p-3 text-sm">{error}</p>}
      {shown !== "photo" && busy && (
        <div className="mx-6 mb-3 flex flex-wrap items-center gap-3 rounded-xl bg-white/10 p-3 text-sm">
          <span aria-hidden className="size-4 shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-primary" />
          <span className="min-w-0 flex-1">{slow ? t.log.scan.slow : t.log.scan.textBusy}</span>
          <button type="button" onClick={cancel} className="min-h-11 rounded-full bg-white/15 px-4 font-semibold">{t.common.cancel}</button>
        </div>
      )}
      {shown !== "photo" ? <DescribePanel key={shown} voice={shown === "audio"} busy={busy} onSubmit={onText} /> : (<>
      <div className="relative mx-6 min-h-52 flex-1 shrink-0 overflow-hidden rounded-3xl">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="size-full object-cover" />
        ) : (
          <button onClick={() => camRef.current?.click()} className="grid size-full place-items-center rounded-3xl bg-white/5 text-center">
            {["left-4 top-4 border-l-4 border-t-4 rounded-tl-2xl", "right-4 top-4 border-r-4 border-t-4 rounded-tr-2xl", "bottom-4 left-4 border-b-4 border-l-4 rounded-bl-2xl", "bottom-4 right-4 border-b-4 border-r-4 rounded-br-2xl"].map((c) => <span key={c} aria-hidden className={`absolute size-10 border-primary ${c}`} />)}
            <span className="min-w-0 space-y-3 px-4">
              <Camera size={44} className="mx-auto text-primary" />
              <span className="block font-display text-2xl font-semibold">{t.log.scan.frameTitle}</span>
              <span className="block text-sm text-white/80">{t.log.scan.frameHint}</span>
            </span>
          </button>
        )}
        {step >= 0 && (
          <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/85 via-black/40 to-transparent p-5">
            {slow && <p className="mb-3 text-sm font-medium">{t.log.scan.slow}</p>}
            <ul className="space-y-2">
              {STEPS.map((s, k) => (
                <li key={s} className={`flex items-center gap-3 text-sm transition ${k <= step ? "opacity-100" : "opacity-40"}`}>
                  <span className={`size-2 rounded-full ${k < step ? "bg-secondary" : k === step ? "animate-pulse bg-primary" : "bg-white/40"}`} />{s}
                </li>
              ))}
            </ul>
            <button type="button" onClick={cancel} className="mt-4 min-h-11 self-start rounded-full bg-white/20 px-5 text-sm font-semibold">{t.common.cancel}</button>
          </div>
        )}
      </div>

      {error && <p role="alert" className="mx-6 mt-3 rounded-xl bg-white/10 p-3 text-sm">{error}</p>}

      {/* La nota siempre está visible (una línea) y se puede editar mientras no haya un análisis en curso. */}
      <div className="mx-6 mt-3 text-sm">
        <label htmlFor="scan-note" className="mb-1 block font-semibold text-white/90">{t.log.scan.noteLabel}</label>
        <input id="scan-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} disabled={step >= 0} placeholder={t.log.scan.notePlaceholder}
          className="min-h-11 w-full rounded-xl border border-white/50 bg-white/10 px-3 text-base text-white placeholder:text-white/75" />
      </div>

      <footer className="flex items-center justify-around gap-2 px-4 py-6 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <button onClick={() => galRef.current?.click()} disabled={step >= 0} aria-label={t.log.scan.gallery}
          className="grid size-[min(3rem,18vw)] shrink-0 place-items-center rounded-xl bg-white/10"><ImageIcon /></button>
        <button onClick={() => camRef.current?.click()} disabled={step >= 0} aria-label={t.log.scan.takePhoto}
          className="grid size-[min(5rem,24vw)] shrink-0 place-items-center rounded-full border-4 border-white/80 disabled:opacity-50">
          <span className="aspect-square w-4/5 rounded-full bg-white" />
        </button>
        <Link href={`/agregar?${new URLSearchParams({ ...(when && { d: when.date }), ...(type && { t: type }) })}`.replace(/\?$/, "")} aria-label={t.log.scan.searchFood} className="flex min-h-12 w-[min(4.5rem,20vw)] shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl bg-white/10 py-1 text-xs font-semibold"><Search size={22} /><span>{t.log.scan.searchShort}</span></Link>
      </footer>
      </>)}
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      <input ref={galRef} type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
    </main>
  );
}
