"use client";
import { useMemo, useState } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { money } from "@/lib/format";
import { Modal } from "./ui/primitives";

export type MenuOption = { id: string; name: string; priceDelta: number };
export type MenuProduct = {
  id: string; categoryId: string | null; name: string; description: string | null; price: number; compareAtPrice?: number | null;
  isAvailable: boolean; photoUrl: string | null; spicyLevel?: number; tags?: string[]; variants: MenuOption[]; modifiers: MenuOption[];
  videoUrl?: string | null; ingredients?: string[]; allergens?: string[];
  rating?: { avg: number; count: number; recent: { authorName: string | null; rating: number; comment: string; createdAt: string }[] } | null;
};
export type MenuCategory = { id: string; name: string };
export type CartLine = { key: string; productId: string; qty: number; variantId: string | null; modifierIds: string[]; notes: string };

export function lineUnit(p: MenuProduct, l: Pick<CartLine, "variantId" | "modifierIds">) {
  const v = p.variants.find((x) => x.id === l.variantId)?.priceDelta ?? 0;
  const m = l.modifierIds.reduce((a, id) => a + (p.modifiers.find((x) => x.id === id)?.priceDelta ?? 0), 0);
  return Number(p.price) + Number(v) + Number(m);
}

function OptionsDialog({ product, currency, onAdd, onClose }: { product: MenuProduct; currency: string; onAdd: (l: Omit<CartLine, "key" | "qty" | "notes">) => void; onClose: () => void }) {
  const [variantId, setVariant] = useState<string | null>(product.variants[0]?.id ?? null);
  const [mods, setMods] = useState<string[]>([]);
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={product.name}>
      <div className="space-y-4">
        {!!product.variants.length && (
          <fieldset>
            <legend className="label">Tamaño</legend>
            <div className="space-y-1.5">
              {product.variants.map((v) => (
                <label key={v.id} className="flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 shadow-[0_0_0_1px_var(--border)]">
                  <span className="flex items-center gap-2"><input type="radio" name="v" checked={variantId === v.id} onChange={() => setVariant(v.id)} /> {v.name}</span>
                  <span className="text-sm text-muted">{Number(v.priceDelta) ? `+${money(v.priceDelta, currency)}` : ""}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {!!product.modifiers.length && (
          <fieldset>
            <legend className="label">Extras</legend>
            <div className="space-y-1.5">
              {product.modifiers.map((m) => (
                <label key={m.id} className="flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 shadow-[0_0_0_1px_var(--border)]">
                  <span className="flex items-center gap-2"><input type="checkbox" checked={mods.includes(m.id)} onChange={(e) => setMods(e.target.checked ? [...mods, m.id] : mods.filter((x) => x !== m.id))} /> {m.name}</span>
                  <span className="text-sm text-muted">{Number(m.priceDelta) ? `+${money(m.priceDelta, currency)}` : ""}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <button className="btn btn-primary w-full" onClick={() => { onAdd({ productId: product.id, variantId, modifierIds: mods }); onClose(); }}>
          Agregar · {money(lineUnit(product, { variantId, modifierIds: mods }), currency)}
        </button>
      </div>
    </Modal>
  );
}

/** Selector de platos + carrito. Lo usan "Tomar pedido" y "Domicilios". El total final lo calcula el servidor. */
export function OrderBuilder({ categories, products, currency, submitLabel, disabled, busy, onSubmit, children }: {
  categories: MenuCategory[]; products: MenuProduct[]; currency: string; submitLabel: string; disabled?: boolean; busy?: boolean;
  onSubmit: (items: CartLine[]) => Promise<unknown>; children?: React.ReactNode;
}) {
  const [cat, setCat] = useState<string | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [picking, setPicking] = useState<MenuProduct | null>(null);
  const visible = products.filter((p) => !cat || p.categoryId === cat);
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const subtotal = cart.reduce((a, l) => a + lineUnit(byId.get(l.productId)!, l) * l.qty, 0);

  const add = (l: Omit<CartLine, "key" | "qty" | "notes">) => {
    const key = `${l.productId}|${l.variantId}|${[...l.modifierIds].sort().join(",")}`;
    setCart((c) => (c.some((x) => x.key === key) ? c.map((x) => (x.key === key ? { ...x, qty: x.qty + 1 } : x)) : [...c, { ...l, key, qty: 1, notes: "" }]));
  };
  const tap = (p: MenuProduct) => (p.variants.length || p.modifiers.length ? setPicking(p) : add({ productId: p.id, variantId: null, modifierIds: [] }));
  const setQty = (key: string, d: number) => setCart((c) => c.flatMap((x) => (x.key !== key ? [x] : x.qty + d <= 0 ? [] : [{ ...x, qty: x.qty + d }])));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      {picking && <OptionsDialog product={picking} currency={currency} onAdd={add} onClose={() => setPicking(null)} />}
      <div>
        <div className="mb-3 flex flex-wrap gap-2">
          <button className={`btn btn-sm pill ${cat === null ? "btn-primary" : "btn-ghost"}`} onClick={() => setCat(null)}>Todo</button>
          {categories.map((c) => <button key={c.id} className={`btn btn-sm pill ${cat === c.id ? "btn-primary" : "btn-ghost"}`} onClick={() => setCat(c.id)}>{c.name}</button>)}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((p) => (
            <button key={p.id} disabled={!p.isAvailable} onClick={() => tap(p)} className="card flex items-start gap-3 p-3 text-left transition hover:shadow-[0_0_0_2px_var(--brand-500)] disabled:opacity-40">
              {p.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.photoUrl} alt="" className="size-14 shrink-0 rounded-xl object-cover" />
              ) : <div className="grid size-14 shrink-0 place-items-center rounded-xl bg-soft text-lg">🍽️</div>}
              <span className="min-w-0">
                <span className="block font-medium leading-tight">{p.name}</span>
                <span className="mt-1 block text-sm font-semibold text-brand">{p.isAvailable ? money(p.price, currency) : "Agotado"}</span>
                {(p.variants.length > 0 || p.modifiers.length > 0) && <span className="text-xs text-muted">Con opciones</span>}
              </span>
            </button>
          ))}
        </div>
      </div>
      <aside className="card h-fit lg:sticky lg:top-24">
        {children}
        <p className="mb-2 font-semibold">Pedido</p>
        {!cart.length ? <p className="py-6 text-center text-sm text-muted">Toca un plato para agregarlo.</p> : (
          <ul className="space-y-3">
            {cart.map((l) => {
              const p = byId.get(l.productId)!;
              const v = p.variants.find((x) => x.id === l.variantId);
              const mods = l.modifierIds.map((id) => p.modifiers.find((m) => m.id === id)?.name).filter(Boolean);
              return (
                <li key={l.key} className="space-y-1.5">
                  <div className="flex items-start gap-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{p.name}{v ? ` (${v.name})` : ""}</p>
                      {!!mods.length && <p className="text-xs text-muted">{mods.join(", ")}</p>}
                    </div>
                    <button className="rounded-lg p-1 hover:bg-soft" onClick={() => setQty(l.key, -1)} aria-label="Quitar uno">{l.qty === 1 ? <Trash2 size={14} /> : <Minus size={14} />}</button>
                    <span className="w-5 text-center">{l.qty}</span>
                    <button className="rounded-lg p-1 hover:bg-soft" onClick={() => setQty(l.key, 1)} aria-label="Agregar uno"><Plus size={14} /></button>
                  </div>
                  <input className="input h-8 text-xs" placeholder="Nota para cocina" maxLength={200} value={l.notes} onChange={(e) => setCart((c) => c.map((x) => (x.key === l.key ? { ...x, notes: e.target.value } : x)))} />
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-4 flex justify-between border-t border-line pt-3 font-semibold"><span>Subtotal</span><span>{money(subtotal, currency)}</span></div>
        <p className="hint mt-1">Servicio y envío se suman al confirmar, según tus ajustes.</p>
        <button className="btn btn-primary mt-3 w-full" disabled={!cart.length || disabled || busy} onClick={async () => { try { await onSubmit(cart); setCart([]); } catch { /* el toast ya avisó */ } }}>{submitLabel}</button>
      </aside>
    </div>
  );
}

export const toOrderItems = (cart: CartLine[]) => cart.map(({ productId, qty, variantId, modifierIds, notes }) => ({ productId, qty, variantId, modifierIds, notes: notes || null }));
