"use client";
import { useEffect, useRef, useState } from "react";
import { AlarmClock, Bell, BellOff, CheckCircle2, ChefHat, Flame, Maximize, Timer } from "lucide-react";
import { useAction, useApi } from "@/lib/client";
import { minutesSince } from "@/lib/format";
import { Column, HowItWorks, Kpi, Loading, PageHeader } from "@/components/ui/primitives";
import type { Order } from "@/components/OrderCard";

type Board = {
  tickets: Order[]; urgentIds: string[];
  stats: { inKitchen: number; readyToday: number; avgPrepMinutes: number | null; oldestMinutes: number | null; progressPct: number };
  settings: { soundRepeats: number; urgentMinutes: number };
};

function beep(times: number) {
  try {
    const ctx = new AudioContext();
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; g.gain.value = 0.2;
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.6); o.stop(ctx.currentTime + i * 0.6 + 0.3);
    }
  } catch { /* sin audio */ }
}

function Ticket({ o, urgent }: { o: Order; urgent: boolean }) {
  // Aceptar → Empezar a preparar → Listo. Cada paso lo ve el comensal en su celular.
  const next = o.status === "new" ? { to: "in_kitchen", label: "Aceptar" }
    : o.status === "in_kitchen" && !o.startedAt ? { to: "start", label: "Empezar a preparar" }
    : o.status === "in_kitchen" ? { to: "ready", label: "Listo" } : null;
  const move = useAction<string>((to) => (to === "start" ? ["POST", `orders/${o.id}/start`, {}] : ["POST", `orders/${o.id}/transition`, { to }]));
  const mins = minutesSince(o.acceptedAt ?? o.createdAt);
  return (
    <article className={`card p-4 ${urgent ? "bg-rose-50 shadow-[0_0_0_2px_var(--danger)]" : ""}`}>
      <div className="mb-2 flex justify-between text-sm">
        <b>#{o.number} · {o.tableNumber ? `Mesa ${o.tableNumber}` : o.customerName ?? "Para llevar"}</b>
        <span className={urgent ? "font-semibold text-danger" : "text-muted"}>{o.status === "in_kitchen" && <span className="mr-1.5 rounded-full bg-soft px-2 py-0.5 text-xs font-medium text-ink">{o.startedAt ? "Preparando" : "Aceptado"}</span>}{mins} min</span>
      </div>
      <ul className="space-y-1.5">
        {o.items.map((i) => (
          <li key={i.id} className="text-[15px]">
            <b>{i.qty}×</b> {i.name}{i.variantName ? ` (${i.variantName})` : ""}
            {i.dinerName && <span className="ml-1.5 rounded-full bg-soft px-2 py-0.5 text-xs text-muted">{i.dinerName}</span>}
            {!!i.modifiers.length && <span className="block text-xs text-muted">{i.modifiers.join(" · ")}</span>}
            {i.notes && <span className="block text-xs font-medium text-amber-700">⚠ {i.notes}</span>}
          </li>
        ))}
      </ul>
      {o.notes && <p className="mt-2 text-xs text-muted">📝 {o.notes}</p>}
      {next && <button className="btn btn-primary mt-3 w-full" disabled={move.isPending} onClick={() => move.mutate(next.to)}>{next.label}</button>}
    </article>
  );
}

