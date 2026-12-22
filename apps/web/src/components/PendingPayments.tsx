"use client";
/** "Pagos por confirmar": lo que los comensales pidieron pagar desde el QR. El mesero o la caja confirma o rechaza. */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { HandCoins, X } from "lucide-react";
import { useAction, useApi } from "@/lib/client";
import { money, ago } from "@/lib/format";
import { PAY_METHOD } from "@/i18n/es";
import { Empty } from "./ui/primitives";

export type PendingPay = { id: string; tableNumber: number; payerName: string | null; mode: string; amount: number; tip: number; kind: string; createdAt: string };
const KIND: Record<string, string> = { cash_table: "Efectivo en la mesa", cash_register: "Pagará en caja", transfer: "Transferencia", wallet: "Billetera / QR", link: "Enlace de pago" };
const MODE: Record<string, string> = { all: "Todo", equal: "Partes iguales", mine: "Lo que pidió", custom: "Otro monto" };
const METHOD_FOR: Record<string, string> = { cash_table: "cash", cash_register: "cash", transfer: "transfer", wallet: "wallet", link: "link" };

function Row({ p, cur, cashOpen, base }: { p: PendingPay; cur: string; cashOpen: boolean; base: string }) {
  const [method, setMethod] = useState(METHOD_FOR[p.kind] ?? "cash");
  const total = Number(p.amount) + Number(p.tip);
  const confirm = useAction(() => ["POST", `payments/pending/${p.id}/confirm`, { method }], { success: `Pago de la mesa ${p.tableNumber} confirmado` });
  const reject = useAction(() => ["POST", `payments/pending/${p.id}/reject`], { success: "Pago rechazado" });
  return (
    <li className="space-y-2 py-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">Mesa {p.tableNumber}{p.payerName ? ` · ${p.payerName}` : ""}</p>
          <p className="text-xs text-muted">{KIND[p.kind] ?? p.kind} · {MODE[p.mode] ?? p.mode} · {ago(p.createdAt)}</p>
        </div>
        <p className="text-right text-base font-bold">{money(total, cur)}</p>
      </div>
      <p className="text-xs text-muted">Consumo {money(p.amount, cur)}{Number(p.tip) > 0 ? ` + propina ${money(p.tip, cur)}` : ""}</p>
      <div className="flex flex-wrap items-center gap-2">
        <select className="input h-9 w-auto" value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Cómo pagó">
          {Object.entries(PAY_METHOD).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <button className="btn btn-primary btn-sm" disabled={!cashOpen || confirm.isPending} onClick={() => confirm.mutate(undefined)}>Confirmar</button>
        <button className="btn btn-ghost btn-sm" disabled={reject.isPending} onClick={() => window.confirm(`¿Rechazar el pago de ${money(total, cur)} de la mesa ${p.tableNumber}?`) && reject.mutate(undefined)}>Rechazar</button>
      </div>
      {!cashOpen && <p className="text-xs text-amber-700">Para confirmar, primero <Link className="underline" href={`${base}/caja`}>abre la caja</Link>.</p>}
    </li>
  );
}

export function PendingPaymentList({ base, compact }: { base: string; compact?: boolean }) {
  const { data } = useApi<PendingPay[]>("payments/pending", { live: 5000 });
  const { data: settings } = useApi<{ currency: string }>("settings");
  const { data: cash } = useApi<{ session: unknown }>("cash", { live: 10000 });
  const cur = settings?.currency ?? "MXN";
  if (!data) return null;
  if (!data.length) return compact ? null : <Empty>No hay pagos por confirmar.</Empty>;
  return <ul className="divide-y divide-line">{data.map((p) => <Row key={p.id} p={p} cur={cur} cashOpen={!!cash?.session} base={base} />)}</ul>;
}

/** Panel lateral que se abre desde el encabezado */
export function PendingPaymentsPanel({ open, onClose, base }: { open: boolean; onClose: () => void; base: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  // Portal al body: el encabezado tiene desenfoque de fondo y atraparía al panel dentro de su altura
  return createPortal(
    <div className="fixed inset-0 flex justify-end bg-black/30" style={{ zIndex: "var(--z-modal)" }} onClick={onClose}>
      <aside role="dialog" aria-label="Pagos por confirmar" className="h-full w-full max-w-md overflow-y-auto bg-surface p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-1 flex items-center justify-between">
          <p className="flex items-center gap-2 text-lg font-semibold"><HandCoins size={18} /> Pagos por confirmar</p>
          <button className="rounded-full p-1 hover:bg-soft" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <p className="sub mb-3">Los comensales eligieron cuánto y cómo pagar desde el QR. Revisa que el dinero llegó y confirma.</p>
        <PendingPaymentList base={base} />
        <Link href={`${base}/caja`} onClick={onClose} className="btn btn-secondary mt-4 w-full">Ir a la caja</Link>
      </aside>
    </div>,
    document.body,
  );
}
