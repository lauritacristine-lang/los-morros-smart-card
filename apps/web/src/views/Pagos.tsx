"use client";
import { useEffect, useState } from "react";
import { CreditCard, Plus, Trash2 } from "lucide-react";
import { useAction, useApi } from "@/lib/client";
import { Field, HowItWorks, Loading, PageHeader, Switch } from "@/components/ui/primitives";
import { ImageUpload } from "@/components/ImageUpload";

type PM = { kind: "cash_table" | "cash_register" | "transfer" | "wallet" | "link"; label: string; details: string | null; url: string | null; imageUrl: string | null; enabled: boolean };
const FIXED: { kind: PM["kind"]; label: string; desc: string }[] = [
  { kind: "cash_table", label: "Efectivo en la mesa", desc: "El mesero va a la mesa a cobrar." },
  { kind: "cash_register", label: "Pagar en caja", desc: "El cliente se acerca a la caja antes de salir." },
  { kind: "transfer", label: "Transferencia", desc: "Muestra tus datos bancarios con botón copiar." },
];

export default function Pagos() {
  const { data } = useApi<PM[]>("payment-methods");
  const [list, setList] = useState<PM[]>([]);
  useEffect(() => {
    if (!data) return;
    const fixed = FIXED.map((f) => data.find((d) => d.kind === f.kind) ?? { kind: f.kind, label: f.label, details: null, url: null, imageUrl: null, enabled: false });
    setList([...fixed, ...data.filter((d) => d.kind === "wallet" || d.kind === "link")]);
  }, [data]);
  const save = useAction(() => ["PUT", "payment-methods", { methods: list.filter((m) => m.enabled || m.kind === "wallet" || m.kind === "link").map((m) => ({ ...m, details: m.details || null, url: m.url || null })) }], { success: "Medios de pago guardados" });
  if (!data) return <Loading />;
  const upd = (i: number, p: Partial<PM>) => setList(list.map((x, j) => (j === i ? { ...x, ...p } : x)));

  return (
    <>
      <HowItWorks id="pagos" title="Medios de pago" intro="Cómo te pagan tus clientes desde la mesa." steps={["Activa los medios que aceptas.", "Agrega tus billeteras o enlaces de pago.", "El cliente avisa “Ya pagué” y tu equipo lo confirma en Caja."]} />
      <PageHeader icon={CreditCard} title="Medios de pago" subtitle="Los pagos llegan directo a tu cuenta. La plataforma no recibe ni retiene tu dinero." />
      <form className="mx-auto max-w-3xl space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
        {list.map((m, i) => {
          const fixed = FIXED.find((f) => f.kind === m.kind);
          return (
            <section key={i} className="card">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1">
                  {fixed ? <><p className="font-semibold">{fixed.label}</p><p className="sub">{fixed.desc}</p></> : <Field label={m.kind === "wallet" ? "Billetera o QR" : "Enlace de pago"}><input className="input" required value={m.label} onChange={(e) => upd(i, { label: e.target.value })} placeholder={m.kind === "wallet" ? "Ej. CoDi, Mercado Pago QR, Nequi…" : "Ej. Mercado Pago, PayPal…"} /></Field>}
                </div>
                <div className="flex items-center gap-2">
                  <Switch checked={m.enabled} onChange={(v) => upd(i, { enabled: v })} label={`Activar ${m.label}`} />
                  {!fixed && <button type="button" className="btn btn-ghost btn-sm" aria-label="Quitar" onClick={() => setList(list.filter((_, j) => j !== i))}><Trash2 size={14} /></button>}
                </div>
              </div>
              {m.enabled && (m.kind === "transfer" || m.kind === "wallet") && <Field label={m.kind === "transfer" ? "Datos bancarios" : "Número o alias"} className="mt-3"><textarea className="input" maxLength={300} value={m.details ?? ""} onChange={(e) => upd(i, { details: e.target.value })} placeholder="Banco, titular, CLABE o cuenta" /></Field>}
              {m.enabled && m.kind === "wallet" && <div className="mt-3"><span className="label">Imagen del QR (opcional)</span><ImageUpload value={m.imageUrl} onChange={(imageUrl) => upd(i, { imageUrl })} label="Subir QR" /></div>}
              {m.enabled && m.kind === "link" && <Field label="URL" className="mt-3"><input className="input" type="url" required value={m.url ?? ""} onChange={(e) => upd(i, { url: e.target.value })} placeholder="https://" /></Field>}
            </section>
          );
        })}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => setList([...list, { kind: "wallet", label: "", details: null, url: null, imageUrl: null, enabled: true }])}><Plus size={14} /> Agregar billetera</button>
          <button type="button" className="btn btn-secondary" onClick={() => setList([...list, { kind: "link", label: "", details: null, url: null, imageUrl: null, enabled: true }])}><Plus size={14} /> Agregar enlace</button>
          <button className="btn btn-primary ml-auto" disabled={save.isPending}>Guardar medios de pago</button>
        </div>
      </form>
    </>
  );
}
