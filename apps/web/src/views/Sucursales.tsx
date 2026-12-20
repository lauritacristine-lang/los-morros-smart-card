"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Building2, MapPin, Phone, Plus } from "lucide-react";
import { useAction, useApi, useShell } from "@/lib/client";
import { Field, HowItWorks, Loading, PageHeader, Switch } from "@/components/ui/primitives";

type Branch = { id: string; name: string; slug: string; address: string | null; phone: string | null; active: boolean; createdAt: string };

function BranchCard({ b, current }: { b: Branch; current: boolean }) {
  const s = useShell();
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ name: b.name, address: b.address ?? "", phone: b.phone ?? "" });
  const save = useAction(() => ["PATCH", `branches/${b.id}`, f], { success: "Sucursal guardada", onSuccess: () => { setEdit(false); router.refresh(); } });
  const toggle = useAction<boolean>((active) => ["PATCH", `branches/${b.id}`, { active }], { success: "Sucursal actualizada", onSuccess: () => router.refresh() });
  return (
    <section className={`card ${b.active ? "" : "opacity-70"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{b.name} {current && <span className="chip ml-1 bg-brand-50 text-brand">Estás aquí</span>} {!b.active && <span className="chip ml-1 bg-soft text-muted">Desactivada</span>}</p>
          <p className="mt-1 flex flex-wrap gap-3 text-sm text-muted">
            {b.address && <span className="inline-flex items-center gap-1"><MapPin size={13} /> {b.address}</span>}
            {b.phone && <span className="inline-flex items-center gap-1"><Phone size={13} /> {b.phone}</span>}
            <span>/{s.org}/{b.slug}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!current && <Link href={`/${s.org}/${b.slug}`} className="btn btn-secondary btn-sm">Entrar</Link>}
          <button className="btn btn-ghost btn-sm" onClick={() => setEdit(!edit)}>Editar</button>
          <label className="flex items-center gap-2 text-xs">Activa <Switch checked={b.active} disabled={current || toggle.isPending} onChange={(v) => (v || confirm(`¿Desactivar ${b.name}? Su equipo no podrá entrar ni el QR recibirá pedidos.`)) && toggle.mutate(v)} label={`Activa ${b.name}`} /></label>
        </div>
      </div>
      {edit && (
        <form className="mt-3 grid gap-3 rounded-2xl bg-soft/60 p-3 sm:grid-cols-[1fr_1.4fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
          <Field label="Nombre"><input className="input" required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Dirección"><input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
          <Field label="Teléfono"><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <div className="flex items-end"><button className="btn btn-primary" disabled={save.isPending}>Guardar</button></div>
        </form>
      )}
    </section>
  );
}

function SharedMenu({ branches }: { branches: Branch[] }) {
  const s = useShell();
  const { data } = useApi<{ enabled: boolean; catalogBranchId: string | null }>("shared-menu");
  const [catalog, setCatalog] = useState("");
  const set = useAction<{ enabled: boolean }>((v) => ["PUT", "shared-menu", { enabled: v.enabled, catalogBranchId: catalog || data?.catalogBranchId || null }], { success: "Carta actualizada" });
  if (!data || s.role !== "owner") return null;
  return (
    <section className="card mb-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <p className="font-semibold">Una sola carta para todas las sucursales</p>
          <p className="hint">Editas la carta una vez en la sucursal catálogo y todas la ven. Cada sucursal pone su propio precio (si es distinto) y marca sus agotados. Las estaciones e insumos de cada local se enlazan por nombre.</p>
          {!data.enabled && branches.length > 1 && <p className="hint mt-1">Al encenderla, la carta de la sucursal catálogo reemplaza a las copias de las demás (las copias quedan guardadas, no se borran).</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="input h-9 w-auto" value={catalog || data.catalogBranchId || ""} onChange={(e) => setCatalog(e.target.value)} aria-label="Sucursal catálogo">
            <option value="">Catálogo: la primera sucursal</option>
            {branches.map((b) => <option key={b.id} value={b.id}>Catálogo: {b.name}</option>)}
          </select>
          {data.enabled && catalog && catalog !== data.catalogBranchId && <button className="btn btn-secondary btn-sm" onClick={() => set.mutate({ enabled: true })}>Cambiar catálogo</button>}
          <Switch checked={data.enabled} disabled={set.isPending} onChange={(v) => (!v || confirm("¿Usar una sola carta para todas las sucursales?")) && set.mutate({ enabled: v })} label="Carta compartida" />
        </div>
      </div>
    </section>
  );
}

export default function Sucursales() {
  const s = useShell();
  const router = useRouter();
  const { data } = useApi<Branch[]>("branches");
  const [f, setF] = useState({ name: "", address: "", phone: "", copyFrom: "", copyMenu: true, copyPaymentMethods: true, copySettings: true });
  const create = useAction(() => ["POST", "branches", { ...f, copyFrom: f.copyFrom || null }], {
    onSuccess: (b: Branch & { copiedProducts: number }) => { setF({ ...f, name: "", address: "", phone: "" }); router.push(`/${s.org}/${b.slug}/mesas`); router.refresh(); },
  });
  if (!data) return <Loading />;
  const current = data.find((b) => b.slug === s.branch);
  return (
    <>
      <HowItWorks id="sucursales" title="Sucursales" intro="Cada sucursal tiene sus mesas, pedidos, caja, inventario y equipo; la marca y los clientes de la tarjeta son de todo el restaurante." steps={["Crea la sucursal y copia la carta, los pagos y los ajustes de otra.", "Te llevamos a Mesas para crear sus mesas y QR.", "En Ajustes → Equipo eliges en qué sucursales trabaja cada persona."]} />
      <PageHeader icon={Building2} title="Sucursales" subtitle={`${data.filter((b) => b.active).length} activas de ${data.length}`} />
      <SharedMenu branches={data} />
      <form className="card mb-6" onSubmit={(e) => { e.preventDefault(); create.mutate(undefined); }}>
        <p className="mb-3 font-semibold">Nueva sucursal</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Nombre"><input className="input" required minLength={2} placeholder="Ej. Mérida Norte" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Dirección (opcional)"><input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
          <Field label="Teléfono (opcional)"><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <label className="flex items-center gap-2">Copiar de
              <select className="input h-9 w-auto" value={f.copyFrom} onChange={(e) => setF({ ...f, copyFrom: e.target.value })} aria-label="Sucursal de origen">
                <option value="">{current?.name ?? "esta sucursal"}</option>
                {data.filter((b) => b.id !== current?.id).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2"><Switch checked={f.copyMenu} onChange={(v) => setF({ ...f, copyMenu: v })} label="Copiar carta" /> Carta</label>
            <label className="flex items-center gap-2"><Switch checked={f.copyPaymentMethods} onChange={(v) => setF({ ...f, copyPaymentMethods: v })} label="Copiar medios de pago" /> Medios de pago</label>
            <label className="flex items-center gap-2"><Switch checked={f.copySettings} onChange={(v) => setF({ ...f, copySettings: v })} label="Copiar ajustes" /> Ajustes</label>
          </div>
          <button className="btn btn-primary" disabled={create.isPending}><Plus size={16} /> Crear sucursal</button>
        </div>
        <p className="hint mt-2">Mesas, inventario, caja y turnos empiezan vacíos en la sucursal nueva.</p>
      </form>
      <div className="space-y-3">{data.map((b) => <BranchCard key={b.id} b={b} current={b.slug === s.branch} />)}</div>
    </>
  );
}
