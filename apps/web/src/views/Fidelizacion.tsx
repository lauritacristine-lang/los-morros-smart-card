"use client";
import { useEffect, useState } from "react";
import { Copy, Gift, Plus, Search, Star, Trash2, UserPlus, Users } from "lucide-react";
import { useAction, useApi, useShell } from "@/lib/client";
import { ago } from "@/lib/format";
import { Empty, Field, HowItWorks, Kpi, Loading, Modal, PageHeader, Switch, Tabs } from "@/components/ui/primitives";
import { Qr } from "@/components/Qr";
import { toast } from "@/components/ui/toast";

type Stats = { members: number; newMembers30: number; pointsOutstanding: number; issued30: number; redeemed30: number; redemptions30: number };
type Row = { accountId: string; customerId: string; name: string; phone: string; points: number; visits: number; tags: string[] };
type Reward = { id: string; name: string; description: string | null; cost: number; active: boolean };
type Program = { enabled: boolean; cardName: string; cardColor: string | null; pointsPerUnit: number; welcomePoints: number; terms: string | null };
type Detail = {
  account: { id: string; cardToken: string; points: number; lifetimePoints: number; visits: number; lastVisitAt: string | null; createdAt: string };
  customer: { id: string; name: string; phone: string; email: string | null; birthday: string | null; tags: string[]; notes: string | null; marketingOptIn: boolean };
  history: { id: string; type: string; points: number; note: string | null; reward: string | null; createdAt: string }[];
};
const TX: Record<string, string> = { welcome: "Bienvenida", earn: "Consumo", redeem: "Canje", adjust: "Ajuste", trivia: "Trivia" };
const origin = () => (typeof window !== "undefined" ? window.location.origin : "");
const copy = (t: string) => { navigator.clipboard?.writeText(t); toast("Enlace copiado", "success"); };

function CustomerDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const s = useShell();
  const canManage = s.role === "owner" || s.role === "admin";
  const { data } = useApi<Detail>(`loyalty/accounts/${id}`);
  const { data: rewards } = useApi<Reward[]>("loyalty/rewards");
  const [adj, setAdj] = useState({ points: "", note: "" });
  const [edit, setEdit] = useState<{ tags: string; notes: string; email: string } | null>(null);
  useEffect(() => { if (data) setEdit({ tags: data.customer.tags.join(", "), notes: data.customer.notes ?? "", email: data.customer.email ?? "" }); }, [data]);
  const redeem = useAction<string>((rewardId) => ["POST", `loyalty/accounts/${id}/redeem`, { rewardId }], { success: "Canje registrado" });
  const adjust = useAction(() => ["POST", `loyalty/accounts/${id}/adjust`, { points: Number(adj.points), note: adj.note }], { success: "Puntos ajustados", onSuccess: () => setAdj({ points: "", note: "" }) });
  const save = useAction(() => ["PATCH", `customers/${data!.customer.id}`, { tags: edit!.tags.split(",").map((t) => t.trim()).filter(Boolean), notes: edit!.notes, email: edit!.email }], { success: "Cliente guardado" });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={data?.customer.name ?? "Cliente"} wide>
      {!data || !edit ? <Loading /> : (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-brand-50 py-3"><p className="text-2xl font-bold text-brand">{data.account.points}</p><p className="text-xs text-muted">puntos</p></div>
              <div className="rounded-2xl bg-soft py-3"><p className="text-2xl font-bold">{data.account.visits}</p><p className="text-xs text-muted">visitas</p></div>
              <div className="rounded-2xl bg-soft py-3"><p className="text-2xl font-bold">{data.account.lifetimePoints}</p><p className="text-xs text-muted">acumulados</p></div>
              <p className="col-span-3 text-left text-sm text-muted">{data.customer.phone} · cliente {ago(data.account.createdAt)}{data.account.lastVisitAt ? ` · última visita ${ago(data.account.lastVisitAt)}` : ""}</p>
            </div>
            <div className="text-center">
              <Qr value={`${origin()}/card/${data.account.cardToken}`} className="mx-auto size-24" />
              <button className="btn btn-ghost btn-sm mt-1" onClick={() => copy(`${origin()}/card/${data.account.cardToken}`)}><Copy size={12} /> Enlace de tarjeta</button>
            </div>
          </div>
          <section>
            <p className="label">Canjear recompensa</p>
            <div className="flex flex-wrap gap-2">
              {rewards?.filter((r) => r.active).map((r) => (
                <button key={r.id} className="btn btn-secondary btn-sm" disabled={data.account.points < r.cost || redeem.isPending}
                  onClick={() => confirm(`¿Canjear "${r.name}" por ${r.cost} puntos?`) && redeem.mutate(r.id)}>
                  <Gift size={14} /> {r.name} · {r.cost}
                </button>
              ))}
              {!rewards?.length && <p className="hint">Crea recompensas en la pestaña Recompensas.</p>}
            </div>
          </section>
          {canManage && (
            <form className="grid gap-2 sm:grid-cols-[110px_1fr_auto]" onSubmit={(e) => { e.preventDefault(); adjust.mutate(undefined); }}>
              <input className="input" type="number" placeholder="+/- pts" required value={adj.points} onChange={(e) => setAdj({ ...adj, points: e.target.value })} aria-label="Puntos a ajustar" />
              <input className="input" placeholder="Motivo del ajuste" required minLength={3} value={adj.note} onChange={(e) => setAdj({ ...adj, note: e.target.value })} />
              <button className="btn btn-ghost" disabled={adjust.isPending}>Ajustar</button>
            </form>
          )}
          <section>
            <p className="label">Historial</p>
            <ul className="max-h-56 divide-y divide-line overflow-y-auto text-sm">
              {data.history.map((h) => (
                <li key={h.id} className="flex justify-between py-2">
                  <span>{TX[h.type]} <span className="text-muted">· {h.reward ?? h.note ?? ""} · {ago(h.createdAt)}</span></span>
                  <b className={h.points < 0 ? "text-danger" : "text-success"}>{h.points > 0 ? "+" : ""}{h.points}</b>
                </li>
              ))}
            </ul>
          </section>
          {canManage && (
            <form className="grid gap-3 rounded-2xl bg-soft/60 p-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
              <Field label="Etiquetas (separadas por coma)"><input className="input" value={edit.tags} onChange={(e) => setEdit({ ...edit, tags: e.target.value })} /></Field>
              <Field label="Correo"><input className="input" type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
              <Field label="Notas" className="sm:col-span-2"><textarea className="input" value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>
              <button className="btn btn-primary justify-self-start">Guardar cliente</button>
            </form>
          )}
        </div>
      )}
    </Modal>
  );
}

