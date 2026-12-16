"use client";
import Link from "next/link";
import { useState } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CheckCircle2, Circle, ClipboardList, DollarSign, Receipt, Star, Users } from "lucide-react";
import { useAction, useApi, useShell } from "@/lib/client";
import { fmtDate, money, ago } from "@/lib/format";
import { CHANNEL, ORDER_STATUS } from "@/i18n/es";
import { Delta, Empty, HowItWorks, Kpi, Loading, Tabs } from "@/components/ui/primitives";

type Dash = {
  currency: string; isOpen: boolean;
  kpis: Record<"orders" | "sales" | "customers" | "ticket", { value: number; delta: number }>;
  series: { date: string; sales: number }[]; rangeTotal: number;
  floor: { total: number; occupied: number; free: number; zones: number; stations: number };
  top: { name: string; qty: number; sales: number }[];
  activity: { id: string; number: number; status: string; channel: string; total: number; createdAt: string; tableNumber: number | null }[];
  reviews: { average: number | null; count: number; private: { id: string; rating: number; comment: string | null; createdAt: string }[] };
  onboarding: { steps: { key: string; label: string; done: boolean }[]; done: number; dismissed: boolean };
};

const STEP_HREF: Record<string, string> = { brand: "onboarding", menu: "menu", tables: "mesas", payments: "ajustes/pagos", qr: "mesas", test: "tomar" };

