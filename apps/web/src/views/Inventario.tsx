"use client";
import { useEffect, useState } from "react";
import { Boxes, Plus, Trash2 } from "lucide-react";
import { useAction, useApi } from "@/lib/client";
import { fmtDate, money } from "@/lib/format";
import { Empty, Field, HowItWorks, Loading, PageHeader } from "@/components/ui/primitives";

type Ing = { id: string; name: string; unit: string; stock: number; parLevel: number; unitCost: number; supplierId: string | null };
type Sup = { id: string; name: string; email: string | null; phone: string | null };
type PO = { id: string; status: string; supplier: string | null; createdAt: string; receivedAt: string | null; items: { id: string; name: string; unit: string; qty: number; unitCost: number }[] };
type Prod = { id: string; name: string };

function IngRow({ i, sups, cur }: { i: Ing; sups: Sup[]; cur: string }) {
  const [f, setF] = useState({ ...i, supplierId: i.supplierId ?? "" });
  const dirty = JSON.stringify(f) !== JSON.stringify({ ...i, supplierId: i.supplierId ?? "" });
  const save = useAction(() => ["PATCH", `ingredients/${i.id}`, { ...f, stock: Number(f.stock), parLevel: Number(f.parLevel), unitCost: Number(f.unitCost), supplierId: f.supplierId || null }], { success: "Insumo guardado" });
  const del = useAction(() => ["DELETE", `ingredients/${i.id}`], { success: "Insumo eliminado" });
  const low = Number(i.stock) < Number(i.parLevel);
  return (
    <tr className="border-t border-line">
      <td className="py-1.5 pr-2"><input className="input h-9" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-label="Insumo" /></td>
      <td className="pr-2"><input className="input h-9 w-20" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} aria-label="Unidad" /></td>
      <td className="pr-2"><input className={`input h-9 w-24 ${low ? "border-danger text-danger" : ""}`} type="number" step="any" value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value as unknown as number })} aria-label="Stock" /></td>
      <td className="pr-2"><input className="input h-9 w-24" type="number" step="any" value={f.parLevel} onChange={(e) => setF({ ...f, parLevel: e.target.value as unknown as number })} aria-label="Mínimo" /></td>
      <td className="pr-2"><input className="input h-9 w-24" type="number" step="0.01" value={f.unitCost} onChange={(e) => setF({ ...f, unitCost: e.target.value as unknown as number })} aria-label="Costo unitario" title={money(f.unitCost, cur)} /></td>
      <td className="pr-2"><select className="input h-9" value={f.supplierId} onChange={(e) => setF({ ...f, supplierId: e.target.value })} aria-label="Proveedor"><option value="">Sin proveedor</option>{sups.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></td>
      <td className="whitespace-nowrap">
        <button className="btn btn-primary btn-sm" disabled={!dirty || save.isPending} onClick={() => save.mutate(undefined)}>Guardar</button>{" "}
        <button className="btn btn-ghost btn-sm" aria-label="Eliminar insumo" onClick={() => confirm(`¿Eliminar ${i.name}?`) && del.mutate(undefined)}><Trash2 size={14} /></button>
      </td>
    </tr>
  );
}

function Recipes({ products, ings }: { products: Prod[]; ings: Ing[] }) {
  const [pid, setPid] = useState(products[0]?.id ?? "");
  const { data } = useApi<{ ingredientId: string; qty: number }[]>(pid ? `recipes/${pid}` : null);
  const [rows, setRows] = useState<{ ingredientId: string; qty: string }[]>([]);
  useEffect(() => setRows((data ?? []).map((r) => ({ ingredientId: r.ingredientId, qty: String(r.qty) }))), [data]);
  const save = useAction(() => ["PUT", `recipes/${pid}`, { items: rows.filter((r) => r.ingredientId && Number(r.qty) > 0).map((r) => ({ ingredientId: r.ingredientId, qty: Number(r.qty) })) }], { success: "Receta guardada" });
  if (!products.length) return <Empty>Primero agrega platos al menú.</Empty>;
  return (
    <div className="space-y-3">
      <select className="input" value={pid} onChange={(e) => setPid(e.target.value)} aria-label="Plato">{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      {rows.map((r, i) => (
        <div key={i} className="flex gap-2">
          <select className="input" value={r.ingredientId} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, ingredientId: e.target.value } : x)))} aria-label="Insumo"><option value="">Insumo…</option>{ings.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.unit})</option>)}</select>
          <input className="input w-28" type="number" step="any" placeholder="0.3" value={r.qty} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} aria-label="Cantidad" />
          <button className="btn btn-ghost" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Quitar"><Trash2 size={14} /></button>
        </div>
      ))}
      <div className="flex gap-2">
        <button className="btn btn-secondary btn-sm" onClick={() => setRows([...rows, { ingredientId: "", qty: "" }])}><Plus size={14} /> Insumo</button>
        <button className="btn btn-primary btn-sm" disabled={save.isPending} onClick={() => save.mutate(undefined)}>Guardar</button>
      </div>
    </div>
  );
}

