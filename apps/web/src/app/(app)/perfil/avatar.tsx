"use client";
import { useRef, useState, useTransition } from "react";
import { Camera, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { removeAvatar, uploadAvatar } from "./actions";

/** Recorta al centro en cuadrado y reduce a 512 px antes de subir (el servidor deja 256 px sin metadatos). */
async function squareDownscale(file: File, size = 512): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const side = Math.min(bmp.width, bmp.height);
  const out = Math.min(size, side);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = out;
  canvas.getContext("2d")!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out);
  bmp.close();
  return new Promise<Blob>((r, j) => canvas.toBlob((b) => (b ? r(b) : j(new Error("toBlob"))), "image/jpeg", 0.9));
}

export function Avatar({ initial, version }: { initial: string; version: string | null }) {
  const { t } = useI18n();
  const a = t.profile.avatar;
  const input = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const src = preview ?? (version ? `/api/avatar?v=${encodeURIComponent(version)}` : null);

  function pick() { setMenu(false); setError(null); input.current?.click(); }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!f.type.startsWith("image/")) { setError(a.invalid); return; }
    start(async () => {
      try {
        const blob = await squareDownscale(f);
        setPreview(URL.createObjectURL(blob));
        const fd = new FormData();
        fd.append("image", new File([blob], "avatar.jpg", { type: "image/jpeg" }));
        const r = await uploadAvatar(fd);
        if (r.error) { setError(r.error); setPreview(null); }
      } catch {
        setError(a.invalid); setPreview(null);
      }
    });
  }

  function onRemove() {
    setMenu(false); setError(null);
    start(async () => { await removeAvatar(); setPreview(null); });
  }

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => (src ? setMenu((m) => !m) : pick())}
        aria-label={a.change}
        aria-expanded={menu}
        disabled={pending}
        className="relative grid size-16 place-items-center overflow-hidden rounded-full bg-primary font-display text-2xl font-bold text-on-primary ring-2 ring-primary-soft"
      >
        {src ? <img src={src} alt={a.alt} className="size-full object-cover" /> : initial}
        {pending && (
          <span className="absolute inset-0 grid place-items-center bg-ink/40" aria-label={a.saving}>
            <Loader2 size={22} className="animate-spin text-white" />
          </span>
        )}
      </button>
      <span aria-hidden className="pointer-events-none absolute -bottom-0.5 -right-0.5 grid size-6 place-items-center rounded-full border-2 border-surface bg-secondary text-white">
        <Camera size={12} />
      </span>
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={onFile} />

      {menu && <button type="button" aria-label={a.cancel} tabIndex={-1} onClick={() => setMenu(false)} className="fixed inset-0 z-10 cursor-default" />}
      {menu && (
        <div role="menu" className="card absolute left-0 top-[4.5rem] z-20 w-56 overflow-hidden p-1 shadow-lg">
          <button role="menuitem" onClick={pick} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold hover:bg-primary-soft">
            <ImagePlus size={18} className="text-primary-strong" />{a.take}
          </button>
          <button role="menuitem" onClick={onRemove} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold text-danger hover:bg-danger-soft">
            <Trash2 size={18} />{a.remove}
          </button>
          <button role="menuitem" onClick={() => setMenu(false)} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-ink-muted hover:bg-bg">
            {a.cancel}
          </button>
        </div>
      )}
      {error && <p role="alert" className="absolute left-0 top-[4.5rem] z-10 w-56 rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
