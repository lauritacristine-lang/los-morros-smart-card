"use client";
import { useState } from "react";
import { ArrowLeft, Beer, Plus, Store } from "lucide-react";
import { useAction, useApi } from "@/lib/client";
import { ORDER_STATUS, PAY_METHOD } from "@/i18n/es";
import { money, minutesSince } from "@/lib/format";
import { Empty, HowItWorks, Loading, PageHeader, Tabs } from "@/components/ui/primitives";
import { OrderBuilder, toOrderItems, type CartLine, type MenuCategory, type MenuProduct } from "@/components/OrderBuilder";

type Tab = {
  id: string; name: string; createdAt: string; total: number; due: number;
  orders: { id: string; number: number; status: string; payStatus: string; total: number }[];
};
type Settings = { currency: string; counterEnabled: boolean; tabsEnabled: boolean };
type Menu = { categories: MenuCategory[]; products: MenuProduct[] };

function MethodSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select className="input h-10" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Método de pago">
      {Object.entries(PAY_METHOD).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </select>
  );
}

function QuickSale({ menu, cur }: { menu: Menu; cur: string }) {
  const [name, setName] = useState("");
  const [method, setMethod] = useState("cash");
  const [last, setLast] = useState<number | null>(null);
  const sale = useAction<CartLine[], { number: number }>((items) => ["POST", "counter/sale", { items: toOrderItems(items), customerName: name || null, method, idempotencyKey: crypto.randomUUID() }], {
    onSuccess: (r) => { setLast(r.number); setName(""); },
  });
  return (
    <>
      {last != null && (
        <div className="mb-4 flex items-center justify-between rounded-2xl bg-brand-50 px-4 py-3">
          <p className="text-sm">Cobrado y enviado a cocina. Entrega el número al cliente:</p>
          <p className="text-3xl font-bold text-brand">#{last}</p>
        </div>
      )}
      <OrderBuilder categories={menu.categories} products={menu.products} currency={cur} submitLabel="Cobrar y enviar a cocina" busy={sale.isPending} onSubmit={(items) => sale.mutateAsync(items)}>
        <div className="mb-4 grid gap-2 sm:grid-cols-2">
          <input className="input" placeholder="Nombre para llamarlo (opcional)" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
          <MethodSelect value={method} onChange={setMethod} />
        </div>
      </OrderBuilder>
    </>
  );
}

function TabCard({ t, cur, onAdd }: { t: Tab; cur: string; onAdd: () => void }) {
  const [method, setMethod] = useState("cash");
  const pay = useAction(() => ["POST", `tabs/${t.id}/pay`, { method }], { success: `Cuenta de ${t.name} cobrada y cerrada` });
  const close = useAction(() => ["POST", `tabs/${t.id}/close`], { success: "Cuenta cerrada" });
  return (
    <section className="card">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{t.name}</p>
          <p className="text-xs text-muted">Abierta hace {minutesSince(t.createdAt)} min · {t.orders.length} pedidos</p>
        </div>
        <p className="text-right"><span className="block text-xs text-muted">Por cobrar</span><b className="text-lg">{money(t.due, cur)}</b></p>
      </div>
      {!!t.orders.length && (
        <ul className="mt-2 space-y-1 text-sm">
          {t.orders.map((o) => (
            <li key={o.id} className="flex justify-between"><span>#{o.number} · {ORDER_STATUS[o.status]}{o.payStatus === "paid" ? " · pagado" : ""}</span><span>{money(o.total, cur)}</span></li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className="btn btn-secondary btn-sm" onClick={onAdd}><Plus size={14} /> Agregar pedido</button>
        {t.due > 0 ? (
          <>
            <div className="w-36"><MethodSelect value={method} onChange={setMethod} /></div>
            <button className="btn btn-primary btn-sm" disabled={pay.isPending} onClick={() => confirm(`¿Cobrar ${money(t.due, cur)} y cerrar la cuenta de ${t.name}?`) && pay.mutate(undefined)}>Cobrar todo</button>
          </>
        ) : (
          <button className="btn btn-ghost btn-sm" disabled={close.isPending} onClick={() => close.mutate(undefined)}>Cerrar cuenta</button>
        )}
      </div>
    </section>
  );
}

function BarTabs({ menu, cur }: { menu: Menu; cur: string }) {
  const { data: tabs } = useApi<Tab[]>("tabs", { live: 8000 });
  const [name, setName] = useState("");
  const [adding, setAdding] = useState<Tab | null>(null);
  const open = useAction(() => ["POST", "tabs", { name }], { success: "Cuenta abierta", onSuccess: () => setName("") });
  const send = useAction<CartLine[]>((items) => ["POST", "orders", { channel: "waiter", tabId: adding!.id, items: toOrderItems(items), idempotencyKey: crypto.randomUUID() }], {
    success: "Pedido agregado a la cuenta", onSuccess: () => setAdding(null),
  });
  if (!tabs) return <Loading />;
  if (adding) return (
    <>
      <button className="btn btn-ghost mb-3" onClick={() => setAdding(null)}><ArrowLeft size={16} /> Volver a las cuentas</button>
      <p className="mb-3 font-semibold">Agregar a la cuenta de {adding.name}</p>
      <OrderBuilder categories={menu.categories} products={menu.products} currency={cur} submitLabel="Enviar y sumar a la cuenta" busy={send.isPending} onSubmit={(items) => send.mutateAsync(items)} />
    </>
  );
  return (
    <>
      <form className="mb-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) open.mutate(undefined); }}>
        <input className="input" placeholder="Nombre del cliente (ej. Ana, barra 3)" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-primary" disabled={open.isPending || !name.trim()}><Plus size={16} /> Abrir cuenta</button>
      </form>
      {!tabs.length ? <Empty>No hay cuentas abiertas.</Empty> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{tabs.map((t) => <TabCard key={t.id} t={t} cur={cur} onAdd={() => setAdding(t)} />)}</div>
      )}
    </>
  );
}

export default function Mostrador() {
  const { data: menu } = useApi<Menu>("menu");
  const { data: s } = useApi<Settings>("settings");
  const [view, setView] = useState<"sale" | "tabs">("sale");
  if (!menu || !s) return <Loading />;
  const cur = s.currency ?? "MXN";
  const options = [
    ...(s.counterEnabled ? [{ value: "sale" as const, label: <span className="inline-flex items-center gap-1"><Store size={14} /> Venta rápida</span> }] : []),
    ...(s.tabsEnabled ? [{ value: "tabs" as const, label: <span className="inline-flex items-center gap-1"><Beer size={14} /> Cuentas de barra</span> }] : []),
  ];
  const current = options.find((o) => o.value === view) ? view : options[0]?.value;
  return (
    <>
      <HowItWorks id="mostrador" title="Mostrador y barra" intro="Para vender sin mesa: cobras en el mostrador o llevas la cuenta de cada cliente en la barra." steps={["Venta rápida: armas el pedido, cobras y entra a cocina con un número.", "Barra: abres una cuenta con el nombre del cliente y vas sumando pedidos.", "Al final cobras toda la cuenta de una vez y queda en la caja."]} />
      <PageHeader icon={Store} title="Mostrador y barra" subtitle="Se necesita la caja abierta para cobrar." />
      {!options.length ? <Empty>Activa “Venta en mostrador” o “Cuentas de barra” en Ajustes.</Empty> : (
        <>
          {options.length > 1 && <Tabs value={current!} onChange={setView} options={options} />}
          {current === "sale" ? <QuickSale menu={menu} cur={cur} /> : <BarTabs menu={menu} cur={cur} />}
        </>
      )}
    </>
  );
}
