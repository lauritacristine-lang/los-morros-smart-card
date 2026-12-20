"use client";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Bell, LayoutGrid, List, Move, Clock, Armchair, Users, Hourglass } from "lucide-react";
import { useAction, useApi, useShell } from "@/lib/client";
import { ago, money } from "@/lib/format";
import { TABLE_STATUS } from "@/i18n/es";
import { Empty, HowItWorks, Kpi, Loading, PageHeader } from "@/components/ui/primitives";
import type { Order } from "@/components/OrderCard";

type Table = { id: string; number: number; seats: number; shape: string; status: string; zoneId: string | null; waiterCallAt: string | null; posX: number | null; posY: number | null };
type Floor = {
  tables: Table[]; zones: { id: string; name: string }[];
  calls: { id: string; number: number; reason: string; createdAt: string }[]; attended: { id: string; number: number; reason: string; attendedAt: string }[];
  stats: { total: number; occupied: number; free: number; waiting: number };
};
const CELL = 110;

function TableTile({ t, selected, onClick, style, onPointerDown }: { t: Table; selected: boolean; onClick: () => void; style?: React.CSSProperties; onPointerDown?: (e: React.PointerEvent) => void }) {
  const st = TABLE_STATUS[t.status];
  return (
    <button onClick={onClick} onPointerDown={onPointerDown} aria-label={`Mesa ${t.number}, ${st.label}`} style={{ ...style, background: `color-mix(in oklab, ${st.color} 12%, white)`, borderColor: st.color }}
      className={`relative grid size-[92px] place-items-center border-2 ${t.shape === "round" ? "rounded-full" : t.shape === "rect" ? "w-[130px] rounded-2xl" : "rounded-2xl"} ${selected ? "ring-2 ring-ink ring-offset-2" : ""}`}>
      {t.waiterCallAt && <Bell size={14} className="absolute right-2 top-2 animate-bounce text-danger" />}
      <span className="text-xl font-bold">{t.number}</span>
      <span className="absolute bottom-2 text-[10px] font-medium" style={{ color: st.color }}>{t.seats}p</span>
    </button>
  );
}

