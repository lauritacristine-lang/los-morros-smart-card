"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Armchair, Bell, Check, Clock, Expand, Hourglass, LayoutGrid, List, Minus, Move, PenLine, Plus, Receipt, Users, X, ZoomIn, ZoomOut } from "lucide-react";
import { useAction, useApi, useShell } from "@/lib/client";
import { money } from "@/lib/format";
import { TABLE_STATUS } from "@/i18n/es";
import { Empty, HowItWorks, Kpi, Loading, PageHeader } from "@/components/ui/primitives";
import type { Order } from "@/components/OrderCard";

type Table = {
  id: string; number: number; seats: number; shape: string; status: string; zoneId: string | null; waiterCallAt: string | null;
  posX: number | null; posY: number | null; occupiedAt: string | null; guestCount: number | null; guests: number; consumo: number;
};
type Call = { id: string; tableId: string; number: number; reason: string; createdAt: string };
type Floor = {
  tables: Table[]; zones: { id: string; name: string }[];
  calls: Call[]; attended: (Call & { attendedAt: string })[];
  stats: { total: number; occupied: number; free: number; waiting: number };
};
const CELL = 110;
/** Motivos del llamado (los elige el comensal en la carta) */
const CALL_LABEL: Record<string, string> = { call: "Llama al mesero", bill: "Pide la cuenta", cutlery: "Cubiertos / servilletas", help: "Necesita ayuda" };
/** "Ayuda" no es un estado guardado: se ve cuando la mesa tiene un llamado abierto que no es la cuenta */
const HELP = { label: "Ayuda", color: "#F04438" };
const LEGEND = [...Object.values(TABLE_STATUS), HELP];

