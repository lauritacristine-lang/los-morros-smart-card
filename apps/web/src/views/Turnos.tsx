"use client";
import { useState } from "react";
import { Clock, Trash2 } from "lucide-react";
import { useAction, useApi, useShell } from "@/lib/client";
import { fmtDate, todayISO } from "@/lib/format";
import { ROLE } from "@/i18n/es";
import { Empty, Field, HowItWorks, Loading, PageHeader, Switch } from "@/components/ui/primitives";

type S = { id: string; membershipId: string; date: string; start: string; end: string; absent: boolean; name: string; role: string };
type M = { id: string; displayName: string; role: string; active: boolean };

export default function Turnos() {
  const sh = useShell();
  const canManage = sh.role === "owner" || sh.role === "admin";
  const { data: shifts } = useApi<S[]>("shifts");
  const { data: members } = useApi<M[]>("members");
  const [f, setF] = useState({ membershipId: "", date: todayISO(), start: "09:00", end: "17:00" });
  const add = useAction(() => ["POST", "shifts", f], { success: "Turno agregado" });
  const absent = useAction<{ id: string; absent: boolean }>((v) => ["PATCH", `shifts/${v.id}`, { absent: v.absent }]);
  const del = useAction<string>((id) => ["DELETE", `shifts/${id}`], { success: "Turno eliminado" });
  if (!shifts || !members) return <Loading />;
  const days = [...new Set(shifts.map((s) => s.date))];
  const team = members.filter((m) => m.active);

  return (
    <>
      <HowItWorks id="turnos" title="Turnos" intro="Los horarios de tu equipo de la semana." steps={["Agrega a las personas de tu equipo.", "Asigna los turnos de cada día.", "Revisa quién trabaja hoy de un vistazo."]} />
      <PageHeader icon={Clock} title="Turnos" subtitle="Arma los horarios de tu equipo. Si alguien se incapacita, márcalo como ausente." />
      {canManage && (
        <form className="card mb-6" onSubmit={(e) => { e.preventDefault(); add.mutate(undefined); }}>
          <p className="mb-3 font-semibold">Agregar turno</p>
          <div className="grid gap-3 sm:grid-cols-5">
            <Field label="Persona"><select className="input" required value={f.membershipId} onChange={(e) => setF({ ...f, membershipId: e.target.value })}><option value="">Elige…</option>{team.map((m) => <option key={m.id} value={m.id}>{m.displayName} · {ROLE[m.role]}</option>)}</select></Field>
            <Field label="Fecha"><input className="input" type="date" min={todayISO()} required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
            <Field label="Entrada"><input className="input" type="time" required value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field>
            <Field label="Salida"><input className="input" type="time" required value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></Field>
            <div className="flex items-end"><button className="btn btn-primary w-full" disabled={add.isPending}>Agregar</button></div>
          </div>
        </form>
      )}
      {!days.length ? <Empty>No hay turnos en las próximas 2 semanas.</Empty> : (
        <div className="space-y-4">
          {days.map((d) => (
            <section key={d} className="card">
              <p className="mb-2 font-semibold capitalize">{d === todayISO() ? "Hoy" : fmtDate(d, { weekday: "long", day: "numeric", month: "short" })}</p>
              <ul className="divide-y divide-line text-sm">{shifts.filter((s) => s.date === d).map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className={s.absent ? "text-muted line-through" : ""}><b>{s.name}</b> · {ROLE[s.role]} · {s.start.slice(0, 5)}–{s.end.slice(0, 5)}</span>
                  {canManage && <span className="flex items-center gap-3"><label className="flex items-center gap-2 text-xs">Ausente <Switch checked={s.absent} onChange={(v) => absent.mutate({ id: s.id, absent: v })} label="Ausente" /></label><button className="btn btn-ghost btn-sm" aria-label="Eliminar turno" onClick={() => del.mutate(s.id)}><Trash2 size={14} /></button></span>}
                </li>
              ))}</ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
