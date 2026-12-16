"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CreditCard, KeyRound, Plus, Settings, Trash2 } from "lucide-react";
import { useAction, useApi, useShell } from "@/lib/client";
import { ROLE } from "@/i18n/es";
import { Field, HowItWorks, Loading, PageHeader, Switch } from "@/components/ui/primitives";
import { BrandForm } from "@/components/BrandForm";

type S = {
  country: string; currency: string; timezone: string; locale: string; isOpen: boolean; autoAcceptOrders: boolean; kdsSoundRepeats: number; kdsUrgentMinutes: number;
  autoCloseMinutes: number | null; serviceEnabled: boolean; servicePct: number; counterEnabled: boolean; tabsEnabled: boolean; googleReviewUrl: string | null;
  deliveryEnabled: boolean; deliveryFee: number; deliveryHours: string | null; deliveryZones: string | null; supportWhatsapp: string | null; hasPin: boolean;
};
const COUNTRIES: [string, string, string, string, string][] = [
  ["MX", "México", "MXN", "America/Mexico_City", "es-MX"], ["CO", "Colombia", "COP", "America/Bogota", "es-CO"], ["PE", "Perú", "PEN", "America/Lima", "es-PE"],
  ["CL", "Chile", "CLP", "America/Santiago", "es-CL"], ["AR", "Argentina", "ARS", "America/Argentina/Buenos_Aires", "es-AR"], ["EC", "Ecuador", "USD", "America/Guayaquil", "es-EC"],
  ["GT", "Guatemala", "GTQ", "America/Guatemala", "es-GT"], ["CR", "Costa Rica", "CRC", "America/Costa_Rica", "es-CR"], ["US", "Estados Unidos", "USD", "America/New_York", "en-US"], ["ES", "España", "EUR", "Europe/Madrid", "es-ES"],
];
const TZ = ["America/Cancun", "America/Mexico_City", "America/Tijuana", "America/Bogota", "America/Lima", "America/Santiago", "America/Argentina/Buenos_Aires", "America/Guayaquil", "America/Guatemala", "America/Costa_Rica", "America/New_York", "America/Los_Angeles", "Europe/Madrid"];
const CURRENCIES = ["MXN", "COP", "PEN", "CLP", "ARS", "USD", "EUR", "GTQ", "CRC"];

function Section({ id, title, desc, children }: { id?: string; title: string; desc?: string; children: React.ReactNode }) {
  return <section id={id} className="card scroll-mt-24"><p className="font-semibold">{title}</p>{desc && <p className="sub mb-4">{desc}</p>}<div className={desc ? "" : "mt-4"}>{children}</div></section>;
}
function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-4 border-t border-line py-3 first:border-0 first:pt-0"><div><p className="text-sm font-medium">{label}</p>{hint && <p className="hint">{hint}</p>}</div>{children}</div>;
}