export default function Inicio() {
  const s = useShell();
  const base = `/${s.org}/${s.branch}`;
  const [days, setDays] = useState<"7" | "30" | "90">("7");
  const { data: d } = useApi<Dash>(`dashboard?days=${days}`, { live: 20000 });
  const dismiss = useAction(() => ["POST", "onboarding/dismiss"]);
  if (!d) return <Loading />;
  const cur = (n: number) => money(n, d.currency);
  const first = (s.user.name || "").split(" ")[0];
  const showSteps = !d.onboarding.dismissed && d.onboarding.done < d.onboarding.steps.length;

  return (
    <div className="space-y-6">
      <HowItWorks id="inicio" title="Tu inicio" intro="Aquí ves cómo va el día: ventas, pedidos y mesas ocupadas." steps={["Arriba están las cifras de hoy comparadas con ayer.", "Los primeros pasos te dicen qué falta para abrir.", "El menú de la izquierda te lleva a cada parte del restaurante."]} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[36px] font-bold leading-10 tracking-tight">Hola{first ? `, ${first}` : ""} 👋</h1>
          <p className="sub mt-1">Aquí tienes un resumen de tu restaurante hoy.</p>
        </div>
        <span className="chip bg-surface px-4 py-2 text-sm shadow-[0_0_0_1px_var(--border)]">{fmtDate(new Date(), { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</span>
      </div>

      {showSteps && (
        <section className="card card-accent">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold">Primeros pasos</p>
              <p className="sub">{d.onboarding.done} de {d.onboarding.steps.length} listos</p>
            </div>
            <div className="flex gap-2">
              {(s.role === "owner" || s.role === "admin") && <button className="btn btn-ghost btn-sm" onClick={() => dismiss.mutate(undefined)}>Ocultar</button>}
              <Link href={`${base}/onboarding`} className="btn btn-primary pill">Abrir el asistente</Link>
            </div>
          </div>
          <div className="mb-4 h-1.5 rounded-full bg-soft"><div className="h-full rounded-full bg-brand" style={{ width: `${(d.onboarding.done / d.onboarding.steps.length) * 100}%` }} /></div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {d.onboarding.steps.map((st) => (
              <Link key={st.key} href={`${base}/${STEP_HREF[st.key]}`} className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm shadow-[0_0_0_1px_var(--border)] hover:bg-soft">
                {st.done ? <CheckCircle2 size={18} className="text-success" /> : <Circle size={18} className="text-line-strong" />}
                <span className={st.done ? "text-muted line-through" : ""}>{st.label}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={ClipboardList} label="Pedidos hoy" value={d.kpis.orders.value} hint={<Delta value={d.kpis.orders.delta} />} />
        <Kpi icon={DollarSign} tone="green" label="Ventas hoy" value={cur(d.kpis.sales.value)} hint={<Delta value={d.kpis.sales.delta} />} />
        <Kpi icon={Users} tone="amber" label="Clientes" value={d.kpis.customers.value} hint={<Delta value={d.kpis.customers.delta} />} />
        <Kpi icon={Receipt} tone="slate" label="Ticket promedio" value={cur(d.kpis.ticket.value)} hint={<Delta value={d.kpis.ticket.delta} />} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="card xl:col-span-2">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">Ventas últimos {days} días · <span className="text-muted">{cur(d.rangeTotal)}</span></p>
            <Tabs value={days} onChange={setDays} options={[{ value: "7", label: "7 días" }, { value: "30", label: "30 días" }, { value: "90", label: "90 días" }]} />
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d.series}>
                <XAxis dataKey="date" tickFormatter={(v) => fmtDate(v, days === "7" ? { weekday: "short" } : { day: "numeric", month: "short" })} tickLine={false} axisLine={false} fontSize={12} />
                <YAxis tickFormatter={(v) => cur(v)} tickLine={false} axisLine={false} fontSize={11} width={70} />
                <Tooltip formatter={(v) => cur(Number(v))} labelFormatter={(l) => fmtDate(String(l), { weekday: "long", day: "numeric", month: "short" })} />
                <Bar dataKey="sales" fill="var(--brand-500)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="card">
          <div className="mb-4 flex items-center justify-between">
            <p className="font-semibold">Estado del restaurante</p>
            <span className={`chip ${d.isOpen ? "bg-emerald-50 text-emerald-700" : "bg-soft text-muted"}`}>{d.isOpen ? "Abierto" : "Cerrado"}</span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[["Mesas totales", d.floor.total], ["Ocupadas", d.floor.occupied], ["Disponibles", d.floor.free]].map(([l, v]) => (
              <div key={l} className="rounded-2xl bg-soft/70 py-3"><p className="text-2xl font-bold">{v}</p><p className="text-xs text-muted">{l}</p></div>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-center text-sm">
            <div className="rounded-2xl bg-soft/70 py-2"><b>{d.floor.zones}</b> <span className="text-muted">zonas</span></div>
            <div className="rounded-2xl bg-soft/70 py-2"><b>{d.floor.stations}</b> <span className="text-muted">estaciones</span></div>
          </div>
          {(s.nav as string[]).includes("salon") && <Link href={`${base}/salon`} className="btn btn-secondary mt-4 w-full">Ver salón en vivo</Link>}
        </section>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="card">
          <div className="mb-3 flex items-center justify-between">
            <p className="font-semibold">Actividad reciente</p>
            {(s.nav as string[]).includes("pedidos") && <Link href={`${base}/pedidos`} className="text-sm font-medium text-brand">Ver todo</Link>}
          </div>
          {!d.activity.length ? <Empty>Aún no hay movimiento hoy.</Empty> : (
            <ul className="divide-y divide-line text-sm">
              {d.activity.map((a) => (
                <li key={a.id} className="flex items-center justify-between py-2">
                  <span>#{a.number} · {a.tableNumber ? `Mesa ${a.tableNumber}` : CHANNEL[a.channel]} <span className="text-muted">· {ORDER_STATUS[a.status]}</span></span>
                  <span className="text-muted">{ago(a.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <p className="mb-3 font-semibold">Top productos <span className="text-muted">· 7 días</span></p>
          {!d.top.length ? <Empty>Aún no hay ventas esta semana.</Empty> : (
            <ol className="space-y-2 text-sm">
              {d.top.map((t, i) => (
                <li key={t.name} className="flex items-center justify-between">
                  <span><span className="mr-2 text-muted">{i + 1}</span>{t.name}</span>
                  <span className="text-muted">{t.qty} · {cur(t.sales)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className="card">
          <div className="mb-1 flex items-center gap-2">
            <p className="font-semibold">Reseñas</p>
            <span className="flex items-center gap-1 text-sm font-semibold text-amber-600"><Star size={14} fill="currentColor" /> {d.reviews.average ?? "—"}</span>
            <span className="text-xs text-muted">· {d.reviews.count} en 30 días</span>
          </div>
          <p className="mb-3 text-xs text-muted">Las de 3★ o menos solo te llegan a ti.</p>
          {!d.reviews.private.length ? <Empty>Sin comentarios privados. 🙌</Empty> : (
            <ul className="space-y-2 text-sm">
              {d.reviews.private.map((r) => (
                <li key={r.id} className="rounded-xl bg-soft/70 p-3"><span className="text-amber-600">{"★".repeat(r.rating)}</span> {r.comment ?? <em className="text-muted">Sin comentario</em>}<span className="block text-xs text-muted">{ago(r.createdAt)}</span></li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
