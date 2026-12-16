"use client";
import { useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { ApiError, useApiBase } from "@/lib/client";
import { toast } from "./ui/toast";
import { Spinner } from "./ui/primitives";

export function ImageUpload({ value, onChange, label = "Subir imagen", square = true }: { value: string | null; onChange: (url: string | null) => void; label?: string; square?: boolean }) {
  const base = useApiBase();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const upload = async (f: File) => {
    if (f.size > 5 * 1024 * 1024) return toast("La imagen pesa más de 5 MB", "error");
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const r = await fetch(`${base}/uploads`, { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) throw new ApiError(j.error?.code, j.error?.message ?? "No se pudo subir", r.status);
      onChange(j.data.url);
    } catch (e) {
      toast(e instanceof Error ? e.message : "No se pudo subir", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex items-center gap-3">
      <div className={`relative grid place-items-center overflow-hidden rounded-2xl bg-soft ${square ? "size-20" : "h-20 w-36"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {value ? <img src={value} alt="" className="size-full object-cover" /> : <span className="text-xs text-muted">Sin foto</span>}
        {value && <button type="button" className="absolute right-1 top-1 rounded-full bg-white/90 p-0.5" onClick={() => onChange(null)} aria-label="Quitar imagen"><X size={12} /></button>}
      </div>
      <div>
        <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? <Spinner /> : <ImagePlus size={14} />} {label}</button>
        <p className="hint mt-1">JPG, PNG o WebP de hasta 5 MB.</p>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      </div>
    </div>
  );
}
