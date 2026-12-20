"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowDown, ArrowUp, BookOpen, Plus, Sparkles, Trash2 } from "lucide-react";
import { request, useAction, useApi, useApiBase, useShell } from "@/lib/client";
import { money } from "@/lib/format";
import { Empty, Field, HowItWorks, Loading, Modal, PageHeader, Spinner, Switch } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { useQueryClient } from "@tanstack/react-query";

type Category = { id: string; name: string; description: string | null; active: boolean; availableFrom: string | null; availableTo: string | null };
type Product = { id: string; categoryId: string | null; name: string; price: number; basePrice?: number; branchPrice?: number | null; isAvailable: boolean; photoUrl: string | null };
type Shared = { enabled: boolean; isCatalog: boolean; catalogName: string | null };

function BranchPrice({ p }: { p: Product }) {
  const [v, setV] = useState(p.branchPrice == null ? "" : String(p.branchPrice));
  const save = useAction(() => ["POST", `products/${p.id}/branch-price`, { price: v === "" ? null : Number(v) }], { success: "Precio de la sucursal guardado" });
  return (
    <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
      <input className="input h-8 w-24" type="number" min={0} step="0.01" placeholder={String(p.basePrice ?? p.price)} value={v} onChange={(e) => setV(e.target.value)} aria-label={`Precio en esta sucursal de ${p.name}`} />
      <button className="btn btn-ghost btn-sm" disabled={save.isPending}>OK</button>
    </form>
  );
}

