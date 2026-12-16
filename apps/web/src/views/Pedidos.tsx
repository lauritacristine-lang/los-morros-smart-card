"use client";
import { useState } from "react";
import { ClipboardList, Clock, DollarSign, Timer } from "lucide-react";
import { useApi } from "@/lib/client";
import { money } from "@/lib/format";
import { Column, HowItWorks, Kpi, Loading, PageHeader, Tabs } from "@/components/ui/primitives";
import { OrderCard, type Order } from "@/components/OrderCard";

type Stats = { ordersToday: number; ordersYesterday: number; salesToday: number; salesYesterday: number; avgPrepMinutes: number | null; lastHour: number };
type F = "all" | "active" | "served" | "cancelled";
const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : a ? 100 : 0);

export default function Pedidos() {
  const [f, setF] = useState<F>("active");
  const { data: all } = useApi<Order[]>("orders?filter=all", { live: 4000 });
  const { data: st } = useApi<Stats>("orders/stats", { live: 10000 });
  const { data: settings } = useApi<{ currency: string }>("settings");
  const cur = settings?.currency ?? "MXN";
  const count = (fn: (o: Order) => boolean) => (all ?? []).filter(fn).length;
  const isActive = (o: Order) => ["new", "in_kitchen", "ready"].includes(o.status);
  const list = (all ?? []).filter((o) => f === "all" || (f === "active" ? isActive(o) : f === "served" ? o.status === "served" : o.status === "cancelled"));
  const col = (status: string) => list.filter((o) => o.status === status);

  return (
    <>
      <HowItWorks id="pedidos" title="Pedidos" intro="Cada pedido que hacen tus clientes desde el QR de la mesa llega aquí solo, sin recargar." steps={["Revisa el pedido nuevo y acéptalo.", "La cocina lo prepara y lo marca listo.", "El mesero lo lleva y lo marca entregado."]} />
      <PageHeader icon={ClipboardList} title="Pedidos" subtitle="Gestiona los pedidos en tiempo real" />
      <Tabs value={f} onChange={setF} options={[
        { value: "all", label: `Todos (${all?.length ?? 0})` },
        { value: "active", label: `En proceso (${count(isActive)})` },
        { value: "served", label: `Servidos (${count((o) => o.status === "served")})` },
        { value: "cancelled", label: `Cancelados (${count((o) => o.status === "cancelled")})` },
      ]} />
      {st && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi icon={ClipboardList} label="Pedidos hoy" value={st.ordersToday} hint={`${pct(st.ordersToday, st.ordersYesterday) >= 0 ? "+" : ""}${pct(st.ordersToday, st.ordersYesterday)}% vs ayer`} />
          <Kpi icon={DollarSign} tone="green" label="Ventas hoy" value={money(st.salesToday, cur)} hint={`${pct(st.salesToday, st.salesYesterday) >= 0 ? "+" : ""}${pct(st.salesToday, st.salesYesterday)}% vs ayer`} />
          <Kpi icon={Timer} tone="amber" label="Tiempo promedio" value={st.avgPrepMinutes != null ? `${st.avgPrepMinutes} min` : "—"} hint="aceptado → listo" />
          <Kpi icon={Clock} tone="slate" label="Pedidos por hora" value={st.lastHour} hint="última hora" />
        </div>
      )}
      {!all ? <Loading /> : (
        <div className="flex gap-4 overflow-x-auto pb-2">
          {[["new", "Recibidos"], ["in_kitchen", "En cocina"], ["ready", "Listos"], ["served", "Servidos"], ...(f === "cancelled" || f === "all" ? [["cancelled", "Cancelados"]] : [])]
            .filter(([s]) => f !== "cancelled" || s === "cancelled")
            .map(([s, label]) => (
              <Column key={s} title={label} count={col(s).length}>
                {col(s).map((o) => <OrderCard key={o.id} o={o} currency={cur} />)}
              </Column>
            ))}
        </div>
      )}
    </>
  );
}
