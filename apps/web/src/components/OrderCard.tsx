"use client";
import { ChefHat, Clock, Flame, Printer, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useAction, useShell } from "@/lib/client";
import { money, minutesSince } from "@/lib/format";
import { CHANNEL, ORDER_STATUS, PAY_METHOD } from "@/i18n/es";
import { usePinPrompt } from "./ui/primitives";

export type OrderItem = { id: string; name: string; qty: number; variantName: string | null; modifiers: string[]; notes: string | null; lineTotal: number; dinerName?: string | null; imageUrl?: string | null };
export type Order = {
  id: string; number: number; tableId: string | null; channel: string; status: string; payStatus: string; claimedMethod: string | null; tableNumber: number | null;
  customerName: string | null; customerPhone: string | null; address: string | null; notes: string | null; total: number; createdAt: string; acceptedAt: string | null; startedAt?: string | null; items: OrderItem[];
};

// En el salón el encargado envía a cocina; la cocina avanza el pedido en su pantalla; el mesero lo entrega.
const NEXT: Record<string, { to: string; label: string }[]> = {
  new: [{ to: "in_kitchen", label: "Enviar a cocina" }],
  in_kitchen: [],
  ready: [{ to: "served", label: "Marcar entregado" }],
};
/** Un pedido recibido que lleva más de estos minutos sin enviarse a cocina se marca urgente. */
export const RECEIVED_URGENT_MIN = 5;