function Operation({ s }: { s: S }) {
  const [f, setF] = useState(s);
  useEffect(() => setF(s), [s]);
  const save = useAction(() => ["PATCH", "settings", {
    isOpen: f.isOpen, autoAcceptOrders: f.autoAcceptOrders, kdsSoundRepeats: Number(f.kdsSoundRepeats), kdsUrgentMinutes: Number(f.kdsUrgentMinutes), autoCloseMinutes: f.autoCloseMinutes ? Number(f.autoCloseMinutes) : null,
    serviceEnabled: f.serviceEnabled, servicePct: Number(f.servicePct), counterEnabled: f.counterEnabled, tabsEnabled: f.tabsEnabled, googleReviewUrl: f.googleReviewUrl ?? "",
    deliveryEnabled: f.deliveryEnabled, deliveryFee: Number(f.deliveryFee), deliveryHours: f.deliveryHours, deliveryZones: f.deliveryZones, supportWhatsapp: f.supportWhatsapp,
    country: f.country, currency: f.currency, timezone: f.timezone, locale: f.locale,
  }], { success: "Ajustes guardados" });
  const set = <K extends keyof S>(k: K, v: S[K]) => setF({ ...f, [k]: v });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
      <Section title="Pedidos y reseñas">
        <Row label="Restaurante abierto" hint="Si está cerrado, el QR muestra la carta pero no recibe pedidos."><Switch checked={f.isOpen} onChange={(v) => set("isOpen", v)} label="Abierto" /></Row>
        <Row label="Enviar pedidos directo a cocina" hint="Si está apagado, el mesero aprueba cada pedido del QR antes de que llegue a cocina."><Switch checked={f.autoAcceptOrders} onChange={(v) => set("autoAcceptOrders", v)} label="Directo a cocina" /></Row>
        <Field label="Link para reseñas en Google" hint="Las de 4★ o más se invitan a Google; las de 3★ o menos solo te llegan a ti."><input className="input" type="url" placeholder="https://g.page/r/…" value={f.googleReviewUrl ?? ""} onChange={(e) => set("googleReviewUrl", e.target.value)} /></Field>
      </Section>
      <Section title="Cocina">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Veces que suena cada pedido nuevo"><select className="input" value={f.kdsSoundRepeats} onChange={(e) => set("kdsSoundRepeats", Number(e.target.value))}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} {n === 1 ? "vez" : "veces"}</option>)}</select></Field>
          <Field label="Comanda urgente después de (minutos)"><input className="input" type="number" min={1} max={240} value={f.kdsUrgentMinutes} onChange={(e) => set("kdsUrgentMinutes", Number(e.target.value))} /></Field>
        </div>
      </Section>
      <Section title="Salón y cobro">
        <Field label="Las mesas sin movimiento y sin deuda se liberan solas después de…">
          <select className="input" value={f.autoCloseMinutes ?? ""} onChange={(e) => set("autoCloseMinutes", e.target.value ? Number(e.target.value) : null)}>
            <option value="">Apagado (las liberas tú)</option>{[30, 60, 90, 120, 180, 240].map((m) => <option key={m} value={m}>{m < 60 ? `${m} minutos` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`}</option>)}
          </select>
        </Field>
        <div className="mt-3">
          <Row label="Cobrar porcentaje de servicio" hint="Se suma a los pedidos en mesa y sale marcado en la cuenta.">
            <span className="flex items-center gap-2">{f.serviceEnabled && <input className="input h-9 w-20" type="number" min={0} max={30} step="0.5" value={f.servicePct} onChange={(e) => set("servicePct", Number(e.target.value))} aria-label="Porcentaje" />}<Switch checked={f.serviceEnabled} onChange={(v) => set("serviceEnabled", v)} label="Servicio" /></span>
          </Row>
          <Row label="Venta en mostrador" hint="Cobras primero y el pedido entra a cocina con un número."><Switch checked={f.counterEnabled} onChange={(v) => set("counterEnabled", v)} label="Mostrador" /></Row>
          <Row label="Cuentas de barra" hint="Abres una cuenta con el nombre del cliente y vas sumando lo que pide."><Switch checked={f.tabsEnabled} onChange={(v) => set("tabsEnabled", v)} label="Cuentas de barra" /></Row>
        </div>
      </Section>
      <Section id="domicilios" title="Domicilios" desc="Tu enlace propio para pedidos a domicilio y para llevar.">
        <Row label="Recibir pedidos por mi enlace"><Switch checked={f.deliveryEnabled} onChange={(v) => set("deliveryEnabled", v)} label="Domicilios" /></Row>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Costo de envío"><input className="input" type="number" min={0} step="0.01" value={f.deliveryFee} onChange={(e) => set("deliveryFee", Number(e.target.value))} /></Field>
          <Field label="Horario"><input className="input" placeholder="12:00-22:00" value={f.deliveryHours ?? ""} onChange={(e) => set("deliveryHours", e.target.value)} /></Field>
          <Field label="Zonas de entrega"><input className="input" placeholder="Centro, Norte…" value={f.deliveryZones ?? ""} onChange={(e) => set("deliveryZones", e.target.value)} /></Field>
        </div>
      </Section>
      <Section title="País, moneda y formato">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="País"><select className="input" value={f.country} onChange={(e) => { const c = COUNTRIES.find((x) => x[0] === e.target.value)!; setF({ ...f, country: c[0], currency: c[2], timezone: c[3], locale: c[4] }); }}>{COUNTRIES.map((c) => <option key={c[0]} value={c[0]}>{c[1]}</option>)}</select></Field>
          <Field label="Moneda"><select className="input" value={f.currency} onChange={(e) => set("currency", e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Zona horaria"><select className="input" value={f.timezone} onChange={(e) => set("timezone", e.target.value)}>{[...new Set([f.timezone, ...TZ])].map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Formato de números y fechas"><select className="input" value={f.locale} onChange={(e) => set("locale", e.target.value)}>{[...new Set(COUNTRIES.map((c) => c[4]))].map((l) => <option key={l}>{l}</option>)}</select></Field>
          <Field label="WhatsApp de soporte (opcional)"><input className="input" value={f.supportWhatsapp ?? ""} onChange={(e) => set("supportWhatsapp", e.target.value)} /></Field>
        </div>
      </Section>
      <div className="sticky bottom-4 flex justify-end"><button className="btn btn-primary shadow-lg" disabled={save.isPending}>Guardar ajustes</button></div>
    </form>
  );
}

function NamedList({ resource, title, extra }: { resource: "stations" | "printers"; title: string; extra?: boolean }) {
  const { data } = useApi<{ id: string; name: string; paper?: string; stationId?: string | null }[]>(resource);
  const { data: stations } = useApi<{ id: string; name: string }[]>(extra ? "stations" : null);
  const [f, setF] = useState({ name: "", paper: "80mm", stationId: "" });
  const add = useAction(() => ["POST", resource, extra ? { ...f, stationId: f.stationId || null } : { name: f.name }], { success: "Agregado", onSuccess: () => setF({ ...f, name: "" }) });
  const del = useAction<string>((id) => ["DELETE", `${resource}/${id}`], { success: "Eliminado" });
  return (
    <Section title={title}>
      <ul className="mb-3 divide-y divide-line text-sm">{data?.map((x) => <li key={x.id} className="flex items-center justify-between py-2"><span>{x.name}{x.paper ? ` · ${x.paper}${x.stationId ? ` · ${stations?.find((s) => s.id === x.stationId)?.name ?? ""}` : ""}` : ""}</span><button className="btn btn-ghost btn-sm" aria-label="Eliminar" onClick={() => confirm(`¿Eliminar ${x.name}?`) && del.mutate(x.id)}><Trash2 size={14} /></button></li>)}</ul>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate(undefined); }}>
        <input className="input flex-1" required placeholder="Nombre" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        {extra && <select className="input w-auto" value={f.paper} onChange={(e) => setF({ ...f, paper: e.target.value })} aria-label="Papel"><option value="80mm">80 mm</option><option value="58mm">58 mm</option></select>}
        {extra && <select className="input w-auto" value={f.stationId} onChange={(e) => setF({ ...f, stationId: e.target.value })} aria-label="Estación"><option value="">Todas las estaciones</option>{stations?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
        <button className="btn btn-primary"><Plus size={14} /> Agregar</button>
      </form>
    </Section>
  );
}

type Member = { id: string; displayName: string; role: string; active: boolean; email: string | null; invitedEmail: string | null; pending: string | null; branchIds: string[] | null };

function BranchPicker({ branches, value, onChange }: { branches: { id: string; name: string }[]; value: string[] | null; onChange: (v: string[] | null) => void }) {
  if (branches.length <= 1) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <button type="button" className={`chip py-1 ${value === null ? "bg-brand text-white" : "bg-soft"}`} onClick={() => onChange(null)}>Todas</button>
      {branches.map((b) => {
        const on = value?.includes(b.id) ?? false;
        return <button type="button" key={b.id} className={`chip py-1 ${on ? "bg-brand text-white" : "bg-soft"}`} onClick={() => {
          const next = on ? (value ?? []).filter((x) => x !== b.id) : [...(value ?? []), b.id];
          onChange(next.length ? next : null);
        }}>{b.name}</button>;
      })}
    </div>
  );
}

function Team() {
  const sh = useShell();
  const { data } = useApi<Member[]>("members");
  const { data: branches } = useApi<{ id: string; name: string; active: boolean }[]>("branches");
  const [f, setF] = useState<{ displayName: string; email: string; role: string; branchIds: string[] | null }>({ displayName: "", email: "", role: "waiter", branchIds: null });
  const invite = useAction(() => ["POST", "members", f], { success: "Invitación guardada: la persona entra con su correo", onSuccess: () => setF({ displayName: "", email: "", role: "waiter", branchIds: null }) });
  const patch = useAction<{ id: string; role?: string; active?: boolean; branchIds?: string[] | null }>((v) => { const { id, ...rest } = v; return ["PATCH", `members/${id}`, rest]; }, { success: "Equipo actualizado" });
  const owner = sh.role === "owner";
  const list = (branches ?? []).filter((b) => b.active);
  return (
    <Section title="Equipo y perfiles" desc="Dueño, administrador, mesero y cocina. Cada persona entra con su correo, sin contraseña. Elige en qué sucursales trabaja.">
      <ul className="mb-4 divide-y divide-line text-sm">{data?.map((m) => (
        <li key={m.id} className="space-y-2 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={m.active ? "" : "text-muted line-through"}><b>{m.displayName}</b> <span className="text-muted">{m.email ?? m.invitedEmail}{!m.pending ? " · invitación pendiente" : ""}</span></span>
            {owner ? (
              <span className="flex items-center gap-2">
                <select className="input h-9 w-auto" value={m.role} onChange={(e) => patch.mutate({ id: m.id, role: e.target.value })} aria-label="Rol">{Object.entries(ROLE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <label className="flex items-center gap-1 text-xs">Activo <Switch checked={m.active} onChange={(v) => patch.mutate({ id: m.id, active: v })} label="Activo" /></label>
              </span>
            ) : <span className="text-muted">{ROLE[m.role]}</span>}
          </div>
          {owner && m.role !== "owner" && <BranchPicker branches={list} value={m.branchIds} onChange={(v) => patch.mutate({ id: m.id, branchIds: v })} />}
        </li>
      ))}</ul>
      {owner && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); invite.mutate(undefined); }}>
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
            <input className="input" required placeholder="Nombre" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} />
            <input className="input" required type="email" placeholder="Correo" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
            <select className="input w-auto" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} aria-label="Rol">{Object.entries(ROLE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <button className="btn btn-primary" disabled={invite.isPending}>Invitar</button>
          </div>
          <BranchPicker branches={list} value={f.branchIds} onChange={(v) => setF({ ...f, branchIds: v })} />
        </form>
      )}
    </Section>
  );
}

function Pin({ hasPin }: { hasPin: boolean }) {
  const [pin, setPin] = useState("");
  const save = useAction(() => ["POST", "settings/pin", { pin }], { success: "PIN guardado", onSuccess: () => setPin("") });
  return (
    <Section title="PIN de autorización" desc="Se pide para descuentos y para anular pedidos que la cocina ya aceptó.">
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
        <KeyRound size={18} className="text-muted" />
        <input className="input w-40 tracking-[0.4em]" inputMode="numeric" maxLength={6} placeholder="••••" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} aria-label="PIN nuevo" />
        <button className="btn btn-primary" disabled={pin.length < 4 || save.isPending}>{hasPin ? "Cambiar PIN" : "Crear PIN"}</button>
        {hasPin && <span className="chip bg-emerald-50 text-emerald-700">PIN activo</span>}
      </form>
    </Section>
  );
}

export default function Ajustes() {
  const s = useShell();
  const { data } = useApi<S>("settings");
  if (!data) return <Loading />;
  return (
    <>
      <HowItWorks id="ajustes" title="Ajustes" intro="Los datos de tu restaurante: marca, cómo te pagan, estaciones de cocina y tu equipo." steps={["Revisa tu logo, tu nombre y tu país.", "Configura tus medios de pago.", "Agrega a tus meseros y a tu cocina con su correo."]} />
      <PageHeader icon={Settings} title="Ajustes"><Link href={`/${s.org}/${s.branch}/ajustes/pagos`} className="btn btn-ghost"><CreditCard size={16} /> Medios de pago</Link></PageHeader>
      <div className="mx-auto max-w-5xl space-y-4">
        <Section title="Marca" desc="Tu nombre, logo, colores, portada y mensaje de bienvenida."><BrandForm /></Section>
        <Operation s={data} />
        <div className="grid gap-4 lg:grid-cols-2"><NamedList resource="stations" title="Estaciones de cocina" /><NamedList resource="printers" title="Impresoras de comandas" extra /></div>
        <Team />
        <Pin hasPin={data.hasPin} />
      </div>
    </>
  );
}
