"use client";
import { Printer } from "lucide-react";
import { useAction, useShell } from "@/lib/client";
import { money, minutesSince } from "@/lib/format";
import { CHANNEL, ORDER_STATUS, PAY_METHOD } from "@/i18n/es";
import { usePinPrompt } from "./ui/primitives";

export type OrderItem = { id: string; name: string; qty: number; variantName: string | null; modifiers: string[]; notes: string | null; lineTotal: number; dinerName?: string | null };
export type Order = {
  id: string; number: number; tableId: string | null; channel: string; status: string; payStatus: string; claimedMethod: string | null; tableNumber: number | null;
  customerName: string | null; customerPhone: string | null; address: string | null; notes: string | null; total: number; createdAt: string; acceptedAt: string | null; startedAt?: string | null; items: OrderItem[];
};

const NEXT: Record<string, { to: string; label: string }[]> = {
  new: [{ to: "in_kitchen", label: "Aceptar" }],
  in_kitchen: [{ to: "ready", label: "Marcar listo" }],
  ready: [{ to: "served", label: "Entregado" }],
};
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
  const cancel = async () => {
    if (o.status === "new") return move.mutate({ to: "cancelled" });
    const p = await pin.ask(`Para anular el pedido #${o.number} (ya aceptado) se necesita el PIN.`);
    if (p) move.mutate({ to: "cancelled", pin: p });
  };
  return (
    <article className="card flex flex-col gap-3 p-4">
      {pin.node}
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">#{o.number} · {o.tableNumber ? `Mesa ${o.tableNumber}` : o.customerName ?? CHANNEL[o.channel]}</p>
          <p className="text-xs text-muted">{CHANNEL[o.channel]} · hace {minutesSince(o.createdAt)} min</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="chip bg-soft">{ORDER_STATUS[o.status]}</span>
          {o.payStatus === "paid" && <span className="chip bg-emerald-50 text-emerald-700">Pagado</span>}
          {o.payStatus === "claimed" && <span className="chip bg-violet-50 text-violet-700">Avisó pago · {PAY_METHOD[o.claimedMethod ?? ""] ?? ""}</span>}
        </div>
      </div>
      <ul className="space-y-1 text-sm">
        {o.items.map((i) => (
          <li key={i.id}>
            <b>{i.qty}×</b> {i.name}{i.variantName ? ` (${i.variantName})` : ""}
            {i.dinerName && <span className="ml-1.5 rounded-full bg-soft px-2 py-0.5 text-xs text-muted">{i.dinerName}</span>}
            {!!i.modifiers?.length && <span className="text-muted"> · {i.modifiers.join(", ")}</span>}
            {i.notes && <span className="block text-xs text-amber-700">⚠ {i.notes}</span>}
          </li>
        ))}
      </ul>
      {(o.address || o.customerPhone) && <p className="text-xs text-muted">{o.address ? `📍 ${o.address}` : ""} {o.customerPhone ? `· ${o.customerPhone}` : ""}</p>}
      {o.notes && <p className="text-xs text-muted">📝 {o.notes}</p>}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <span className="font-semibold">{money(o.total, currency)}</span>
        <div className="flex flex-wrap gap-2">
          {o.status !== "new" && o.status !== "cancelled" && (
            <button className="btn btn-ghost btn-sm" disabled={reprint.isPending} title={o.payStatus === "paid" ? "Reimprimir ticket" : "Reimprimir comanda"} aria-label={o.payStatus === "paid" ? "Reimprimir ticket" : "Reimprimir comanda"}
              onClick={() => reprint.mutate(o.payStatus === "paid" && s.role !== "kitchen" ? "receipt" : "kitchen")}><Printer size={14} /></button>
          )}
          {open && s.role !== "kitchen" && <button className="btn btn-ghost btn-sm text-danger" disabled={move.isPending} onClick={cancel}>Anular</button>}
          {actions.map((a) => <button key={a.to} className="btn btn-primary btn-sm" disabled={move.isPending} onClick={() => move.mutate({ to: a.to })}>{a.label}</button>)}
        </div>
      </div>
    </article>
  );
}