/** m:ss (o h:mm:ss) entre dos horas */
const clock = (from: string, to: number) => {
  const sec = Math.max(0, Math.floor((to - new Date(from).getTime()) / 1000));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), r = sec % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
};
/** "1h 35m" / "12 min" */
const stay = (from: string | null, to: number) => {
  if (!from) return "—";
  const min = Math.max(0, Math.floor((to - new Date(from).getTime()) / 60000));
  return min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min} min`;
};

/** Cómo se ve la mesa: con un llamado abierto manda el llamado (Ayuda o Cuenta), si no, su estado */
function look(t: Table, calls: Call[]) {
  const mine = calls.filter((c) => c.tableId === t.id);
  const help = mine.find((c) => c.reason !== "bill");
  if (help) return { ...HELP, help: true, since: mine[0].createdAt as string | null, title: CALL_LABEL[help.reason] ?? "Llama al mesero" };
  if (mine.length) return { ...TABLE_STATUS.bill_requested, help: false, since: mine[0].createdAt as string | null, title: "Pide la cuenta" };
  return { ...TABLE_STATUS[t.status], help: false, since: null as string | null, title: TABLE_STATUS[t.status].label };
}

function TableTile({ t, calls, now, selected, onClick, style, onPointerDown }: { t: Table; calls: Call[]; now: number; selected: boolean; onClick: () => void; style?: React.CSSProperties; onPointerDown?: (e: React.PointerEvent) => void }) {
  const st = look(t, calls);
  return (
    <button onClick={onClick} onPointerDown={onPointerDown} aria-label={`Mesa ${t.number}: ${st.title}`} style={{ ...style, background: `color-mix(in oklab, ${st.color} 14%, white)`, borderColor: st.color }}
      className={`relative grid size-[92px] place-items-center border-2 ${t.shape === "round" ? "rounded-full" : t.shape === "rect" ? "w-[130px] rounded-2xl" : "rounded-2xl"} ${selected ? "ring-2 ring-ink ring-offset-2" : ""}`}>
      {st.help
        ? <span className="absolute -right-2 -top-2 grid size-6 animate-pulse place-items-center rounded-full bg-[#F04438] text-xs font-bold text-white shadow">!</span>
        : <span className="absolute -right-1 -top-1 size-3.5 rounded-full border-2 border-white" style={{ background: st.color }} />}
      <span className="grid size-9 place-items-center rounded-full bg-white text-lg font-bold shadow-sm">{t.number}</span>
      {st.since
        ? <span className="absolute bottom-1.5 rounded-md bg-white px-1.5 font-mono text-[10px] font-semibold tabular-nums shadow-sm">{clock(st.since, now)}</span>
        : <span className="absolute bottom-2 text-[10px] font-medium" style={{ color: st.color }}>{t.status !== "free" && t.guests ? `${t.guests} pers.` : `${t.seats}p`}</span>}
    </button>
  );
}

export default function Salon() {
  const s = useShell();
  const base = `/${s.org}/${s.branch}`;
  const params = useSearchParams();
  const { data } = useApi<Floor>("floor", { live: 4000 });
  const { data: orders } = useApi<Order[]>("orders?filter=all&hours=48", { live: 6000 });
  const { data: settings } = useApi<{ currency: string }>("settings");
  const [zone, setZone] = useState<string | "all">("all");
  const [view, setView] = useState<"plan" | "list">("plan");
  const [edit, setEdit] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [now, setNow] = useState(() => Date.now());
  const [drag, setDrag] = useState<Record<string, { x: number; y: number }>>({});
  const dragRef = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const planRef = useRef<HTMLElement>(null);
  const attend = useAction<string>((id) => ["POST", `calls/${id}/attend`]);
  const setStatus = useAction<{ id: string; status: string }>((v) => ["POST", `tables/${v.id}/status`, { status: v.status }]);
  const setGuests = useAction<{ id: string; guests: number | null }>((v) => ["POST", `tables/${v.id}/guests`, { guests: v.guests }]);
  const savePos = useAction<{ id: string; posX: number; posY: number }>((v) => ["PATCH", `tables/${v.id}`, { posX: v.posX, posY: v.posY }]);
  const canEdit = s.role === "owner" || s.role === "admin";
  const cur = settings?.currency ?? "MXN";

  // Los contadores de mesas y llamados corren cada segundo
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const n = Number(params.get("mesa"));
    if (n && data) setSel(data.tables.find((t) => t.number === n)?.id ?? null);
  }, [params, data]);

  if (!data) return <Loading />;
  const tables = data.tables.filter((t) => zone === "all" || t.zoneId === zone);
  const table = data.tables.find((t) => t.id === sel);
  const tableLook = table ? look(table, data.calls) : null;
  const account = (orders ?? []).filter((o) => o.tableId === sel && o.payStatus !== "paid" && o.status !== "cancelled");
  const items = account.flatMap((o) => o.items);
  const pos = (t: Table, i: number) => drag[t.id] ?? { x: t.posX ?? (i % 6) * CELL, y: t.posY ?? Math.floor(i / 6) * CELL };
  const pct = (n: number) => (data.stats.total ? Math.round((n / data.stats.total) * 100) : 0);
  const zoneName = (id: string | null) => data.zones.find((z) => z.id === id)?.name ?? "—";

  const onDown = (t: Table, i: number) => (e: React.PointerEvent) => {
    if (!edit) return;
    const p = pos(t, i);
    dragRef.current = { id: t.id, dx: e.clientX / zoom - p.x, dy: e.clientY / zoom - p.y };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const snap = (v: number) => Math.max(0, Math.round(v / 10) * 10);
    setDrag((x) => ({ ...x, [d.id]: { x: snap(e.clientX / zoom - d.dx), y: snap(e.clientY / zoom - d.dy) } }));
  };
  const onUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (d && drag[d.id]) savePos.mutate({ id: d.id, posX: drag[d.id].x, posY: drag[d.id].y });
  };
  const width = Math.max(...tables.map((t, i) => pos(t, i).x), 0) + CELL + 40;
  const height = Math.max(...tables.map((t, i) => pos(t, i).y), 0) + CELL + 20;
  const fullscreen = () => { (document.fullscreenElement ? document.exitFullscreen() : planRef.current?.requestFullscreen())?.catch(() => undefined); };

  return (
    <>
      <HowItWorks id="salon" title="Salón en vivo" intro="El mapa de tus mesas en tiempo real: cuáles están libres, cuáles pidieron y quién llama." steps={["Cada color dice cómo está la mesa.", "Cuando una mesa llama al mesero, aparece en llamados.", "Toca una mesa para ver su pedido y su cuenta."]} />
      <PageHeader icon={LayoutGrid} title="Salón en vivo" subtitle="Gestiona tus mesas en tiempo real">
        <button className={`btn btn-sm pill ${zone === "all" ? "btn-primary" : "btn-ghost"}`} onClick={() => setZone("all")}>Todas las zonas</button>
        {data.zones.map((z) => <button key={z.id} className={`btn btn-sm pill ${zone === z.id ? "btn-primary" : "btn-ghost"}`} onClick={() => setZone(z.id)}>{z.name}</button>)}
        {canEdit && <button className={`btn btn-sm pill ${edit ? "btn-primary" : "btn-ghost"}`} onClick={() => { setEdit(!edit); setView("plan"); }}><Move size={14} /> {edit ? "Listo" : "Editar plano"}</button>}
      </PageHeader>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Armchair} label="Mesas totales" value={data.stats.total} />
        <Kpi icon={Users} tone="green" label="Mesas ocupadas" value={data.stats.occupied} hint={`${pct(data.stats.occupied)}%`} />
        <Kpi icon={Armchair} tone="slate" label="Mesas disponibles" value={data.stats.free} hint={`${pct(data.stats.free)}%`} />
        <Kpi icon={Hourglass} tone="amber" label="Mesas en espera" value={data.stats.waiting} hint={`${pct(data.stats.waiting)}% · pago o cuenta`} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <section ref={planRef} className="card overflow-auto">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-xl bg-soft p-1">
                <button className={`flex items-center gap-1 rounded-lg px-3 py-1 text-sm ${view === "plan" ? "bg-surface shadow-sm" : ""}`} onClick={() => setView("plan")}><LayoutGrid size={14} /> Plano</button>
                <button className={`flex items-center gap-1 rounded-lg px-3 py-1 text-sm ${view === "list" ? "bg-surface shadow-sm" : ""}`} disabled={edit} onClick={() => setView("list")}><List size={14} /> Lista</button>
              </div>
              {view === "plan" && (
                <>
                  <button className="btn btn-ghost btn-sm pill" aria-label="Acercar" onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.15).toFixed(2)))}><ZoomIn size={14} /></button>
                  <button className="btn btn-ghost btn-sm pill" aria-label="Alejar" onClick={() => setZoom((z) => Math.max(0.55, +(z - 0.15).toFixed(2)))}><ZoomOut size={14} /></button>
                  <button className="btn btn-ghost btn-sm pill" aria-label="Pantalla completa" onClick={fullscreen}><Expand size={14} /></button>
                </>
              )}
            </div>
            <div className="flex flex-wrap gap-3 text-xs">
              {LEGEND.map((st) => <span key={st.label} className="flex items-center gap-1"><span className="size-2.5 rounded-full" style={{ background: st.color }} /> {st.label}</span>)}
            </div>
          </div>
          {edit && <p className="mb-3 rounded-xl bg-brand-50 px-3 py-2 text-sm text-brand-ink">Arrastra las mesas para acomodar el plano. Se guarda al soltar.</p>}
          {view === "plan" ? (
            <div className="overflow-auto rounded-2xl bg-soft/60 p-4" style={{ height: height * zoom + 32 }}>
              <div className="relative origin-top-left" style={{ width, height, transform: `scale(${zoom})` }} onPointerMove={onMove} onPointerUp={onUp}>
                {tables.map((t, i) => {
                  const p = pos(t, i);
                  return <TableTile key={t.id} t={t} calls={data.calls} now={now} selected={sel === t.id} onClick={() => !edit && setSel(t.id)} onPointerDown={onDown(t, i)} style={{ position: "absolute", left: p.x, top: p.y, cursor: edit ? "grab" : "pointer", touchAction: edit ? "none" : undefined }} />;
                })}
              </div>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted"><th className="py-2">Mesa</th><th>Zona</th><th>Estado</th><th>Tiempo</th><th>Comensales</th><th className="text-right">Consumo</th></tr></thead>
              <tbody>{tables.map((t) => {
                const st = look(t, data.calls);
                return (
                  <tr key={t.id} className={`cursor-pointer border-t border-line hover:bg-soft/60 ${sel === t.id ? "bg-soft" : ""}`} onClick={() => setSel(t.id)}>
                    <td className="py-2.5 font-semibold">Mesa {t.number}</td>
                    <td>{zoneName(t.zoneId)}</td>
                    <td><span className="chip text-xs font-medium" style={{ background: `color-mix(in oklab, ${st.color} 14%, white)`, color: st.color }}>{st.title}</span></td>
                    <td className="tabular-nums">{t.status === "free" ? "—" : stay(t.occupiedAt, now)}</td>
                    <td>{t.status === "free" ? "—" : t.guests || "—"}</td>
                    <td className="text-right tabular-nums">{t.consumo ? money(t.consumo, cur) : "—"}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          )}
        </section>
        <aside className="space-y-4">
          <section className="card">
            <p className="mb-3 flex items-center gap-2 font-semibold"><Bell size={16} className="text-danger" /> Llamados abiertos <span className="chip ml-auto bg-rose-50 text-danger">{data.calls.length}</span></p>
            {!data.calls.length ? <p className="text-sm text-muted">Nadie está llamando.</p> : (
              <ul className="space-y-2">{data.calls.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-sm">
                  <button className="min-w-0 text-left" onClick={() => setSel(c.tableId)}>
                    <b>Mesa {c.number}</b>
                    <span className="block text-xs text-muted">{CALL_LABEL[c.reason] ?? "Llama al mesero"} · <span className="font-mono tabular-nums">{clock(c.createdAt, now)}</span></span>
                  </button>
                  <button className="btn btn-sm shrink-0 bg-[#12B76A] text-white hover:bg-[#0E9F5C]" disabled={attend.isPending} onClick={() => attend.mutate(c.id)}><Check size={14} /> Atender</button>
                </li>
              ))}</ul>
            )}
            <p className="mb-1 mt-4 text-sm font-medium">Atendidos recientes</p>
            {!data.attended.length ? <p className="text-sm text-muted">—</p> : (
              <ul className="space-y-1 text-sm">{data.attended.map((a) => (
                <li key={a.id} className="flex justify-between gap-2"><span>Mesa {a.number} · {CALL_LABEL[a.reason] ?? "Llama al mesero"}</span><span className="font-mono tabular-nums text-[#12B76A]">{clock(a.createdAt, new Date(a.attendedAt).getTime())}</span></li>
              ))}</ul>
            )}
            {!table && <p className="mt-3 text-xs text-muted">Toca una mesa del plano para ver su detalle.</p>}
          </section>

          {table && tableLook && (
            <section className="card">
              <div className="mb-3 flex items-center gap-2">
                <p className="text-xl font-bold">Mesa {table.number}</p>
                <span className="chip text-xs font-medium" style={{ background: `color-mix(in oklab, ${tableLook.color} 14%, white)`, color: tableLook.color }}>{tableLook.title}</span>
                <button className="ml-auto rounded-full p-1 hover:bg-soft" aria-label="Cerrar detalle" onClick={() => setSel(null)}><X size={16} /></button>
              </div>

              {table.status === "free" ? (
                <button className="btn btn-primary mb-3 w-full" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: table.id, status: "occupied" })}>Abrir mesa (sentar clientes)</button>
              ) : (
                <div className="mb-3 grid grid-cols-2 divide-x divide-line rounded-xl bg-soft p-3">
                  <div className="flex items-center gap-2 pr-2">
                    <Clock size={18} className="text-brand" />
                    <div><p className="font-bold tabular-nums">{stay(table.occupiedAt, now)}</p><p className="text-xs text-muted">Tiempo en mesa</p></div>
                  </div>
                  <div className="pl-3">
                    <div className="flex items-center gap-1.5">
                      <button className="grid size-6 place-items-center rounded-full bg-surface shadow-sm disabled:opacity-40" aria-label="Quitar un comensal" disabled={setGuests.isPending || table.guests <= 0} onClick={() => setGuests.mutate({ id: table.id, guests: table.guests - 1 })}><Minus size={12} /></button>
                      <p className="min-w-6 text-center font-bold tabular-nums">{table.guests}</p>
                      <button className="grid size-6 place-items-center rounded-full bg-surface shadow-sm" aria-label="Sumar un comensal" disabled={setGuests.isPending} onClick={() => setGuests.mutate({ id: table.id, guests: table.guests + 1 })}><Plus size={12} /></button>
                    </div>
                    <p className="text-xs text-muted">Comensales · {table.seats} puestos</p>
                    {table.guestCount != null && <button className="text-xs text-brand" onClick={() => setGuests.mutate({ id: table.id, guests: null })}>Contar por QR</button>}
                  </div>
                </div>
              )}

              {data.calls.filter((c) => c.tableId === table.id).map((c) => (
                <div key={c.id} className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-sm">
                  <span><b>{CALL_LABEL[c.reason] ?? "Llama al mesero"}</b> · <span className="font-mono tabular-nums">{clock(c.createdAt, now)}</span></span>
                  <button className="btn btn-sm bg-[#12B76A] text-white hover:bg-[#0E9F5C]" disabled={attend.isPending} onClick={() => attend.mutate(c.id)}><Check size={14} /> Atender</button>
                </div>
              ))}
              {data.attended.filter((a) => a.tableId === table.id).slice(0, 3).map((a) => (
                <p key={a.id} className="text-xs text-[#12B76A]">✓ {CALL_LABEL[a.reason] ?? "Llama al mesero"} · atendido en {clock(a.createdAt, new Date(a.attendedAt).getTime())}</p>
              ))}

              <div className="mt-3">
                {!items.length ? <Empty>Sin pedidos abiertos.</Empty> : (
                  <ul className="space-y-1.5 text-sm">{items.map((i) => (
                    <li key={i.id} className="flex items-center gap-2 rounded-xl bg-soft px-2 py-1.5">
                      {i.imageUrl ? <img src={i.imageUrl} alt="" className="size-8 rounded-lg object-cover" /> : <span className="grid size-8 place-items-center rounded-lg bg-surface text-xs font-semibold text-muted">{i.name.slice(0, 1)}</span>}
                      <span className="min-w-0 flex-1 truncate">{i.name}{i.dinerName ? <span className="text-xs text-muted"> · {i.dinerName}</span> : null}</span>
                      <span className="text-muted">x{i.qty}</span>
                    </li>
                  ))}</ul>
                )}
                <p className="mt-3 flex justify-between font-semibold"><span>Consumo</span><span>{money(table.consumo, cur)}</span></p>
              </div>

              <Link href={`${base}/pedidos`} className="btn btn-secondary mt-3 w-full">Ver pedidos →</Link>
              <p className="mb-2 mt-4 text-sm font-medium">Acciones rápidas</p>
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <Link href={`${base}/caja`} className="flex flex-col items-center gap-1 rounded-xl p-2 hover:bg-soft"><span className="grid size-10 place-items-center rounded-full border border-line"><Receipt size={16} /></span>Cuenta</Link>
                <Link href={`${base}/tomar?mesa=${table.number}`} className="flex flex-col items-center gap-1 rounded-xl p-2 hover:bg-soft"><span className="grid size-10 place-items-center rounded-full border border-line"><PenLine size={16} /></span>Pedidos</Link>
                <button className="flex flex-col items-center gap-1 rounded-xl p-2 hover:bg-soft disabled:opacity-40" disabled={table.status === "free" || table.consumo > 0 || setStatus.isPending}
                  title={table.consumo > 0 ? "La mesa tiene cuenta pendiente" : undefined}
                  onClick={() => setStatus.mutate({ id: table.id, status: "free" })}>
                  <span className="grid size-10 place-items-center rounded-full border border-line"><Check size={16} /></span>Liberar mesa
                </button>
              </div>
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-xs text-muted">Cambiar estado a mano</summary>
                <select aria-label="Cambiar estado" className="input mt-2" value={table.status} onChange={(e) => setStatus.mutate({ id: table.id, status: e.target.value })}>
                  {Object.entries(TABLE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </details>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