function NewPO({ ings, sups, low }: { ings: Ing[]; sups: Sup[]; low: Ing[] }) {
  const [supplierId, setSup] = useState("");
  const [rows, setRows] = useState<{ ingredientId: string; qty: string; unitCost: string }[]>([]);
  useEffect(() => setRows(low.map((i) => ({ ingredientId: i.id, qty: String(Math.max(Number(i.parLevel) * 2 - Number(i.stock), 1)), unitCost: String(i.unitCost) }))), [low]);
  const create = useAction(() => ["POST", "purchase-orders", { supplierId: supplierId || null, items: rows.filter((r) => r.ingredientId && Number(r.qty) > 0).map((r) => ({ ingredientId: r.ingredientId, qty: Number(r.qty), unitCost: Number(r.unitCost) || 0 })) }], { success: "Orden de compra creada", onSuccess: () => setRows([]) });
  if (!ings.length) return <Empty>Agrega insumos para armar una orden.</Empty>;
  return (
    <div className="space-y-3">
      <select className="input" value={supplierId} onChange={(e) => setSup(e.target.value)} aria-label="Proveedor"><option value="">Sin proveedor</option>{sups.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      {rows.map((r, i) => (
        <div key={i} className="flex gap-2">
          <select className="input" value={r.ingredientId} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, ingredientId: e.target.value } : x)))} aria-label="Insumo">{ings.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
          <input className="input w-24" type="number" step="any" value={r.qty} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} aria-label="Cantidad" />
          <input className="input w-24" type="number" step="0.01" value={r.unitCost} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, unitCost: e.target.value } : x)))} aria-label="Costo" />
          <button className="btn btn-ghost" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Quitar"><Trash2 size={14} /></button>
        </div>
      ))}
      <div className="flex gap-2">
        <button className="btn btn-secondary btn-sm" onClick={() => setRows([...rows, { ingredientId: ings[0].id, qty: "1", unitCost: String(ings[0].unitCost) }])}><Plus size={14} /> Insumo</button>
        <button className="btn btn-primary btn-sm" disabled={!rows.length || create.isPending} onClick={() => create.mutate(undefined)}>Crear orden</button>
      </div>
    </div>
  );
}

