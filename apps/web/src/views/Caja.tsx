"use client";
import { useState } from "react";
import { Banknote, HandCoins, Wallet } from "lucide-react";
import { request, useAction, useApi, useApiBase, useShell } from "@/lib/client";
import { toast } from "@/components/ui/toast";
import { money, fmtDate } from "@/lib/format";
import { CHANNEL, ORDER_STATUS, PAY_METHOD } from "@/i18n/es";
import { Empty, Field, HowItWorks, Kpi, Loading, PageHeader, usePinPrompt } from "@/components/ui/primitives";

type Summary = { session: { id: string; openingCash: number; openedAt: string } | null; byMethod: Record<string, number>; total: number; expectedCash: number; count: number };
type Unpaid = { id: string; number: number; channel: string; status: string; payStatus: string; claimedMethod: string | null; total: number; tableNumber: number | null; customerName: string | null };
type Closing = { id: string; openedAt: string; closedAt: string; openingCash: number; expectedCash: number; countedCash: number; notes: string | null };

function Charge({ o, cur }: { o: Unpaid; cur: string }) {
  const [method, setMethod] = useState(o.claimedMethod ?? "cash");
  const [discount, setDiscount] = useState("");
  const [card, setCard] = useState("");
  const shell = useShell();
  const base = useApiBase();
  const loyaltyOn = (shell.modules as string[]).includes("loyalty");
  const pin = usePinPrompt();
  const pay = useAction<{ method: string; discount: number; pin?: string }, { pointsEarned?: number }>((v) => ["POST", `orders/${o.id}/payments`, v], {
    onSuccess: (r) => toast(r.pointsEarned ? `Cuenta #${o.number} cobrada · +${r.pointsEarned} puntos` : `Cuenta #${o.number} cobrada`, "success"),
  });
  const d = Number(discount) || 0;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
      {pin.node}
      <div>
        <p className="font-medium">#{o.number} · {o.tableNumber ? `Mesa ${o.tableNumber}` : o.customerName ?? CHANNEL[o.channel]}</p>
        <p className="text-xs text-muted">{ORDER_STATUS[o.status]}{o.payStatus === "claimed" ? ` · el cliente avisó que pagó (${PAY_METHOD[o.claimedMethod ?? ""] ?? ""})` : ""}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select className="input h-9 w-auto" value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Método de pago">
          {Object.entries(PAY_METHOD).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <input className="input h-9 w-24" type="number" min={0} placeholder="Descuento" value={discount} onChange={(e) => setDiscount(e.target.value)} aria-label="Descuento" />
        {loyaltyOn && <input className="input h-9 w-44" placeholder="Tarjeta o celular (puntos)" value={card} onChange={(e) => setCard(e.target.value)} aria-label="Tarjeta o celular para sumar puntos" />}
        <button className="btn btn-primary btn-sm" disabled={pay.isPending || d > o.total} onClick={async () => {
          let p: string | null | undefined;
          if (d > 0) { p = await pin.ask(`Descuento de ${money(d, cur)} en la cuenta #${o.number}.`); if (!p) return; }
          if (card.trim()) {
            try { await request(`${base}/orders/${o.id}/loyalty`, "POST", { identifier: card.trim() }); }
            catch (e) { toast(e instanceof Error ? e.message : "Tarjeta no encontrada", "error"); return; }
          }
          pay.mutate({ method, discount: d, pin: p ?? undefined });
        }}>{o.payStatus === "claimed" ? "Confirmar" : "Cobrar"} {money(Math.max(0, o.total - d), cur)}</button>
      </div>
    </li>
  );
}

