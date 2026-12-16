"use client";
import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ClipboardList, LogIn, Plus, ShieldCheck, ToggleRight } from "lucide-react";
import { request } from "@/lib/client";
import { ago } from "@/lib/format";
import { MODULE_LABEL } from "@/i18n/es";
import { Field, Kpi, Loading, Modal, Switch } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { signOutAction } from "@/app/actions";

type Org = {
  id: string; name: string; slug: string; status: "active" | "suspended"; createdAt: string; branches: number; activeBranches: number; members: number;
  orders30: number; lastOrderAt: string | null; owners: string[]; firstBranchSlug: string | null; modules: string[];
};
const BASE = "/api/v1/admin";
const DEFAULT_MODULES = ["dashboard", "orders", "waiter_orders", "delivery", "cash", "floor", "kitchen_display", "tables_qr", "digital_menu", "trivia", "reservations", "inventory", "shifts", "reviews"];
const OFFERED = Object.entries(MODULE_LABEL).filter(([, m]) => !m.proposed);

function useAdminAction<V>(fn: (v: V) => [string, string, unknown?], success?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: V) => { const [m, p, b] = fn(v); return request(`${BASE}/${p}`, m, b); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin"] }); if (success) toast(success, "success"); },
    onError: (e: Error) => toast(e.message, "error"),
  });
}

function ModulesModal({ org, onClose }: { org: Org; onClose: () => void }) {
  const set = useAdminAction<{ module: string; enabled: boolean }>((v) => ["POST", `organizations/${org.id}/modules`, v], "Módulo actualizado");
  const { data } = useQuery<Org[]>({ queryKey: ["admin", "orgs"], queryFn: () => request(`${BASE}/organizations`) });
  const current = data?.find((o) => o.id === org.id) ?? org;
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`Módulos · ${org.name}`}>
      <ul className="divide-y divide-line">
        {OFFERED.map(([k, m]) => (
          <li key={k} className="flex items-center justify-between gap-3 py-2.5">
            <span><span className="text-sm font-medium">{m.label}</span><span className="hint block">{m.desc}</span></span>
            <Switch checked={current.modules.includes(k)} disabled={k === "dashboard" || set.isPending} onChange={(v) => set.mutate({ module: k, enabled: v })} label={m.label} />
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function NewClient({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ name: "", ownerName: "", ownerEmail: "", branchName: "Principal", modules: [...DEFAULT_MODULES] });
  const create = useAdminAction<typeof f>((v) => ["POST", "organizations", v], "Restaurante creado. El dueño entra con su correo.");
  return (
    <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); try { await create.mutateAsync(f); onDone(); } catch { /* toast */ } }}>
      <Field label="Nombre del restaurante"><input className="input" required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nombre del dueño"><input className="input" required minLength={2} value={f.ownerName} onChange={(e) => setF({ ...f, ownerName: e.target.value })} /></Field>
        <Field label="Correo del dueño" hint="Con este correo entra (sin contraseña)"><input className="input" required type="email" value={f.ownerEmail} onChange={(e) => setF({ ...f, ownerEmail: e.target.value })} /></Field>
      </div>
      <Field label="Primera sucursal"><input className="input" required minLength={2} value={f.branchName} onChange={(e) => setF({ ...f, branchName: e.target.value })} /></Field>
      <fieldset>
        <legend className="label">Módulos contratados</legend>
        <div className="flex flex-wrap gap-2">
          {OFFERED.map(([k, m]) => {
            const on = f.modules.includes(k);
            return <button type="button" key={k} disabled={k === "dashboard"} onClick={() => setF({ ...f, modules: on ? f.modules.filter((x) => x !== k) : [...f.modules, k] })} className={`chip py-1 ${on ? "bg-brand text-white" : "bg-soft"}`}>{m.label}</button>;
          })}
        </div>
      </fieldset>
      <button className="btn btn-primary w-full" disabled={create.isPending}>Crear restaurante</button>
    </form>
  );
}

