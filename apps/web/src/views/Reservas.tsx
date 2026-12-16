"use client";
import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { useAction, useApi } from "@/lib/client";
import { fmtDate, todayISO, ago } from "@/lib/format";
import { Empty, Field, HowItWorks, Loading, PageHeader } from "@/components/ui/primitives";

type R = { id: string; name: string; phone: string | null; partySize: number; date: string; time: string; notes: string | null; status: string; tableId: string | null };
type W = { id: string; name: string; phone: string | null; partySize: number; createdAt: string };
type T = { id: string; number: number; status: string; seats: number };
const STATUS: Record<string, string> = { booked: "Reservada", seated: "Sentada", cancelled: "Cancelada", no_show: "No llegó" };

function SeatPicker({ tables, people, onSeat }: { tables: T[]; people: number; onSeat: (tableId: string) => void }) {
  const free = tables.filter((t) => t.status === "free").sort((a, b) => Math.abs(a.seats - people) - Math.abs(b.seats - people));
  return (
    <select className="input h-9 w-auto" defaultValue="" onChange={(e) => e.target.value && onSeat(e.target.value)} aria-label="Sentar en mesa">
      <option value="">Sentar en…</option>
      {free.map((t) => <option key={t.id} value={t.id}>Mesa {t.number} ({t.seats}p)</option>)}
    </select>
  );
}

export default function Reservas() {
  const { data: rs } = useApi<R[]>(`reservations?from=${todayISO()}`, { live: 15000 });
  const { data: wl } = useApi<W[]>("waitlist", { live: 10000 });
  const { data: tables } = useApi<T[]>("tables", { live: 10000 });
  const [r, setR] = useState({ name: "", phone: "", partySize: "2", date: todayISO(), time: "20:00", notes: "" });
  const [w, setW] = useState({ name: "", partySize: "2", phone: "" });
  const book = useAction(() => ["POST", "reservations", { ...r, partySize: Number(r.partySize) }], { success: "Reserva guardada", onSuccess: () => setR({ ...r, name: "", phone: "", notes: "" }) });
  const status = useAction<{ id: string; status: string; tableId?: string }>((v) => ["POST", `reservations/${v.id}/status`, { status: v.status, tableId: v.tableId ?? null }]);
  const addW = useAction(() => ["POST", "waitlist", { ...w, partySize: Number(w.partySize) }], { success: "Anotado en la lista de espera", onSuccess: () => setW({ name: "", partySize: "2", phone: "" }) });
  const seatW = useAction<{ id: string; tableId: string }>((v) => ["POST", `waitlist/${v.id}/seat`, { tableId: v.tableId }], { success: "Sentados" });
  const leaveW = useAction<string>((id) => ["POST", `waitlist/${id}/leave`]);
  if (!rs || !wl || !tables) return <Loading />;
  const upcoming = rs.filter((x) => x.status === "booked");

  return (
    <>
      <HowItWorks id="reservas" title="Reservas" intro="Las reservas y la lista de espera en un solo lugar." steps={["Anota cada reserva con nombre, hora y personas.", "Cuando llegan, siéntalos en una mesa.", "Si el local está lleno, usa la lista de espera."]} />
      <PageHeader icon={CalendarDays} title="Reservas" />
      <div className="mb-6 grid gap-4 xl:grid-cols-2">
        <form className="card" onSubmit={(e) => { e.preventDefault(); book.mutate(undefined); }}>
          <p className="mb-3 font-semibold">Nueva reserva</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nombre"><input className="input" required value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} /></Field>
            <Field label="Celular (para recordatorio)"><input className="input" value={r.phone} onChange={(e) => setR({ ...r, phone: e.target.value })} /></Field>
            <Field label="Personas"><input className="input" type="number" min={1} max={100} required value={r.partySize} onChange={(e) => setR({ ...r, partySize: e.target.value })} /></Field>
            <Field label="Fecha"><input className="input" type="date" min={todayISO()} required value={r.date} onChange={(e) => setR({ ...r, date: e.target.value })} /></Field>
            <Field label="Hora"><input className="input" type="time" required value={r.time} onChange={(e) => setR({ ...r, time: e.target.value })} /></Field>
            <Field label="Notas"><input className="input" value={r.notes} onChange={(e) => setR({ ...r, notes: e.target.value })} /></Field>
          </div>
          <button className="btn btn-primary mt-4 w-full" disabled={book.isPending}>Reservar</button>
        </form>
        <section className="card">
          <p className="mb-3 font-semibold">Lista de espera</p>
          <form className="mb-4 grid gap-2 sm:grid-cols-[1fr_90px_1fr_auto]" onSubmit={(e) => { e.preventDefault(); addW.mutate(undefined); }}>
            <input className="input" placeholder="Nombre" required value={w.name} onChange={(e) => setW({ ...w, name: e.target.value })} />
            <input className="input" type="number" min={1} aria-label="Personas" value={w.partySize} onChange={(e) => setW({ ...w, partySize: e.target.value })} />
            <input className="input" placeholder="Celular" value={w.phone} onChange={(e) => setW({ ...w, phone: e.target.value })} />
            <button className="btn btn-primary" disabled={addW.isPending}>Anotar</button>
          </form>
          {!wl.length ? <Empty>Nadie esperando.</Empty> : (
            <ul className="divide-y divide-line">{wl.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span><b>{x.name}</b> · {x.partySize}p <span className="text-muted">· {ago(x.createdAt)}</span></span>
                <span className="flex gap-2"><SeatPicker tables={tables} people={x.partySize} onSeat={(tableId) => seatW.mutate({ id: x.id, tableId })} /><button className="btn btn-ghost btn-sm" onClick={() => leaveW.mutate(x.id)}>Se fue</button></span>
              </li>
            ))}</ul>
          )}
        </section>
      </div>
      <section className="card">
        <p className="mb-3 font-semibold">Próximas</p>
        {!upcoming.length ? <Empty>No hay reservas desde hoy.</Empty> : (
          <ul className="divide-y divide-line">{upcoming.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <div><p className="font-medium">{x.name} · {x.partySize} personas</p><p className="text-muted">{fmtDate(x.date, { weekday: "short", day: "numeric", month: "short" })} · {x.time.slice(0, 5)}{x.phone ? ` · ${x.phone}` : ""}{x.notes ? ` · ${x.notes}` : ""}</p></div>
              <div className="flex flex-wrap gap-2">
                <SeatPicker tables={tables} people={x.partySize} onSeat={(tableId) => status.mutate({ id: x.id, status: "seated", tableId })} />
                <button className="btn btn-ghost btn-sm" onClick={() => status.mutate({ id: x.id, status: "no_show" })}>No llegó</button>
                <button className="btn btn-ghost btn-sm text-danger" onClick={() => confirm("¿Cancelar la reserva?") && status.mutate({ id: x.id, status: "cancelled" })}>Cancelar</button>
              </div>
            </li>
          ))}</ul>
        )}
        {rs.some((x) => x.status !== "booked") && <p className="hint mt-3">{rs.filter((x) => x.status !== "booked").map((x) => `${x.name}: ${STATUS[x.status]}`).join(" · ")}</p>}
      </section>
    </>
  );
}