export default function Cocina() {
  const [station, setStation] = useState<string>("");
  const [sound, setSound] = useState(false);
  const { data } = useApi<Board>(`kitchen${station ? `?station=${station}` : ""}`, { live: 3000 });
  const { data: stations } = useApi<{ id: string; name: string }[]>("stations");
  const seen = useRef<Set<string> | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!data) return;
    const ids = new Set(data.tickets.map((t) => t.id));
    if (seen.current && sound && data.tickets.some((t) => !seen.current!.has(t.id))) beep(data.settings.soundRepeats);
    seen.current = ids;
  }, [data, sound]);

  if (!data) return <Loading />;
  const col = (s: string) => data.tickets.filter((t) => t.status === s);
  const urgent = new Set(data.urgentIds);

  return (
    <div ref={boxRef} className="bg-bg">
      <HowItWorks id="cocina" title="Cocina" intro="La pantalla de la cocina. Ponla en una tablet o un televisor y no se usan comandas de papel." steps={["Los pedidos nuevos entran en Por preparar. Toca Aceptar.", "Toca Empezar a preparar cuando lo pongan al fuego.", "Toca Listo y el mesero sabe que puede llevarlo. El comensal ve cada paso en su celular."]} />
      {!sound && <button className="btn btn-primary mb-6 w-full pill" onClick={() => { setSound(true); beep(1); }}><Bell size={16} /> Toca aquí para activar el sonido de pedidos nuevos</button>}
      <PageHeader icon={ChefHat} title="Cocina (KDS)" subtitle={<span className="flex items-center gap-1.5"><span className="size-2 animate-pulse rounded-full bg-success" /> Comandas en tiempo real</span>}>
        {sound && <button className="btn btn-ghost btn-sm" onClick={() => setSound(false)}><BellOff size={14} /> Silenciar</button>}
      </PageHeader>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Flame} label="Pedidos en cocina" value={data.stats.inKitchen} />
        <Kpi icon={CheckCircle2} tone="green" label="Listos hoy" value={data.stats.readyToday} />
        <Kpi icon={Timer} tone="amber" label="Tiempo promedio" value={data.stats.avgPrepMinutes != null ? `${data.stats.avgPrepMinutes} min` : "—"} />
        <Kpi icon={AlarmClock} tone="slate" label="Comanda más antigua" value={data.stats.oldestMinutes != null ? `${data.stats.oldestMinutes} min` : "—"} />
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button className={`btn btn-sm pill ${!station ? "btn-primary" : "btn-ghost"}`} onClick={() => setStation("")}>Todas las estaciones</button>
          {stations?.map((s) => <button key={s.id} className={`btn btn-sm pill ${station === s.id ? "btn-primary" : "btn-ghost"}`} onClick={() => setStation(s.id)}>{s.name}</button>)}
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : boxRef.current?.requestFullscreen())}><Maximize size={14} /> Pantalla completa</button>
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_300px]">
        <div className="flex gap-4 overflow-x-auto pb-2">
          <Column title="Por preparar" count={col("new").length}>{col("new").map((o) => <Ticket key={o.id} o={o} urgent={false} />)}</Column>
          <Column title="En cocina" count={col("in_kitchen").length}>{col("in_kitchen").map((o) => <Ticket key={o.id} o={o} urgent={urgent.has(o.id)} />)}</Column>
          <Column title="Listo para servir" count={col("ready").length}>{col("ready").map((o) => <Ticket key={o.id} o={o} urgent={false} />)}</Column>
        </div>
        <aside className="space-y-4">
          <section className="card">
            <p className="font-semibold">Pedidos urgentes <span className="chip ml-1 bg-rose-50 text-danger">{urgent.size}</span></p>
            <p className="hint mb-2">Más de {data.settings.urgentMinutes} min desde que se aceptó.</p>
            {!urgent.size ? <p className="text-sm text-muted">Nada atrasado. 👌</p> : <ul className="space-y-1 text-sm">{data.tickets.filter((t) => urgent.has(t.id)).map((t) => <li key={t.id}>#{t.number} · {t.tableNumber ? `Mesa ${t.tableNumber}` : t.customerName} · {minutesSince(t.acceptedAt)} min</li>)}</ul>}
          </section>
          <section className="card">
            <p className="mb-3 font-semibold">Resumen de cocina</p>
            <div className="space-y-1 text-sm">
              <p className="flex justify-between"><span>Por preparar</span><b>{col("new").length}</b></p>
              <p className="flex justify-between"><span>En cocina</span><b>{col("in_kitchen").length}</b></p>
              <p className="flex justify-between"><span>Listos para servir</span><b>{col("ready").length}</b></p>
            </div>
            <div className="mt-4">
              <div className="mb-1 flex justify-between text-sm"><span>Avance de hoy</span><b>{data.stats.progressPct}%</b></div>
              <div className="h-2 rounded-full bg-soft"><div className="h-full rounded-full bg-brand" style={{ width: `${data.stats.progressPct}%` }} /></div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
