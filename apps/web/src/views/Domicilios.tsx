"use client";
import Link from "next/link";
import { useState } from "react";
import { Bike, ExternalLink, Settings } from "lucide-react";
import { useAction, useApi, useShell } from "@/lib/client";
import { Column, HowItWorks, Loading, Modal, PageHeader } from "@/components/ui/primitives";
import { OrderCard, type Order } from "@/components/OrderCard";
import { OrderBuilder, toOrderItems, type CartLine, type MenuCategory, type MenuProduct } from "@/components/OrderBuilder";
import { toast } from "@/components/ui/toast";

export default function Domicilios() {
  const s = useShell();
  const { data: orders } = useApi<Order[]>("orders?filter=delivery&hours=24", { live: 5000 });
  const { data: settings } = useApi<{ currency: string; deliveryEnabled: boolean }>("settings");
  const { data: menu } = useApi<{ categories: MenuCategory[]; products: MenuProduct[] }>("menu");
  const [creating, setCreating] = useState(false);
  const [c, setC] = useState({ channel: "delivery", customerName: "", customerPhone: "", address: "", notes: "" });
  const create = useAction<CartLine[]>((items) => ["POST", "orders", { ...c, address: c.channel === "delivery" ? c.address : null, items: toOrderItems(items), idempotencyKey: crypto.randomUUID() }], {
    success: "Pedido creado", onSuccess: () => { setCreating(false); setC({ ...c, customerName: "", customerPhone: "", address: "", notes: "" }); },
  });
  const link = typeof window !== "undefined" ? `${window.location.origin}/d/${s.org}/${s.branch}` : "";
  const col = (st: string) => (orders ?? []).filter((o) => o.status === st);
  const cur = settings?.currency ?? "MXN";
  const canManage = s.role === "owner" || s.role === "admin";

  return (
    <>
      <HowItWorks id="domicilios" title="Tu Delivery" intro="Los pedidos a domicilio y para llevar que entran por tu enlace propio, sin comisiones." steps={["Comparte tu enlace en redes y en WhatsApp.", "Confirma el pago cuando el cliente te lo envíe.", "Prepara el pedido y avísale cuando salga."]} />
      <PageHeader icon={Bike} title="Domicilios" subtitle="Pedidos a domicilio y para llevar de las últimas 24 horas.">
        <button className="btn btn-ghost" onClick={() => { navigator.clipboard?.writeText(link); toast("Enlace copiado", "success"); }}><ExternalLink size={16} /> Copiar mi enlace</button>
        {canManage && <Link href={`/${s.org}/${s.branch}/ajustes#domicilios`} className="btn btn-ghost"><Settings size={16} /> Ajustes</Link>}
        <button className="btn btn-primary" onClick={() => setCreating(true)}>Nuevo pedido</button>
      </PageHeader>
      {settings && !settings.deliveryEnabled && (
        <div className="card card-accent mb-6 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">Tu enlace todavía no recibe pedidos. Configura zonas, horario y costo de envío para empezar.</p>
          {canManage && <Link href={`/${s.org}/${s.branch}/ajustes#domicilios`} className="btn btn-primary btn-sm">Configurar</Link>}
        </div>
      )}
      {!orders ? <Loading /> : (
        <div className="flex gap-4 overflow-x-auto pb-2">
          {[["new", "Nuevo"], ["in_kitchen", "Preparando"], ["ready", "Listo"], ["on_the_way", "En camino"], ["delivered", "Entregado"], ["cancelled", "Cancelado"]].map(([st, label]) => (
            <Column key={st} title={label} count={col(st).length}>{col(st).map((o) => <OrderCard key={o.id} o={o} currency={cur} />)}</Column>
          ))}
        </div>
      )}
      <Modal open={creating} onOpenChange={setCreating} title="Nuevo pedido a domicilio" wide>
        {menu && (
          <OrderBuilder categories={menu.categories} products={menu.products} currency={cur} submitLabel="Crear pedido" busy={create.isPending}
            disabled={!c.customerName || (c.channel === "delivery" && !c.address)} onSubmit={(items) => create.mutateAsync(items)}>
            <div className="mb-4 space-y-2">
              <select className="input" value={c.channel} onChange={(e) => setC({ ...c, channel: e.target.value })}>
                <option value="delivery">A domicilio</option>
                <option value="takeaway">Para llevar</option>
              </select>
              <input className="input" placeholder="Nombre del cliente" value={c.customerName} onChange={(e) => setC({ ...c, customerName: e.target.value })} />
              <input className="input" placeholder="Celular" value={c.customerPhone} onChange={(e) => setC({ ...c, customerPhone: e.target.value })} />
              {c.channel === "delivery" && <input className="input" placeholder="Dirección" value={c.address} onChange={(e) => setC({ ...c, address: e.target.value })} />}
              <input className="input" placeholder="Notas" value={c.notes} onChange={(e) => setC({ ...c, notes: e.target.value })} />
            </div>
          </OrderBuilder>
        )}
      </Modal>
    </>
  );
}
