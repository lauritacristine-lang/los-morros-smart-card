"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, BookOpen, Plus, Trash2 } from "lucide-react";
import { useAction, useApi, useShell } from "@/lib/client";
import { ALLERGEN, TAG } from "@/i18n/es";
import { Field, Loading, PageHeader, Switch } from "@/components/ui/primitives";
import { ImageUpload } from "@/components/ImageUpload";

type Opt = { name: string; priceDelta: number | string };
type Form = {
  name: string; description: string; price: string; compareAtPrice: string; categoryId: string; stationId: string; spicyLevel: number;
  isAvailable: boolean; photoUrl: string | null; allergens: string[]; tags: string[]; variants: Opt[]; modifiers: Opt[];
};
const blank: Form = { name: "", description: "", price: "", compareAtPrice: "", categoryId: "", stationId: "", spicyLevel: 0, isAvailable: true, photoUrl: null, allergens: [], tags: [], variants: [], modifiers: [] };

function Options({ title, hint, items, onChange }: { title: string; hint: string; items: Opt[]; onChange: (v: Opt[]) => void }) {
  return (
    <section className="card">
      <p className="font-semibold">{title}</p>
      <p className="sub mb-3">{hint}</p>
      <div className="space-y-2">
        {items.map((o, i) => (
          <div key={i} className="flex gap-2">
            <input className="input" placeholder="Nombre" value={o.name} onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} aria-label="Nombre de la opción" />
            <input className="input w-32" type="number" step="0.01" placeholder="+ precio" value={o.priceDelta} onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, priceDelta: e.target.value } : x)))} aria-label="Precio adicional" />
            <button type="button" className="btn btn-ghost" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Quitar opción"><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
      <button type="button" className="btn btn-secondary btn-sm mt-3" onClick={() => onChange([...items, { name: "", priceDelta: 0 }])}><Plus size={14} /> Agregar opción</button>
    </section>
  );
}

export default function ProductEditor() {
  const s = useShell();
  const router = useRouter();
  const { id } = useParams<{ id?: string }>();
  const isNew = !id || id === "nuevo";
  const { data: menu } = useApi<{ categories: { id: string; name: string }[] }>("menu");
  const { data: stations } = useApi<{ id: string; name: string }[]>("stations");
  const { data: settings } = useApi<{ currency: string }>("settings");
  const { data: product } = useApi<Form & { price: number; compareAtPrice: number | null; categoryId: string | null; stationId: string | null }>(isNew ? null : `products/${id}`);
  const [f, setF] = useState<Form>(blank);
  useEffect(() => {
    if (product) setF({ ...blank, ...product, description: product.description ?? "", price: String(product.price), compareAtPrice: product.compareAtPrice ? String(product.compareAtPrice) : "", categoryId: product.categoryId ?? "", stationId: product.stationId ?? "" });
    else if (isNew && menu?.categories[0] && !f.categoryId) setF((x) => ({ ...x, categoryId: menu.categories[0].id }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product, menu]);
  const back = `/${s.org}/${s.branch}/menu`;
  const payload = () => ({
    ...f, price: Number(f.price), compareAtPrice: f.compareAtPrice ? Number(f.compareAtPrice) : null, categoryId: f.categoryId || null, stationId: f.stationId || null,
    description: f.description || null, variants: f.variants.filter((v) => v.name.trim()).map((v) => ({ name: v.name, priceDelta: Number(v.priceDelta) || 0 })),
    modifiers: f.modifiers.filter((v) => v.name.trim()).map((v) => ({ name: v.name, priceDelta: Number(v.priceDelta) || 0 })),
  });
  const save = useAction(() => (isNew ? ["POST", "products", payload()] : ["PUT", `products/${id}`, payload()]), { success: "Plato guardado", onSuccess: () => router.push(back) });
  const del = useAction(() => ["DELETE", `products/${id}`], { success: "Plato eliminado", onSuccess: () => router.push(back) });
  if (!menu || (!isNew && !product)) return <Loading />;
  const toggle = (k: "allergens" | "tags", v: string) => setF({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] });

  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }} className="mx-auto max-w-3xl space-y-4">
      <Link href={back} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft size={14} /> Menú</Link>
      <PageHeader icon={BookOpen} title={isNew ? "Nuevo plato" : "Editar plato"} />
      <section className="card grid gap-4 sm:grid-cols-2">
        <Field label="Nombre" className="sm:col-span-2"><input className="input" required maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Descripción" className="sm:col-span-2"><textarea className="input" maxLength={600} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label={`Precio (${settings?.currency ?? "MXN"})`}><input className="input" required type="number" min={0} step="0.01" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
        <Field label="Precio antes (tachado, opcional)"><input className="input" type="number" min={0} step="0.01" value={f.compareAtPrice} onChange={(e) => setF({ ...f, compareAtPrice: e.target.value })} /></Field>
        <Field label="Categoría"><select className="input" value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}><option value="">Sin categoría</option>{menu.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Estación de cocina"><select className="input" value={f.stationId} onChange={(e) => setF({ ...f, stationId: e.target.value })}><option value="">Sin estación</option>{stations?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Picante"><select className="input" value={f.spicyLevel} onChange={(e) => setF({ ...f, spicyLevel: Number(e.target.value) })}><option value={0}>Sin picante</option><option value={1}>🌶 Suave</option><option value={2}>🌶🌶 Medio</option><option value={3}>🌶🌶🌶 Picante</option></select></Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><Switch checked={f.isAvailable} onChange={(v) => setF({ ...f, isAvailable: v })} label="Disponible" /> Disponible (desmarca si está agotado)</label>
        <div className="sm:col-span-2"><span className="label">Foto</span><ImageUpload value={f.photoUrl} onChange={(photoUrl) => setF({ ...f, photoUrl })} /></div>
      </section>
      <section className="card">
        <p className="mb-3 font-semibold">Alérgenos y etiquetas</p>
        <p className="label">Alérgenos</p>
        <div className="mb-4 flex flex-wrap gap-2">{Object.entries(ALLERGEN).map(([k, l]) => <button type="button" key={k} onClick={() => toggle("allergens", k)} className={`chip py-1 ${f.allergens.includes(k) ? "bg-brand text-white" : "bg-soft"}`}>{l}</button>)}</div>
        <p className="label">Etiquetas</p>
        <div className="flex flex-wrap gap-2">{Object.entries(TAG).map(([k, l]) => <button type="button" key={k} onClick={() => toggle("tags", k)} className={`chip py-1 ${f.tags.includes(k) ? "bg-brand text-white" : "bg-soft"}`}>{l}</button>)}</div>
      </section>
      <Options title="Tamaños / variantes" hint="El comensal elige una. El valor se suma al precio base." items={f.variants} onChange={(variants) => setF({ ...f, variants })} />
      <Options title="Modificadores" hint="El comensal puede marcar varios (ej. sin cebolla, extra queso)." items={f.modifiers} onChange={(modifiers) => setF({ ...f, modifiers })} />
      <div className="flex justify-between gap-2">
        {!isNew ? <button type="button" className="btn btn-ghost text-danger" onClick={() => confirm("¿Eliminar este plato?") && del.mutate(undefined)}><Trash2 size={14} /> Eliminar</button> : <span />}
        <div className="flex gap-2"><Link href={back} className="btn btn-ghost">Cancelar</Link><button className="btn btn-primary" disabled={save.isPending}>Guardar plato</button></div>
      </div>
    </form>
  );
}