export default function Caja() {
  const { data: sum } = useApi<Summary>("cash", { live: 8000 });
  const { data: unpaid } = useApi<Unpaid[]>("cash/unpaid", { live: 8000 });
  const { data: settings } = useApi<{ currency: string }>("settings");
  const [range, setRange] = useState({ from: "", to: "" });
  const [applied, setApplied] = useState({ from: "", to: "" });
  const { data: history } = useApi<Closing[]>(`cash/history?from=${applied.from}&to=${applied.to}`);
  const [opening, setOpening] = useState("");
  const [counted, setCounted] = useState("");
  const [notes, setNotes] = useState("");
  const open = useAction(() => ["POST", "cash/open", { openingCash: Number(opening) || 0 }], { success: "Caja abierta", onSuccess: () => setOpening("") });
  const close = useAction(() => ["POST", "cash/close", { countedCash: Number(counted) || 0, notes }], { success: "Caja cerrada", onSuccess: () => { setCounted(""); setNotes(""); } });
  const cur = settings?.currency ?? "MXN";
  const claims = (unpaid ?? []).filter((o) => o.payStatus === "claimed");
  const rest = (unpaid ?? []).filter((o) => o.payStatus !== "claimed");
  const diff = counted === "" || !sum ? null : Number(counted) - sum.expectedCash;

  return (
    <>
      <HowItWorks id="caja" title="Caja" intro="Controla el efectivo de cada turno y cuadra al final." steps={["Abre la caja al empezar con el efectivo inicial.", "Los pagos de las mesas se suman solos.", "Al cerrar, el sistema te dice cuánto debe haber."]} />
      <PageHeader icon={Wallet} title="Caja" subtitle="Abre la caja al empezar el turno y ciérrala al final: el sistema te dice cuánto efectivo debe haber." />
      {!sum ? <Loading /> : !sum.session ? (
        <section className="card max-w-lg">
          <p className="font-semibold">La caja está cerrada</p>
          <p className="sub mb-4">Cuenta el efectivo con el que empiezas (la base para dar cambio) y abre la caja.</p>
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); open.mutate(undefined); }}>
            <Field label="Efectivo inicial" className="flex-1"><input className="input" type="number" min={0} step="0.01" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0" /></Field>
            <button className="btn btn-primary" disabled={open.isPending}>Abrir caja</button>
          </form>
        </section>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi icon={Banknote} label="Efectivo inicial" value={money(sum.session.openingCash, cur)} hint={`Abierta ${fmtDate(sum.session.openedAt, { hour: "2-digit", minute: "2-digit" })}`} />
            <Kpi icon={HandCoins} tone="green" label="Cobrado en el turno" value={money(sum.total, cur)} hint={`${sum.count} pagos`} />
            <Kpi icon={Wallet} tone="amber" label="Efectivo esperado" value={money(sum.expectedCash, cur)} />
            <div className="card text-sm">
              <p className="mb-1 text-[13px] text-muted">Por método</p>
              {Object.keys(sum.byMethod).length ? Object.entries(sum.byMethod).map(([k, v]) => <p key={k} className="flex justify-between"><span>{PAY_METHOD[k]}</span><b>{money(v, cur)}</b></p>) : <p className="text-muted">Sin pagos todavía</p>}
            </div>
          </div>
          {!!claims.length && (
            <section className="card card-accent">
              <p className="mb-1 font-semibold">Pagos por confirmar ({claims.length})</p>
              <p className="sub">El cliente tocó “Ya pagué”. Revisa que el dinero llegó y confirma.</p>
              <ul className="divide-y divide-line">{claims.map((o) => <Charge key={o.id} o={o} cur={cur} />)}</ul>
            </section>
          )}
          <section className="card">
            <p className="font-semibold">Cuentas abiertas ({rest.length})</p>
            {!rest.length ? <div className="mt-3"><Empty>No hay cuentas pendientes.</Empty></div> : <ul className="divide-y divide-line">{rest.map((o) => <Charge key={o.id} o={o} cur={cur} />)}</ul>}
          </section>
          <section className="card max-w-lg">
            <p className="mb-3 font-semibold">Cerrar caja</p>
            <div className="space-y-3">
              <Field label="Efectivo contado"><input className="input" type="number" min={0} step="0.01" value={counted} onChange={(e) => setCounted(e.target.value)} /></Field>
              {diff !== null && <p className={`text-sm font-medium ${diff === 0 ? "text-success" : "text-danger"}`}>{diff === 0 ? "Cuadra exacto." : `${diff > 0 ? "Sobran" : "Faltan"} ${money(Math.abs(diff), cur)}`}</p>}
              <Field label="Notas (opcional)"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} /></Field>
              <button className="btn btn-danger w-full" disabled={close.isPending || counted === ""} onClick={() => confirm("¿Cerrar la caja de este turno?") && close.mutate(undefined)}>Cerrar con cuadre</button>
            </div>
          </section>
        </div>
      )}
      <section className="card mt-6">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <p className="font-semibold">Cierres anteriores</p>
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); setApplied(range); }}>
            <Field label="Desde"><input className="input h-9" type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
            <Field label="Hasta"><input className="input h-9" type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
            <button className="btn btn-secondary h-9">Filtrar</button>
          </form>
        </div>
        {!history?.length ? <Empty>Todavía no has cerrado ninguna caja.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted"><th className="py-2">Cierre</th><th>Inicial</th><th>Esperado</th><th>Contado</th><th>Diferencia</th><th>Notas</th></tr></thead>
              <tbody>
                {history.map((h) => {
                  const d = h.countedCash - h.expectedCash;
                  return (
                    <tr key={h.id} className="border-t border-line">
                      <td className="py-2">{fmtDate(h.closedAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                      <td>{money(h.openingCash, cur)}</td><td>{money(h.expectedCash, cur)}</td><td>{money(h.countedCash, cur)}</td>
                      <td className={d === 0 ? "text-success" : "text-danger"}>{money(d, cur)}</td><td className="text-muted">{h.notes}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
