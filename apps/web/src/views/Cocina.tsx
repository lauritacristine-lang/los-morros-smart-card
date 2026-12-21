"use client";
import { useEffect, useRef, useState } from "react";
import { AlarmClock, Bell, BellOff, CheckCircle2, ChefHat, Flame, Maximize, Timer, Utensils } from "lucide-react";
import { useAction, useApi } from "@/lib/client";
import { minutesSince } from "@/lib/format";
import { Column, HowItWorks, Kpi, Loading, PageHeader } from "@/components/ui/primitives";
import type { Order } from "@/components/OrderCard";

type Board = {
  tickets: Order[]; urgentIds: string[];
  stats: { inKitchen: number; readyToday: number; avgPrepMinutes: number | null; oldestMinutes: number | null; oldestSince?: string | null; progressPct: number };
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

/** Reloj que corre desde que la comanda más antigua entró a cocina (HH:MM:SS). */
function Clock({ since }: { since?: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!since) return <>—</>;
  const sec = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  return <span className="tabular-nums">{p(Math.floor(sec / 3600))}:{p(Math.floor((sec % 3600) / 60))}:{p(sec % 60)}</span>;
}

function Ring({ pct }: { pct: number }) {
  const r = 34, c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 80 80" className="size-24" role="img" aria-label={`Avance de hoy: ${pct}%`}>
      <circle cx="40" cy="40" r={r} fill="none" stroke="var(--soft, #F2F4F7)" strokeWidth="8" />
      <circle cx="40" cy="40" r={r} fill="none" stroke="var(--brand-500)" strokeWidth="8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} transform="rotate(-90 40 40)" />
      <text x="40" y="45" textAnchor="middle" className="fill-current text-[16px] font-bold">{pct}%</text>
    </svg>
  );
}

function Ticket({ o, urgent }: { o: Order; urgent: boolean }) {
  // El encargado lo envía desde Pedidos; aquí: Marcar en cocina → Listo. El comensal ve cada paso en su celular.
  const next = o.status === "in_kitchen" && !o.startedAt ? { to: "start", label: "Marcar en cocina" }
    : o.status === "in_kitchen" ? { to: "ready", label: "Listo" } : null;
  const move = useAction<string>((to) => (to === "start" ? ["POST", `orders/${o.id}/start`, {}] : ["POST", `orders/${o.id}/transition`, { to }]));
  const mins = minutesSince(o.acceptedAt ?? o.createdAt);
  return (
    <article className={`card p-4 ${urgent ? "bg-rose-50 shadow-[0_0_0_2px_var(--danger)]" : ""}`}>
      <div className="mb-2 flex justify-between text-sm">
        <b>#{o.number} · {o.tableNumber ? `Mesa ${o.tableNumber}` : o.customerName ?? "Para llevar"}</b>
        <span className={`chip ${urgent ? "bg-rose-50 text-danger" : "bg-soft text-muted"}`}><Timer size={12} /> {mins} min</span>
      </div>
      <ul className="space-y-1.5">
        {o.items.map((i) => (
          <li key={i.id} className="flex items-center gap-2.5 text-[15px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {i.imageUrl ? <img src={i.imageUrl} alt="" className="size-9 shrink-0 rounded-xl object-cover" /> : <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-soft text-xs font-semibold text-muted">{i.name.slice(0, 1)}</span>}
            <span className="min-w-0 flex-1">{i.name}{i.variantName ? ` (${i.variantName})` : ""}
              {i.dinerName && <span className="ml-1.5 rounded-full bg-soft px-2 py-0.5 text-xs text-muted">{i.dinerName}</span>}
              {!!i.modifiers.length && <span className="block text-xs text-muted">{i.modifiers.join(" · ")}</span>}
              {i.notes && <span className="block text-xs font-medium text-amber-700">⚠ {i.notes}</span>}
            </span>
            <b className="text-muted">x{i.qty}</b>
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
  const toPrep = data.tickets.filter((t) => t.status === "in_kitchen" && !t.startedAt);
  const cooking = data.tickets.filter((t) => t.status === "in_kitchen" && !!t.startedAt);
  const ready = data.tickets.filter((t) => t.status === "ready");
  const urgent = new Set(data.urgentIds);

  return (
    <div ref={boxRef} className="bg-bg">
      <HowItWorks id="cocina" title="Cocina" intro="La pantalla de la cocina. Ponla en una tablet o un televisor y no se usan comandas de papel." steps={["Lo que el encargado envía desde Pedidos entra en Por preparar.", "Toca Marcar en cocina cuando empiecen a prepararlo.", "Toca Listo y el mesero sabe que puede llevarlo. El comensal ve cada paso en su celular."]} />
      {!sound && <button className="btn btn-primary mb-6 w-full pill" onClick={() => { setSound(true); beep(1); }}><Bell size={16} /> Toca aquí para activar el sonido de pedidos nuevos</button>}
      <PageHeader icon={ChefHat} title="Cocina (KDS)" subtitle={<span className="flex items-center gap-1.5"><span className="size-2 animate-pulse rounded-full bg-success" /> Comandas en tiempo real</span>}>
        {sound && <button className="btn btn-ghost btn-sm" onClick={() => setSound(false)}><BellOff size={14} /> Silenciar</button>}
      </PageHeader>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Flame} label="Pedidos en cocina" value={data.stats.inKitchen} />
        <Kpi icon={CheckCircle2} tone="green" label="Listos hoy" value={data.stats.readyToday} />
        <Kpi icon={Timer} tone="amber" label="Tiempo promedio" value={data.stats.avgPrepMinutes != null ? `${data.stats.avgPrepMinutes} min` : "—"} />
        <Kpi icon={AlarmClock} tone="slate" label="Comanda más antigua" value={<Clock since={data.stats.oldestSince} />} />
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
          <Column title="Por preparar" tone="#F79009" count={toPrep.length}>{toPrep.map((o) => <Ticket key={o.id} o={o} urgent={urgent.has(o.id)} />)}</Column>
          <Column title="En cocina" tone="#2E90FA" count={cooking.length}>{cooking.map((o) => <Ticket key={o.id} o={o} urgent={urgent.has(o.id)} />)}</Column>
          <Column title="Listo para servir" tone="#12B76A" count={ready.length}>{ready.map((o) => <Ticket key={o.id} o={o} urgent={false} />)}</Column>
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
              <p className="flex justify-between rounded-xl bg-soft px-3 py-2"><span>Por preparar</span><b>{toPrep.length}</b></p>
              <p className="flex justify-between rounded-xl bg-soft px-3 py-2"><span>En cocina</span><b>{cooking.length}</b></p>
              <p className="flex justify-between rounded-xl bg-soft px-3 py-2"><span>Listos para servir</span><b>{ready.length}</b></p>
            </div>
            <div className="mt-4 flex flex-col items-center"><Ring pct={data.stats.progressPct} /><span className="text-sm text-muted">Avance de hoy</span></div>
          </section>
          <section className={`card text-center ${urgent.size ? "bg-rose-50" : "bg-brand-50"}`}>
            {urgent.size ? <Flame className="mx-auto mb-2 text-danger" size={28} /> : <Utensils className="mx-auto mb-2 text-brand" size={28} />}
            <p className="text-lg font-bold">{urgent.size ? `${urgent.size} ${urgent.size === 1 ? "comanda atrasada" : "comandas atrasadas"}` : "¡Buen servicio!"}</p>
            <p className="text-sm text-muted">{urgent.size ? "Prioriza las marcadas en rojo." : "Tu cocina mantiene el ritmo."}</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