export default function Salon() {
  const s = useShell();
  const params = useSearchParams();
  const { data } = useApi<Floor>("floor", { live: 4000 });
  const { data: orders } = useApi<Order[]>("orders?filter=all&hours=48", { live: 6000 });
  const { data: settings } = useApi<{ currency: string }>("settings");
  const [zone, setZone] = useState<string | "all">("all");
  const [view, setView] = useState<"plan" | "list">("plan");
  const [edit, setEdit] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [drag, setDrag] = useState<Record<string, { x: number; y: number }>>({});
  const dragRef = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const attend = useAction<string>((id) => ["POST", `calls/${id}/attend`]);
  const setStatus = useAction<{ id: string; status: string }>((v) => ["POST", `tables/${v.id}/status`, { status: v.status }]);
  const savePos = useAction<{ id: string; posX: number; posY: number }>((v) => ["PATCH", `tables/${v.id}`, { posX: v.posX, posY: v.posY }]);
  const canEdit = s.role === "owner" || s.role === "admin";
  const cur = settings?.currency ?? "MXN";

  useEffect(() => {
    const n = Number(params.get("mesa"));
    if (n && data) setSel(data.tables.find((t) => t.number === n)?.id ?? null);
  }, [params, data]);

  if (!data) return <Loading />;
  const tables = data.tables.filter((t) => zone === "all" || t.zoneId === zone);
  const table = data.tables.find((t) => t.id === sel);
  const account = (orders ?? []).filter((o) => o.tableId === sel && o.payStatus !== "paid" && o.status !== "cancelled");
  const pos = (t: Table, i: number) => drag[t.id] ?? { x: t.posX ?? (i % 6) * CELL, y: t.posY ?? Math.floor(i / 6) * CELL };
  const pct = (n: number) => (data.stats.total ? Math.round((n / data.stats.total) * 100) : 0);

  const onDown = (t: Table, i: number) => (e: React.PointerEvent) => {
    if (!edit) return;
    const p = pos(t, i);
    dragRef.current = { id: t.id, dx: e.clientX - p.x, dy: e.clientY - p.y };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const snap = (v: number) => Math.max(0, Math.round(v / 10) * 10);
    setDrag((x) => ({ ...x, [d.id]: { x: snap(e.clientX - d.dx), y: snap(e.clientY - d.dy) } }));
  };
  const onUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (d && drag[d.id]) savePos.mutate({ id: d.id, posX: drag[d.id].x, posY: drag[d.id].y });
  };
  const height = Math.max(...tables.map((t, i) => pos(t, i).y), 0) + CELL + 20;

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
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <section className="card">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl bg-soft p-1">
              <button className={`flex items-center gap-1 rounded-lg px-3 py-1 text-sm ${view === "plan" ? "bg-surface shadow-sm" : ""}`} onClick={() => setView("plan")}><LayoutGrid size={14} /> Plano</button>
              <button className={`flex items-center gap-1 rounded-lg px-3 py-1 text-sm ${view === "list" ? "bg-surface shadow-sm" : ""}`} disabled={edit} onClick={() => setView("list")}><List size={14} /> Lista</button>
            </div>
            <div className="flex flex-wrap gap-3 text-xs">
              {Object.values(TABLE_STATUS).map((st) => <span key={st.label} className="flex items-center gap-1"><span className="size-2.5 rounded-full" style={{ background: st.color }} /> {st.label}</span>)}
            </div>
          </div>
          {edit && <p className="mb-3 rounded-xl bg-brand-50 px-3 py-2 text-sm text-brand-ink">Arrastra las mesas para acomodar el plano. Se guarda al soltar.</p>}
          {view === "plan" ? (
            <div className="relative overflow-auto" style={{ height }} onPointerMove={onMove} onPointerUp={onUp}>
              {tables.map((t, i) => {
                const p = pos(t, i);
                return <TableTile key={t.id} t={t} selected={sel === t.id} onClick={() => !edit && setSel(t.id)} onPointerDown={onDown(t, i)} style={{ position: "absolute", left: p.x, top: p.y, cursor: edit ? "grab" : "pointer", touchAction: edit ? "none" : undefined }} />;
              })}
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted"><th className="py-2">Mesa</th><th>Estado</th><th>Zona</th><th>Sillas</th></tr></thead>
              <tbody>{tables.map((t) => (
                <tr key={t.id} className="cursor-pointer border-t border-line hover:bg-soft/60" onClick={() => setSel(t.id)}>
                  <td className="py-2 font-medium">{t.number}</td><td style={{ color: TABLE_STATUS[t.status].color }}>{TABLE_STATUS[t.status].label}</td>
                  <td>{data.zones.find((z) => z.id === t.zoneId)?.name ?? "—"}</td><td>{t.seats}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </section>
        <aside className="space-y-4">
          <section className="card">
            <p className="mb-2 flex items-center gap-2 font-semibold"><Bell size={16} /> Llamados abiertos <span className="chip bg-soft">{data.calls.length}</span></p>
            {!data.calls.length ? <p className="text-sm text-muted">Nadie está llamando. 👌</p> : (
              <ul className="space-y-2">{data.calls.map((c) => (
                <li key={c.id} className="flex items-center justify-between rounded-xl bg-rose-50 px-3 py-2 text-sm">
                  <span><b>Mesa {c.number}</b> · {c.reason === "bill" ? "pide la cuenta" : "llama"} <span className="text-xs text-muted">{ago(c.createdAt)}</span></span>
                  <button className="btn btn-primary btn-sm" onClick={() => attend.mutate(c.id)}>Atendido</button>
                </li>
              ))}</ul>
            )}
          </section>
          <section className="card">
            <p className="mb-2 flex items-center gap-2 font-semibold"><Clock size={16} /> Atendidos recientes</p>
            {!data.attended.length ? <p className="text-sm text-muted">—</p> : <ul className="space-y-1 text-sm">{data.attended.map((a) => <li key={a.id} className="flex justify-between"><span>Mesa {a.number}</span><span className="text-muted">{ago(a.attendedAt)}</span></li>)}</ul>}
          </section>
          <section className="card">
            {!table ? <p className="text-sm text-muted">Toca una mesa del plano para ver su detalle.</p> : (
              <>
                <p className="text-lg font-semibold">Mesa {table.number}</p>
                <p className="mb-3 text-sm" style={{ color: TABLE_STATUS[table.status].color }}>{TABLE_STATUS[table.status].label} · {table.seats} sillas</p>
                {table.status === "free" && (
                  <button className="btn btn-primary mb-3 w-full" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: table.id, status: "occupied" })}>Abrir mesa (sentar clientes)</button>
                )}
                <label className="label" htmlFor="tstatus">Cambiar estado</label>
                <select id="tstatus" className="input mb-4" value={table.status} onChange={(e) => setStatus.mutate({ id: table.id, status: e.target.value })}>
                  {Object.entries(TABLE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
                <p className="mb-2 text-sm font-semibold">Cuenta</p>
                {!account.length ? <Empty>Sin pedidos abiertos.</Empty> : (
                  <ul className="space-y-1 text-sm">
                    {account.flatMap((o) => o.items).map((i) => <li key={i.id} className="flex justify-between"><span>{i.qty}× {i.name}</span><span>{money(i.lineTotal, cur)}</span></li>)}
                    <li className="flex justify-between border-t border-line pt-2 font-semibold"><span>Total</span><span>{money(account.reduce((a, o) => a + Number(o.total), 0), cur)}</span></li>
                  </ul>
                )}
              </>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
