"use client";
import Link from "next/link";
import { useState } from "react";
import { Check } from "lucide-react";
import { useAction, useApi, useShell } from "@/lib/client";
import { Field, Loading } from "@/components/ui/primitives";
import { BrandForm } from "@/components/BrandForm";

const STEPS = ["Tu marca", "País y moneda", "Menú", "Mesas", "Cómo te pagan", "Imprime y prueba"];

function Country({ next }: { next: () => void }) {
  const { data } = useApi<{ country: string; currency: string; timezone: string }>("settings");
  const [f, setF] = useState<{ country: string; currency: string; timezone: string } | null>(null);
  const v = f ?? data;
  const save = useAction(() => ["PATCH", "settings", v], { success: "Guardado", onSuccess: next });
  if (!v) return <Loading />;
  return (
    <form className="grid max-w-xl gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
      <Field label="País (código de 2 letras)"><input className="input uppercase" maxLength={2} value={v.country} onChange={(e) => setF({ ...v, country: e.target.value.toUpperCase() })} /></Field>
      <Field label="Moneda"><select className="input" value={v.currency} onChange={(e) => setF({ ...v, currency: e.target.value })}>{["MXN", "COP", "PEN", "CLP", "ARS", "USD", "EUR", "GTQ", "CRC"].map((c) => <option key={c}>{c}</option>)}</select></Field>
      <Field label="Zona horaria"><input className="input" value={v.timezone} onChange={(e) => setF({ ...v, timezone: e.target.value })} /></Field>
      <button className="btn btn-primary justify-self-start">Guardar y seguir</button>
    </form>
  );
}

function QuickTables({ next }: { next: () => void }) {
  const { data } = useApi<{ id: string }[]>("tables");
  const [n, setN] = useState("10");
  const [busy, setBusy] = useState(false);
  const add = useAction<number>((num) => ["POST", "tables", { number: num, seats: 4, shape: "square" }]);
  if (!data) return <Loading />;
  const create = async () => {
    setBusy(true);
    try { for (let i = data.length + 1; i <= data.length + Number(n); i++) await add.mutateAsync(i); next(); } catch { /* toast */ } finally { setBusy(false); }
  };
  return (
    <div className="max-w-xl space-y-4">
      <p className="sub">Tienes {data.length} mesas. Crea varias de una vez; luego puedes editar sillas, zona y forma.</p>
      <div className="flex items-end gap-2"><Field label="¿Cuántas mesas agrego?"><input className="input w-32" type="number" min={1} max={100} value={n} onChange={(e) => setN(e.target.value)} /></Field><button className="btn btn-primary" disabled={busy} onClick={create}>Crear mesas</button></div>
      {data.length > 0 && <button className="btn btn-ghost" onClick={next}>Ya tengo mis mesas, seguir</button>}
    </div>
  );
}

export default function Onboarding() {
  const s = useShell();
  const base = `/${s.org}/${s.branch}`;
  const { data } = useApi<{ steps: { key: string; done: boolean }[] }>("onboarding");
  const [step, setStep] = useState(0);
  const next = () => setStep((x) => Math.min(x + 1, STEPS.length - 1));
  const done = (i: number) => data?.steps[[0, -1, 1, 2, 3, 5][i]]?.done;
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="h1">Configura {s.branding?.displayName ?? "tu restaurante"} en minutos</h1>
      <p className="sub mb-6">6 pasos y tus mesas quedan listas para recibir pedidos.</p>
      <ol className="mb-6 flex flex-wrap gap-2">
        {STEPS.map((l, i) => (
          <li key={l}><button onClick={() => setStep(i)} className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-sm ${step === i ? "bg-brand text-white" : "bg-surface shadow-[0_0_0_1px_var(--border)]"}`}>
            <span className={`grid size-5 place-items-center rounded-full text-xs ${step === i ? "bg-white/25" : "bg-soft"}`}>{done(i) ? <Check size={12} /> : i + 1}</span>{l}
          </button></li>
        ))}
      </ol>
      <section className="card">
        <p className="mb-1 text-lg font-semibold">{STEPS[step]}</p>
        {step === 0 && <><p className="sub mb-4">Tu nombre, logo, colores, foto de portada y mensaje de bienvenida. A la derecha ves cómo queda el menú en un celular.</p><BrandForm submitLabel="Guardar y seguir" onSaved={next} /></>}
        {step === 1 && <><p className="sub mb-4">Define la moneda de tus precios y la hora local.</p><Country next={next} /></>}
        {step === 2 && <div className="space-y-3"><p className="sub">Crea tus categorías y platos, o súbelos desde una foto con IA.</p><div className="flex gap-2"><Link href={`${base}/menu`} className="btn btn-primary">Ir al menú</Link><button className="btn btn-ghost" onClick={next}>Seguir</button></div></div>}
        {step === 3 && <QuickTables next={next} />}
        {step === 4 && <div className="space-y-3"><p className="sub">Elige cómo te pagan desde la mesa: efectivo, caja, transferencia, billeteras o enlaces.</p><div className="flex gap-2"><Link href={`${base}/ajustes/pagos`} className="btn btn-primary">Configurar medios de pago</Link><button className="btn btn-ghost" onClick={next}>Seguir</button></div></div>}
        {step === 5 && <div className="space-y-3"><p className="sub">Imprime los QR y haz un pedido de prueba desde una mesa.</p><div className="flex flex-wrap gap-2"><Link href={`${base}/mesas/imprimir`} className="btn btn-primary">Imprimir QR</Link><Link href={`${base}/tomar`} className="btn btn-secondary">Hacer pedido de prueba</Link><Link href={base} className="btn btn-ghost">Terminar</Link></div></div>}
      </section>
    </div>
  );
}