function CategoryBlock({ c, products, first, last, cur, shared }: { c: Category | null; products: Product[]; first: boolean; last: boolean; cur: string; shared?: Shared }) {
  const s = useShell();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ name: c?.name ?? "", description: c?.description ?? "", active: c?.active ?? true, availableFrom: c?.availableFrom?.slice(0, 5) ?? "", availableTo: c?.availableTo?.slice(0, 5) ?? "" });
  const move = useAction<"up" | "down">((dir) => ["POST", `categories/${c!.id}/move`, { dir }]);
  const save = useAction(() => ["PATCH", `categories/${c!.id}`, { ...f, availableFrom: f.availableFrom || null, availableTo: f.availableTo || null }], { success: "Categoría guardada", onSuccess: () => setEdit(false) });
  const del = useAction(() => ["DELETE", `categories/${c!.id}`], { success: "Categoría eliminada" });
  const avail = useAction<{ id: string; isAvailable: boolean }>((v) => ["POST", `products/${v.id}/availability`, { isAvailable: v.isAvailable }]);
  if (!c && !products.length) return null;
  return (
    <section className="card">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-semibold">{c?.name ?? "Sin categoría"} {c && !c.active && <span className="chip ml-1 bg-soft text-muted">Oculta</span>}</p>
          {c?.availableFrom && c.availableTo && <p className="text-xs text-muted">Disponible {c.availableFrom.slice(0, 5)}–{c.availableTo.slice(0, 5)}</p>}
        </div>
        {c && (!shared?.enabled || shared.isCatalog) && (
          <div className="flex gap-1">
            <button className="rounded-lg p-1.5 hover:bg-soft disabled:opacity-30" disabled={first} onClick={() => move.mutate("up")} aria-label="Subir categoría"><ArrowUp size={16} /></button>
            <button className="rounded-lg p-1.5 hover:bg-soft disabled:opacity-30" disabled={last} onClick={() => move.mutate("down")} aria-label="Bajar categoría"><ArrowDown size={16} /></button>
          </div>
        )}
      </div>
      {c && (!shared?.enabled || shared.isCatalog) && <button className="mt-1 text-sm text-muted hover:text-ink" onClick={() => setEdit(!edit)}>▸ Editar categoría</button>}
      {edit && c && (
        <form className="mt-3 grid gap-3 rounded-2xl bg-soft/60 p-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
          <Field label="Nombre"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
          <Field label="Descripción (opcional)"><input className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <Field label="Disponible desde" hint="Vacío = todo el día"><input className="input" type="time" value={f.availableFrom} onChange={(e) => setF({ ...f, availableFrom: e.target.value })} /></Field>
          <Field label="Hasta"><input className="input" type="time" value={f.availableTo} onChange={(e) => setF({ ...f, availableTo: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm"><Switch checked={f.active} onChange={(v) => setF({ ...f, active: v })} label="Activa" /> Activa (visible en la carta)</label>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-ghost text-danger" onClick={() => confirm("¿Eliminar la categoría? Sus platos quedan sin categoría.") && del.mutate(undefined)}><Trash2 size={14} /></button>
            <button className="btn btn-primary">Guardar</button>
          </div>
        </form>
      )}
      <ul className="mt-3 divide-y divide-line">
        {products.map((p) => (
          <li key={p.id} className="flex items-center gap-3 py-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {p.photoUrl ? <img src={p.photoUrl} alt="" className="size-11 rounded-xl object-cover" /> : <div className="grid size-11 place-items-center rounded-xl bg-soft">🍽️</div>}
            <Link href={`/${s.org}/${s.branch}/menu/${p.id}`} className="min-w-0 flex-1 hover:underline">
              <p className="truncate font-medium">{p.name}</p>
              <p className="text-sm text-muted">{money(p.price, cur)}{shared?.enabled && p.branchPrice != null && <span className="ml-1 text-xs">(base {money(p.basePrice ?? p.price, cur)})</span>}</p>
            </Link>
            {shared?.enabled && <BranchPrice p={p} />}
            <label className="flex items-center gap-2 text-sm"><span className={p.isAvailable ? "" : "text-muted"}>{p.isAvailable ? "Disponible" : "Agotado"}</span><Switch checked={p.isAvailable} onChange={(v) => avail.mutate({ id: p.id, isAvailable: v })} label={`Disponibilidad de ${p.name}`} /></label>
          </li>
        ))}
        {!products.length && <li className="py-3 text-sm text-muted">Sin platos en esta categoría.</li>}
      </ul>
    </section>
  );
}

type Draft = { category: string; name: string; description: string | null; price: number };

function ImportAi({ open, onClose }: { open: boolean; onClose: () => void }) {
  const base = useApiBase();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<Draft[] | null>(null);
  const [provider, setProvider] = useState("");
  const read = async (f: File) => {
    if (f.size > 5 * 1024 * 1024) return toast("La imagen pesa más de 5 MB", "error");
    setBusy(true);
    try {
      const b64 = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(f); });
      const out = await request<{ items: Draft[]; usage: { provider: string } }>(`${base}/menu/import`, "POST", { imageBase64: b64, mediaType: f.type });
      setItems(out.items); setProvider(out.usage.provider);
      if (!out.items.length) toast("No encontramos platos en la imagen", "info");
    } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); } finally { setBusy(false); }
  };
  const commit = async () => {
    setBusy(true);
    try {
      const r = await request<{ created: number }>(`${base}/menu/import`, "POST", { commit: true, items: items!.filter((i) => i.name) });
      toast(`${r.created} platos agregados`, "success");
      qc.invalidateQueries({ queryKey: [base] });
      setItems(null); onClose();
    } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onOpenChange={(o) => { if (!o) { setItems(null); onClose(); } }} title="Importar menú con IA" wide>
      {!items ? (
        <div className="space-y-3">
          <p className="sub">Sube una foto clara de tu carta. Revisarás los platos antes de guardarlos.</p>
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-line-strong p-8 text-sm text-muted hover:bg-soft">
            {busy ? <><Spinner /> Leyendo la carta…</> : <><Sparkles size={22} /> Elegir foto (JPG, PNG o WebP · máx. 5 MB)</>}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={busy} onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />
          </label>
        </div>
      ) : (
        <div className="space-y-3">
          {provider === "sandbox" && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">Modo sandbox: no hay proveedor de IA configurado, estos platos son de ejemplo.</p>}
          <div className="max-h-[50vh] space-y-2 overflow-y-auto">
            {items.map((it, i) => (
              <div key={i} className="grid grid-cols-[1fr_1.4fr_90px_auto] gap-2">
                <input className="input h-9" value={it.category} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, category: e.target.value } : x)))} aria-label="Categoría" />
                <input className="input h-9" value={it.name} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} aria-label="Plato" />
                <input className="input h-9" type="number" value={it.price} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, price: Number(e.target.value) } : x)))} aria-label="Precio" />
                <button className="rounded-lg p-2 hover:bg-soft" onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label="Quitar"><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button className="btn btn-ghost" onClick={() => setItems(null)}>Otra foto</button>
            <button className="btn btn-primary" disabled={busy || !items.length} onClick={commit}>{busy && <Spinner />} Agregar {items.length} platos</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function Menu() {
  const s = useShell();
  const { data } = useApi<{ categories: Category[]; products: Product[]; shared: Shared }>("menu");
  const { data: settings } = useApi<{ currency: string }>("settings");
  const [name, setName] = useState("");
  const [ai, setAi] = useState(false);
  const add = useAction(() => ["POST", "categories", { name }], { success: "Categoría agregada", onSuccess: () => setName("") });
  if (!data) return <Loading />;
  const cur = settings?.currency ?? "MXN";
  const editable = !data.shared?.enabled || data.shared.isCatalog;
  return (
    <>
      <HowItWorks id="menu" title="Tu carta" intro="Lo que guardes aquí lo ven tus clientes al instante al escanear el QR." steps={["Agrega platos a mano o súbelos desde una foto con IA.", "Ponle foto, precio y tamaños a cada plato.", "Si algo se acaba, márcalo agotado y deja de salir."]} />
      <PageHeader icon={BookOpen} title="Menú" subtitle="Categorías, platos, variantes y extras. Lo que guardes aquí lo ve el comensal al instante.">
        {editable && <button className="btn btn-ghost" onClick={() => setAi(true)}><Sparkles size={16} /> Importar con IA</button>}
        {editable && <Link href={`/${s.org}/${s.branch}/menu/nuevo`} className="btn btn-primary"><Plus size={16} /> Nuevo plato</Link>}
      </PageHeader>
      <ImportAi open={ai} onClose={() => setAi(false)} />
      {data.shared?.enabled && (
        <p className="mb-4 rounded-xl bg-brand-50 px-3 py-2 text-sm">
          {data.shared.isCatalog
            ? "Carta compartida: lo que cambies aquí aplica a todas las sucursales. Precio propio y agotados se ajustan en cada sucursal."
            : `Carta compartida: los platos se editan en ${data.shared.catalogName}. Aquí pones el precio de esta sucursal (vacío = precio base) y marcas agotados.`}
        </p>
      )}
      {editable && <form className="mb-6 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) add.mutate(undefined); }}>
        <input className="input" placeholder="Nueva categoría (ej. Entradas)" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        <button className="btn btn-primary" disabled={add.isPending || !name.trim()}><Plus size={16} /> Agregar categoría</button>
      </form>}
      {!data.categories.length && !data.products.length ? <Empty>Tu carta está vacía. Agrega una categoría y tu primer plato.</Empty> : (
        <div className="space-y-4">
          {data.categories.map((c, i) => <CategoryBlock key={c.id} c={c} cur={cur} shared={data.shared} first={i === 0} last={i === data.categories.length - 1} products={data.products.filter((p) => p.categoryId === c.id)} />)}
          <CategoryBlock c={null} cur={cur} shared={data.shared} first last products={data.products.filter((p) => !p.categoryId)} />
        </div>
      )}
    </>
  );
}
