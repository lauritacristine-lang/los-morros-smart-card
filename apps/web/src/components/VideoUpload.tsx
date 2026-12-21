"use client";
import { useRef, useState } from "react";
import { Film, X } from "lucide-react";
import { ApiError, useApiBase } from "@/lib/client";
import { toast } from "./ui/toast";
import { Spinner } from "./ui/primitives";

/** Video corto del plato. Se sube al servidor (MP4, MOV del iPhone o WebM, hasta 30 MB). */
export function VideoUpload({ value, onChange }: { value: string | null; onChange: (url: string | null) => void }) {
  const base = useApiBase();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const upload = async (f: File) => {
    if (f.size > 30 * 1024 * 1024) return toast("El video pesa más de 30 MB. Usa uno más corto", "error");
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const r = await fetch(`${base}/uploads`, { method: "POST", body: fd });
      const j = await r.json().catch(() => ({ error: { message: r.status === 413 ? "El servidor rechazó el video por tamaño. Prueba con uno más corto" : "No se pudo subir" } }));
      if (!r.ok) throw new ApiError(j.error?.code, j.error?.message ?? "No se pudo subir", r.status);
      onChange(j.data.url);
    } catch (e) {
      toast(e instanceof Error ? e.message : "No se pudo subir", "error");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="flex items-center gap-3">
      <div className="relative grid h-28 w-20 place-items-center overflow-hidden rounded-2xl bg-soft">
        {value ? <video src={value} className="size-full object-cover" muted loop playsInline autoPlay /> : <span className="px-1 text-center text-xs text-muted">Sin video</span>}
        {value && <button type="button" className="absolute right-1 top-1 rounded-full bg-white/90 p-0.5" onClick={() => onChange(null)} aria-label="Quitar video"><X size={12} /></button>}
      </div>
      <div>
        <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? <Spinner /> : <Film size={14} />} {busy ? "Subiendo…" : "Subir video"}</button>
        <p className="hint mt-1">Video corto y vertical, de 5 a 15 segundos. MP4 o MOV de hasta 30 MB.</p>
        <input ref={input} type="file" accept="video/mp4,video/quicktime,video/webm" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      </div>
    </div>
  );
}
