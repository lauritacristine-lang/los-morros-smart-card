"use client";
import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Lightbulb, Loader2, X, type LucideIcon } from "lucide-react";

export function PageHeader({ icon: Icon, title, subtitle, children }: { icon?: LucideIcon; title: string; subtitle?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-4">
        {Icon && (
          <div className="grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand">
            <Icon size={26} />
          </div>
        )}
        <div>
          <h1 className="h1">{title}</h1>
          {subtitle && <p className="sub mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** Tarjeta "Cómo funciona" de 3 pasos; se puede cerrar y se recuerda por pantalla */
export function HowItWorks({ id, title, intro, steps }: { id: string; title: string; intro: string; steps: [string, string, string] }) {
  const key = `howto:${id}`;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try {
      setOpen(localStorage.getItem(key) !== "0");
    } catch {
      setOpen(true);
    }
  }, [key]);
  if (!open) return null;
  return (
    <section className="card card-accent mb-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex gap-3">
          <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand"><Lightbulb size={18} /></div>
          <div>
            <p className="font-semibold">Cómo funciona: {title}</p>
            <p className="sub">{intro}</p>
          </div>
        </div>
        <button className="rounded-lg p-1 text-muted hover:bg-soft" aria-label="Cerrar ayuda" onClick={() => { setOpen(false); try { localStorage.setItem(key, "0"); } catch {} }}>
          <X size={18} />
        </button>
      </div>
      <ol className="grid gap-3 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3 rounded-2xl bg-soft/70 p-3 text-sm">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-xs font-semibold text-white">{i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Kpi({ icon: Icon, label, value, hint, tone = "brand" }: { icon?: LucideIcon; label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: "brand" | "green" | "amber" | "slate" }) {
  const tones = { brand: "bg-brand-50 text-brand", green: "bg-emerald-50 text-emerald-600", amber: "bg-amber-50 text-amber-600", slate: "bg-soft text-muted" };
  return (
    <div className="card flex items-center gap-4">
      {Icon && <div className={`grid size-11 shrink-0 place-items-center rounded-2xl ${tones[tone]}`}><Icon size={20} /></div>}
      <div className="min-w-0">
        <p className="text-[13px] text-muted">{label}</p>
        <p className="text-2xl font-bold leading-tight">{value}</p>
        {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
      </div>
    </div>
  );
}

export const Delta = ({ value }: { value: number }) => (
  <span className={value >= 0 ? "text-emerald-600" : "text-rose-600"}>{value >= 0 ? "+" : ""}{value}% <span className="text-muted">vs ayer</span></span>
);

export const Empty = ({ children }: { children: React.ReactNode }) => <p className="rounded-2xl border border-dashed border-line-strong p-6 text-center text-sm text-muted">{children}</p>;

export const Loading = () => (
  <div className="space-y-3" aria-busy="true">
    {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-[var(--r-card)] bg-surface shadow-[0_0_0_1px_var(--border)]" />)}
  </div>
);

export const Spinner = () => <Loader2 size={16} className="animate-spin" />;

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className ?? ""}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="hint mt-1 block">{hint}</span>}
    </label>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50 ${checked ? "bg-brand" : "bg-line-strong"}`}>
      <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${checked ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

export function Tabs<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[] }) {
  return (
    <div role="tablist" className="mb-4 inline-flex flex-wrap gap-1 rounded-2xl bg-soft p-1">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
          className={`rounded-xl px-3 py-1.5 text-sm font-medium transition ${value === o.value ? "bg-surface shadow-sm" : "text-muted hover:text-ink"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({ open, onOpenChange, title, children, wide }: { open: boolean; onOpenChange: (v: boolean) => void; title: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/30" style={{ zIndex: "var(--z-modal)" }} />
        <Dialog.Content className={`fixed left-1/2 top-1/2 max-h-[90vh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[var(--r-card)] bg-surface p-6 shadow-xl ${wide ? "max-w-2xl" : "max-w-md"}`} style={{ zIndex: "var(--z-modal)" }}>
          <div className="mb-4 flex items-center justify-between">
            <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
            <Dialog.Close className="rounded-lg p-1 text-muted hover:bg-soft" aria-label="Cerrar"><X size={18} /></Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">{title}</Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Pide el PIN de autorización y resuelve con él (o null si se cancela) */
export function usePinPrompt() {
  const [state, setState] = useState<{ resolve: (v: string | null) => void; reason: string } | null>(null);
  const [pin, setPin] = useState("");
  const ask = (reason: string) => new Promise<string | null>((resolve) => { setPin(""); setState({ resolve, reason }); });
  const close = (v: string | null) => { state?.resolve(v); setState(null); };
  const node = (
    <Modal open={!!state} onOpenChange={(o) => !o && close(null)} title="PIN de autorización">
      <form onSubmit={(e) => { e.preventDefault(); close(pin); }} className="space-y-4">
        <p className="sub">{state?.reason}</p>
        <input autoFocus className="input text-center text-lg tracking-[0.5em]" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} aria-label="PIN" />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => close(null)}>Cancelar</button>
          <button className="btn btn-primary" disabled={pin.length < 4}>Autorizar</button>
        </div>
      </form>
    </Modal>
  );
  return { ask, node };
}

export function Column({ title, count, children, tone }: { title: string; count: number; children: React.ReactNode; tone?: string }) {
  return (
    <div className="flex min-w-[260px] flex-1 flex-col rounded-[var(--r-panel)] bg-soft/70 p-3">
      <div className="mb-3 flex items-center justify-between px-1">
        <p className="flex items-center gap-2 text-sm font-semibold">{tone && <span className="size-2 rounded-full" style={{ background: tone }} />}{title}</p>
        <span className="chip bg-surface" style={tone ? { color: tone } : undefined}>{count}</span>
      </div>
      <div className="flex flex-col gap-3">{count ? children : <p className="py-6 text-center text-sm text-muted">Nada por aquí</p>}</div>
    </div>
  );
}