export default function AdminView({ platformName }: { platformName: string }) {
  const { data: stats } = useQuery<{ organizations: number; active: number; orders30: number }>({ queryKey: ["admin", "stats"], queryFn: () => request(`${BASE}/stats`) });
  const { data: orgs } = useQuery<Org[]>({ queryKey: ["admin", "orgs"], queryFn: () => request(`${BASE}/organizations`) });
  const status = useAdminAction<{ id: string; status: string }>((v) => ["POST", `organizations/${v.id}/status`, { status: v.status }], "Estado actualizado");
  const [creating, setCreating] = useState(false);
  const [mods, setMods] = useState<Org | null>(null);
  const [q, setQ] = useState("");
  const list = (orgs ?? []).filter((o) => !q || `${o.name} ${o.slug} ${o.owners.join(" ")}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between border-b border-line bg-surface px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-xl bg-ink text-white"><ShieldCheck size={20} /></div>
          <div><p className="font-semibold leading-tight">{platformName}</p><p className="text-xs text-muted">Panel de plataforma</p></div>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/select" className="btn btn-ghost btn-sm">Mis restaurantes</Link>
          <form action={signOutAction}><button className="btn btn-ghost btn-sm">Salir</button></form>
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 md:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h1 className="h1">Restaurantes</h1><p className="sub">Clientes de la plataforma, sus módulos y su actividad.</p></div>
          <button className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={16} /> Nuevo restaurante</button>
        </div>
        {stats && (
          <div className="grid gap-4 sm:grid-cols-3">
            <Kpi icon={Building2} label="Restaurantes" value={stats.organizations} />
            <Kpi icon={ShieldCheck} tone="green" label="Activos" value={stats.active} />
            <Kpi icon={ClipboardList} tone="amber" label="Pedidos" value={stats.orders30} hint="últimos 30 días" />
          </div>
        )}
        <section className="card">
          <input className="input mb-4" placeholder="Buscar por nombre, slug o correo del dueño" value={q} onChange={(e) => setQ(e.target.value)} />
          {!orgs ? <Loading /> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-muted"><th className="pb-2">Restaurante</th><th>Estado</th><th>Sucursales</th><th>Equipo</th><th>Pedidos 30 d</th><th>Último pedido</th><th>Módulos</th><th /></tr></thead>
                <tbody>{list.map((o) => (
                  <tr key={o.id} className="border-t border-line align-top">
                    <td className="py-3"><p className="font-medium">{o.name}</p><p className="text-xs text-muted">/{o.slug} · {o.owners.join(", ") || "sin dueño"}</p></td>
                    <td className="py-3"><span className={`chip ${o.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-danger"}`}>{o.status === "active" ? "Activo" : "Suspendido"}</span></td>
                    <td className="py-3">{o.activeBranches}/{o.branches}</td>
                    <td className="py-3">{o.members}</td>
                    <td className="py-3">{o.orders30}</td>
                    <td className="py-3 text-muted">{o.lastOrderAt ? ago(o.lastOrderAt) : "—"}</td>
                    <td className="py-3">{o.modules.length}</td>
                    <td className="whitespace-nowrap py-3 text-right">
                      {o.firstBranchSlug && <Link href={`/${o.slug}/${o.firstBranchSlug}`} className="btn btn-secondary btn-sm"><LogIn size={14} /> Entrar</Link>}{" "}
                      <button className="btn btn-ghost btn-sm" onClick={() => setMods(o)}><ToggleRight size={14} /> Módulos</button>{" "}
                      <button className={`btn btn-ghost btn-sm ${o.status === "active" ? "text-danger" : ""}`} disabled={status.isPending}
                        onClick={() => (o.status === "active" ? confirm(`¿Suspender ${o.name}? Su equipo no podrá entrar y su QR dejará de recibir pedidos.`) : true) && status.mutate({ id: o.id, status: o.status === "active" ? "suspended" : "active" })}>
                        {o.status === "active" ? "Suspender" : "Reactivar"}
                      </button>
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      </main>
      <Modal open={creating} onOpenChange={setCreating} title="Nuevo restaurante" wide><NewClient onDone={() => setCreating(false)} /></Modal>
      {mods && <ModulesModal org={mods} onClose={() => setMods(null)} />}
    </div>
  );
}