function Thumb({ src, name }: { src?: string | null; name: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" className="size-9 shrink-0 rounded-xl object-cover" /> : <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-soft text-xs font-semibold text-muted">{name.slice(0, 1)}</span>;
}

function Detail({ o, currency, onClose }: { o: Order; currency: string; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const diners = [...new Set(o.items.map((i) => i.dinerName).filter(Boolean))];
  const at = new Date(o.createdAt).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4 backdrop-blur-sm" onClick={onClose} role="dialog" aria-modal="true" aria-label={`Pedido #${o.number}`}>
      <div className="card w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-1 flex items-start justify-between">
          <h3 className="text-xl font-bold">Pedido #{o.number} · {o.tableNumber ? `Mesa ${o.tableNumber}` : o.customerName ?? CHANNEL[o.channel]}</h3>
          <button className="rounded-full p-1 hover:bg-soft" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <p className="mb-4 text-sm text-muted">Pedido a las {at}{diners.length ? ` · ${diners.join(", ")}` : ""} · {ORDER_STATUS[o.status]}</p>
        <ul className="space-y-3">{o.items.map((i) => (
          <li key={i.id} className="flex items-center gap-3 text-sm">
            <Thumb src={i.imageUrl} name={i.name} />
            <span className="flex-1"><b>{i.qty}×</b> {i.name}{i.variantName ? ` (${i.variantName})` : ""}
              {i.dinerName && <span className="block text-xs text-muted">{i.dinerName}</span>}
              {!!i.modifiers?.length && <span className="block text-xs text-muted">{i.modifiers.join(", ")}</span>}
              {i.notes && <span className="block text-xs text-amber-700">⚠ {i.notes}</span>}
            </span>
            <span>{money(i.lineTotal, currency)}</span>
          </li>
        ))}</ul>
        {o.notes && <p className="mt-3 text-sm text-muted">📝 {o.notes}</p>}
        <p className="mt-4 flex justify-between border-t border-line pt-3 text-lg font-bold"><span>Total</span><span>{money(o.total, currency)}</span></p>
      </div>
    </div>
  );
}
const NEXT_DELIVERY: Record<string, { to: string; label: string }[]> = {
  new: [{ to: "in_kitchen", label: "Aceptar" }],
  in_kitchen: [{ to: "ready", label: "Listo" }],
  ready: [{ to: "on_the_way", label: "Salió" }, { to: "delivered", label: "Entregado" }],
  on_the_way: [{ to: "delivered", label: "Entregado" }],
};

export function OrderCard({ o, currency = "MXN" }: { o: Order; currency?: string }) {
  const s = useShell();
  const pin = usePinPrompt();
  const delivery = o.channel === "delivery" || o.channel === "takeaway";
  const move = useAction<{ to: string; pin?: string }>((v) => ["POST", `orders/${o.id}/transition`, v]);
  const reprint = useAction<"kitchen" | "receipt">((kind) => ["POST", `orders/${o.id}/print`, { kind }], { success: "Enviado a la impresora" });
  const canAct = s.role !== "kitchen" || ["in_kitchen", "new"].includes(o.status);
  const actions = ((delivery ? NEXT_DELIVERY : NEXT)[o.status] ?? []).filter(() => canAct);
  const open = !["served", "delivered", "cancelled"].includes(o.status);
  const [detail, setDetail] = useState(false);
  const waiting = minutesSince(o.createdAt);
  const urgent = o.status === "new" && waiting >= RECEIVED_URGENT_MIN;
  const stage = o.status === "in_kitchen" ? (o.startedAt ? "Preparándose" : "Por preparar en cocina") : null;
  const cancel = async () => {
    if (o.status === "new") return move.mutate({ to: "cancelled" });
    const p = await pin.ask(`Para anular el pedido #${o.number} (ya aceptado) se necesita el PIN.`);
    if (p) move.mutate({ to: "cancelled", pin: p });
  };
  return (
    <article className="card flex flex-col gap-3 p-4">
      {pin.node}
      {detail && <Detail o={o} currency={currency} onClose={() => setDetail(false)} />}
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">#{o.number} <span className="font-normal text-muted">{new Date(o.createdAt).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}</span></p>
          <p className="text-sm">{o.tableNumber ? `Mesa ${o.tableNumber}` : o.customerName ?? CHANNEL[o.channel]} <span className="text-xs text-muted">· {CHANNEL[o.channel]}</span></p>
        </div>
        <div className="flex flex-col items-end gap-1">
          {urgent ? <span className="chip bg-rose-50 text-danger"><Flame size={12} /> Urgente</span> : <span className="chip bg-soft">{stage ?? ORDER_STATUS[o.status]}</span>}
          {o.payStatus === "paid" && <span className="chip bg-emerald-50 text-emerald-700">Pagado</span>}
          {o.payStatus === "claimed" && <span className="chip bg-violet-50 text-violet-700">Avisó pago · {PAY_METHOD[o.claimedMethod ?? ""] ?? ""}</span>}
        </div>
      </div>
      <ul className="space-y-2 text-sm">
        {o.items.map((i) => (
          <li key={i.id} className="flex items-center gap-2.5">
            <Thumb src={i.imageUrl} name={i.name} />
            <span className="min-w-0 flex-1">{i.name}{i.variantName ? ` (${i.variantName})` : ""}
              {i.dinerName && <span className="ml-1.5 rounded-full bg-soft px-2 py-0.5 text-xs text-muted">{i.dinerName}</span>}
              {!!i.modifiers?.length && <span className="block text-xs text-muted">{i.modifiers.join(", ")}</span>}
              {i.notes && <span className="block text-xs text-amber-700">⚠ {i.notes}</span>}
            </span>
            <span className="text-muted">x{i.qty}</span>
          </li>
        ))}
      </ul>
      {(o.address || o.customerPhone) && <p className="text-xs text-muted">{o.address ? `📍 ${o.address}` : ""} {o.customerPhone ? `· ${o.customerPhone}` : ""}</p>}
      {o.notes && <p className="text-xs text-muted">📝 {o.notes}</p>}
      {o.status === "new" && s.role !== "kitchen" && (
        <div className="flex gap-2">
          <button className="btn btn-primary flex-1" disabled={move.isPending} onClick={() => move.mutate({ to: "in_kitchen" })}><ChefHat size={16} /> Enviar a cocina</button>
          <button className="btn btn-ghost" disabled={move.isPending} onClick={cancel} aria-label={`Rechazar el pedido #${o.number}`} title="Rechazar"><X size={16} /></button>
        </div>
      )}
      <div className="flex items-center justify-between gap-2 text-xs text-muted">
        <span className="flex items-center gap-1"><Clock size={13} /> {o.status === "new" ? `Esperando: ${waiting} min` : `Hace ${waiting} min`}</span>
        <button className="btn btn-ghost btn-sm" onClick={() => setDetail(true)}>Ver detalle →</button>
      </div>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <span className="font-semibold">{money(o.total, currency)}</span>
        <div className="flex flex-wrap gap-2">
          {o.status !== "new" && o.status !== "cancelled" && (
            <button className="btn btn-ghost btn-sm" disabled={reprint.isPending} title={o.payStatus === "paid" ? "Reimprimir ticket" : "Reimprimir comanda"} aria-label={o.payStatus === "paid" ? "Reimprimir ticket" : "Reimprimir comanda"}
              onClick={() => reprint.mutate(o.payStatus === "paid" && s.role !== "kitchen" ? "receipt" : "kitchen")}><Printer size={14} /></button>
          )}
          {open && o.status !== "new" && s.role !== "kitchen" && <button className="btn btn-ghost btn-sm text-danger" disabled={move.isPending} onClick={cancel}>Anular</button>}
          {actions.filter((a) => !(o.status === "new" && a.to === "in_kitchen" && !delivery)).map((a) => <button key={a.to} className="btn btn-primary btn-sm" disabled={move.isPending} onClick={() => move.mutate({ to: a.to })}>{a.label}</button>)}
        </div>
      </div>
    </article>
  );
}
