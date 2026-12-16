"use client";
import Link from "next/link";
import { useState } from "react";
import { Download, Eye, Pencil, Plus, Printer, QrCode, RefreshCw, Trash2, Wifi } from "lucide-react";
import { request, useAction, useApi, useApiBase, useShell } from "@/lib/client";
import { SHAPE } from "@/i18n/es";
import { Field, HowItWorks, Loading, PageHeader } from "@/components/ui/primitives";
import { qrDataUrl } from "@/components/Qr";

type Table = { id: string; number: number; seats: number; shape: string; zoneId: string | null; qrToken: string | null; scans: number | null };
type Zone = { id: string; name: string; wifiName: string | null; wifiPassword: string | null };

const blankTable = { number: "", seats: "4", zoneId: "", shape: "square" };

function TableRow({ t, zones }: { t: Table; zones: Zone[] }) {
  const base = useApiBase();
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({ number: String(t.number), seats: String(t.seats), zoneId: t.zoneId ?? "", shape: t.shape });
  const save = useAction(() => ["PATCH", `tables/${t.id}`, { number: Number(f.number), seats: Number(f.seats), zoneId: f.zoneId || null, shape: f.shape }], { success: "Mesa guardada", onSuccess: () => setEditing(false) });
  const del = useAction(() => ["DELETE", `tables/${t.id}`], { success: "Mesa eliminada" });
  const regen = useAction(() => ["POST", `tables/${t.id}/qr`], { success: "QR nuevo generado. Imprime y reemplaza el anterior." });
  const url = typeof window !== "undefined" && t.qrToken ? `${window.location.origin}/m/${t.qrToken}` : "";
  const download = async () => {
    const a = document.createElement("a");
    a.href = await qrDataUrl(url, 800);
    a.download = `mesa-${t.number}-qr.png`;
    a.click();
    request(`${base}/tables/qr-downloaded`, "POST", {}).catch(() => {});
  };
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-medium">Mesa {t.number}</p>
          <p className="text-xs text-muted">{t.seats} sillas · {SHAPE[t.shape]} · {t.scans ?? 0} escaneos</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-secondary btn-sm" onClick={download} disabled={!url}><Download size={14} /> Descargar QR</button>
          {url && <a className="btn btn-secondary btn-sm" href={url} target="_blank" rel="noreferrer"><Eye size={14} /> Ver</a>}
          <button className="btn btn-secondary btn-sm" onClick={() => setEditing(!editing)}><Pencil size={14} /> Editar mesa</button>
        </div>
      </div>
      {editing && (
        <form className="mt-3 grid gap-3 rounded-2xl bg-soft/60 p-3 sm:grid-cols-5" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
          <Field label="Número"><input className="input" type="number" min={1} value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} /></Field>
          <Field label="Sillas"><input className="input" type="number" min={1} max={16} value={f.seats} onChange={(e) => setF({ ...f, seats: e.target.value })} /></Field>
          <Field label="Zona"><select className="input" value={f.zoneId} onChange={(e) => setF({ ...f, zoneId: e.target.value })}><option value="">Sin zona</option>{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select></Field>
          <Field label="Forma"><select className="input" value={f.shape} onChange={(e) => setF({ ...f, shape: e.target.value })}>{Object.entries(SHAPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <div className="flex items-end gap-2">
            <button className="btn btn-primary flex-1" disabled={save.isPending}>Guardar</button>
            <button type="button" className="btn btn-ghost" title="QR nuevo" aria-label="Generar QR nuevo" onClick={() => confirm("El QR actual dejará de funcionar. ¿Generar uno nuevo?") && regen.mutate(undefined)}><RefreshCw size={14} /></button>
            <button type="button" className="btn btn-ghost text-danger" aria-label="Eliminar mesa" onClick={() => confirm(`¿Eliminar la mesa ${t.number}?`) && del.mutate(undefined)}><Trash2 size={14} /></button>
          </div>
        </form>
      )}
    </li>
  );
}

function ZoneBlock({ zone, tables, zones }: { zone: Zone | null; tables: Table[]; zones: Zone[] }) {
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({ name: zone?.name ?? "", wifiName: zone?.wifiName ?? "", wifiPassword: zone?.wifiPassword ?? "" });
  const save = useAction(() => ["PATCH", `zones/${zone!.id}`, f], { success: "Zona guardada", onSuccess: () => setEditing(false) });
  const del = useAction(() => ["DELETE", `zones/${zone!.id}`], { success: "Zona eliminada" });
  if (!zone && !tables.length) return null;
  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold">{zone?.name ?? "Sin zona"}</p>
          <p className="text-xs text-muted">{tables.length} mesas {zone?.wifiName ? <span className="inline-flex items-center gap-1">· <Wifi size={12} /> {zone.wifiName}</span> : null}</p>
        </div>
        {zone && <button className="btn btn-ghost btn-sm" onClick={() => setEditing(!editing)}>Editar zona y WiFi</button>}
      </div>
      {editing && zone && (
        <form className="mt-3 grid gap-3 rounded-2xl bg-soft/60 p-3 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
          <Field label="Nombre"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Red WiFi"><input className="input" value={f.wifiName} onChange={(e) => setF({ ...f, wifiName: e.target.value })} /></Field>
          <Field label="Clave"><input className="input" value={f.wifiPassword} onChange={(e) => setF({ ...f, wifiPassword: e.target.value })} /></Field>
          <div className="flex items-end gap-2">
            <button className="btn btn-primary flex-1">Guardar</button>
            <button type="button" className="btn btn-ghost text-danger" aria-label="Eliminar zona" onClick={() => confirm("¿Eliminar la zona? Sus mesas quedan sin zona.") && del.mutate(undefined)}><Trash2 size={14} /></button>
          </div>
        </form>
      )}
      <ul className="mt-2 divide-y divide-line">{tables.map((t) => <TableRow key={t.id} t={t} zones={zones} />)}</ul>
    </section>
  );
}

