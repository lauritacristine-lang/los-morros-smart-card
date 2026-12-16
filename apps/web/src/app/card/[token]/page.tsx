"use client";
import { use, useCallback, useEffect, useState } from "react";
import { Gift, Lock } from "lucide-react";
import { request } from "@/lib/client";
import { SmartCard } from "@/components/SmartCard";
import { ago } from "@/lib/format";

type Card = {
  orgName: string; orgSlug: string; cardName: string; cardColor: string | null; pointsPerUnit: number; customer: { firstName: string };
  points: number; lifetimePoints: number; visits: number; cardToken: string;
  rewards: { id: string; name: string; description: string | null; cost: number; available: boolean }[];
  history: { type: string; points: number; note: string | null; createdAt: string }[];
};
const TX: Record<string, string> = { welcome: "Bienvenida", earn: "Consumo", redeem: "Canje", adjust: "Ajuste", trivia: "Trivia ganada" };

export default function CardPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [c, setC] = useState<Card | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => request<Card>(`/api/v1/public/card/${encodeURIComponent(token)}`).then(setC).catch((e) => setErr(e.message)), [token]);
  useEffect(() => { load(); }, [load]);
  if (err) return <main className="grid min-h-screen place-items-center p-6 text-center">{err}</main>;
  if (!c) return <main className="grid min-h-screen place-items-center text-muted">Cargando tu tarjeta…</main>;
  const per = c.pointsPerUnit > 0 ? Math.round(1 / c.pointsPerUnit) : 0;
  return (
    <main className="mx-auto min-h-screen max-w-md space-y-5 p-4">
      <SmartCard orgName={c.orgName} cardName={c.cardName} color={c.cardColor ?? "#0f766e"} firstName={c.customer.firstName} points={c.points} token={c.cardToken} />
      <p className="text-center text-sm text-muted">Muestra este código al pagar o escríbelo en el menú de tu mesa. {per ? `Ganas 1 punto por cada $${per}.` : ""}</p>
      <p className="rounded-2xl bg-soft px-4 py-3 text-center text-xs text-muted">Guárdala: en tu celular toca “Compartir” → “Agregar a inicio”. Este enlace es tu tarjeta, no lo compartas.</p>
      <section className="card">
        <p className="mb-3 font-semibold">Recompensas</p>
        {!c.rewards.length ? <p className="text-sm text-muted">Pronto habrá recompensas.</p> : (
          <ul className="space-y-2">{c.rewards.map((r) => (
            <li key={r.id} className={`flex items-center gap-3 rounded-2xl p-3 ${r.available ? "bg-brand-50" : "bg-soft"}`}>
              {r.available ? <Gift size={20} className="text-brand" /> : <Lock size={18} className="text-muted" />}
              <span className="flex-1 text-sm"><b>{r.name}</b>{r.description && <span className="block text-xs text-muted">{r.description}</span>}</span>
              <span className="text-sm font-semibold">{r.available ? "¡Disponible!" : `${r.cost - c.points} pts más`}</span>
            </li>
          ))}</ul>
        )}
        <p className="hint mt-2">Para canjear, pídelo a tu mesero o en caja.</p>
      </section>
      <section className="card">
        <p className="mb-2 font-semibold">Movimientos <span className="text-sm font-normal text-muted">· {c.visits} visitas · {c.lifetimePoints} acumulados</span></p>
        <ul className="divide-y divide-line text-sm">{c.history.map((h, i) => (
          <li key={i} className="flex justify-between py-2"><span>{TX[h.type]} <span className="text-muted">· {ago(h.createdAt)}</span></span><b className={h.points < 0 ? "text-danger" : "text-success"}>{h.points > 0 ? "+" : ""}{h.points}</b></li>
        ))}</ul>
      </section>
    </main>
  );
}