export default function Inventario() {
  const { data: ings } = useApi<Ing[]>("ingredients");
  const { data: sups } = useApi<Sup[]>("suppliers");
  const { data: low } = useApi<Ing[]>("ingredients-low");
  const { data: pos } = useApi<PO[]>("purchase-orders");
  const { data: menu } = useApi<{ products: Prod[] }>("menu");
  const { data: settings } = useApi<{ currency: string }>("settings");
  const [n, setN] = useState({ name: "", unit: "kg", stock: "0", parLevel: "0", unitCost: "0", supplierId: "" });
  const [s, setS] = useState({ name: "", email: "", phone: "" });
  const addIng = useAction(() => ["POST", "ingredients", { ...n, stock: Number(n.stock), parLevel: Number(n.parLevel), unitCost: Number(n.unitCost), supplierId: n.supplierId || null }], { success: "Insumo agregado", onSuccess: () => setN({ ...n, name: "", stock: "0", parLevel: "0", unitCost: "0" }) });
  const addSup = useAction(() => ["POST", "suppliers", s], { success: "Proveedor agregado", onSuccess: () => setS({ name: "", email: "", phone: "" }) });
  const delSup = useAction<string>((id) => ["DELETE", `suppliers/${id}`], { success: "Proveedor eliminado" });
  const receive = useAction<string>((id) => ["POST", `purchase-orders/${id}/receive`], { success: "Orden recibida: se sumó al stock" });
  const cancel = useAction<string>((id) => ["POST", `purchase-orders/${id}/cancel`]);
  if (!ings || !sups || !pos || !menu || !low) return <Loading />;
  const cur = settings?.currency ?? "MXN";

  return (
    <>
      <HowItWorks id="inventario" title="Inventario" intro="Lo que tienes en bodega y lo que gasta cada plato." steps={["Registra tus insumos, cuánto tienes y su proveedor.", "Arma la receta de cada plato para saber cuánto gasta.", "Ponle un mínimo a cada insumo y ves cuáles se están acabando."]} />
      <PageHeader icon={Boxes} title="Inventario" subtitle="Tus insumos, recetas y proveedores. Marca como recibida una orden de compra para sumarla al stock." />
      <section className="card mb-4">
        <p className="mb-3 font-semibold">Insumos {low.length > 0 && <span className="chip ml-1 bg-rose-50 text-danger">{low.length} bajo el mínimo</span>}</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted"><th className="pb-2">Insumo</th><th>Unidad</th><th>Stock</th><th>Mínimo</th><th>Costo unit.</th><th>Proveedor</th><th /></tr></thead>
            <tbody>
              {ings.map((i) => <IngRow key={i.id} i={i} sups={sups} cur={cur} />)}
              <tr className="border-t border-line">
                <td className="py-1.5 pr-2"><input className="input h-9" placeholder="Nuevo insumo (ej. Aguacate)" value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} aria-label="Nuevo insumo" /></td>
                <td className="pr-2"><input className="input h-9 w-20" value={n.unit} onChange={(e) => setN({ ...n, unit: e.target.value })} aria-label="Unidad" /></td>
                <td className="pr-2"><input className="input h-9 w-24" type="number" step="any" value={n.stock} onChange={(e) => setN({ ...n, stock: e.target.value })} aria-label="Stock" /></td>
                <td className="pr-2"><input className="input h-9 w-24" type="number" step="any" value={n.parLevel} onChange={(e) => setN({ ...n, parLevel: e.target.value })} aria-label="Mínimo" /></td>
                <td className="pr-2"><input className="input h-9 w-24" type="number" step="0.01" value={n.unitCost} onChange={(e) => setN({ ...n, unitCost: e.target.value })} aria-label="Costo" /></td>
                <td className="pr-2"><select className="input h-9" value={n.supplierId} onChange={(e) => setN({ ...n, supplierId: e.target.value })} aria-label="Proveedor"><option value="">Sin proveedor</option>{sups.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></td>
                <td><button className="btn btn-primary btn-sm" disabled={!n.name.trim() || addIng.isPending} onClick={() => addIng.mutate(undefined)}>Agregar</button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <div className="mb-4 grid gap-4 xl:grid-cols-2">
        <section className="card"><p className="font-semibold">Recetas</p><p className="sub mb-3">Cuánto de cada insumo lleva un plato. Se descuenta al pedir.</p><Recipes products={menu.products} ings={ings} /></section>
        <section className="card">
          <p className="mb-3 font-semibold">Proveedores</p>
          <form className="mb-3 grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); addSup.mutate(undefined); }}>
            <input className="input" placeholder="Nombre" required value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} />
            <input className="input" type="email" placeholder="Correo (recibe los pedidos)" value={s.email} onChange={(e) => setS({ ...s, email: e.target.value })} />
            <input className="input" placeholder="Teléfono" value={s.phone} onChange={(e) => setS({ ...s, phone: e.target.value })} />
            <button className="btn btn-primary">Agregar</button>
          </form>
          <ul className="divide-y divide-line text-sm">{sups.map((x) => <li key={x.id} className="flex items-center justify-between py-2"><span><b>{x.name}</b> <span className="text-muted">{[x.email, x.phone].filter(Boolean).join(" · ")}</span></span><button className="btn btn-ghost btn-sm" aria-label="Eliminar proveedor" onClick={() => confirm(`¿Eliminar ${x.name}?`) && delSup.mutate(x.id)}><Trash2 size={14} /></button></li>)}</ul>
        </section>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="card"><p className="font-semibold">Nueva orden de compra</p><p className="sub mb-3">Los insumos bajo el mínimo ya vienen sugeridos.</p><NewPO ings={ings} sups={sups} low={low} /></section>
        <section className="card">
          <p className="font-semibold">Órdenes de compra</p>
          <p className="sub mb-3">Las que llegan se marcan como recibidas y suman al stock.</p>
          {!pos.length ? <Empty>Sin órdenes todavía.</Empty> : (
            <ul className="divide-y divide-line text-sm">{pos.map((p) => (
              <li key={p.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span><b>{p.supplier ?? "Sin proveedor"}</b> <span className="text-muted">· {fmtDate(p.createdAt)} · {p.status === "pending" ? "Pendiente" : p.status === "received" ? "Recibida" : "Cancelada"}</span></span>
                  {p.status === "pending" && <span className="flex gap-2"><button className="btn btn-primary btn-sm" onClick={() => receive.mutate(p.id)}>Marcar recibida</button><button className="btn btn-ghost btn-sm" onClick={() => cancel.mutate(p.id)}>Cancelar</button></span>}
                </div>
                <p className="text-muted">{p.items.map((i) => `${i.qty} ${i.unit} ${i.name}`).join(" · ")} · {money(p.items.reduce((a, i) => a + i.qty * i.unitCost, 0), cur)}</p>
              </li>
            ))}</ul>
          )}
        </section>
      </div>
    </>
  );
}