export default function Mesas() {
  const s = useShell();
  const { data: tables } = useApi<Table[]>("tables");
  const { data: zones } = useApi<Zone[]>("zones");
  const [t, setT] = useState(blankTable);
  const [z, setZ] = useState({ name: "", wifiName: "", wifiPassword: "" });
  const addTable = useAction(() => ["POST", "tables", { number: Number(t.number), seats: Number(t.seats), zoneId: t.zoneId || null, shape: t.shape }], { success: "Mesa agregada", onSuccess: () => setT({ ...blankTable, zoneId: t.zoneId }) });
  const addZone = useAction(() => ["POST", "zones", z], { success: "Zona agregada", onSuccess: () => setZ({ name: "", wifiName: "", wifiPassword: "" }) });
  if (!tables || !zones) return <Loading />;
  const next = tables.length ? Math.max(...tables.map((x) => x.number)) + 1 : 1;

  return (
    <>
      <HowItWorks id="mesas" title="Mesas y QR" intro="Tus mesas, sus zonas, el WiFi y el código QR de cada una." steps={["Revisa que estén todas tus mesas.", "Descarga los QR e imprímelos.", "Pon cada QR en su mesa: tus clientes lo escanean y piden."]} />
      <PageHeader icon={QrCode} title="Mesas y QR" subtitle="Cada mesa tiene su QR. Imprímelo y pégalo en la mesa: al escanearlo el comensal ve el menú y puede pedir.">
        <Link href={`/${s.org}/${s.branch}/mesas/imprimir`} className="btn btn-primary"><Printer size={16} /> Descargar todos los QR</Link>
      </PageHeader>
      <div className="mb-6 grid gap-4 xl:grid-cols-2">
        <form className="card" onSubmit={(e) => { e.preventDefault(); addTable.mutate(undefined); }}>
          <p className="mb-3 font-semibold">Nueva mesa</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Número de mesa"><input className="input" type="number" min={1} placeholder={`Ej: ${next}`} value={t.number} onChange={(e) => setT({ ...t, number: e.target.value })} required /></Field>
            <Field label="Número de sillas (1 a 16)"><input className="input" type="number" min={1} max={16} value={t.seats} onChange={(e) => setT({ ...t, seats: e.target.value })} required /></Field>
            <Field label="Zona"><select className="input" value={t.zoneId} onChange={(e) => setT({ ...t, zoneId: e.target.value })}><option value="">Sin zona</option>{zones.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
            <Field label="Forma (en el mapa del salón)"><select className="input" value={t.shape} onChange={(e) => setT({ ...t, shape: e.target.value })}>{Object.entries(SHAPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          </div>
          <button className="btn btn-primary mt-4 w-full" disabled={addTable.isPending}><Plus size={16} /> Agregar mesa</button>
        </form>
        <form className="card" onSubmit={(e) => { e.preventDefault(); addZone.mutate(undefined); }}>
          <p className="font-semibold">Nueva zona</p>
          <p className="sub mb-3">Salón, terraza, segundo piso… Cada zona puede tener su WiFi.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Nombre"><input className="input" value={z.name} onChange={(e) => setZ({ ...z, name: e.target.value })} required /></Field>
            <Field label="Red WiFi"><input className="input" value={z.wifiName} onChange={(e) => setZ({ ...z, wifiName: e.target.value })} /></Field>
            <Field label="Clave WiFi"><input className="input" value={z.wifiPassword} onChange={(e) => setZ({ ...z, wifiPassword: e.target.value })} /></Field>
          </div>
          <button className="btn btn-primary mt-4 w-full" disabled={addZone.isPending}><Plus size={16} /> Agregar zona</button>
        </form>
      </div>
      <div className="space-y-4">
        {zones.map((zone) => <ZoneBlock key={zone.id} zone={zone} zones={zones} tables={tables.filter((x) => x.zoneId === zone.id)} />)}
        <ZoneBlock zone={null} zones={zones} tables={tables.filter((x) => !x.zoneId)} />
      </div>
    </>
  );
}
