"use client";
import { useEffect } from "react";
import { request, useApi, useApiBase, useShell } from "@/lib/client";
import { Qr } from "@/components/Qr";
import { Loading } from "@/components/ui/primitives";

type Table = { id: string; number: number; qrToken: string | null };

export default function MesasImprimir() {
  const s = useShell();
  const base = useApiBase();
  const { data } = useApi<Table[]>("tables");
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  useEffect(() => {
    if (!data) return;
    request(`${base}/tables/qr-downloaded`, "POST", {}).catch(() => {});
    const t = setTimeout(() => window.print(), 800);
    return () => clearTimeout(t);
  }, [data, base]);
  if (!data) return <Loading />;
  return (
    <div>
      <div className="mb-4 flex items-center justify-between print:hidden">
        <p className="sub">Se abrirá el diálogo de impresión. Elige “Guardar como PDF” para descargarlos.</p>
        <button className="btn btn-primary" onClick={() => window.print()}>Imprimir</button>
      </div>
      <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 print:grid-cols-3">
        {data.filter((t) => t.qrToken).map((t) => (
          <div key={t.id} className="break-inside-avoid rounded-2xl border border-line bg-white p-4 text-center">
            <p className="text-sm font-semibold">{s.branding?.displayName}</p>
            <Qr value={`${origin}/m/${t.qrToken}`} className="mx-auto my-2 size-40" />
            <p className="text-lg font-bold">Mesa {t.number}</p>
            <p className="text-xs text-muted">Escanea para ver el menú y pedir</p>
          </div>
        ))}
      </div>
    </div>
  );
}
