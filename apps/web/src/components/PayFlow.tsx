"use client";
/** Pago desde el QR de la mesa: cuánto (todo, partes iguales, lo que pedí, otro monto), propina y cómo.
 *  El pago queda "por confirmar" hasta que el mesero o la caja lo confirma; el celular lo ve en vivo. */
import { useState } from "react";
import { Banknote, CheckCircle2, Clock, CreditCard, Mail, Minus, Plus, Store, XCircle } from "lucide-react";
import { request } from "@/lib/client";
import { toast } from "./ui/toast";

export type PayAccount = {
  total: number; paid: number; remaining: number; pending: number; guests: number;
  byDiner: { name: string; total: number }[];
};
export type MyPayment = { id: string; status: "pending" | "confirmed" | "rejected"; amount: number; tip: number; kind: string; createdAt: string; resolvedAt: string | null };
type PM = { kind: string; label: string; details: string | null; url: string | null; imageUrl: string | null };

const cents = (n: number) => Math.round(Number(n) * 100);
const DEFAULT_METHODS: PM[] = [
  { kind: "cash_table", label: "Efectivo en la mesa", details: null, url: null, imageUrl: null },
  { kind: "cash_register", label: "Pagar en caja", details: null, url: null, imageUrl: null },
];
const KIND_HINT: Record<string, string> = {
  cash_table: "El mesero viene a cobrarte",
  cash_register: "Pasas a la caja a pagar",
  transfer: "Transfieres y avisas",
  wallet: "Pagas con QR y avisas",
  link: "Pagas en línea y avisas",
};

export function PayWaiting({ p, cur, onChange }: { p: MyPayment; cur: (n: number) => string; onChange: () => void }) {
  const t = cur(Number(p.amount) + Number(p.tip));
  const title = p.kind === "cash_table" ? "El mesero viene a cobrar" : p.kind === "cash_register" ? "Pasa a la caja" : "Avisamos al restaurante";
  const sub = p.kind === "cash_table" ? `Ten listos ${t}.` : p.kind === "cash_register" ? `Paga ${t} en la caja.` : `En cuanto vean tu pago de ${t}, lo confirman.`;
  return (
    <div className="space-y-4 text-center">
      <span className="mx-auto grid size-14 place-items-center rounded-full bg-amber-50 text-amber-600"><Clock size={28} /></span>
      <div>
        <p className="text-lg font-semibold">{title}</p>
        <p className="text-sm text-muted">{sub}</p>
        {Number(p.tip) > 0 && <p className="mt-1 text-xs text-muted">Consumo {cur(p.amount)} + propina {cur(p.tip)}</p>}
      </div>
      <p className="rounded-xl bg-soft px-3 py-2 text-sm">Esta pantalla cambia sola cuando confirmen tu pago.</p>
      <button className="text-sm text-muted underline" onClick={onChange}>Cambiar cuánto o cómo pago</button>
    </div>
  );
}

export function PayDone({ p, cur, onReview }: { p: MyPayment; cur: (n: number) => string; onReview: () => void }) {
  return (
    <div className="space-y-4 text-center">
      <span className="mx-auto grid size-14 place-items-center rounded-full bg-green-50 text-green-600"><CheckCircle2 size={28} /></span>
      <div>
        <p className="text-lg font-semibold">¡Pago recibido!</p>
        <p className="text-sm text-muted">Confirmamos {cur(Number(p.amount) + Number(p.tip))}. Gracias por tu visita.</p>
      </div>
      <button className="btn btn-primary w-full" onClick={onReview}>¿Cómo te fue?</button>
    </div>
  );
}