function Customers() {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 250); return () => clearTimeout(t); }, [q]);
  const { data } = useApi<Row[]>(`loyalty/accounts?q=${encodeURIComponent(debounced)}`);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ name: "", phone: "", email: "", marketingOptIn: false });
  const enroll = useAction(() => ["POST", "loyalty/accounts", f], {
    onSuccess: (r: { created: boolean; account: { id: string } }) => { toast(r.created ? "Cliente registrado" : "Ese celular ya tenía tarjeta", r.created ? "success" : "info"); setAdding(false); setF({ name: "", phone: "", email: "", marketingOptIn: false }); setOpen(r.account.id); },
  });
  return (
    <section className="card">
      <div className="mb-4 flex flex-wrap gap-2">
        <label className="relative flex-1"><Search size={16} className="absolute left-3 top-3 text-muted" /><input className="input pl-9" placeholder="Buscar por celular, nombre o código de tarjeta" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <button className="btn btn-primary" onClick={() => setAdding(true)}><UserPlus size={16} /> Registrar cliente</button>
      </div>
      {!data ? <Loading /> : !data.length ? <Empty>{debounced ? "Sin resultados." : "Aún no hay clientes con tarjeta."}</Empty> : (
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-muted"><th className="pb-2">Cliente</th><th>Celular</th><th>Puntos</th><th>Visitas</th><th>Etiquetas</th></tr></thead>
          <tbody>{data.map((r) => (
            <tr key={r.accountId} className="cursor-pointer border-t border-line hover:bg-soft/60" onClick={() => setOpen(r.accountId)}>
              <td className="py-2.5 font-medium">{r.name}</td><td className="text-muted">{r.phone}</td><td><b>{r.points}</b></td><td>{r.visits}</td>
              <td>{r.tags.map((t) => <span key={t} className="chip mr-1 bg-soft">{t}</span>)}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      {open && <CustomerDetail id={open} onClose={() => setOpen(null)} />}
      <Modal open={adding} onOpenChange={setAdding} title="Registrar cliente">
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); enroll.mutate(undefined); }}>
          <Field label="Nombre"><input className="input" required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Celular"><input className="input" required inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Correo (opcional)"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm"><Switch checked={f.marketingOptIn} onChange={(v) => setF({ ...f, marketingOptIn: v })} label="Acepta promociones" /> Acepta recibir promociones</label>
          <button className="btn btn-primary w-full" disabled={enroll.isPending}>Registrar y ver tarjeta</button>
        </form>
      </Modal>
    </section>
  );
}

function Rewards() {
  const sh = useShell();
  const canManage = sh.role === "owner" || sh.role === "admin";
  const { data } = useApi<Reward[]>("loyalty/rewards");
  const [f, setF] = useState({ name: "", description: "", cost: "" });
  const add = useAction(() => ["POST", "loyalty/rewards", { ...f, cost: Number(f.cost) }], { success: "Recompensa creada", onSuccess: () => setF({ name: "", description: "", cost: "" }) });
  const toggle = useAction<Reward>((r) => ["PATCH", `loyalty/rewards/${r.id}`, { active: !r.active }]);
  const del = useAction<string>((id) => ["DELETE", `loyalty/rewards/${id}`], { success: "Recompensa eliminada" });
  return (
    <section className="card">
      {canManage && <form className="mb-4 grid gap-2 sm:grid-cols-[1fr_1.4fr_110px_auto]" onSubmit={(e) => { e.preventDefault(); add.mutate(undefined); }}>
        <input className="input" required placeholder="Recompensa (ej. Postre gratis)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <input className="input" placeholder="Descripción (opcional)" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        <input className="input" required type="number" min={1} placeholder="Puntos" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} />
        <button className="btn btn-primary"><Plus size={14} /> Agregar</button>
      </form>}
      {!data?.length ? <Empty>Sin recompensas todavía.</Empty> : (
        <ul className="divide-y divide-line">{data.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <span className={r.active ? "" : "opacity-50"}><b>{r.name}</b> <span className="text-muted">· {r.cost} puntos{r.description ? ` · ${r.description}` : ""}</span></span>
            {canManage && <span className="flex items-center gap-2"><Switch checked={r.active} onChange={() => toggle.mutate(r)} label={`Activa ${r.name}`} /><button className="btn btn-ghost btn-sm" aria-label="Eliminar" onClick={() => confirm(`¿Eliminar ${r.name}?`) && del.mutate(r.id)}><Trash2 size={14} /></button></span>}
          </li>
        ))}</ul>
      )}
    </section>
  );
}

