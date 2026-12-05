"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Camera, ImageIcon, Lock, Search, X } from "lucide-react";
import { DescribePanel } from "@/components/describe-panel";
import { saveDraft } from "@/lib/draft";
import { useI18n } from "@/i18n/client";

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
  const { t } = useI18n();
  const STEPS = [t.log.scan.stepUpload, t.log.scan.stepIdentify, t.log.scan.stepPortions, t.log.scan.stepNutrients];
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string>();
  const [step, setStep] = useState(-1);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"photo" | "text">("photo");
  const [busy, setBusy] = useState(false);

  async function onText(text: string) {
    setError(""); setBusy(true);
    try {
      const res = await fetch("/api/describe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t.common.errorGeneric);
      if (!data.items.length) { setError(data.notes || t.log.scan.noFoodText); return; }
      saveDraft({ meal_id: data.meal_id, items: data.items, source: "text", text });
      router.push("/revisar");
    } catch (e) {
      setError(e instanceof Error ? e.message : t.log.scan.textFailed);
    } finally { setBusy(false); }
  }

  async function onFile(f?: File) {
    if (!f) return;
    setError("");
    try {
      const { blob, preview } = await downscale(f);
      setPreview(preview); setStep(0);
      const timers = [1, 2, 3].map((k) => setTimeout(() => setStep(k), k * 2500));
      const fd = new FormData(); fd.set("image", blob, "meal.jpg");
      const res = await fetch("/api/analyze", { method: "POST", body: fd });
      timers.forEach(clearTimeout);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t.common.errorGeneric);
      if (!data.items.length) { setStep(-1); setError(data.notes || t.log.scan.noFoodPhoto); return; }
      saveDraft({ meal_id: data.meal_id, photo_key: data.photo_key, preview, items: data.items, source: "photo", notes: data.notes });
      router.push("/revisar");
    } catch (e) {
      setStep(-1); setError(e instanceof Error ? e.message : t.log.scan.photoFailed);
    }
  }

  return (
    <main className="fixed inset-0 z-30 flex flex-col bg-ink text-white md:absolute">
      <header className="flex items-center justify-between p-4 pt-[max(env(safe-area-inset-top),1rem)]">
        <Link href="/" aria-label={t.common.close} className="grid size-11 place-items-center rounded-full bg-white/10"><X /></Link>
        <span className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium">
          <Lock size={12} />{t.log.scan.privateBadge}
        </span>
        <span className="size-11" />
      </header>

      <div className="mx-auto mb-4 grid w-64 grid-cols-2 rounded-full bg-white/10 p-1 text-sm font-semibold">
        {(["photo", "text"] as const).map((m) => (
          <button key={m} onClick={() => { setMode(m); setError(""); }} disabled={step >= 0 || busy}
            className={`rounded-full py-2 ${mode === m ? "bg-white text-ink" : "text-white/70"}`}>{m === "photo" ? t.log.scan.tabPhoto : t.log.scan.tabText}</button>
        ))}
      </div>

      {mode === "text" && error && <p className="mx-6 mb-3 rounded-xl bg-white/10 p-3 text-sm">{error}</p>}
      {mode === "text" ? <DescribePanel busy={busy} onSubmit={onText} /> : (<>
      <div className="relative mx-6 flex-1 overflow-hidden rounded-3xl">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="size-full object-cover" />
        ) : (
          <button onClick={() => camRef.current?.click()} className="grid size-full place-items-center border-2 border-dashed border-white/25 text-center">
            <span className="space-y-3 px-8">
              <Camera size={44} className="mx-auto text-primary-strong" />
              <span className="block font-display text-xl font-bold">{t.log.scan.frameTitle}</span>
              <span className="block text-sm text-white/60">{t.log.scan.frameHint}</span>
            </span>
          </button>
        )}
        {step >= 0 && (
          <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/85 via-black/40 to-transparent p-5">
            <ul className="space-y-2">
              {STEPS.map((s, k) => (
                <li key={s} className={`flex items-center gap-3 text-sm transition ${k <= step ? "opacity-100" : "opacity-40"}`}>
                  <span className={`size-2 rounded-full ${k < step ? "bg-secondary" : k === step ? "animate-pulse bg-primary" : "bg-white/40"}`} />{s}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {error && <p className="mx-6 mt-3 rounded-xl bg-white/10 p-3 text-sm">{error}</p>}

      <footer className="flex items-center justify-between px-10 py-6 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <button onClick={() => galRef.current?.click()} disabled={step >= 0} aria-label={t.log.scan.gallery}
          className="grid size-12 place-items-center rounded-2xl bg-white/10"><ImageIcon /></button>
        <button onClick={() => camRef.current?.click()} disabled={step >= 0} aria-label={t.log.scan.takePhoto}
          className="grid size-20 place-items-center rounded-full border-4 border-white/80 disabled:opacity-50">
          <span className="size-16 rounded-full bg-white" />
        </button>
        <Link href="/agregar" aria-label={t.log.scan.searchFood} className="grid size-12 place-items-center rounded-2xl bg-white/10"><Search /></Link>
      </footer>
      </>)}
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      <input ref={galRef} type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
    </main>
  );
}