export function PayFlow({ api, deviceId, account, methods, diner, setDiner, cur, rejected, onSent }: {
  api: string; deviceId: string; account: PayAccount; methods: PM[]; diner: string; setDiner: (n: string) => void;
  cur: (n: number) => string; rejected: boolean; onSent: () => void;
}) {
  const list = methods.length ? methods : DEFAULT_METHODS;
  const [mode, setMode] = useState<"all" | "equal" | "mine" | "custom">("all");
  const [parts, setParts] = useState(Math.max(2, account.guests || 2));
  const [custom, setCustom] = useState("");
  const [tipPct, setTipPct] = useState<0 | 10 | 15 | "other">(0);
  const [tipOther, setTipOther] = useState("");
  const [kind, setKind] = useState(list[0].kind);
  const [busy, setBusy] = useState(false);

  // Lo que se ve aquí es una vista previa: el servidor calcula el monto final
  const available = Math.max(0, cents(account.remaining) - cents(account.pending));
  const mineTotal = account.byDiner.find((d) => d.name.trim().toLowerCase() === diner.trim().toLowerCase())?.total ?? 0;
  const amountC = Math.min(available, mode === "all" ? available
    : mode === "equal" ? Math.ceil(cents(account.total) / parts)
      : mode === "mine" ? cents(mineTotal)
        : cents(Number(custom) || 0));
  const tipC = tipPct === "other" ? cents(Number(tipOther) || 0) : Math.round((amountC * tipPct) / 100);
  const totalC = amountC + tipC;
  const chosen = list.find((m) => m.kind === kind) ?? list[0];
  const customTooBig = mode === "custom" && cents(Number(custom) || 0) > available;

  const send = async () => {
    setBusy(true);
    try {
      await request(`${api}/pay`, "POST", {
        deviceId, payerName: diner.trim() || null, mode, kind,
        ...(mode === "equal" ? { parts } : {}),
        ...(mode === "custom" ? { amount: Number(custom) || 0 } : {}),
        ...(tipPct === "other" ? { tip: Number(tipOther) || 0 } : { tipPct }),
      });
      onSent();
    } catch (e) {
      toast(e instanceof Error ? e.message : "No se pudo enviar", "error");
    } finally { setBusy(false); }
  };

  // Función (no componente) para que los campos de adentro no pierdan el foco al escribir
  const opt = (id: typeof mode, title: string, right?: string, children?: React.ReactNode) => (
    <div className={`rounded-2xl border p-3 ${mode === id ? "border-[var(--brand-500)] bg-soft" : "border-line"}`}>
      <button type="button" className="flex w-full items-center justify-between gap-2 text-left text-sm" onClick={() => setMode(id)} aria-pressed={mode === id}>
        <span className="font-medium">{title}</span>{right && <span className="font-semibold">{right}</span>}
      </button>
      {mode === id && children}
    </div>
  );

  return (
    <div className="space-y-5">
      {rejected && <p className="flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700"><XCircle size={16} /> No pudieron confirmar tu pago. Habla con tu mesero o intenta de nuevo.</p>}
      <div className="rounded-2xl bg-soft p-3 text-sm">
        <p className="flex justify-between"><span>Total de la mesa</span><span>{cur(account.total)}</span></p>
        {account.paid > 0 && <p className="flex justify-between text-green-700"><span>Ya pagado</span><span>− {cur(account.paid)}</span></p>}
        {account.pending > 0 && <p className="flex justify-between text-amber-700"><span>Por confirmar</span><span>{cur(account.pending)}</span></p>}
        <p className="mt-1 flex justify-between text-base font-bold"><span>Falta por pagar</span><span>{cur(account.remaining)}</span></p>
      </div>

      <section className="space-y-2">
        <p className="text-sm font-semibold">¿Cuánto vas a pagar?</p>
        {opt("all", "Todo", cur(available / 100))}
        {opt("equal", "Partes iguales", mode === "equal" ? `${cur(amountC / 100)} c/u` : undefined, (
          <div className="mt-2 flex items-center justify-between text-sm">
            <span className="text-muted">Entre cuántas personas</span>
            <span className="flex items-center gap-3">
              <button type="button" className="grid size-8 place-items-center rounded-full bg-white shadow-sm" aria-label="Menos personas" onClick={() => setParts(Math.max(2, parts - 1))}><Minus size={14} /></button>
              <b className="w-5 text-center">{parts}</b>
              <button type="button" className="grid size-8 place-items-center rounded-full bg-white shadow-sm" aria-label="Más personas" onClick={() => setParts(Math.min(60, parts + 1))}><Plus size={14} /></button>
            </span>
          </div>
        ))}
        {opt("mine", "Lo que pedí", mode === "mine" && mineTotal ? cur(mineTotal) : undefined, (
          <div className="mt-2 space-y-2 text-sm">
            {account.byDiner.length ? (
              <>
                <p className="text-muted">¿Quién eres?</p>
                <div className="flex flex-wrap gap-2">{account.byDiner.map((d) => (
                  <button key={d.name} type="button" className={`chip py-1.5 ${d.name.trim().toLowerCase() === diner.trim().toLowerCase() ? "bg-[var(--brand-500)] text-white" : "bg-white"}`} onClick={() => setDiner(d.name)}>{d.name} · {cur(d.total)}</button>
                ))}</div>
              </>
            ) : <p className="text-muted">Nadie pidió con su nombre en esta mesa. Usa partes iguales u otro monto.</p>}
          </div>
        ))}
        {opt("custom", "Otro monto", undefined, (<>
          <input className="input mt-2" type="number" inputMode="decimal" min={0} step="0.01" placeholder="¿Cuánto?" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Monto a pagar" />
          {customTooBig && <p className="mt-1 text-xs text-red-600">Es más de lo que falta por pagar.</p>}
        </>))}
      </section>

      <section className="space-y-2">
        <p className="text-sm font-semibold">Propina</p>
        <div className="grid grid-cols-4 gap-2">
          {([0, 10, 15, "other"] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTipPct(t)} aria-pressed={tipPct === t}
              className={`rounded-xl px-2 py-2 text-sm font-medium ${tipPct === t ? "bg-[var(--brand-500)] text-white" : "bg-soft"}`}>
              {t === 0 ? "Sin" : t === "other" ? "Otra" : `${t}%`}
            </button>
          ))}
        </div>
        {tipPct === "other" && <input className="input" type="number" inputMode="decimal" min={0} step="0.01" placeholder="Propina" value={tipOther} onChange={(e) => setTipOther(e.target.value)} aria-label="Propina" />}
        {tipC > 0 && <p className="text-xs text-muted">Propina {cur(tipC / 100)}</p>}
      </section>

      <section className="space-y-2">
        <p className="text-sm font-semibold">¿Cómo pagas?</p>
        {list.map((m) => (
          <button key={m.kind + m.label} type="button" onClick={() => setKind(m.kind)} aria-pressed={kind === m.kind}
            className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left text-sm ${kind === m.kind ? "border-[var(--brand-500)] bg-soft" : "border-line"}`}>
            {m.kind === "cash_table" ? <Banknote size={18} /> : m.kind === "cash_register" ? <Store size={18} /> : <CreditCard size={18} />}
            <span><span className="block font-medium">{m.label}</span><span className="text-xs text-muted">{KIND_HINT[m.kind]}</span></span>
          </button>
        ))}
        <div className="flex items-center gap-3 rounded-2xl border border-dashed border-line p-3 text-sm text-muted" aria-disabled>
          <CreditCard size={18} /><span><span className="block font-medium">Tarjeta en línea</span><span className="text-xs">Próximamente</span></span>
        </div>
        {chosen.kind !== "cash_table" && chosen.kind !== "cash_register" && (chosen.details || chosen.url || chosen.imageUrl) && (
          <div className="rounded-2xl bg-soft p-3 text-sm">
            {chosen.details && <p className="whitespace-pre-line text-muted">{chosen.details}</p>}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {chosen.imageUrl && <img src={chosen.imageUrl} alt={`QR ${chosen.label}`} className="mt-2 size-40 rounded-xl object-cover" />}
            {chosen.url && <a href={chosen.url} target="_blank" rel="noreferrer noopener" className="btn btn-primary btn-sm mt-2">Pagar con {chosen.label}</a>}
          </div>
        )}
        <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" disabled /> <Mail size={14} /> Recibo por correo <span className="text-xs">(próximamente)</span></label>
      </section>

      <div className="space-y-2">
        <label className="block text-sm">
          <span className="text-muted">Pagando como</span>
          <input className="input mt-1" maxLength={40} placeholder="Tu nombre (opcional)" value={diner} onChange={(e) => setDiner(e.target.value)} />
        </label>
        <button className="btn btn-primary w-full" disabled={busy || amountC <= 0 || customTooBig || (mode === "mine" && !mineTotal)} onClick={send}>
          {chosen.kind === "cash_table" ? "Avisar al mesero" : chosen.kind === "cash_register" ? "Voy a pagar en caja" : "Ya pagué"} · {cur(totalC / 100)}
        </button>
      </div>
    </div>
  );
}