function ProgramForm() {
  const s = useShell();
  const { data } = useApi<Program>("loyalty/program");
  const [f, setF] = useState<Program | null>(null);
  useEffect(() => { if (data) setF(data); }, [data]);
  const save = useAction(() => ["PATCH", "loyalty/program", { ...f, cardColor: f?.cardColor || null }], { success: "Programa guardado" });
  if (!f) return <Loading />;
  const joinUrl = `${origin()}/c/${s.org}`;
  const per = f.pointsPerUnit > 0 ? Math.round(1 / f.pointsPerUnit) : 0;
  const canManage = s.role === "owner" || s.role === "admin";
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
      <form className="card space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
        <label className="flex items-center justify-between gap-3"><span><b>Programa activo</b><span className="hint block">Si lo pausas, no se suman ni canjean puntos.</span></span><Switch checked={f.enabled} onChange={(v) => setF({ ...f, enabled: v })} label="Programa activo" disabled={!canManage} /></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre de la tarjeta"><input className="input" value={f.cardName} onChange={(e) => setF({ ...f, cardName: e.target.value })} disabled={!canManage} /></Field>
          <Field label="Color de la tarjeta" hint="Vacío = color de tu marca"><input className="input h-11 p-1" type="color" value={f.cardColor ?? "#0f766e"} onChange={(e) => setF({ ...f, cardColor: e.target.value })} disabled={!canManage} /></Field>
          <Field label="Puntos por cada $1 pagado" hint={per ? `= 1 punto por cada $${per}` : "Sin puntos por consumo"}><input className="input" type="number" step="0.01" min={0} value={f.pointsPerUnit} onChange={(e) => setF({ ...f, pointsPerUnit: Number(e.target.value) })} disabled={!canManage} /></Field>
          <Field label="Puntos de bienvenida"><input className="input" type="number" min={0} value={f.welcomePoints} onChange={(e) => setF({ ...f, welcomePoints: Number(e.target.value) })} disabled={!canManage} /></Field>
        </div>
        <Field label="Términos (los ve el cliente)"><textarea className="input" value={f.terms ?? ""} onChange={(e) => setF({ ...f, terms: e.target.value })} disabled={!canManage} /></Field>
        {canManage && <button className="btn btn-primary" disabled={save.isPending}>Guardar programa</button>}
      </form>
      <section className="card text-center">
        <p className="font-semibold">Enlace de registro</p>
        <p className="sub mb-3">Imprímelo en mesas o compártelo por WhatsApp. El cliente se registra y recibe su tarjeta.</p>
        <Qr value={joinUrl} className="mx-auto size-40" />
        <p className="mt-2 break-all text-xs text-muted">{joinUrl}</p>
        <div className="mt-3 flex justify-center gap-2"><button className="btn btn-secondary btn-sm" onClick={() => copy(joinUrl)}><Copy size={12} /> Copiar</button><a href={joinUrl} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">Abrir</a></div>
      </section>
    </div>
  );
}

export default function Fidelizacion() {
  const [tab, setTab] = useState<"clientes" | "recompensas" | "programa">("clientes");
  const { data: st } = useApi<Stats>("loyalty/stats", { live: 30000 });
  return (
    <>
      <HowItWorks id="fidelizacion" title="Fidelización" intro="Tu tarjeta de puntos digital: el cliente suma por cada visita y canjea recompensas." steps={["Comparte el enlace de registro o registra al cliente en caja.", "Al cobrar, escribe su celular o escanea su tarjeta: los puntos se suman solos.", "Cuando junta suficientes, canjea una recompensa desde aquí."]} />
      <PageHeader icon={Gift} title="Fidelización" subtitle="Smart Card: tarjeta digital, puntos, recompensas y canjes." />
      {st && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi icon={Users} label="Clientes con tarjeta" value={st.members} hint={`+${st.newMembers30} en 30 días`} />
          <Kpi icon={Star} tone="amber" label="Puntos en circulación" value={st.pointsOutstanding} />
          <Kpi icon={Plus} tone="green" label="Puntos entregados" value={st.issued30} hint="30 días" />
          <Kpi icon={Gift} tone="slate" label="Canjes" value={st.redemptions30} hint={`${st.redeemed30} puntos · 30 días`} />
        </div>
      )}
      <Tabs value={tab} onChange={setTab} options={[{ value: "clientes", label: "Clientes" }, { value: "recompensas", label: "Recompensas" }, { value: "programa", label: "Programa" }]} />
      {tab === "clientes" && <Customers />}
      {tab === "recompensas" && <Rewards />}
      {tab === "programa" && <ProgramForm />}
    </>
  );
}
