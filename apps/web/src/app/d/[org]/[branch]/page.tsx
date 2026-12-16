"use client";
import { use, useCallback, useEffect, useState } from "react";
import { request } from "@/lib/client";
import { PublicMenu, type DeliveryView } from "@/components/PublicMenu";

export default function DeliveryMenu({ params }: { params: Promise<{ org: string; branch: string }> }) {
  const { org, branch } = use(params);
  const api = `/api/v1/public/d/${encodeURIComponent(org)}/${encodeURIComponent(branch)}`;
  const [data, setData] = useState<DeliveryView | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => request<DeliveryView>(api).then(setData).catch((e) => setError(e.message)), [api]);
  useEffect(() => { load(); }, [load]);
  if (error && !data) return <main className="grid min-h-screen place-items-center p-6 text-center"><p>{error}</p></main>;
  if (!data) return <main className="grid min-h-screen place-items-center"><p className="text-muted">Cargando…</p></main>;
  return <PublicMenu mode="delivery" api={api} data={data} reload={load} />;
}
