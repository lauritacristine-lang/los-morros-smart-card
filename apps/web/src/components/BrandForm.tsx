"use client";
import { useEffect, useState } from "react";
import { useAction, useApi } from "@/lib/client";
import { Field } from "./ui/primitives";
import { ImageUpload } from "./ImageUpload";

export const THEMES: Record<string, { label: string; desc: string; bg: string; fg: string }> = {
  crema: { label: "Crema", desc: "Tu color, crema y letra redonda.", bg: "#fff8f0", fg: "#1f1f1f" },
  rojo: { label: "Rojo", desc: "Rojo, crema y letra redonda.", bg: "#fff3f0", fg: "#7f1d1d" },
  verde: { label: "Verde", desc: "Verde, crema y letra redonda.", bg: "#f2f8f1", fg: "#14532d" },
  azul: { label: "Azul", desc: "Azul, crema y letra redonda.", bg: "#f1f5fb", fg: "#1e3a8a" },
  morado: { label: "Morado", desc: "Morado, crema y letra redonda.", bg: "#f6f2fb", fg: "#4c1d95" },
  cafe: { label: "Café", desc: "Café, crema y letra redonda.", bg: "#f8f3ee", fg: "#4a2c17" },
  noche: { label: "Noche", desc: "Fondo oscuro, fotos grandes y letra alta.", bg: "#121417", fg: "#f5f5f5" },
  plato: { label: "Plato", desc: "Blanco, platos redondos y uno a la vez.", bg: "#ffffff", fg: "#111111" },
  morros: { label: "Los Morros", desc: "Marisquería retro: crema, rojo, letra de cartel y cursiva dorada.", bg: "#ebe3dc", fg: "#1c1714" },
};

type Brand = { displayName: string; primaryColor: string; secondaryColor: string | null; logoUrl: string | null; coverUrl: string | null; welcomeMessage: string | null; menuTheme: string };

export function PhonePreview({ b }: { b: Brand }) {
  const t = THEMES[b.menuTheme] ?? THEMES.crema;
  return (
    <div className="mx-auto w-[260px] rounded-[36px] border-[10px] border-ink bg-ink shadow-xl" aria-label="Vista previa en celular">
      <div className="h-[480px] overflow-hidden rounded-[26px]" style={{ background: t.bg, color: t.fg }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {b.coverUrl ? <img src={b.coverUrl} alt="" className="h-24 w-full object-cover" /> : <div className="h-24" style={{ background: b.primaryColor }} />}
        <div className="-mt-6 px-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {b.logoUrl ? <img src={b.logoUrl} alt="" className="size-12 rounded-2xl border-2 border-white object-cover" /> : <div className="grid size-12 place-items-center rounded-2xl border-2 border-white text-sm font-bold text-white" style={{ background: b.primaryColor }}>{b.displayName.slice(0, 2).toUpperCase()}</div>}
          <p className="mt-2 font-bold">{b.displayName}</p>
          <p className="text-[11px] opacity-70">Menú digital · Mesa 1</p>
          <p className="mt-2 text-xs">{b.welcomeMessage || `Bienvenido a ${b.displayName}`}</p>
          <div className="mt-3 flex gap-1.5 text-[10px]">{["Todos", "Entradas", "Platos"].map((c, i) => <span key={c} className="rounded-full px-2 py-1" style={i === 0 ? { background: b.primaryColor, color: "white" } : { background: "rgba(127,127,127,.15)" }}>{c}</span>)}</div>
          <p className="mt-3 text-[10px] font-bold tracking-wide opacity-70">LO MÁS PEDIDO</p>
          {["Plato de la casa", "Bebida natural"].map((p) => (
            <div key={p} className="mt-2 flex items-center justify-between rounded-xl p-2 text-xs" style={{ background: "rgba(127,127,127,.1)" }}>
              <span>{p}</span><span className="grid size-6 place-items-center rounded-full text-white" style={{ background: b.primaryColor }}>+</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Formulario de marca (Ajustes y Onboarding). */
export function BrandForm({ onSaved, submitLabel = "Guardar marca" }: { onSaved?: () => void; submitLabel?: string }) {
  const { data } = useApi<Brand | null>("branding");
  const [b, setB] = useState<Brand>({ displayName: "", primaryColor: "#0F766E", secondaryColor: null, logoUrl: null, coverUrl: null, welcomeMessage: "", menuTheme: "crema" });
  useEffect(() => { if (data) setB({ ...data, welcomeMessage: data.welcomeMessage ?? "" }); }, [data]);
  const save = useAction(() => ["PUT", "branding", { ...b, secondaryColor: b.secondaryColor || null, welcomeMessage: b.welcomeMessage || null }], { success: "Marca guardada", onSuccess: () => onSaved?.() });
  return (
    <form className="grid gap-6 lg:grid-cols-[1fr_300px]" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
      <div className="space-y-4">
        <Field label="Nombre del restaurante"><input className="input" required maxLength={120} value={b.displayName} onChange={(e) => setB({ ...b, displayName: e.target.value })} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={`Color principal ${b.primaryColor.toUpperCase()}`}><input className="input h-11 p-1" type="color" value={b.primaryColor} onChange={(e) => setB({ ...b, primaryColor: e.target.value })} /></Field>
          <Field label="Color secundario" hint="Opcional"><input className="input h-11 p-1" type="color" value={b.secondaryColor ?? "#ffffff"} onChange={(e) => setB({ ...b, secondaryColor: e.target.value })} /></Field>
        </div>
        <div><span className="label">Logo (cuadrado)</span><ImageUpload value={b.logoUrl} onChange={(logoUrl) => setB({ ...b, logoUrl })} label="Subir logo" /></div>
        <div><span className="label">Foto de portada (horizontal)</span><ImageUpload square={false} value={b.coverUrl} onChange={(coverUrl) => setB({ ...b, coverUrl })} label="Subir portada" /></div>
        <Field label="Mensaje de bienvenida"><textarea className="input" maxLength={300} value={b.welcomeMessage ?? ""} onChange={(e) => setB({ ...b, welcomeMessage: e.target.value })} /></Field>
        <fieldset>
          <legend className="label">Estilo de la carta</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(THEMES).map(([k, t]) => (
              <label key={k} className={`flex cursor-pointer items-center gap-3 rounded-2xl p-3 text-sm shadow-[0_0_0_1px_var(--border)] ${b.menuTheme === k ? "shadow-[0_0_0_2px_var(--brand-500)]" : ""}`}>
                <input type="radio" name="theme" className="sr-only" checked={b.menuTheme === k} onChange={() => setB({ ...b, menuTheme: k })} />
                <span className="size-8 shrink-0 rounded-lg border border-line" style={{ background: t.bg }} />
                <span><b>{t.label}</b><span className="block text-xs text-muted">{t.desc}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        <button className="btn btn-primary" disabled={save.isPending || !b.displayName}>{submitLabel}</button>
      </div>
      <div><p className="label text-center">Así lo ven tus clientes</p><PhonePreview b={b} /></div>
    </form>
  );
}
