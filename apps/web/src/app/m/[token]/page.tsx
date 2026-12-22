"use client";
import { use, useCallback, useEffect, useState } from "react";
import { request } from "@/lib/client";
import { PublicMenu, deviceId, type TableView } from "@/components/PublicMenu";

export default function TableMenu({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const api = `/api/v1/public/t/${encodeURIComponent(token)}`;
  const [data, setData] = useState<TableView | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => request<TableView>(`${api}?d=${encodeURIComponent(deviceId())}`).then(setData).catch((e) => setError(e.message)), [api]);
  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);
  if (error && !data) return <main className="grid min-h-screen place-items-center p-6 text-center"><p>{error}</p></main>;
  if (!data) return <main className="grid min-h-screen place-items-center"><p className="text-muted">Cargando la carta…</p></main>;
  return <PublicMenu mode="table" api={api} data={data} reload={load} />;
}
